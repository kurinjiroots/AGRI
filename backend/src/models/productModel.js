// Products. Each belongs to one shop (`store`: agro or hills). Its photos are kept with it in
// `images`, in their order. The store can keep some of them off the website (`hidden_images`, set in
// the admin panel): the panels show them, shoppers and search engines do not. `image` is the first
// photo shown, the main one, which lists and cards show.
const { col, nextId, now, PUBLIC } = require('../config/db');
const { uniqueSlug, exactly, containing } = require('../utils/helpers');
const { matchWords, numberOf, allOf, pageOf } = require('../utils/listQuery');
const Category = require('./categoryModel');
const { hsnFor } = require('../utils/hsn');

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

// On sale: switched on and approved by the store, its seller (if it has one) still selling, and in
// a shop the seller sells in (sellerModel.storesOf), and not filed in a category the store switched
// off (or one inside it)
async function onSale() {
  const [selling, offCategories] = await Promise.all([
    col('sellers').find({ active: 1, approval: 'approved' }, { projection: { id: 1, stores: 1, house: 1 } }).toArray(),
    Category.offIds(),
  ]);
  const { storesOf } = require('./sellerModel');
  const sellingIn = (store) => selling.filter((s) => storesOf(s).includes(store)).map((s) => s.id);
  return {
    active: 1, approval: 'approved',
    $or: [{ seller_id: null }, { store: 'hills', seller_id: { $in: sellingIn('hills') } }, { store: 'agro', seller_id: { $in: sellingIn('agro') } }],
    ...(offCategories.length ? { category_id: { $nin: offCategories } } : {}),
  };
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

// One category or several, their slugs separated by commas ("spices,tea"), each with everything
// inside it: the ids of them all (at most 20 categories are read)
async function insideAll(category) {
  const slugs = [...new Set(String(category).split(',').map((slug) => slug.trim()).filter(Boolean))].slice(0, 20);
  return [...new Set((await Promise.all(slugs.map(withInside))).flat())];
}

const SORTS = {
  newest: { created_at: -1, id: -1 },
  price_asc: { price: 1, id: -1 },
  price_desc: { price: -1, id: -1 },
  name: { name: 1 },
};

// What the shop's lists are narrowed to: the shop, on sale, a category or several (each with everything inside it),
// a brand, the brands ticked (`brands`) and the words searched for (each found in the name,
// other names, description or brand). Brand names ignore capitals.
async function shownWhere({ store, category, q, brand, brands }) {
  const and = [{ store }, await onSale()];
  if (category) and.push({ category_id: { $in: await insideAll(category) } });
  if (brand) and.push({ brand: exactly(brand) });
  if (brands && brands.length) and.push({ $or: brands.map((name) => ({ brand: exactly(name) })) });
  const words = await matchWords(q, ['name', 'other_names', 'description', 'brand']);
  if (words.$and) and.push(words);
  return and;
}

// The products on sale in one shop (`store`: agro or hills).
// `ids` limits the list to those products, e.g. the ones in a wishlist
// `limit`: at most that many (200 at most), e.g. the few the search box suggests as it is typed
async function listPublic({ store = 'agro', category, q, featured, sort, ids, brand, brands, limit = 200 } = {}) {
  if (ids && !ids.length) return [];
  const and = await shownWhere({ store, category, q, brand, brands });
  if (ids) and.push({ id: { $in: ids } });
  if (featured) and.push({ featured: 1 });
  let cursor = P().find({ $and: and }, PUBLIC).sort(SORTS[sort] || SORTS.newest).limit(Math.min(200, Math.max(1, Math.floor(Number(limit)) || 200)));
  // By name ignores capitals, as shoppers expect
  if (sort === 'name') cursor = cursor.collation({ locale: 'en', strength: 2 });
  return decorateAll(await cursor.toArray());
}

// The brands of the products a shop page lists (its category and search), most products first,
// those whose name has `search` in it: { brands: [{ name, count }], all } (`all`: how many brands
// there are without the search). For the Brands filter of the shop page, searched as it is typed.
async function brandsShown({ store = 'agro', category, q, search }) {
  const and = [...await shownWhere({ store, category, q }), { brand: { $nin: ['', null] } }];
  const grouped = (more) => [{ $match: { $and: [...and, ...more] } }, { $group: { _id: { $toLower: '$brand' }, name: { $min: '$brand' }, count: { $sum: 1 } } }];
  const [found, counted] = await Promise.all([
    P().aggregate([...grouped(search ? [{ brand: containing(search) }] : []), { $sort: { count: -1, _id: 1 } }, { $limit: 100 }]).toArray(),
    search ? P().aggregate([...grouped([]), { $count: 'n' }]).toArray() : null,
  ]);
  return { brands: found.map(({ name, count }) => ({ name, count })), all: counted ? (counted[0] ? counted[0].n : 0) : found.length };
}

const findPublicBySlug = async (slug, store = 'agro') => {
  const product = await P().findOne({ $and: [{ slug, store }, await onSale()] }, PUBLIC);
  return product ? (await decorateAll([product]))[0] : null;
};
// What shoppers are sent of a product: all but the shop's own business, that is what it and each of
// its sizes cost the shop (stockModel), the store's note on a seller's product, the pickup point
// it is sent from, and the copy of its photo for link previews (seo.js uses that one itself)
const PRIVATE = ['cost', 'approval', 'approval_note', 'pickup_id', 'share_image', 'share_of', 'hidden_images'];
function forShoppers(product) {
  if (!product) return product;
  const shown = { ...product };
  // Only the photos the store shows on the website
  if (Array.isArray(shown.images)) shown.images = shownPhotos(product);
  for (const field of PRIVATE) delete shown[field];
  if (Array.isArray(shown.variants)) shown.variants = shown.variants.map(({ cost, ...size }) => size);
  return shown;
}

// A product on sale in that shop
const findActiveById = async (id, store = 'agro') => P().findOne({ $and: [{ id, store }, await onSale()] }, PUBLIC);

// For search engines (seo.js): every product on sale in a shop, and one with a photo
const forSitemap = async (store) => P().find({ $and: [{ store }, await onSale()] }, { projection: { _id: 0, slug: 1, category_id: 1, image: 1, images: 1, hidden_images: 1, created_at: 1, updated_at: 1 } })
  .sort({ id: 1 }).toArray();
// For the product feed (seo.js): every product on sale in a shop, whole, with its categories
const forFeed = async (store) => decorateAll(await P().find({ $and: [{ store }, await onSale()] }, PUBLIC).sort({ id: 1 }).toArray());
const anyWithPhoto = async (store) => P().findOne({ $and: [{ store, image: { $ne: null } }, await onSale()] }, { projection: { _id: 0, name: 1, image: 1 }, sort: { featured: -1, id: 1 } });

// ---- Admin: every product ----

// Every product of one shop, or of both when no shop is named (a seller's own list)
const listAll = async (store) => decorateAll(await P().find(store ? { store } : {}, PUBLIC).sort({ id: -1 }).toArray());

const BLANK = { $in: ['', null] };
const YES = { $in: [1, true] };
// The "Show" filters of the admin's product list
const SHOWN = {
  // No tax rate yet, or a SKU or barcode missing (on the product, or on one of its sizes)
  incomplete: { $or: [
    { tax_rate: null },
    { 'variants.0': { $exists: false }, $or: [{ sku: BLANK }, { barcode: BLANK }] },
    { variants: { $elemMatch: { $or: [{ sku: BLANK }, { barcode: BLANK }] } } },
  ] },
  active: { active: YES },
  hidden: { active: { $nin: [1, true] } },
  featured: { featured: YES },
  low: { stock: { $lte: 5 } },
  pending: { approval: 'pending' },
  rejected: { approval: 'rejected' },
  sellers: { seller_id: { $ne: null } },
  own: { seller_id: null },
};

// What a product can be found by in the panels: its name, codes and details, the codes and
// names of its sizes, its seller, and its category or any category above that
const SEARCHED = ['name', 'other_names', 'unit', 'brand', 'sku', 'barcode', 'hsn', 'slug', 'variants.label', 'variants.sku', 'variants.barcode'];
const searchMore = (found) => (word) => {
  const more = [];
  const n = numberOf(word);
  if (n !== null) more.push({ id: n }, { price: Math.round(n * 100) });
  const has = (name) => String(name || '').toLowerCase().includes(word.toLowerCase());
  const sellers = [...found.sellers].filter(([, name]) => has(name)).map(([id]) => id);
  if (sellers.length) more.push({ seller_id: { $in: sellers } });
  // A category that matches, with every category below it
  const ids = new Set([...found.categories.values()].filter((c) => has(c.name)).map((c) => c.id));
  for (let grew = true; grew;) {
    grew = false;
    for (const c of found.categories.values()) if (ids.has(c.parent_id) && !ids.has(c.id)) { ids.add(c.id); grew = true; }
  }
  if (ids.size) more.push({ category_id: { $in: [...ids] } });
  return more;
};

// One page of the panels' product list (or, without paging, every product that matches).
//   store     one shop's products; seller: one seller's, in either shop
//   owner     the products of that seller id, or with null the shop's own (no seller), in either shop
//   stores    with owner: only those in these shops (the shops the seller sells in)
//   category  a category's id (only products right in it), or 'none' for those without one
//   show      one of the SHOWN filters
// The page also says how many of all the products are on sale (`on_sale`). Each product says
// whether it has been `ordered` (then it can no longer be deleted).
async function search({ store, seller, owner, stores, category, show }, list) {
  const found = await lookups();
  const mine = owner !== undefined || !!seller;
  const scope = owner !== undefined ? { seller_id: owner, ...(stores ? { store: { $in: stores } } : {}) } : seller ? { seller_id: seller } : store ? { store } : {};
  let inCategory = {};
  if (category === 'none') {
    const ids = [...found.categories.values()].map((c) => c.id);
    inCategory = { category_id: { $nin: ids } };
  } else if (Number(category)) {
    inCategory = { category_id: Number(category) };
  }
  const where = allOf(inCategory, SHOWN[show] || {}, await matchWords(list.q, SEARCHED, searchMore(found)));
  const shape = async (rows) => {
    const ordered = await orderedIds(rows.map((p) => p.id));
    return rows.map((p) => ({ ...decorate(p, found), ordered: ordered.has(p.id) }));
  };
  const result = await pageOf(P(), { scope, where, list, cap: 5000, shape });
  if (!list.paged) return result;
  // (A seller's product is on sale once the store has approved it too)
  // …and how many are switched off (the store can delete those: services/productRemovalService.js)
  const [onSale, switchedOff] = await Promise.all([
    P().countDocuments({ ...scope, active: YES, ...(mine ? { approval: 'approved' } : {}) }),
    P().countDocuments({ ...scope, ...SHOWN.hidden }),
  ]);
  return { ...result, on_sale: onSale, switched_off: switchedOff };
}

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
// The same, with its category names and its seller's name (as the lists show them)
const findShown = async (id) => {
  const product = await findById(id);
  return product ? (await decorateAll([product]))[0] : null;
};

// Replaces the product's photos with `filenames`, in that order. The first becomes the main photo.
const setImages = (id, filenames) => P().updateOne({ id }, { $set: { images: filenames, image: filenames[0] || null, hidden_images: [] } });

// The photos shoppers see, in order: all of them but those the store keeps off the website
// (an old product with only `image` has that one)
const shownPhotos = (product) => {
  const hidden = new Set(product.hidden_images || []);
  return (product.images && product.images.length ? product.images : [product.image]).filter((name) => name && !hidden.has(name));
};
// The main photo, the first one shown, of these photos with those `hidden` kept off the website
const mainPhoto = (photos, hidden = []) => photos.find((name) => !hidden.includes(name)) || null;

// ---- The picture link previews show (WhatsApp, Facebook, X…) ----
// A JPEG copy of the main photo, made by the browser in the admin or seller panel and sent here:
// those apps do not all show WebP photos, or large ones. `share_of` is the main photo it was
// made from, so a copy of an older main photo is never used.

// The copy's file name, while it is of the main photo; otherwise null
const sharePicture = (product) => (product.image && product.share_image && product.share_of === product.image ? product.share_image : null);

// Products (narrowed by `where`: one seller's, say) whose main photo has no copy yet: [{ id, image }]
const needingSharePicture = (where = {}) => P().find({ ...where, image: { $nin: [null, ''] }, $expr: { $ne: ['$share_of', '$image'] } }, { projection: { _id: 0, id: 1, image: 1 } })
  .sort({ id: -1 }).limit(100).toArray();

// Keeps `filename` as the copy of the main photo `of`. Answers false when `of` is no longer the
// main photo (nothing is kept), otherwise the copy it replaces, to delete (or null).
async function setSharePicture(id, of, filename) {
  const before = await P().findOneAndUpdate({ id, image: of }, { $set: { share_image: filename, share_of: of } }, { projection: { _id: 0, share_image: 1 } });
  return before ? before.share_image || null : false;
}

const FIELDS = ['category_id', 'name', 'description', 'unit', 'price', 'stock', 'featured', 'active', 'tax_rate', 'hsn', 'brand', 'mrp', 'sku', 'barcode'];
const TEXT_FIELDS = ['description', 'unit', 'hsn', 'brand', 'sku', 'barcode'];
// Its own title and description in Google (empty: made from its name and description, seo.js), and
// its other names (Tamil and local names shoppers search for, "மிளகு, Milagu"). Saved only when the
// form sent them, so a form without them keeps what is there.
const SEO_FIELDS = ['seo_title', 'seo_description', 'other_names'];

// ---- Pack sizes ----
// A product can come in sizes (`variants`: [{ id, label, price, mrp, stock, weight, sku, barcode }], e.g.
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
    sku: size.sku || '', barcode: size.barcode || '',
  };
}

