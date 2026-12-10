// Admin accounts (the admin panel). The main login (`stores` not set) works on both shops and
// switches between them; a shop's own login (`stores`: ['agro'] or ['hills']) sees only that shop,
// as the two shops are run as separate businesses. The main login adds and removes the shops'
// logins (admin › Logins).
// When each shop runs as an app of its own (SHOP, config/sites.js), its database holds only its
// own logins: its main login is the shop's owner, who adds the shop's other logins.
const { col, nextId, now, PUBLIC } = require('../config/db');
const { STORES, SHOPS } = require('../config/sites');

const A = () => col('admins');

const count = () => A().countDocuments();
const findById = (id) => A().findOne({ id }, PUBLIC);
const findByEmail = (email) => A().findOne({ email }, PUBLIC);

// The shops a login works on (of those this app runs), and whether it is the main one
const isMain = (admin) => !(Array.isArray(admin.stores) && admin.stores.some((store) => STORES.includes(store)));
const shopsOf = (admin) => (isMain(admin) ? [...SHOPS] : SHOPS.filter((store) => admin.stores.includes(store)));

// `stores`: leave out for a main login
async function create(email, passwordHash, stores) {
  const id = await nextId('admins');
  await A().insertOne({ id, email, password_hash: passwordHash, ...(stores ? { stores } : {}), created_at: now() });
  return id;
}

async function setPassword(id, passwordHash) {
  await A().updateOne({ id }, { $set: { password_hash: passwordHash } });
}

// Every login, without passwords: the main ones first, then by shop and email
async function list() {
  const admins = await A().find({}, { projection: { _id: 0, password_hash: 0 } }).sort({ id: 1 }).toArray();
  return admins.map((admin) => ({ ...admin, main: isMain(admin), stores: shopsOf(admin) }))
    .sort((a, b) => (b.main - a.main) || a.stores.join().localeCompare(b.stores.join()) || a.email.localeCompare(b.email));
}

// Only a shop's own login can be removed here; a main login stays
const removeShopLogin = async (id) => (await A().deleteOne({ id, 'stores.0': { $exists: true } })).deletedCount === 1;

module.exports = { count, findById, findByEmail, isMain, shopsOf, create, setPassword, list, removeShopLogin };
