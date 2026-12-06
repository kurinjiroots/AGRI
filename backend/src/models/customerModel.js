// Customer accounts. Each shop has its own (`store`: agro or hills), with its own address book,
// orders, reviews and support requests: someone who shops in both has an account in each, which
// may use the same email. (Until 3 Dec 2026 one account worked in both.)
const { col, nextId, now, dayBefore, PUBLIC } = require('../config/db');
const { containing } = require('../utils/helpers');
const { allOf, matchWords, numberOf, pageOf } = require('../utils/listQuery');

const C = () => col('customers');

const findById = (id) => C().findOne({ id }, PUBLIC);
const findByEmail = (email, store) => C().findOne({ email, store }, PUBLIC);

// `offers`: they agreed to hear about offers and sales, by email and WhatsApp (admin › Offers)
async function create({ name, email, passwordHash, store, phone = '', offers = false }) {
  const id = await nextId('customers');
  await C().insertOne({
    id, store, name, email, password_hash: passwordHash, phone, created_at: now(),
    marketing_opt_in: !!offers, marketing_opt_in_at: offers ? now() : null,
  });
  return findById(id);
}

// Addresses are kept separately, in the address book (addressModel). `offers` is left as it is
// unless given (true or false).
async function updateProfile(id, { name, phone, offers }) {
  await C().updateOne({ id }, { $set: { name, phone } });
  if (typeof offers === 'boolean') await setOffers(id, offers);
  return findById(id);
}

// Whether they get offers and sales news (from their account, or the unsubscribe link)
async function setOffers(id, on) {
  await C().updateOne({ id, marketing_opt_in: { $ne: !!on } }, { $set: { marketing_opt_in: !!on, marketing_opt_in_at: now() } });
}

async function setPassword(id, passwordHash) {
  await C().updateOne({ id }, { $set: { password_hash: passwordHash } });
}

// ---- Admin ----

// Each customer with `city` (of their default delivery address), how many orders they placed
// (in their shop) and what they have spent on paid orders that were not cancelled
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
  return customers.map(({ id, store, name, email, phone, created_at: createdAt, marketing_opt_in: offers }) => ({
    id, store, name, email, phone, created_at: createdAt, offers: !!offers, city: city.get(id) ?? null,
    order_count: byCustomer.get(id)?.order_count || 0, total_spent: byCustomer.get(id)?.total_spent || 0,
  }));
}

// One shop's customers
const count = (store) => C().countDocuments({ store });
// One shop's customers who registered in the last `days` days
const countNew = (days, store) => C().countDocuments({ store, created_at: { $gt: `${dayBefore(days)} 23:59:59` } });

const listForAdmin = async (store) => withFigures(await C().find({ store }, PUBLIC).sort({ id: -1 }).limit(1000).toArray());

// One shop's customer list for the admin, found by name, email, phone or the town of one of their
// addresses (`list`: see utils/listQuery.js), newest first, with their figures
async function search(list, store) {
  const where = await matchWords(list.q, ['name', 'email', 'phone'], async (word) => {
    const living = await col('addresses').distinct('customer_id', { $or: [{ city: containing(word) }, { state: containing(word) }, { pincode: containing(word) }] });
    return [...(living.length ? [{ id: { $in: living } }] : []), ...(numberOf(word) !== null ? [{ id: numberOf(word) }] : [])];
  });
  return pageOf(C(), { where: allOf({ store }, where), project: { password_hash: 0 }, list, shape: withFigures });
}
async function findForAdmin(id) {
  const customer = await findById(id);
  return customer ? (await withFigures([customer]))[0] : null;
}

// The fields that are safe to send to the browser
const toPublic = ({ id, store, name, email, phone, marketing_opt_in: offers }) => ({ id, store, name, email, phone, offers: !!offers });

// Accounts from before each shop had its own customers belong to the shop they ordered in last,
// else to Agro, the first shop. Runs at every start; finds nothing once all have a shop.
async function giveEachAShop() {
  const without = await C().find({ store: { $exists: false } }, { projection: { id: 1 } }).toArray();
  for (const { id } of without) {
    const [last] = await col('orders').find({ customer_id: id }, { projection: { store: 1 } }).sort({ id: -1 }).limit(1).toArray();
    await C().updateOne({ id }, { $set: { store: (last && last.store) || 'agro' } });
  }
  return without.length;
}

// A few customers by id, as the admin picks them (e.g. for a discount code): { id, store, name, email, phone, offers }
const briefs = async (ids) => (ids.length ? (await C().find({ id: { $in: ids } }, PUBLIC).sort({ name: 1 }).toArray()).map(toPublic) : []);

module.exports = { briefs, findById, findByEmail, create, updateProfile, setOffers, setPassword, count, countNew, listForAdmin, search, findForAdmin, toPublic, giveEachAShop };
