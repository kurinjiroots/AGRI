// The shop's own stock and what it is worth: every movement in and out, with its cost.
//
// What is kept in stock (each shop its own):
//   stock items  (stock_items) loose goods bought in bulk and packed by the shop, e.g. tea by the
//                kg (`kind` 'loose'), and packing materials such as pouches and labels ('material').
//                { id, store, name, kind, unit: 'kg' | 'pcs', stock, cost, low_at, active, created_at }
//   products     the shop's own products (no seller) and their pack sizes, as the shop sells them
//                (productModel): their `stock` and `cost` (each size's on the size)
// Quantities are whole numbers: grams for an item kept by weight (unit 'kg'), pieces for anything
// else, packs for products. `cost` is the average cost in paise: per kg for an item kept by
// weight, per piece or pack otherwise. Stock that comes in at a cost moves the average
// (weighted by quantity); stock that goes out leaves at the average, which then stays.
//
// Every change is a movement (stock_moves), the record of what came in and what went out:
//   { id, store, day, at, type, item: { kind: 'item' | 'product', id, variant_id }, name, label,
//     unit, qty (+ in, − out), cost (each, at the time), value (qty × cost, + in, − out),
//     balance (stock after it), ref_type, ref_id, ref_no, note, by }
// `day` is the day it counts for in the accounts (India time), "YYYY-MM-DD".
// Sellers' products are their own stock, not the shop's: nothing here is about them.
const { col, nextId, now, PUBLIC } = require('../config/db');
const { matchWords, readList, pageOf, pageOfRows, wordsOf } = require('../utils/listQuery');

const ITEMS = () => col('stock_items');
const MOVES = () => col('stock_moves');
const PRODUCTS = () => col('products');
const PACKINGS = () => col('packings');

const KG = 'kg';
// India time, which the shop's days follow (the server keeps UTC)
const OFFSET_MINUTES = 330;
const today = () => new Date(Date.now() + OFFSET_MINUTES * 60000).toISOString().slice(0, 10);

// What `qty` of something is worth at `cost` each (per kg for grams)
const valueOf = (qty, cost, unit) => Math.round(unit === KG ? (qty * cost) / 1000 : qty * cost);

// What each kind of movement is called (the admin panel has the same names)
const TYPES = {
  opening: 'Opening stock', purchase: 'Purchase', purchase_undo: 'Purchase deleted',
  packing: 'Used in packing', packed: 'Packed', packing_undo: 'Packing undone',
  order: 'Online order', order_return: 'Online order cancelled',
  counter: 'Counter sale', wholesale: 'Wholesale', sale_undo: 'Sale deleted',
  sample: 'Sample', own_use: 'Own use', damaged: 'Damaged or expired', count: 'Count corrected', edit: 'Changed in the product form',
};
// Taken out without being sold: what the accounts count as a cost of its own
const WRITE_OFFS = ['sample', 'own_use', 'damaged'];

