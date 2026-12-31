// Sellers: other businesses that list their own products in the store, ship their own
// items and are paid what they sold less the store's commission. Only the store opens seller
// accounts (admin panel); there is no signing up.
//
// One account is the "house" seller (`house`: 1, made in bootstrap.js): the store's own login to the
// seller panel, where the shop's own products (those of no seller, `seller_id` null) are added and
// edited like any seller's, their orders processed and the shop's pickup points set. Booking couriers
// and the money stay in the admin panel. That main house login works on both shops; each shop can
// also have house logins of its own (`house`: 1 with `stores`: ['agro'] or ['hills'], added by
// the main admin under Logins), which see only that shop's own products and orders.
const crypto = require('crypto');
const { col, nextId, now, timeIn, PUBLIC } = require('../config/db');
const { SHOPS } = require('../config/sites');

const { matchWords, numberOf, pageOf, inPeriod } = require('../utils/listQuery');

const S = () => col('sellers');
// Never sent anywhere: the password, and the link to set a new one
const SECRET = { password_hash: 0, reset_token: 0, reset_token_at: 0 };

const findById = (id) => S().findOne({ id }, PUBLIC);
const findByEmail = (email) => S().findOne({ email }, PUBLIC);
// The main house login (both shops)
const findHouse = () => S().findOne({ house: 1, stores: { $exists: false } }, PUBLIC);
// Every house login: the main one first, then the shops' own
const houses = async () => (await S().find({ house: 1 }, { projection: { _id: 0, ...SECRET } }).sort({ id: 1 }).toArray())
  .map((seller) => ({ ...seller, main: !isShopHouse(seller), stores: storesOf(seller) }))
  .sort((a, b) => (b.main - a.main) || a.stores.join().localeCompare(b.stores.join()) || a.email.localeCompare(b.email));
// A shop's own house login (not the main one) can be removed; its products are the shop's and stay
const removeShopHouse = async (id) => (await S().deleteOne({ id, house: 1, 'stores.0': { $exists: true } })).deletedCount === 1;

// The `seller_id` of the products this seller manages: their own id, or null (the shop's own) for the house account
const ownerOf = (seller) => (seller.house ? null : seller.id);

// The shops a seller sells in (asked for on 3 Dec 2026: a seller adds products, and works with
// them, only in the shops the store assigns them). Set by the admin under Sellers; the main house
// login works on both, a shop's own house login on its shop. A seller from before the choice
// existed has both until it is set (bootstrap.js narrows them to the shops of their products).
// An app that runs one shop (SHOP, config/sites.js) has only that shop's sellers, each in it alone.
const STORES = ['hills', 'agro'].filter((store) => SHOPS.includes(store));
const isShopHouse = (seller) => !!seller.house && Array.isArray(seller.stores) && seller.stores.some((store) => STORES.includes(store));
const storesOf = (seller) => {
  if (seller.house) return isShopHouse(seller) ? STORES.filter((store) => seller.stores.includes(store)) : [...STORES];
  const chosen = Array.isArray(seller.stores) ? STORES.filter((store) => seller.stores.includes(store)) : [];
  return chosen.length ? chosen : [...STORES];
};
// The shops from a form: an array or "hills,agro". Empty when none is chosen.
const readStores = (value) => {
  const given = Array.isArray(value) ? value : String(value ?? '').split(',');
  return STORES.filter((store) => given.map((x) => String(x).trim()).includes(store));
};

// Each seller from before shops were assigned gets the shops their products are in (both when
// they have none). Answers how many were given theirs. Runs at every start; changes nothing once all have them.
async function giveStores() {
  let given = 0;
  for (const seller of await S().find({ house: { $ne: 1 }, stores: { $exists: false } }, { projection: { id: 1 } }).toArray()) {
    const inUse = await col('products').distinct('store', { seller_id: seller.id });
    const stores = STORES.filter((store) => inUse.includes(store));
    await S().updateOne({ id: seller.id }, { $set: { stores: stores.length ? stores : [...STORES] } });
    given += 1;
  }
  return given;
}

// What a seller, or the admin, may see of a seller: everything but the password (and a link to set a new one)
const toPublic = ({ password_hash, reset_token, reset_token_at, ...seller }) => seller; // eslint-disable-line no-unused-vars

// An item counts as sold once its order is paid, unless the order or the item was cancelled
const SOLD_ORDER = { payment_status: 'paid', status: { $ne: 'cancelled' } };