// ---- SKU and barcode ----
// Every product has a SKU and a barcode; one with pack sizes has them on each size instead. Codes
// typed in the form are kept as they are. Left empty, they are made here, and once given they stay:
//   SKU      the shop's letters and the product's number, with the size for a size: KRA-0012-10G
//   barcode  an EAN-13 number starting 20, the range GS1 leaves to each business for its own codes,
//            so it never clashes with the barcode of a product made by someone else
const SKU_PREFIX = { hills: 'KR', agro: 'KRA' };

// The digit that ends a GTIN (EAN-13, EAN-8, UPC-A…), worked out from the digits before it
function gtinCheckDigit(body) {
  const sum = [...body].reverse().reduce((total, digit, i) => total + Number(digit) * (i % 2 === 0 ? 3 : 1), 0);
  return String((10 - (sum % 10)) % 10);
}
// A real product barcode (GTIN) with a correct last digit, and not a business's own in-store code
// (EAN-13 starting 2, UPC-A starting 2). Only these are given to search engines.
const isGtin = (code) => /^(\d{8}|\d{12,14})$/.test(code || '') && code.slice(-1) === gtinCheckDigit(code.slice(0, -1))
  && !((code.length === 13 || code.length === 12) && code.startsWith('2'));

// "10G" for "10 g packet", "25KG" for "25 kg bag"; the name squeezed for a size with no number first
function sizeCode(label) {
  const match = /^\s*(\d+(?:\.\d+)?)\s*([a-z]+)?/i.exec(label || '');
  const code = match ? match[1] + (match[2] || '').slice(0, 4) : String(label || '').replace(/[^a-z0-9]/gi, '').slice(0, 8);
  return code.toUpperCase() || 'SIZE';
}

