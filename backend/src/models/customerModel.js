// Customer accounts. One account works in both shops.
const { col, nextId, now, dayBefore, PUBLIC } = require('../config/db');
const { containing } = require('../utils/helpers');
const { matchWords, numberOf, pageOf } = require('../utils/listQuery');

const C = () => col('customers');

const findById = (id) => C().findOne({ id }, PUBLIC);
const findByEmail = (email) => C().findOne({ email }, PUBLIC);

async function create({ name, email, passwordHash }) {
  const id = await nextId('customers');
  await C().insertOne({ id, name, email, password_hash: passwordHash, phone: '', created_at: now() });
  return findById(id);
}

// Addresses are kept separately, in the address book (addressModel)
async function updateProfile(id, { name, phone }) {
  await C().updateOne({ id }, { $set: { name, phone } });
  return findById(id);
}

async function setPassword(id, passwordHash) {
  await C().updateOne({ id }, { $set: { password_hash: passwordHash } });
}

// ---- Admin ----

// Each customer with `city` (of their default delivery address), how many orders they placed
// (in either shop) and what they have spent on paid orders that were not cancelled
async function withFigures(customers) {
  if (!customers.length) return [];
  const ids = customers.map((c) => c.id);
  const addresses = await col('addresses').find({ customer_id: { $in: ids } }, { projection: { _id: 0, customer_id: 1, city: 1, is_default_delivery: 1, id: 1 } })
    .sort({ is_default_delivery: -1, id: -1 }).toArray();
  const city = new Map();
  for (const a of addresses) if (!city.has(a.customer_id)) city.set(a.customer_id, a.city);
  const figures = await col('orders').aggregate([
    { $match: { customer_id: { $in: ids } } },
    { $group: {
      _id: '$customer_id',
      order_count: { $sum: 1 },
      total_spent: { $sum: { $cond: [{ $and: [{ $eq: ['$payment_status', 'paid'] }, { $ne: ['$status', 'cancelled'] }] }, '$total', 0] } },
    } },
  ]).toArray();
  const byCustomer = new Map(figures.map((f) => [f._id, f]));
  return customers.map(({ id, name, email, phone, created_at: createdAt }) => ({
    id, name, email, phone, created_at: createdAt, city: city.get(id) ?? null,
    order_count: byCustomer.get(id)?.order_count || 0, total_spent: byCustomer.get(id)?.total_spent || 0,
  }));
}

const count = () => C().countDocuments();
// Customers who registered in the last `days` days
const countNew = (days) => C().countDocuments({ created_at: { $gt: `${dayBefore(days)} 23:59:59` } });

const listForAdmin = async () => withFigures(await C().find({}, PUBLIC).sort({ id: -1 }).limit(1000).toArray());

// The admin's customer list, found by name, email, phone or the town of one of their
// addresses (`list`: see utils/listQuery.js), newest first, with their figures
async function search(list) {
  const where = await matchWords(list.q, ['name', 'email', 'phone'], async (word) => {
    const living = await col('addresses').distinct('customer_id', { $or: [{ city: containing(word) }, { state: containing(word) }, { pincode: containing(word) }] });
    return [...(living.length ? [{ id: { $in: living } }] : []), ...(numberOf(word) !== null ? [{ id: numberOf(word) }] : [])];
  });
  return pageOf(C(), { where, project: { password_hash: 0 }, list, shape: withFigures });
}
async function findForAdmin(id) {
  const customer = await findById(id);
  return customer ? (await withFigures([customer]))[0] : null;
}

// The fields that are safe to send to the browser
const toPublic = ({ id, name, email, phone }) => ({ id, name, email, phone });

module.exports = { findById, findByEmail, create, updateProfile, setPassword, count, countNew, listForAdmin, search, findForAdmin, toPublic };