// A seller's money, in minor units:
//   sales      what their items sold for
//   commission the store's share of that
//   commission_gst  the GST the store adds on its commission, which comes off too (orders from
//              before 31 Dec 2026 have none)
//   earned     what is theirs from items already delivered
//   pending    what will be theirs once items on the way are delivered
//   paid       what the store has paid out to them so far
//   due        earned and not yet paid out
async function money(sellerId) {
  const amount = { $multiply: ['$items.price', '$items.quantity'] };
  const own = { $subtract: [amount, { $add: ['$items.commission', { $ifNull: ['$items.commission_gst', 0] }] }] };
  const [row] = await col('orders').aggregate([
    { $match: { ...SOLD_ORDER, 'items.seller_id': sellerId } },
    { $unwind: '$items' },
    { $match: { 'items.seller_id': sellerId, 'items.status': { $ne: 'cancelled' } } },
    { $group: {
      _id: null,
      sales: { $sum: amount },
      commission: { $sum: '$items.commission' },
      commission_gst: { $sum: { $ifNull: ['$items.commission_gst', 0] } },
      earned: { $sum: { $cond: [{ $eq: ['$items.status', 'delivered'] }, own, 0] } },
      pending: { $sum: { $cond: [{ $ne: ['$items.status', 'delivered'] }, own, 0] } },
      items: { $sum: '$items.quantity' },
    } },
  ]).toArray();
  const [payouts] = await col('seller_payouts').aggregate([{ $match: { seller_id: sellerId } }, { $group: { _id: null, n: { $sum: '$amount' } } }]).toArray();
  const figures = { sales: row?.sales || 0, commission: row?.commission || 0, commission_gst: row?.commission_gst || 0, earned: row?.earned || 0, pending: row?.pending || 0, items: row?.items || 0 };
  const paid = payouts?.n || 0;
  return { ...figures, paid, due: figures.earned - paid };
}

// ---- What each seller sold, split up (asked for on 31 Dec 2026: "Each Seller Need split up for how
// much commision need to pay for website and how much gst and all in based on date filter") ----

// The items of orders paid on the days asked for (`period`: listQuery.periodOf; null for all time),
// those cancelled left out, one seller's (`sellerId`) or every seller's (undefined), oldest first:
// { order_id, order_no, store, paid_at, seller_id, name, unit, quantity, status,
//   sales      what the items sold for (as the seller's money counts it)
//   gst        the GST in that (or added on it, where prices are without GST): the seller's own
//   commission the store's share
//   commission_gst  the GST the store adds on its commission
//   net        what is the seller's: sales less the commission and its GST }
async function soldItems(sellerId, period) {
  const theirs = sellerId === undefined ? { $nin: [null] } : sellerId;
  const items = await col('orders').aggregate([
    { $match: { ...SOLD_ORDER, ...inPeriod(period, 'paid_at', true), items: { $elemMatch: { seller_id: theirs } } } },
    { $unwind: '$items' },
    { $match: { 'items.seller_id': theirs, 'items.status': { $ne: 'cancelled' } } },
    { $project: {
      _id: 0, order_id: '$id', order_no: 1, store: { $ifNull: ['$store', 'agro'] }, paid_at: 1, seller_id: '$items.seller_id', name: '$items.name', unit: '$items.unit', quantity: '$items.quantity', status: '$items.status',
      sales: { $multiply: ['$items.price', '$items.quantity'] }, gst: { $ifNull: ['$items.tax', 0] }, commission: { $ifNull: ['$items.commission', 0] }, commission_gst: { $ifNull: ['$items.commission_gst', 0] },
    } },
    { $sort: { paid_at: 1, order_id: 1 } },
  ]).toArray();
  return items.map((item) => ({ ...item, net: item.sales - item.commission - item.commission_gst }));
}

const SPLIT_FIELDS = ['sales', 'gst', 'commission', 'commission_gst', 'net'];
const NO_SPLIT = { orders: 0, items: 0, sales: 0, gst: 0, commission: 0, commission_gst: 0, net: 0, delivered: 0, pending: 0 };
// Items added up: how many orders and items, the money of SPLIT_FIELDS, and of the net what is
// the seller's already (`delivered`) and what will be once the rest is delivered (`pending`)
function addUp(items) {
  const orders = new Set();
  const total = { ...NO_SPLIT };
  for (const item of items) {
    orders.add(item.order_id);
    total.items += item.quantity;
    for (const field of SPLIT_FIELDS) total[field] += item[field];
    total[item.status === 'delivered' ? 'delivered' : 'pending'] += item.net;
  }
  return { ...total, orders: orders.size };
}