// `wanted`, or wanted-2, wanted-3… if another product (not `selfId`) or this one already uses it
async function freeSku(wanted, selfId, taken) {
  for (let n = 1; ; n += 1) {
    const sku = n === 1 ? wanted : `${wanted}-${n}`;
    if (!taken.sku.has(sku) && !(await usingCodes([sku], [], selfId))) {
      taken.sku.add(sku);
      return sku;
    }
  }
}
async function freeBarcode(selfId, taken) {
  for (;;) {
    const body = `20${String(await nextId('barcodes')).padStart(10, '0')}`;
    const code = body + gtinCheckDigit(body);
    if (!taken.barcode.has(code) && !(await usingCodes([], [code], selfId))) {
      taken.barcode.add(code);
      return code;
    }
  }
}

// `v` with every code it needs: the ones typed, else the ones it had (`before`, the saved product),
// else new ones. Product `id` in the shop `store`.
async function withCodes(v, id, store, before = null) {
  const sizes = Array.isArray(v.variants) ? v.variants : [];
  const taken = { sku: new Set(), barcode: new Set() };
  const base = `${SKU_PREFIX[store] || 'KR'}-${String(id).padStart(4, '0')}`;
  if (!sizes.length) {
    const own = before && !(before.variants || []).length ? before : {};
    return { ...v, sku: v.sku || own.sku || await freeSku(base, id, taken), barcode: v.barcode || own.barcode || await freeBarcode(id, taken) };
  }
  const old = new Map(((before && before.variants) || []).map((size) => [size.id, size]));
  const next = sizes.map((size) => ({ ...size, sku: size.sku || old.get(size.id)?.sku || '', barcode: size.barcode || old.get(size.id)?.barcode || '' }));
  // Codes the sizes keep come first, so the new ones keep clear of them
  for (const size of next) {
    if (size.sku) taken.sku.add(size.sku);
    if (size.barcode) taken.barcode.add(size.barcode);
  }
  for (const size of next) {
    if (!size.sku) size.sku = await freeSku(`${base}-${sizeCode(size.label)}`, id, taken);
    if (!size.barcode) size.barcode = await freeBarcode(id, taken);
  }
  return { ...v, sku: '', barcode: '', variants: next };
}

