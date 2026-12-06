// Stock (admin panel › Stock): the shop's loose stock and packing materials, its own products'
// stock and cost, packing loose stock into packs, stock taken out without being sold, counts
// corrected, and the record of every movement. Each shop has its own (req.store).
const Stock = require('../../models/stockModel');
const { toMinor, text } = require('../../utils/helpers');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// ---- Reading what the panel sends (also used by accountsController) ----

// "item:4", "product:12" or "product:12:3" (a pack size) as { kind, id, variant_id }
function readRef(value) {
  const [kind, id, variant] = String(value ?? '').split(':');
  if (!['item', 'product'].includes(kind) || !/^\d+$/.test(id || '')) return null;
  if (variant !== undefined && !/^\d+$/.test(variant)) return null;
  return { kind, id: Number(id), variant_id: variant === undefined ? null : Number(variant) };
}

// The shop's own stock that `value` points at (stockModel.resolve), or null
async function ownStock(value, store) {
  const ref = readRef(value);
  const target = ref && await Stock.resolve(ref);
  return target && target.store === store ? target : null;
}

// A quantity as kept: grams for something kept by weight (typed in kg, up to 3 decimals),
// whole pieces otherwise. Null unless it is above nothing.
function readQty(value, unit) {
  const typed = String(value ?? '').replace(/,/g, '').trim();
  if (unit === Stock.KG) return /^\d+(\.\d{1,3})?$/.test(typed) && Number(typed) > 0 ? Math.round(Number(typed) * 1000) : null;
  return /^\d+$/.test(typed) && Number(typed) > 0 ? Number(typed) : null;
}

// How a quantity reads: "2.5 kg", "40 packs", "120 pieces"
function qtyText(qty, unit, word = 'pieces') {
  if (unit === Stock.KG) return `${Number((qty / 1000).toFixed(3))} kg`;
  return `${qty} ${word}`;
}

// The day typed, or today (India time) when none is
const readDay = (value) => (DAY.test(String(value || '')) && !Number.isNaN(Date.parse(value)) ? String(value) : Stock.today());

const who = (req) => req.admin.name || req.admin.email;

// ---- The stock page ----
exports.show = async (req, res) => {
  const [items, products, worth, packings] = await Promise.all([
    Stock.itemsOf(req.store), Stock.productsOf(req.store), Stock.worth(req.store), Stock.packingsOf(req.store, 20),
  ]);
  res.json({ items: items.map((i) => ({ ...i, value: Stock.valueOf(i.stock, i.cost, i.unit) })), products, worth, packings, types: Stock.TYPES });
};

// ---- Loose stock and packing materials ----
async function readItem(body, store, exceptId) {
  const errors = {};
  const kind = body.kind === 'material' ? 'material' : 'loose';
  // Loose goods are weighed; materials are counted unless they say they are weighed
  const unit = body.unit === 'pcs' || (kind === 'material' && body.unit !== Stock.KG) ? 'pcs' : Stock.KG;
  const values = { name: text(body.name, 80), kind, unit };
  if (!values.name) errors.name = 'Enter its name, e.g. Darmona Premium Tea (loose)';
  else if (await Stock.itemNamed(store, values.name, exceptId)) errors.name = 'There is already one with this name';
  const low = String(body.low_at ?? '').trim();
  values.low_at = low === '' ? null : readQty(low, unit);
  if (low !== '' && values.low_at === null) errors.low_at = unit === Stock.KG ? 'Enter kg, e.g. 5 or 2.5' : 'Enter a whole number';
  return { values, errors };
}