// ---- Stock items ----
const findItem = (id) => ITEMS().findOne({ id: Number(id) }, PUBLIC);
const itemsOf = (store) => ITEMS().find({ store }, PUBLIC).sort({ active: -1, kind: 1, name: 1 }).toArray();
const itemNamed = (store, name, exceptId) => ITEMS().findOne({ store, name: { $regex: `^${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' }, ...(exceptId ? { id: { $ne: exceptId } } : {}) });

// A new item, with the stock there is of it now (an opening stock movement) at `cost` each
async function createItem({ store, name, kind, unit, low_at, stock = 0, cost = 0 }, by) {
  const id = await nextId('stock_items');
  await ITEMS().insertOne({ id, store, name, kind, unit, stock: 0, cost: 0, low_at: low_at ?? null, active: 1, created_at: now() });
  if (stock > 0) await move({ store, type: 'opening', ref: { kind: 'item', id }, qty: stock, cost, by });
  else if (cost > 0) await ITEMS().updateOne({ id }, { $set: { cost } });
  return findItem(id);
}
const updateItem = (id, values) => ITEMS().updateOne({ id }, { $set: values });

// ---- The shop's own products ----
// Each of the shop's own products, a row per pack size: { product_id, variant_id, name, label,
// stock, cost, price, tax_rate, hsn, active, has_sizes, value }
// `where` narrows the products (a search); `words` keeps only the rows each word is found in (the
// product's name or brand, or the pack size's label, SKU or barcode)
async function productsOf(store, where = {}, words = []) {
  const products = await PRODUCTS().find({ $and: [{ store, seller_id: null }, where] }, { projection: { _id: 0, id: 1, name: 1, unit: 1, brand: 1, sku: 1, barcode: 1, stock: 1, cost: 1, price: 1, tax_rate: 1, hsn: 1, active: 1, variants: 1, approval: 1 } })
    .sort({ name: 1 }).toArray();
  const has = (texts) => { const all = texts.filter(Boolean).join(' ').toLowerCase(); return words.every((w) => all.includes(w.toLowerCase())); };
  const rows = [];
  for (const p of products) {
    const sizes = p.variants || [];
    const base = { product_id: p.id, name: p.name, tax_rate: p.tax_rate ?? null, hsn: p.hsn || '', active: p.active, has_sizes: sizes.length > 0 };
    // A product in pack sizes: each size has its own SKU and barcode
    const own = [p.name, p.brand];
    if (!sizes.length && has([...own, p.unit, p.sku, p.barcode])) rows.push({ ...base, variant_id: null, label: p.unit || '', stock: p.stock || 0, cost: p.cost || 0, price: p.price });
    for (const s of sizes) if (has([...own, s.label, s.sku, s.barcode])) rows.push({ ...base, variant_id: s.id, label: s.label, stock: s.stock || 0, cost: s.cost || 0, price: s.price });
  }
  return rows.map((r) => ({ ...r, value: valueOf(r.stock, r.cost, 'pcs') }));
}

// The Stock page's list of the shop's own products (each pack size a row), searched by the
// database and a page at a time: { rows, total, all, page, limit }
const STOCK_SEARCHED = ['name', 'unit', 'brand', 'sku', 'barcode', 'variants.label', 'variants.sku', 'variants.barcode'];
async function productPage(store, query = {}) {
  const list = readList({ ...query, page: query.page ?? 0 });
  const words = wordsOf(list.q);
  const [rows, everything] = await Promise.all([
    productsOf(store, await matchWords(list.q, STOCK_SEARCHED), words),
    words.length ? productsOf(store) : null,
  ]);
  return { ...pageOfRows(rows, list), all: (everything || rows).length };
}

// What a reference points at, as stock: { ref, kind, name, label, unit, stock, cost, store, item | product }.
// Null when there is no such thing, or (for a product) when it is a seller's.
async function resolve(ref) {
  if (!ref) return null;
  if (ref.kind === 'item') {
    const item = await findItem(ref.id);
    return item ? { ref: { kind: 'item', id: item.id, variant_id: null }, kind: item.kind, name: item.name, label: '', unit: item.unit, stock: item.stock, cost: item.cost || 0, store: item.store, item } : null;
  }
  if (ref.kind !== 'product') return null;
  const product = await PRODUCTS().findOne({ id: Number(ref.id) }, PUBLIC);
  if (!product || product.seller_id) return null;
  const sizes = product.variants || [];
  if (!sizes.length) {
    return { ref: { kind: 'product', id: product.id, variant_id: null }, kind: 'product', name: product.name, label: product.unit || '', unit: 'pcs', stock: product.stock || 0, cost: product.cost || 0, store: product.store, product };
  }
  const size = sizes.find((s) => s.id === Number(ref.variant_id));
  if (!size) return null;
  return { ref: { kind: 'product', id: product.id, variant_id: size.id }, kind: 'product', name: product.name, label: size.label, unit: 'pcs', stock: size.stock || 0, cost: size.cost || 0, store: product.store, product, size };
}

// Sets the stock and average cost of what `target` (resolve()) points at
async function saveStock(target, stock, cost) {
  const { ref } = target;
  if (ref.kind === 'item') return ITEMS().updateOne({ id: ref.id }, { $set: { stock, cost } });
  if (ref.variant_id === null) return PRODUCTS().updateOne({ id: ref.id }, { $set: { stock, cost } });
  const sizes = (target.product.variants || []).map((s) => (s.id === ref.variant_id ? { ...s, stock, cost } : s));
  return PRODUCTS().updateOne({ id: ref.id }, { $set: { variants: sizes, stock: sizes.reduce((sum, s) => sum + (s.stock || 0), 0) } });
}

// The movement record, written after the stock has changed
async function write({ store: shop, day, type, target, qty, cost, balance, ref_type, ref_id, ref_no, note, by }) {
  const id = await nextId('stock_moves');
  const record = {
    id, store: shop, day: day || today(), at: now(), type,
    item: target.ref, name: target.name, label: target.label, unit: target.unit,
    qty, cost, value: valueOf(qty, cost, target.unit), balance,
    ref_type: ref_type || null, ref_id: ref_id ?? null, ref_no: ref_no || '', note: note || '', by: by || '',
  };
  await MOVES().insertOne(record);
  delete record._id;
  return record;
}

// Moves stock in (qty > 0) or out (qty < 0) and records it. Answers the movement, or null when
// `ref` points at nothing that is the shop's own stock.
//   cost     for stock coming in, what each costs (per kg by weight): the average moves to take
//            it in. Left out, it comes in at the average (e.g. a count found more).
//   reverse  stock going out that undoes its coming in (a deleted bill or packing): it leaves
//            at `cost`, and the average goes back to what it was without it
// Stock never goes below none: the quantity recorded is what actually changed.
async function move({ store: shop, type, ref, qty, cost = null, reverse = false, day, ref_type, ref_id, ref_no, note, by }) {
  const target = await resolve(ref);
  if (!target || !qty) return null;
  const before = target.stock;
  const after = Math.max(0, before + qty);
  const actual = after - before;
  let average = target.cost;
  let each = target.cost;
  if (actual > 0 && cost !== null) {
    each = cost;
    average = before > 0 ? Math.round((before * target.cost + actual * cost) / (before + actual)) : cost;
  } else if (actual < 0 && reverse && cost !== null) {
    each = cost;
    if (after > 0) average = Math.max(0, Math.round((before * target.cost + actual * cost) / after));
  }
  await saveStock(target, after, average);
  return write({ store: shop || target.store, day, type, target, qty: actual, cost: each, balance: after, ref_type, ref_id, ref_no, note, by });
}

// Records a change the stock has already had (a product's stock typed in its form), at the
// product's average cost
async function record({ store: shop, type, ref, qty, note, by }) {
  const target = await resolve(ref);
  if (!target || !qty) return null;
  return write({ store: shop || target.store, type, target, qty, cost: target.cost, balance: target.stock, note, by });
}

// The average cost of something, set by hand (stock that was there before costs were kept)
async function setCost(ref, cost) {
  const target = await resolve(ref);
  if (!target) return null;
  await saveStock(target, target.stock, cost);
  return resolve(ref);
}

// The movements of a shop, newest first: one page of them, searched and filtered by `type` and
// item ('item:4', 'product:12', 'product:12:3' for a size)
async function moves(shop, query = {}) {
  const list = readList(query);
  const where = { ...await matchWords(list.q, ['name', 'label', 'note', 'ref_no', 'by']) };
  if (query.type && TYPES[query.type]) where.type = query.type;
  if (query.item) {
    const [kind, id, variant] = String(query.item).split(':');
    where['item.kind'] = kind;
    where['item.id'] = Number(id);
    if (variant !== undefined) where['item.variant_id'] = Number(variant);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.from || '')) where.day = { ...where.day, $gte: query.from };
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.to || '')) where.day = { ...where.day, $lte: query.to };
  return pageOf(MOVES(), { scope: { store: shop }, where, sort: { day: -1, id: -1 }, list });
}

// Clears the Stock page's records once (asked for on 31 Dec 2026: "Stock Section remove all data
// those are sample on both shops"): the loose stock and packing materials, the packings, and every
// movement, all made trying the page out. The products' own stock and cost stay as they are. The
// setting stock_samples_cleared remembers it is done, so anything added later stays. Answers how
// many of each went, or null when it was done before. Run at start-up (bootstrap.js).
async function clearSamplesOnce() {
  const Setting = require('./settingModel');
  if (await Setting.get('stock_samples_cleared')) return null;
  const [items, packings, moves] = await Promise.all([ITEMS().deleteMany({}), PACKINGS().deleteMany({}), MOVES().deleteMany({})]);
  await Setting.set('stock_samples_cleared', '1');
  return { items: items.deletedCount, packings: packings.deletedCount, moves: moves.deletedCount };
}

// The movements made for a record (a bill, a packing, a sale, an order)
const movesFor = (refType, refId) => MOVES().find({ ref_type: refType, ref_id: refId }, PUBLIC).sort({ id: 1 }).toArray();

// What the shop's stock is worth now: { loose, materials, products, total }
async function worth(shop) {
  const items = await itemsOf(shop);
  const sum = (list) => list.reduce((total, i) => total + valueOf(i.stock, i.cost, i.unit), 0);
  const loose = sum(items.filter((i) => i.kind === 'loose'));
  const materials = sum(items.filter((i) => i.kind === 'material'));
  const products = (await productsOf(shop)).reduce((total, p) => total + p.value, 0);
  return { loose, materials, products, total: loose + materials + products };
}

// The value of the movements of a shop between two days, by type: { order: -12000, packed: … }
async function valueByType(shop, from, to) {
  const rows = await MOVES().aggregate([
    { $match: { store: shop, day: { $gte: from, $lte: to } } },
    { $group: { _id: '$type', value: { $sum: '$value' } } },
  ]).toArray();
  return Object.fromEntries(rows.map((r) => [r._id, r.value]));
}

// ---- Packing: loose stock made into packs ----
// { id, store, day, item_id, item_name, product_id, variant_id, name, label, packs, grams_each,
//   used (grams of the loose stock), materials: [{ item_id, name, qty }], loose_cost,
//   material_cost, cost_each, note, by, created_at }
// The loose stock and materials used go out at their average cost; the packs come in at what
// they took together, so tea lost in packing is part of what each pack cost.
async function pack({ store: shop, day, item, target, packs, grams_each, used, materials, note, by }) {
  const id = await nextId('packings');
  const ref = { ref_type: 'packing', ref_id: id, ref_no: `Packing ${id}`, day, by };
  const out = await move({ store: shop, type: 'packing', ref: { kind: 'item', id: item.id }, qty: -used, note: `${packs} × ${target.label || target.name}`, ...ref });
  let materialCost = 0;
  const usedMaterials = [];
  for (const m of materials) {
    const moved = await move({ store: shop, type: 'packing', ref: { kind: 'item', id: m.item.id }, qty: -m.qty, note: `${packs} × ${target.label || target.name}`, ...ref });
    materialCost += -moved.value;
    usedMaterials.push({ item_id: m.item.id, name: m.item.name, qty: -moved.qty, value: -moved.value });
  }
  const looseCost = -out.value;
  const costEach = Math.round((looseCost + materialCost) / packs);
  await move({ store: shop, type: 'packed', ref: target.ref, qty: packs, cost: costEach, note: `From ${(used / 1000).toFixed(3)} kg ${item.name}`, ...ref });
  await PACKINGS().insertOne({
    id, store: shop, day: day || today(), item_id: item.id, item_name: item.name, product_id: target.ref.id, variant_id: target.ref.variant_id,
    name: target.name, label: target.label, packs, grams_each, used: -out.qty, materials: usedMaterials,
    loose_cost: looseCost, material_cost: materialCost, cost_each: costEach, note: note || '', by: by || '', created_at: now(),
  });
  return PACKINGS().findOne({ id }, PUBLIC);
}

// Takes a packing back: the packs go out at what they cost, the loose stock and materials come
// back at what they were taken out at. Only while the packs are all still in stock.
async function unpack(packing, by) {
  const ref = { ref_type: 'packing', ref_id: packing.id, ref_no: `Packing ${packing.id}`, by, note: 'Packing undone' };
  await move({ store: packing.store, type: 'packing_undo', ref: { kind: 'product', id: packing.product_id, variant_id: packing.variant_id }, qty: -packing.packs, cost: packing.cost_each, reverse: true, ...ref });
  const eachGram = packing.used ? packing.loose_cost / packing.used : 0;
  await move({ store: packing.store, type: 'packing_undo', ref: { kind: 'item', id: packing.item_id }, qty: packing.used, cost: Math.round(eachGram * 1000), ...ref });
  for (const m of packing.materials || []) {
    await move({ store: packing.store, type: 'packing_undo', ref: { kind: 'item', id: m.item_id }, qty: m.qty, cost: m.qty ? Math.round(m.value / m.qty) : 0, ...ref });
  }
  await PACKINGS().deleteOne({ id: packing.id });
}

const findPacking = (id) => PACKINGS().findOne({ id: Number(id) }, PUBLIC);
const packingsOf = (shop, limit = 200) => PACKINGS().find({ store: shop }, PUBLIC).sort({ day: -1, id: -1 }).limit(limit).toArray();
// The last packing of a pack size: what to suggest the next time (loose stock, grams, materials)
const lastPacking = (shop, productId, variantId) => PACKINGS().find({ store: shop, product_id: Number(productId), variant_id: variantId === null || variantId === undefined || variantId === '' ? null : Number(variantId) }, PUBLIC)
  .sort({ id: -1 }).limit(1).next();

module.exports = {
  KG, TYPES, WRITE_OFFS, today, valueOf,
  clearSamplesOnce, findItem, itemsOf, itemNamed, createItem, updateItem, productsOf, productPage, resolve, move, record, setCost, moves, movesFor, worth, valueByType,
  pack, unpack, findPacking, packingsOf, lastPacking,
};