// Every seller's split for the days asked for: a Map of seller id to addUp()
async function splitBySeller(period) {
  const bySeller = new Map();
  for (const item of await soldItems(undefined, period)) {
    if (!bySeller.has(item.seller_id)) bySeller.set(item.seller_id, []);
    bySeller.get(item.seller_id).push(item);
  }
  return new Map([...bySeller].map(([id, items]) => [id, addUp(items)]));
}

// One seller's split for the days asked for, with each item: { ...addUp(), items: count, lines }
async function statement(sellerId, period) {
  const lines = await soldItems(sellerId, period);
  return { ...addUp(lines), lines };
}

// The orders a house login sees: those of its shops (Agro's include orders from before orders said
// their shop). Nothing narrowed for the main house login or a seller, who sends their items
// whichever shop the order came from.
function ordersIn(seller) {
  if (!isShopHouse(seller)) return {};
  const stores = storesOf(seller);
  return { store: { $in: stores.includes('agro') ? [...stores, null] : stores } };
}

// How many products the seller manages, how many wait for the store's approval, and how many
// orders have something of theirs still to send (none for the house: the admin sends the shop's)
async function counts(seller) {
  const owner = ownerOf(seller);
  const [products, pendingProducts, toShip] = await Promise.all([
    col('products').countDocuments({ seller_id: owner, store: { $in: storesOf(seller) } }),
    col('products').countDocuments({ seller_id: owner, store: { $in: storesOf(seller) }, approval: 'pending' }),
    col('orders').countDocuments({ ...SOLD_ORDER, ...ordersIn(seller), items: { $elemMatch: { seller_id: owner, status: { $in: ['processing', 'ready'] } } } }),
  ]);
  return { products, pendingProducts, toShip };
}

// Those waiting for approval first, then the house account, then the rest
const RANK = { $cond: [{ $eq: ['$approval', 'pending'] }, 0, { $cond: [{ $eq: ['$house', 1] }, 1, 2] }] };
const rankOf = (seller) => (seller.approval === 'pending' ? 0 : seller.house ? 1 : 2);

// Every seller with their figures (see RANK), newest first
async function list() {
  const sellers = await S().find({}, PUBLIC).sort({ id: -1 }).toArray();
  sellers.sort((a, b) => rankOf(a) - rankOf(b));
  return withFigures(sellers);
}
const withFigures = (sellers) => Promise.all(sellers.map(async (seller) => ({ ...toPublic(seller), stores: storesOf(seller), ...(await counts(seller)), money: await money(seller.id) })));

// The admin's seller list, found by business or contact name, email, phone or GSTIN (`list`:
// see utils/listQuery.js), in the order of RANK, newest first.
async function search(list) {
  const where = await matchWords(list.q, ['name', 'contact_name', 'email', 'phone', 'gstin', 'address'], (word) => (numberOf(word) !== null ? [{ id: numberOf(word) }] : []));
  return pageOf(S(), { where, rank: RANK, project: SECRET, list, shape: withFigures });
}

async function create(v, passwordHash) {
  const id = await nextId('sellers');
  await S().insertOne({
    id, name: v.name, contact_name: v.contact_name || '', email: v.email, phone: v.phone || '', address: v.address || '', gstin: v.gstin || '', fssai: v.fssai || '',
    pickup_pincode: v.pickup_pincode || '', pickup_city: v.pickup_city || '', pickup_state: v.pickup_state || '',
    commission_rate: v.commission_rate ?? null, password_hash: passwordHash, active: 1, approval: v.approval || 'approved', created_at: now(),
    ...(v.house ? { house: 1, ...(v.stores && v.stores.length ? { stores: v.stores } : {}) } : { stores: v.stores && v.stores.length ? v.stores : [...STORES] }),
  });
  return findById(id);
}