// Gives every product (and size) still without a SKU or barcode its own. Run when the server
// starts, so products from before codes were asked for, and sample products, have them too.
async function fillMissingCodes() {
  const all = await P().find({}, { projection: { _id: 0, id: 1, store: 1, sku: 1, barcode: 1, variants: 1 } }).toArray();
  const lacking = all.filter((p) => ((p.variants || []).length ? p.variants : [p]).some((c) => !c.sku || !c.barcode));
  for (const p of lacking) {
    const coded = await withCodes({ ...p, variants: p.variants || [] }, p.id, p.store, p);
    await P().updateOne({ id: p.id }, { $set: { sku: coded.sku, barcode: coded.barcode, variants: coded.variants } });
  }
  return lacking.length;
}

// Gives every product still without an HSN code the one its kind has (utils/hsn.js: from its
// category, name and description), where that is clear. Run when the server starts, so products from
// before codes were filled in have them too; a code the shop typed is never changed. Returns how many.
async function fillMissingHsn() {
  const lacking = await P().find({ $or: [{ hsn: '' }, { hsn: null }, { hsn: { $exists: false } }] },
    { projection: { _id: 0, id: 1, name: 1, description: 1, category_id: 1, tax_rate: 1, seller_id: 1 } }).toArray();
  let filled = 0;
  for (const p of await decorateAll(lacking)) {
    const found = hsnFor(p);
    if (!found) continue;
    const done = await P().updateOne({ id: p.id, $or: [{ hsn: '' }, { hsn: null }, { hsn: { $exists: false } }] }, { $set: { hsn: found.code } });
    filled += done.modifiedCount;
  }
  return filled;
}