exports.createItem = async (req, res) => {
  const body = req.body || {};
  const { values, errors } = await readItem(body, req.store);
  const stockTyped = String(body.stock ?? '').trim();
  const stock = stockTyped === '' || stockTyped === '0' ? 0 : readQty(stockTyped, values.unit);
  if (stock === null) errors.stock = values.unit === Stock.KG ? 'Enter the kg in stock now, e.g. 12.5, or leave it empty' : 'Enter a whole number, or leave it empty';
  const cost = String(body.cost ?? '').trim() === '' ? 0 : toMinor(body.cost);
  if (cost === null) errors.cost = 'Enter what it cost, e.g. 400';
  if (stock > 0 && !cost) errors.cost = values.unit === Stock.KG ? 'Enter what a kg cost, so the stock has a value' : 'Enter what each cost, so the stock has a value';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.status(201).json(await Stock.createItem({ store: req.store, ...values, stock, cost }, who(req)));
};

exports.updateItem = async (req, res) => {
  const item = await Stock.findItem(req.params.id);
  if (!item || item.store !== req.store) return res.status(404).json({ error: 'Not found' });
  const body = req.body || {};
  const { values, errors } = await readItem({ ...body, kind: item.kind, unit: item.unit }, req.store, item.id);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  await Stock.updateItem(item.id, { name: values.name, low_at: values.low_at, active: body.active === false || body.active === '0' ? 0 : 1 });
  res.json(await Stock.findItem(item.id));
};

// ---- Taken out without being sold: a sample, own use, damaged or expired ----
const OUT = { sample: 'a sample', own_use: 'own use', damaged: 'damaged or expired' };

exports.takeOut = async (req, res) => {
  const body = req.body || {};
  const target = await ownStock(body.ref, req.store);
  if (!target) return res.status(404).json({ error: 'Choose what is taken out' });
  const errors = {};
  const reason = OUT[body.reason] ? body.reason : null;
  if (!reason) errors.reason = 'Choose why it is taken out';
  const qty = readQty(body.qty, target.unit);
  if (qty === null) errors.qty = target.unit === Stock.KG ? 'Enter the kg, e.g. 0.5' : 'Enter how many';
  else if (qty > target.stock) errors.qty = `Only ${qtyText(target.stock, target.unit, target.kind === 'product' ? 'packs' : 'pieces')} in stock`;
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  const moved = await Stock.move({ store: req.store, type: reason, ref: target.ref, qty: -qty, day: readDay(body.day), note: text(body.note, 200), by: who(req) });
  res.status(201).json(moved);
};

// ---- A count: what is really there, the difference recorded ----
exports.count = async (req, res) => {
  const body = req.body || {};
  const target = await ownStock(body.ref, req.store);
  if (!target) return res.status(404).json({ error: 'Choose what was counted' });
  const typed = String(body.counted ?? '').trim();
  const counted = typed === '0' ? 0 : readQty(typed, target.unit);
  if (counted === null) return res.status(422).json({ error: 'Please check the form', errors: { counted: target.unit === Stock.KG ? 'Enter the kg there are, e.g. 7.25' : 'Enter how many there are' } });
  if (counted === target.stock) return res.json({ unchanged: true });
  const moved = await Stock.move({ store: req.store, type: 'count', ref: target.ref, qty: counted - target.stock, day: readDay(body.day), note: text(body.note, 200), by: who(req) });
  res.status(201).json(moved);
};

// ---- The average cost, set by hand (stock from before costs were kept) ----
exports.setCost = async (req, res) => {
  const body = req.body || {};
  const target = await ownStock(body.ref, req.store);
  if (!target) return res.status(404).json({ error: 'Not found' });
  const cost = toMinor(body.cost);
  if (cost === null || cost === 0) return res.status(422).json({ error: 'Please check the form', errors: { cost: 'Enter what each cost, e.g. 95.50' } });
  res.json(await Stock.setCost(target.ref, cost));
};

// ---- The record of movements ----
exports.moves = async (req, res) => res.json(await Stock.moves(req.store, req.query));
// The shop's own products in stock, searched and a page at a time (?q, ?page, ?limit)
exports.products = async (req, res) => res.json(await Stock.productPage(req.store, req.query));

