// Bulk enquiries: a shopper asks the shop for a price on a larger quantity of a product (for a
// shop, a hotel, an event) from the product's page. Anyone can send one, signed in or not. Each
// belongs to the shop it was sent in (`store`) and keeps the product as it was asked about
// (name, pack size, seller), so it reads the same if the product changes later.
const { col, nextId, now } = require('../config/db');
const { matchWords, numberOf, pageOf } = require('../utils/listQuery');

// new: nobody has got back to them yet. contacted: the shop has. closed: finished, sold or not.
const STATUSES = ['new', 'contacted', 'closed'];

const E = () => col('enquiries');
// What the admin's search box looks in
const SEARCHED = ['name', 'business', 'phone', 'email', 'city', 'product_name', 'size', 'quantity', 'message', 'note'];

const shown = ({ _id, ...enquiry }) => enquiry; // eslint-disable-line no-unused-vars

async function create(values) {
  const at = now();
  const enquiry = { id: await nextId('enquiries'), ...values, status: 'new', note: '', created_at: at, updated_at: at };
  await E().insertOne(enquiry);
  return shown(enquiry);
}

// One page of a shop's enquiries (`list`: see utils/listQuery.js), new ones first, then newest
// first. Found by who sent it, the product, the quantity, their message, the shop's note, or the
// enquiry's number.
async function search(status, store, list) {
  const where = await matchWords(list.q, SEARCHED, async (word) => (numberOf(word) !== null ? [{ id: numberOf(word) }] : []));
  const rank = { $indexOfArray: [STATUSES, '$status'] };
  return pageOf(E(), { scope: { store, ...(status ? { status } : {}) }, where, sort: { id: -1 }, rank, list });
}

const find = async (id, store) => {
  const enquiry = await E().findOne({ id, store });
  return enquiry ? shown(enquiry) : null;
};

// Where it stands, and the shop's own note on it (what was offered, when to call back)
async function update(id, store, { status, note }) {
  const set = { updated_at: now() };
  if (status !== undefined) set.status = status;
  if (note !== undefined) set.note = note;
  await E().updateOne({ id, store }, { $set: set });
  return find(id, store);
}

const remove = async (id, store) => (await E().deleteOne({ id, store })).deletedCount === 1;

const countNew = (store) => E().countDocuments({ store, status: 'new' });

module.exports = { STATUSES, create, search, find, update, remove, countNew };
