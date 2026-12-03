// Sellers: other businesses that list their own products in the store, ship their own
// items and are paid what they sold less the store's commission.
const { col, nextId, now, PUBLIC } = require('../config/db');

const { matchWords, numberOf, pageOf } = require('../utils/listQuery');

const S = () => col('sellers');

const findById = (id) => S().findOne({ id }, PUBLIC);
const findByEmail = (email) => S().findOne({ email }, PUBLIC);

// What a seller, or the admin, may see of a seller: everything but the password
const toPublic = ({ password_hash, ...seller }) => seller; // eslint-disable-line no-unused-vars

// An item counts as sold once its order is paid, unless the order or the item was cancelled
const SOLD_ORDER = { payment_status: 'paid', status: { $ne: 'cancelled' } };

// A seller's money, in minor units:
//   sales      what their items sold for
//   commission the store's share of that
//   earned     what is theirs from items already delivered
//   pending    what will be theirs once items on the way are delivered
//   paid       what the store has paid out to them so far
//   due        earned and not yet paid out
async function money(sellerId) {
  const amount = { $multiply: ['$items.price', '$items.quantity'] };
  const own = { $subtract: [amount, '$items.commission'] };
  const [row] = await col('orders').aggregate([
    { $match: { ...SOLD_ORDER, 'items.seller_id': sellerId } },
    { $unwind: '$items' },
    { $match: { 'items.seller_id': sellerId, 'items.status': { $ne: 'cancelled' } } },
    { $group: {
      _id: null,
      sales: { $sum: amount },
      commission: { $sum: '$items.commission' },
      earned: { $sum: { $cond: [{ $eq: ['$items.status', 'delivered'] }, own, 0] } },
      pending: { $sum: { $cond: [{ $ne: ['$items.status', 'delivered'] }, own, 0] } },
      items: { $sum: '$items.quantity' },
    } },
  ]).toArray();
  const [payouts] = await col('seller_payouts').aggregate([{ $match: { seller_id: sellerId } }, { $group: { _id: null, n: { $sum: '$amount' } } }]).toArray();
  const figures = { sales: row?.sales || 0, commission: row?.commission || 0, earned: row?.earned || 0, pending: row?.pending || 0, items: row?.items || 0 };
  const paid = payouts?.n || 0;
  return { ...figures, paid, due: figures.earned - paid };
}

async function counts(sellerId) {
  const [products, pendingProducts, toShip] = await Promise.all([
    col('products').countDocuments({ seller_id: sellerId }),
    col('products').countDocuments({ seller_id: sellerId, approval: 'pending' }),
    // Orders with something of theirs still to send
    col('orders').countDocuments({ ...SOLD_ORDER, items: { $elemMatch: { seller_id: sellerId, status: 'processing' } } }),
  ]);
  return { products, pendingProducts, toShip };
}

// Every seller with their figures: those waiting for approval first, then newest first
async function list() {
  const sellers = await S().find({}, PUBLIC).sort({ id: -1 }).toArray();
  sellers.sort((a, b) => (a.approval === 'pending' ? 0 : 1) - (b.approval === 'pending' ? 0 : 1));
  return withFigures(sellers);
}
const withFigures = (sellers) => Promise.all(sellers.map(async (seller) => ({ ...toPublic(seller), ...(await counts(seller.id)), money: await money(seller.id) })));

// The admin's seller list, found by business or contact name, email, phone or GSTIN (`list`:
// see utils/listQuery.js). Those waiting for approval come first, then the newest.
async function search(list) {
  const where = await matchWords(list.q, ['name', 'contact_name', 'email', 'phone', 'gstin', 'address'], (word) => (numberOf(word) !== null ? [{ id: numberOf(word) }] : []));
  return pageOf(S(), { where, rank: { $cond: [{ $eq: ['$approval', 'pending'] }, 0, 1] }, project: { password_hash: 0 }, list, shape: withFigures });
}

async function create(v, passwordHash) {
  const id = await nextId('sellers');
  await S().insertOne({
    id, name: v.name, contact_name: v.contact_name || '', email: v.email, phone: v.phone || '', address: v.address || '', gstin: v.gstin || '',
    commission_rate: v.commission_rate ?? null, password_hash: passwordHash, active: 1, approval: v.approval || 'approved', created_at: now(),
  });
  return findById(id);
}

async function update(id, v) {
  await S().updateOne({ id }, { $set: {
    name: v.name, contact_name: v.contact_name, email: v.email, phone: v.phone, address: v.address, gstin: v.gstin, commission_rate: v.commission_rate, active: v.active,
  } });
  return findById(id);
}

// The store's answer to a seller who signed up: approved or rejected
const setApproval = (id, approval) => S().updateOne({ id }, { $set: { approval } });
const countPending = () => S().countDocuments({ approval: 'pending' });

const setPassword = (id, passwordHash) => S().updateOne({ id }, { $set: { password_hash: passwordHash } });

const payouts = (sellerId) => col('seller_payouts').find({ seller_id: sellerId }, PUBLIC).sort({ id: -1 }).toArray();
async function addPayout(sellerId, amount, note) {
  await col('seller_payouts').insertOne({ id: await nextId('seller_payouts'), seller_id: sellerId, amount, note, created_at: now() });
}

module.exports = { findById, findByEmail, toPublic, money, counts, list, search, create, update, setPassword, setApproval, countPending, payouts, addPayout };
