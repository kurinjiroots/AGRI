// Products. Each belongs to one shop (`store`: agro or hills). Its photos are kept with it in
// `images` (the main one first, and also in `image`, which is what lists and cards show).
const { col, nextId, now, PUBLIC } = require('../config/db');
const { uniqueSlug, exactly, containing } = require('../utils/helpers');

const P = () => col('products');

// ---- What a product is shown with: its category, the ones above it, and its seller ----

// Every category by id, and every seller's name, to add to the products being shown
async function lookups() {
  const [categories, sellers] = await Promise.all([
    col('categories').find({}, { projection: { _id: 0, id: 1, name: 1, slug: 1, parent_id: 1 } }).toArray(),
    col('sellers').find({}, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
  ]);
  return { categories: new Map(categories.map((c) => [c.id, c])), sellers: new Map(sellers.map((s) => [s.id, s.name])) };
}

// The product's own category, the one above it (`parent_category_*`) and the one above that
// (`top_category_*`), as far as they exist, and its seller's name
function decorate(product, { categories, sellers }) {
  const c = categories.get(product.category_id);
  const pc = c && categories.get(c.parent_id);
  const gc = pc && categories.get(pc.parent_id);
  return {
    ...product,
    category_name: c ? c.name : null, category_slug: c ? c.slug : null,
    parent_category_name: pc ? pc.name : null, parent_category_slug: pc ? pc.slug : null,
    top_category_name: gc ? gc.name : null, top_category_slug: gc ? gc.slug : null,
    seller_name: product.seller_id ? sellers.get(product.seller_id) ?? null : null,
  };
}
const decorateAll = async (products) => {
  const found = await lookups();
  return products.map((p) => decorate(p, found));
};

// ---- Storefront: only products that are on sale ----

// On sale: switched on, approved by the store, and its seller (if it has one) still selling
async function onSale() {
  const selling = await col('sellers').find({ active: 1, approval: 'approved' }, { projection: { id: 1 } }).toArray();
  return { active: 1, approval: 'approved', $or: [{ seller_id: null }, { seller_id: { $in: selling.map((s) => s.id) } }] };
}

// A category and everything inside it (by id)
async function withInside(slug) {
  const top = await col('categories').findOne({ slug });
  if (!top) return [];
  const ids = [top.id];
  for (let level = [top.id]; level.length;) {
    level = (await col('categories').find({ parent_id: { $in: level } }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
    ids.push(...level);
  }
  return ids;
}

const SORTS = {
  newest: { created_at: -1, id: -1 },
  price_asc: { price: 1, id: -1 },
  price_desc: { price: -1, id: -1 },
  name: { name: 1 },
};

// The products on sale in one shop (`store`: agro or hills).
// `ids` limits the list to those products, e.g. the ones in a wishlist
async function listPublic({ store = 'agro', category, q, featured, sort, ids, brand } = {}) {
  if (ids && !ids.length) return [];
  const and = [{ store }, await onSale()];
  if (ids) and.push({ id: { $in: ids } });
  // A category also lists the products of everything inside it
  if (category) and.push({ category_id: { $in: await withInside(category) } });
  if (brand) and.push({ brand: exactly(brand) });
  if (q) and.push({ $or: [{ name: containing(q) }, { description: containing(q) }, { brand: containing(q) }] });
  if (featured) and.push({ featured: 1 });
  let cursor = P().find({ $and: and }, PUBLIC).sort(SORTS[sort] || SORTS.newest).limit(200);
  // By name ignores capitals, as shoppers expect
  if (sort === 'name') cursor = cursor.collation({ locale: 'en', strength: 2 });
  return decorateAll(await cursor.toArray());
}

const findPublicBySlug = async (slug, store = 'agro') => {
  const product = await P().findOne({ $and: [{ slug, store }, await onSale()] }, PUBLIC);
  return product ? (await decorateAll([product]))[0] : null;
};
// A product on sale in that shop
const findActiveById = async (id, store = 'agro') => P().findOne({ $and: [{ id, store }, await onSale()] }, PUBLIC);

// For search engines (seo.js): every product on sale in a shop, and one with a photo
const forSitemap = async (store) => P().find({ $and: [{ store }, await onSale()] }, { projection: { _id: 0, slug: 1, image: 1, images: 1, created_at: 1, updated_at: 1 } })
  .sort({ id: 1 }).toArray();
const anyWithPhoto = async (store) => P().findOne({ $and: [{ store, image: { $ne: null } }, await onSale()] }, { projection: { _id: 0, name: 1, image: 1 }, sort: { featured: -1, id: 1 } });

// ---- Admin: every product ----

// Every product of one shop, or of both when no shop is named (a seller's own list)
const listAll = async (store) => decorateAll(await P().find(store ? { store } : {}, PUBLIC).sort({ id: -1 }).toArray());

// The brands on sale in a shop, with the main category each sells in: [{ name, category_id, products }].
// A brand that sells in several main categories has a row for each.
async function brands(store = 'agro') {
  const found = await lookups();
  const products = await P().find({ $and: [{ store, brand: { $nin: ['', null] } }, await onSale()] }, { projection: { _id: 0, brand: 1, category_id: 1 } }).toArray();
  const rows = new Map();
  for (const p of products) {
    const c = found.categories.get(p.category_id);
    const pc = c && found.categories.get(c.parent_id);
    const gc = pc && found.categories.get(pc.parent_id);
    const top = (gc || pc || c || {}).id ?? null;
    const key = `${p.brand.toLowerCase()}|${top}`;
    const row = rows.get(key) || { name: p.brand, category_id: top, products: 0 };
    if (p.brand < row.name) row.name = p.brand;
    row.products += 1;
    rows.set(key, row);
  }
  return [...rows.values()].sort((a, b) => b.products - a.products || a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

const findById = (id) => P().findOne({ id }, PUBLIC);

// Replaces the product's photos with `filenames`, in that order. The first becomes the main photo.
const setImages = (id, filenames) => P().updateOne({ id }, { $set: { images: filenames, image: filenames[0] || null } });

const FIELDS = ['category_id', 'name', 'description', 'unit', 'price', 'stock', 'featured', 'active', 'tax_rate', 'hsn', 'brand', 'mrp'];

// ---- Pack sizes ----
// A product can come in sizes (`variants`: [{ id, label, price, mrp, stock, weight }], e.g.
// 50 g / 100 g / 250 g). Its own price, MRP, stock, unit and weight then follow from them: the
// lowest price ("from ₹…") with that size's MRP, unit and weight, and the stock of every size
// together. So lists, filters, search engines and the stock warnings need not know about sizes.
function withSizeTotals(v) {
  const sizes = Array.isArray(v.variants) ? v.variants : [];
  if (!sizes.length) return { ...v, variants: [] };
  const cheapest = sizes.reduce((a, b) => (b.price < a.price ? b : a));
  return {
    ...v, variants: sizes, price: cheapest.price, mrp: cheapest.mrp ?? null, unit: cheapest.label,
    weight: cheapest.weight ?? v.weight ?? null, stock: sizes.reduce((sum, s) => sum + s.stock, 0),
  };
}

// The product as bought in one of its sizes: that size's price, MRP, stock, unit and weight, with
// `variant_id` and `variant_label`. A product without sizes is returned as it is. Null when the
// product has sizes and `variantId` is none of them.
function inSize(product, variantId) {
  const sizes = product.variants || [];
  if (!sizes.length) return product;
  const size = sizes.find((s) => s.id === Number(variantId));
  if (!size) return null;
  return {
    ...product, price: size.price, mrp: size.mrp ?? null, stock: size.stock, unit: size.label,
    weight: size.weight ?? product.weight ?? null, variant_id: size.id, variant_label: size.label,
  };
}

// `photos` is the product's photo filenames, the main one first. `v.store` is the shop it is sold in.
async function create(values, photos) {
  const v = withSizeTotals(values);
  const id = await nextId('products');
  const slug = await uniqueSlug(v.name, async (s) => !!(await P().findOne({ slug: s })));
  await P().insertOne({
    id, slug, ...Object.fromEntries(FIELDS.map((field) => [field, v[field] ?? null])),
    description: v.description || '', unit: v.unit || '', hsn: v.hsn || '', brand: v.brand || '',
    seller_id: v.seller_id || null, approval: v.approval || 'approved', approval_note: '', weight: v.weight ?? null,
    variants: v.variants, rating: null, rating_count: 0,
    store: v.store || 'agro', images: photos, image: photos[0] || null, created_at: now(),
  });
  return findById(id);
}

// Without `v.store` the product stays in the shop it is in
async function update(id, values, photos) {
  const v = withSizeTotals(values);
  const set = { ...Object.fromEntries(FIELDS.map((field) => [field, v[field] ?? null])), weight: v.weight ?? null, variants: v.variants, images: photos, image: photos[0] || null, updated_at: now() };
  for (const field of ['description', 'unit', 'hsn', 'brand']) set[field] = v[field] || '';
  if (v.store) set.store = v.store;
  await P().updateOne({ id }, { $set: set });
  return findById(id);
}

const remove = (id) => P().deleteOne({ id });

// The store's verdict on a seller's product: approved, rejected (with the reason), or pending again
const setApproval = (id, approval, note) => P().updateOne({ id }, { $set: { approval, approval_note: note } });
// Seller products waiting for approval, in one shop
const countPending = (store) => P().countDocuments({ approval: 'pending', store });

// Adds `delta` to the stock (negative to take stock out), never going below zero. For a product
// with sizes, to the stock of size `variantId`, and the product's total follows.
async function adjustStock(id, delta, variantId = null) {
  const product = await P().findOne({ id }, { projection: { variants: 1 } });
  if (!product) return;
  const sizes = product.variants || [];
  if (!sizes.length || variantId === null || variantId === undefined) {
    await P().updateOne({ id }, [{ $set: { stock: { $max: [{ $add: ['$stock', delta] }, 0] } } }]);
    return;
  }
  const next = sizes.map((s) => (s.id === Number(variantId) ? { ...s, stock: Math.max(0, s.stock + delta) } : s));
  await P().updateOne({ id }, { $set: { variants: next, stock: next.reduce((sum, s) => sum + s.stock, 0) } });
}

// Stars from shoppers' reviews (reviewModel keeps these up to date)
const setRating = (id, rating, count) => P().updateOne({ id }, { $set: { rating, rating_count: count } });

const countActive = (store) => P().countDocuments({ active: 1, store });

// How many products on sale in a shop are running low (1 to 5 left) and how many have none
async function stockCounts(store) {
  const base = { active: 1, approval: 'approved', store };
  const [low, out] = await Promise.all([
    P().countDocuments({ ...base, stock: { $gte: 1, $lte: 5 } }),
    P().countDocuments({ ...base, stock: { $lt: 1 } }),
  ]);
  return { low, out };
}

const lowStock = (store) => P().find({ active: 1, stock: { $lte: 5 }, store }, { projection: { _id: 0, id: 1, name: 1, unit: 1, stock: 1 } })
  .sort({ stock: 1, name: 1 }).limit(10).toArray();

module.exports = {
  listPublic, findPublicBySlug, findActiveById, forSitemap, anyWithPhoto, listAll, brands, setApproval, countPending, stockCounts, findById, create, update, remove, adjustStock, countActive, lowStock,
  inSize, withSizeTotals, setRating,
};
