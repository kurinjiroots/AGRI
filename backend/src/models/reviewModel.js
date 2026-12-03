// Shoppers' reviews of products: { id, product_id, store, customer_id, name, rating (1-5), title,
// body, status: 'pending' | 'published' | 'hidden', created_at, updated_at }.
// Only a customer who bought the product (a paid order that was not cancelled) can review it, once,
// from their account; they can change their review later. Every review is therefore from a verified
// buyer. A new or changed review waits ('pending') until the store approves it ('published'); only
// published reviews are shown on the website. The store can also hide one ('hidden').
// The product keeps the average and count of its published reviews (rating, rating_count) for lists.
const { col, nextId, now, PUBLIC } = require('../config/db');
const Product = require('./productModel');
const { containing } = require('../utils/helpers');
const { matchWords, pageOf } = require('../utils/listQuery');

const R = () => col('reviews');

// "Yogenthiran Velu" -> "Yogenthiran V.": enough to be a real person, not their full name
function shownName(full) {
  const parts = String(full || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'Customer';
  return parts.length === 1 ? parts[0] : `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.`;
}

const hasBought = async (productId, customerId) => !!(await col('orders').findOne({
  customer_id: customerId, payment_status: 'paid', status: { $ne: 'cancelled' }, 'items.product_id': productId,
}, { projection: { _id: 1 } }));

// The published reviews of a product, newest first, without who wrote them beyond their shown name
const forProduct = (productId, limit = 50) => R().find({ product_id: productId, status: 'published' }, { projection: { _id: 0, customer_id: 0, store: 0 } })
  .sort({ created_at: -1, id: -1 }).limit(limit).toArray();

// { rating, count, stars: { 5: n, 4: n, ... } } of the published reviews
async function summary(productId) {
  const rows = await R().aggregate([
    { $match: { product_id: productId, status: 'published' } },
    { $group: { _id: '$rating', n: { $sum: 1 } } },
  ]).toArray();
  const stars = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
  for (const row of rows) stars[row._id] = row.n;
  const count = rows.reduce((sum, r) => sum + r.n, 0);
  const rating = count ? Math.round((rows.reduce((sum, r) => sum + r._id * r.n, 0) / count) * 10) / 10 : null;
  return { rating, count, stars };
}

const findMine = (productId, customerId) => R().findOne({ product_id: productId, customer_id: customerId }, { projection: { _id: 0, customer_id: 0 } });

// Keeps the product's stars in step with its published reviews
async function refresh(productId) {
  const { rating, count } = await summary(productId);
  await Product.setRating(productId, rating, count);
}

// Writes the customer's review of the product, or changes the one they wrote. Either way it waits
// for the store to approve it; a changed review is taken off the website until then.
async function save({ product, customer, rating, title, body }) {
  const at = now();
  const existing = await R().findOne({ product_id: product.id, customer_id: customer.id });
  if (existing) {
    await R().updateOne({ id: existing.id }, { $set: { rating, title, body, name: shownName(customer.name), status: 'pending', updated_at: at } });
  } else {
    await R().insertOne({
      id: await nextId('reviews'), product_id: product.id, store: product.store, customer_id: customer.id, name: shownName(customer.name),
      rating, title, body, status: 'pending', created_at: at, updated_at: at,
    });
  }
  await refresh(product.id);
  return findMine(product.id, customer.id);
}

// What the customer bought in this shop (paid orders that were not cancelled) and is still on
// sale, last bought first, each with their review of it, if any:
// [{ product: { id, name, slug, image, unit }, bought_at, review }]
async function purchasedBy(customerId, store) {
  const bought = await col('orders').aggregate([
    { $match: { customer_id: customerId, store, payment_status: 'paid', status: { $ne: 'cancelled' } } },
    { $unwind: '$items' },
    { $match: { 'items.product_id': { $ne: null } } },
    { $group: { _id: '$items.product_id', bought_at: { $max: '$created_at' } } },
    { $sort: { bought_at: -1 } },
    { $limit: 200 },
  ]).toArray();
  const ids = bought.map((row) => row._id);
  if (!ids.length) return [];
  const [products, reviews] = await Promise.all([
    col('products').find({ $and: [{ id: { $in: ids }, store }, await Product.onSale()] }, { projection: { _id: 0, id: 1, name: 1, slug: 1, image: 1, unit: 1 } }).toArray(),
    R().find({ customer_id: customerId, product_id: { $in: ids } }, { projection: { _id: 0, customer_id: 0 } }).toArray(),
  ]);
  const productOf = new Map(products.map((p) => [p.id, p]));
  const reviewOf = new Map(reviews.map((r) => [r.product_id, r]));
  return bought.filter((row) => productOf.has(row._id))
    .map((row) => ({ product: productOf.get(row._id), bought_at: row.bought_at, review: reviewOf.get(row._id) || null }));
}

// How many reviews are waiting for the store to approve them
const countPending = (store) => R().countDocuments({ store, status: 'pending' });

// { pending, published, hidden }: how many reviews the shop has of each
async function countByStatus(store) {
  const counts = { pending: 0, published: 0, hidden: 0 };
  for (const row of await R().aggregate([{ $match: { store } }, { $group: { _id: '$status', n: { $sum: 1 } } }]).toArray()) counts[row._id] = row.n;
  return counts;
}

// The shop's latest published reviews with their product (name, address, photo), for its home page.
// Only reviews with something written, of products still on sale.
async function latestForStore(store, limit = 6) {
  const reviews = await R().find({ store, status: 'published', body: { $nin: ['', null] } }, { projection: { _id: 0, customer_id: 0 } })
    .sort({ created_at: -1, id: -1 }).limit(limit * 3).toArray();
  const ids = [...new Set(reviews.map((r) => r.product_id))];
  const products = ids.length ? await col('products').find({ id: { $in: ids }, active: 1, approval: 'approved' }, { projection: { _id: 0, id: 1, name: 1, slug: 1, image: 1 } }).toArray() : [];
  const byId = new Map(products.map((p) => [p.id, p]));
  return reviews.filter((r) => byId.has(r.product_id)).slice(0, limit).map((r) => ({ ...r, product: byId.get(r.product_id) }));
}

// ---- The store ----

// One page of the admin's list of a shop's reviews (`list`: see utils/listQuery.js), newest
// first, found by what the review says, who wrote it, or the product's name
async function search(store, status, list) {
  const where = await matchWords(list.q, ['name', 'title', 'body'], async (word) => {
    const products = await col('products').distinct('id', { store, name: containing(word) });
    return [...(products.length ? [{ product_id: { $in: products } }] : []), ...(/^[1-5]$/.test(word) ? [{ rating: Number(word) }] : [])];
  });
  const shape = async (reviews) => {
    const ids = [...new Set(reviews.map((r) => r.product_id))];
    const products = ids.length ? await col('products').find({ id: { $in: ids } }, { projection: { _id: 0, id: 1, name: 1, slug: 1 } }).toArray() : [];
    const byId = new Map(products.map((p) => [p.id, p]));
    return reviews.map((r) => ({ ...r, product_name: (byId.get(r.product_id) || {}).name || '(deleted product)', product_slug: (byId.get(r.product_id) || {}).slug || '' }));
  };
  return pageOf(R(), { scope: { store, ...(status ? { status } : {}) }, where, sort: { created_at: -1, id: -1 }, list, cap: 500, shape });
}

const findById = (id) => R().findOne({ id }, PUBLIC);

async function setStatus(id, status) {
  const review = await findById(id);
  if (!review) return null;
  await R().updateOne({ id }, { $set: { status } });
  await refresh(review.product_id);
  return findById(id);
}

const STATUSES = ['pending', 'published', 'hidden'];

module.exports = { STATUSES, hasBought, forProduct, summary, findMine, save, purchasedBy, countPending, countByStatus, latestForStore, search, findById, setStatus, shownName };