// ---- Packing ----
// What to suggest for packing a pack size: the last packing of it, and the grams in its label
exports.lastPacking = async (req, res) => {
  const target = await ownStock(req.query.ref, req.store);
  if (!target || target.kind !== 'product') return res.status(404).json({ error: 'Not found' });
  const last = await Stock.lastPacking(req.store, target.ref.id, target.ref.variant_id);
  const fromLabel = String(target.label || '').match(/(\d+(?:\.\d+)?)\s*(kg|g)\b/i);
  const grams = fromLabel ? Math.round(Number(fromLabel[1]) * (fromLabel[2].toLowerCase() === 'kg' ? 1000 : 1)) : null;
  res.json({ last, grams_each: last ? last.grams_each : grams });
};

exports.pack = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const item = await Stock.findItem(Number(body.item_id));
  if (!item || item.store !== req.store || item.kind !== 'loose') errors.item_id = 'Choose the loose stock it is packed from';
  const target = await ownStock(body.ref, req.store);
  if (!target || target.kind !== 'product') errors.ref = 'Choose the product and pack size';
  const packs = readQty(body.packs, 'pcs');
  if (packs === null) errors.packs = 'Enter how many packs were made';
  const gramsEach = /^\d+(\.\d+)?$/.test(String(body.grams_each ?? '').trim()) ? Math.round(Number(body.grams_each)) : null;
  if (!gramsEach) errors.grams_each = 'Enter the grams in each pack, e.g. 250';
  // What was really used, typed in kg (spilt or tasted, more than the packs hold); else what they hold
  const usedTyped = String(body.used ?? '').trim();
  const used = usedTyped ? readQty(usedTyped, Stock.KG) : (packs && gramsEach ? packs * gramsEach : null);
  if (usedTyped && used === null) errors.used = 'Enter the kg used, e.g. 10.2';
  else if (used && packs && gramsEach && used < packs * gramsEach) errors.used = `The packs hold ${qtyText(packs * gramsEach, Stock.KG)}: more than that was used`;
  else if (item && used && used > item.stock) errors[usedTyped ? 'used' : 'packs'] = `Only ${qtyText(item.stock, Stock.KG)} of ${item.name} in stock`;
  // Packing materials used: pouches, labels…
  const materials = [];
  for (const [i, row] of (Array.isArray(body.materials) ? body.materials : []).entries()) {
    if (!row || (!row.item_id && !String(row.qty ?? '').trim())) continue;
    const material = await Stock.findItem(Number(row.item_id));
    if (!material || material.store !== req.store || material.kind !== 'material') { errors[`materials.${i}`] = 'Choose the material'; continue; }
    const qty = readQty(row.qty, material.unit);
    if (qty === null) errors[`materials.${i}`] = `Enter how many ${material.name} were used`;
    else if (qty > material.stock) errors[`materials.${i}`] = `Only ${qtyText(material.stock, material.unit)} of ${material.name} in stock`;
    else materials.push({ item: material, qty });
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  const packing = await Stock.pack({ store: req.store, day: readDay(body.day), item, target, packs, grams_each: gramsEach, used, materials, note: text(body.note, 200), by: who(req) });
  res.status(201).json(packing);
};

// Undoing a packing: only while all its packs are still in stock
exports.unpack = async (req, res) => {
  const packing = await Stock.findPacking(req.params.id);
  if (!packing || packing.store !== req.store) return res.status(404).json({ error: 'Not found' });
  const target = await Stock.resolve({ kind: 'product', id: packing.product_id, variant_id: packing.variant_id });
  if (!target || target.stock < packing.packs) return res.status(409).json({ error: `Some of these packs have been sold or taken out (${target ? target.stock : 0} left of ${packing.packs}), so the packing cannot be undone. Correct the count instead.` });
  await Stock.unpack(packing, who(req));
  res.json({ ok: true });
};

Object.assign(exports, { readRef, ownStock, readQty, qtyText, readDay, who });