// `photos` is the product's photo filenames, the main one first. `v.store` is the shop it is sold in.
async function create(values, photos, by = '') {
  const id = await nextId('products');
  const v = await withCodes(withSizeTotals(values), id, values.store || 'agro');
  const slug = await uniqueSlug(v.name, async (s) => !!(await P().findOne({ slug: s })));
  await P().insertOne({
    id, slug, ...Object.fromEntries(FIELDS.map((field) => [field, v[field] ?? null])),
    ...Object.fromEntries(TEXT_FIELDS.map((field) => [field, v[field] || ''])),
    ...Object.fromEntries(SEO_FIELDS.map((field) => [field, v[field] || ''])),
    seller_id: v.seller_id || null, approval: v.approval || 'approved', approval_note: '', weight: v.weight ?? null,
    // The pickup point it ships from (pickupModel); null for its owner's main one
    pickup_id: v.pickup_id ?? null,
    variants: v.variants, rating: null, rating_count: 0,
    store: v.store || 'agro', images: photos, image: photos[0] || null, created_at: now(),
  });
  // The shop's own stock starts with what the form says there is (its cost not known yet)
  if (!v.seller_id) await stockTyped(id, null, v, 'opening', by);
  return findById(id);
}

// Without `v.store` the product stays in the shop it is in. Codes left empty keep the ones it had.
// A pack size keeps its average cost (stockModel), which the form does not send.
async function update(id, values, photos, by = '') {
  const before = await P().findOne({ id }, { projection: { _id: 0, store: 1, sku: 1, barcode: 1, variants: 1, stock: 1, seller_id: 1, hidden_images: 1 } });
  const v = await withCodes(withSizeTotals(values), id, values.store || (before && before.store) || 'agro', before);
  const costs = new Map(((before && before.variants) || []).map((s) => [s.id, s.cost || 0]));
  v.variants = v.variants.map((s) => ({ ...s, cost: costs.get(s.id) || 0 }));
  // The photos the store keeps off the website stay off, those still there
  const hidden = ((before && before.hidden_images) || []).filter((name) => photos.includes(name));
  const set = { ...Object.fromEntries(FIELDS.map((field) => [field, v[field] ?? null])), weight: v.weight ?? null, variants: v.variants, images: photos, hidden_images: hidden, image: mainPhoto(photos, hidden), updated_at: now() };
  for (const field of TEXT_FIELDS) set[field] = v[field] || '';
  for (const field of SEO_FIELDS) if (v[field] !== undefined) set[field] = v[field] || '';
  if (v.store) set.store = v.store;
  // Only a form that chose a pickup point changes it
  if (v.pickup_id !== undefined) set.pickup_id = v.pickup_id;
  await P().updateOne({ id }, { $set: set });
  if (before && !before.seller_id) await stockTyped(id, before, v, 'edit', by);
  return findById(id);
}