async function update(id, v) {
  await S().updateOne({ id }, { $set: {
    name: v.name, contact_name: v.contact_name, email: v.email, phone: v.phone, address: v.address, gstin: v.gstin, fssai: v.fssai, commission_rate: v.commission_rate, active: v.active,
    pickup_pincode: v.pickup_pincode, pickup_city: v.pickup_city, pickup_state: v.pickup_state,
    ...(v.stores && v.stores.length ? { stores: v.stores } : {}),
  } });
  return findById(id);
}

// Where the seller's parcels are picked up from, for working out delivery from their location.
// Reads { pickup_pincode, pickup_city, pickup_state } from a form; `required` when signing up.
function readPickup(body, required) {
  const values = {
    pickup_pincode: String(body.pickup_pincode ?? '').replace(/\s+/g, '').slice(0, 10),
    pickup_city: String(body.pickup_city ?? '').trim().slice(0, 80),
    pickup_state: String(body.pickup_state ?? '').trim().slice(0, 80),
  };
  const errors = {};
  const given = values.pickup_pincode || values.pickup_city || values.pickup_state;
  if (required || given) {
    if (!/^\d{6}$/.test(values.pickup_pincode)) errors.pickup_pincode = 'Enter the 6-digit PIN code parcels are picked up from';
    if (values.pickup_city.length < 2) errors.pickup_city = 'Enter the town or city';
    if (values.pickup_state.length < 2) errors.pickup_state = 'Enter the state';
  }
  return { values, errors };
}

const setPickup = (id, v) => S().updateOne({ id }, { $set: { pickup_pincode: v.pickup_pincode, pickup_city: v.pickup_city, pickup_state: v.pickup_state } });

// The store's answer to a seller who signed up (when signing up was open): approved or rejected
const setApproval = (id, approval) => S().updateOne({ id }, { $set: { approval } });
const countPending = () => S().countDocuments({ approval: 'pending' });

// A new password, however it is set, stops a link to set one from working
const setPassword = (id, passwordHash) => S().updateOne({ id }, { $set: { password_hash: passwordHash }, $unset: { reset_token: '', reset_token_at: '' } });

// What a seller changes of their own account (sellerController.updateProfile): not their email,
// which they sign in with, nor what the store decides (their shops, commission, being switched on)
const updateProfile = (id, v) => S().updateOne({ id }, { $set: { name: v.name, contact_name: v.contact_name, phone: v.phone, address: v.address, gstin: v.gstin, fssai: v.fssai } });

// ---- A forgotten password ----
// A link with a random token is emailed to the seller; only the token's hash is kept. It works once,
// for RESET_MINUTES after it was sent, and a new link (or a new password) stops the one before.
const RESET_MINUTES = 30;
const hashOf = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');
const TOKEN = /^[0-9a-f]{48}$/;
const resetWhere = (token) => ({ reset_token: hashOf(token), reset_token_at: { $gt: timeIn(-RESET_MINUTES) } });

async function newResetToken(id) {
  const token = crypto.randomBytes(24).toString('hex');
  await S().updateOne({ id }, { $set: { reset_token: hashOf(token), reset_token_at: now() } });
  return token;
}

// The seller a link that still works was sent to, or null
const findByResetToken = (token) => (TOKEN.test(String(token || '')) ? S().findOne(resetWhere(token), PUBLIC) : null);

// Sets the new password of the seller the link was sent to, and the link stops working. Answers the
// seller, or null for a link that is unknown, already used or too old.
async function resetPassword(token, passwordHash) {
  if (!TOKEN.test(String(token || ''))) return null;
  return (await S().findOneAndUpdate(resetWhere(token), { $set: { password_hash: passwordHash }, $unset: { reset_token: '', reset_token_at: '' } },
    { returnDocument: 'after', projection: { _id: 0 } })) || null;
}

const payouts = (sellerId) => col('seller_payouts').find({ seller_id: sellerId }, PUBLIC).sort({ id: -1 }).toArray();
async function addPayout(sellerId, amount, note) {
  await col('seller_payouts').insertOne({ id: await nextId('seller_payouts'), seller_id: sellerId, amount, note, created_at: now() });
}

module.exports = {
  splitBySeller, statement, NO_SPLIT, STORES, storesOf, isShopHouse, ordersIn, houses, removeShopHouse, readStores, giveStores, findById, findByEmail, findHouse, ownerOf, toPublic, money, counts, list, search, create, update, readPickup, setPickup, setPassword, updateProfile, RESET_MINUTES, newResetToken, findByResetToken, resetPassword, setApproval, countPending, payouts, addPayout };