// The store's own change to a product in the admin panel: its price, MRP and stock (`change`: for a
// product in sizes, `variants`: [{ id, price, mrp, stock }], stock null where it is left as it is;
// else { price, mrp, stock }), and its photos, in order, with those `hidden` kept off the website.
// Its approval stays as it is. The shop's own stock changed is recorded with the stock's movements.
async function storeChange(id, change, photos, hidden, by = '') {
  const before = await P().findOne({ id }, { projection: { _id: 0, variants: 1, stock: 1, seller_id: 1, weight: 1 } });
  if (!before) return null;
  const set = { images: photos, hidden_images: hidden, image: mainPhoto(photos, hidden), updated_at: now() };
  if ((before.variants || []).length) {
    const typed = new Map((change.variants || []).map((size) => [size.id, size]));
    const variants = before.variants.map((size) => {
      const t = typed.get(size.id);
      return t ? { ...size, price: t.price, mrp: t.mrp, stock: t.stock ?? size.stock } : size;
    });
    // The cheapest size's price, MRP, name and weight stand for the product, and the stock is their total
    const v = withSizeTotals({ weight: before.weight, variants });
    Object.assign(set, { variants, price: v.price, mrp: v.mrp, unit: v.unit, weight: v.weight, stock: v.stock });
  } else {
    Object.assign(set, { price: change.price, mrp: change.mrp, stock: change.stock ?? before.stock ?? 0 });
  }
  await P().updateOne({ id }, { $set: set });
  if (!before.seller_id) await stockTyped(id, before, { variants: set.variants || [], stock: set.stock }, 'edit', by, 'Stock changed in the admin panel');
  return findById(id);
}

// Stock of the shop's own product typed in its form, recorded with the stock's movements
// (stockModel): the difference from before for the product, or for each of its pack sizes
async function stockTyped(id, before, v, type, by, said = '') {
  const Stock = require('./stockModel');
  const slots = (p) => (p && (p.variants || []).length ? new Map(p.variants.map((s) => [s.id, s.stock || 0])) : new Map([[null, (p && p.stock) || 0]]));
  const was = before ? slots(before) : new Map();
  const note = said || (type === 'opening' ? 'Added in the product form' : 'Stock typed in the product form');
  for (const [variantId, stock] of slots(v)) {
    const qty = stock - (was.get(variantId) || 0);
    if (qty) await Stock.record({ type, ref: { kind: 'product', id, variant_id: variantId }, qty, note, by });
  }
}

// Only a product nobody has ordered may be deleted (see isOrdered)
const remove = (id) => P().deleteOne({ id });

// Whether any order (paid or not) has the product in it. Such a product is kept for the order
// records: it can be switched off, but not deleted.
const isOrdered = async (id) => !!(await col('orders').findOne({ 'items.product_id': id }, { projection: { _id: 1 } }));
// Which of these product ids have been ordered
const orderedIds = async (ids) => (ids.length ? new Set(await col('orders').distinct('items.product_id', { 'items.product_id': { $in: ids } })) : new Set());

// The store's own switches: on or off in the shop, featured on the home page, and free delivery.
// Sellers cannot change them.
const setActive = (id, on) => P().updateOne({ id }, { $set: { active: on ? 1 : 0 } });
const setFeatured = (id, on) => P().updateOne({ id }, { $set: { featured: on ? 1 : 0 } });
// Free delivery off: its delivery is always charged (shippingService). Also the store's alone.
const setFreeDelivery = (id, on) => P().updateOne({ id }, { $set: { no_free_delivery: on ? 0 : 1 } });

// A product other than `exceptId` whose own SKU or barcode, or one of whose sizes', is among
// these (both shops: the codes are the business's). Null when they are all free.
const usingCodes = (skus, barcodes, exceptId = null) => P().findOne({
  ...(exceptId ? { id: { $ne: exceptId } } : {}),
  $or: [{ sku: { $in: skus } }, { 'variants.sku': { $in: skus } }, { barcode: { $in: barcodes } }, { 'variants.barcode': { $in: barcodes } }],
}, { projection: { _id: 0, id: 1, name: 1, sku: 1, barcode: 1, variants: 1 } });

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

// A seller's own products (owner null: the shop's own) in the shops they sell in: how many are in
// the store (approved and switched on), and of those how many are running low (1 to 5 left) or have
// none, with the ten lowest
async function stockOf(owner, stores) {
  const base = { seller_id: owner, store: { $in: stores }, active: 1, approval: 'approved' };
  const [live, low, out, lowest] = await Promise.all([
    P().countDocuments(base),
    P().countDocuments({ ...base, stock: { $gte: 1, $lte: 5 } }),
    P().countDocuments({ ...base, stock: { $lt: 1 } }),
    P().find({ ...base, stock: { $lte: 5 } }, { projection: { _id: 0, id: 1, name: 1, unit: 1, stock: 1, store: 1 } }).sort({ stock: 1, name: 1 }).limit(10).toArray(),
  ]);
  return { live, low, out, lowStock: lowest };
}

const lowStock = (store) => P().find({ active: 1, stock: { $lte: 5 }, store }, { projection: { _id: 0, id: 1, name: 1, unit: 1, stock: 1 } })
  .sort({ stock: 1, name: 1 }).limit(10).toArray();

module.exports = {
  listPublic, brandsShown, findPublicBySlug, findActiveById, forShoppers, shownPhotos, storeChange, forSitemap, forFeed, anyWithPhoto, listAll, search, brands, setApproval, countPending, stockCounts, findById, findShown, create, update, remove, isOrdered, setActive, setFeatured, setFreeDelivery, usingCodes, fillMissingCodes, fillMissingHsn, isGtin, gtinCheckDigit, adjustStock, countActive, lowStock, stockOf,
  inSize, withSizeTotals, setRating, onSale, sharePicture, needingSharePicture, setSharePicture,
};
