// Each shop as a business of its own, down to the database (asked for on 10 Dec 2026: "Make
// different db for each project now both project are separate"). With SEPARATE_SHOPS=1 in .env
// (the live server's, written by the deploy), the server runs each shop as an app of its own, on a
// database of its own (src/front.js). This makes those databases.
//
// Once, the first time, every record of a shop is copied from the shared database into the shop's
// own: kurinjiroots_agro and kurinjiroots_hills (config/db.js). The shared database is only read,
// never changed, so it stays as it was that day, as a backup. Both are marked as made
// (`split_from` in their settings) once both are copied, and are never copied into again; one
// left half-made by a copy that was cut short (no mark yet, so no app ever used it) is emptied and
// made again. When MongoDB asks for sign-in, the database user in MONGODB_URI must be allowed to
// use them (scripts/grant-shop-dbs.js).
//
// What goes where:
//   - every record of a shop (`store`) to that shop's: products, categories, orders, customers,
//     banners, support requests, enquiries, reviews, discount codes, pickup points, stock,
//     accounts, notifications, offers. One from before there were two shops (no `store`) is
//     Agro's, as everywhere, and says so in Agro's database. A discount code for both shops goes
//     to each, as that shop's.
//   - customers' addresses go with their customer; a seller's pickup points with the seller
//   - settings: each shop's own to it; the rest (what has been done once, ...) to both
//   - the numbers handed out so far (counters) to both, so no number is handed out twice
//   - admin logins (asked for that day): admin@kurinjiroots.com is Kurinji Roots' main login, and
//     Agro's is admin@agrinanban.com, made with the password admin@kurinjiroots.com has. A shop's
//     own logins go to their shop; any other main login to Kurinji Roots.
//   - seller-panel logins: sales@kurinjiroots.com is Kurinji Roots' own (house) login, and Agro's
//     is sales@agrinanban.com, made with the password sales@kurinjiroots.com has. A shop's own
//     house logins go to their shop.
//   - sellers are each shop's own: one who sold in both is in both, with the same email and
//     password (src/front.js signs them in to both). Their payouts so far, which name no shop,
//     stay with Kurinji Roots when they sold in both.
const { MongoClient } = require('mongodb');
const { sharedName, shopName } = require('./db');
const { STORES } = require('./sites');
const { PER_STORE } = require('../models/settingModel');

// Whether this server runs each shop apart (.env: SEPARATE_SHOPS=1)
const SEPARATE = ['1', 'true', 'yes'].includes(String(process.env.SEPARATE_SHOPS || '').trim().toLowerCase());

// Each shop's main admin login and its own seller-panel (house) login
const LOGINS = {
  hills: { admin: 'admin@kurinjiroots.com', seller: 'sales@kurinjiroots.com' },
  agro: { admin: 'admin@agrinanban.com', seller: 'sales@agrinanban.com' },
};
// Where what names no shop goes: other main logins, the payouts of a seller in both
const MAIN = 'hills';
// The setting that marks a shop's database as made, and from what
const MARK = 'split_from';

// The records that say their shop (`store`); those that say none are Agro's
const BY_SHOP = ['categories', 'products', 'orders', 'customers', 'banners', 'support_tickets', 'enquiries', 'reviews',
  'stock_items', 'stock_moves', 'packings', 'suppliers', 'purchases', 'sales', 'expenses', 'notifications', 'campaigns'];
// Copied by the rules below
const BY_RULE = ['coupons', 'pickups', 'addresses', 'admins', 'sellers', 'seller_payouts', 'settings', 'counters'];

const shopOfRecord = (doc) => (STORES.includes(doc.store) ? doc.store : 'agro');
const isShopLogin = (login) => Array.isArray(login.stores) && login.stores.some((store) => STORES.includes(store));
const shopsIn = (login) => STORES.filter((store) => login.stores.includes(store));

// The shops a setting belongs to: "hills:store_name" and "notify_off:hills" to that shop; the plain
// keys of what each shop has its own of are Agro's (config: settingModel); the rest to both
function settingShops(key) {
  const front = /^([a-z]+):/.exec(key);
  if (front && STORES.includes(front[1])) return [front[1]];
  const back = /:([a-z]+)$/.exec(key);
  if (back && STORES.includes(back[1])) return [back[1]];
  if (PER_STORE.includes(key) || key === 'notify_off') return ['agro'];
  return [...STORES];
}

// Every shop's records, from the shared database's: { shop: { collection: [docs] } }
async function share(shared) {
  const all = async (name) => shared.collection(name).find({}).sort({ _id: 1 }).toArray();
  const out = Object.fromEntries(STORES.map((shop) => [shop, {}]));
  const put = (shop, name, doc) => (out[shop][name] = out[shop][name] || []).push(doc);
  const notes = [];

  for (const name of BY_SHOP) {
    for (const doc of await all(name)) put(shopOfRecord(doc), name, STORES.includes(doc.store) ? doc : { ...doc, store: 'agro' });
  }

  // A code for both shops is each shop's own from now on
  for (const doc of await all('coupons')) {
    if (doc.store === 'both') for (const shop of STORES) put(shop, 'coupons', { ...doc, store: shop });
    else put(shopOfRecord(doc), 'coupons', doc);
  }

  const customerShop = new Map((await all('customers')).map((c) => [c.id, shopOfRecord(c)]));
  for (const doc of await all('addresses')) if (customerShop.has(doc.customer_id)) put(customerShop.get(doc.customer_id), 'addresses', doc);

  // Settings. Kurinji Roots' notification switches came from Agro's until it had its own.
  const settings = await all('settings');
  const keys = new Set(settings.map((row) => row._id));
  for (const row of settings) for (const shop of settingShops(row._id)) put(shop, 'settings', row);
  const agroOff = settings.find((row) => row._id === 'notify_off');
  for (const shop of STORES.filter((s) => s !== 'agro')) {
    if (agroOff && !keys.has(`notify_off:${shop}`)) put(shop, 'settings', { _id: `notify_off:${shop}`, value: agroOff.value });
  }

  for (const doc of await all('counters')) for (const shop of STORES) put(shop, 'counters', doc);

  // Sellers: each in the shops they sell in, as that shop's own. The main house login stays Kurinji
  // Roots'; Agro's own is made from it.
  const sellerShops = new Map();
  const sellers = await all('sellers');
  const mainHouse = sellers.find((s) => s.house && !isShopLogin(s));
  for (const seller of sellers) {
    let shops;
    if (seller.house) shops = isShopLogin(seller) ? shopsIn(seller) : [MAIN];
    else shops = Array.isArray(seller.stores) && shopsIn(seller).length ? shopsIn(seller) : [...STORES];
    sellerShops.set(seller.id, shops);
    for (const shop of shops) {
      const copy = { ...seller };
      if (seller.house) {
        // A shop's own house login named as its main one becomes it
        if (seller.email === LOGINS[shop].seller) delete copy.stores;
      } else copy.stores = [shop];
      put(shop, 'sellers', copy);
    }
  }
  for (const shop of STORES) {
    const have = out[shop].sellers || [];
    if (!mainHouse || have.some((s) => s.email === LOGINS[shop].seller) || have.some((s) => s.house && !isShopLogin(s))) continue;
    // The shop's own main house login, with the main one's password: as a new record of its own
    const { _id, ...rest } = mainHouse; // eslint-disable-line no-unused-vars
    put(shop, 'sellers', { ...rest, email: LOGINS[shop].seller, name: null, made_from: mainHouse.email });
  }
  for (const doc of await all('pickups')) {
    if (doc.seller_id) for (const shop of sellerShops.get(doc.seller_id) || []) put(shop, 'pickups', doc);
    else put(shopOfRecord(doc), 'pickups', doc);
  }
  let sharedPayouts = 0;
  for (const doc of await all('seller_payouts')) {
    const shops = sellerShops.get(doc.seller_id) || [MAIN];
    if (shops.length > 1) sharedPayouts += 1;
    put(shops.length === 1 ? shops[0] : MAIN, 'seller_payouts', doc);
  }
  if (sharedPayouts) notes.push(`${sharedPayouts} payout(s) to sellers who sold in both shops are kept with ${MAIN}`);

  // Admin logins: a shop's own to it; each shop's main login (LOGINS) to its shop as its main one;
  // any other main login to Kurinji Roots
  const admins = await all('admins');
  for (const admin of admins) {
    const named = STORES.find((shop) => LOGINS[shop].admin === admin.email);
    const shops = named ? [named] : isShopLogin(admin) ? shopsIn(admin) : [MAIN];
    for (const shop of shops) {
      const copy = { ...admin };
      if (named) delete copy.stores;
      put(shop, 'admins', copy);
    }
  }
  const source = admins.find((a) => a.email === LOGINS[MAIN].admin) || admins.find((a) => !isShopLogin(a)) || admins[0];
  for (const shop of STORES) {
    if (!source || (out[shop].admins || []).some((a) => a.email === LOGINS[shop].admin)) continue;
    put(shop, 'admins', { email: LOGINS[shop].admin, password_hash: source.password_hash, created_at: source.created_at, made_from: source.email });
  }

  const known = new Set([...BY_SHOP, ...BY_RULE]);
  const left = (await shared.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name).filter((name) => !known.has(name));
  if (left.length) notes.push(`not copied, as no shop's: ${left.join(', ')}`);
  return { out, notes };
}

// Records made by the copy itself (a shop's main logins) get the next number in the shop's database
async function numberNew(target, name, docs) {
  for (const doc of docs) {
    if (doc.id !== undefined) continue;
    const counter = await target.collection('counters').findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
    doc.id = counter.seq;
  }
}

// Which shops' databases are made already: { agro: 'kurinjiroots 2026-12-10 ...' or null, ... }
async function marks(client) {
  const out = {};
  for (const shop of STORES) {
    const row = await client.db(shopName(client, shop)).collection('settings').findOne({ _id: MARK });
    out[shop] = row ? row.value : null;
  }
  return out;
}

// Whether MongoDB refused for want of permission
const unauthorized = (err) => !!err && (err.code === 13 || /not authorized|requires authentication/i.test(err.message || ''));

// Makes each shop's database that is not made yet. Answers { made: { shop: { collection: count } },
// already: [shops made before], notes: [...] }. `uri`: MONGODB_URI.
async function copyShops(uri = process.env.MONGODB_URI) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    const before = await marks(client);
    const todo = STORES.filter((shop) => !before[shop]);
    const result = { made: {}, already: STORES.filter((shop) => before[shop]), notes: [] };
    if (!todo.length) return result;
    const from = sharedName(client);
    if (todo.some((shop) => shopName(client, shop) === from)) throw new Error(`a shop's database would be the shared one (${from})`);
    const { out, notes } = await share(client.db(from));
    result.notes = notes;
    for (const shop of todo) {
      const target = client.db(shopName(client, shop));
      // Half-made by a copy cut short: no app has used it (they start only on a marked one). Emptied
      // a collection at a time, which the shop's database user may do (dropping a database it may not).
      for (const { name } of await target.listCollections({}, { nameOnly: true }).toArray()) await target.collection(name).drop();
      const counts = {};
      // Counters first, so records the copy makes are numbered after every copied one
      const names = ['counters', ...Object.keys(out[shop]).filter((name) => name !== 'counters' && name !== 'settings')];
      for (const name of names) {
        const docs = out[shop][name] || [];
        if (name === 'admins' || name === 'sellers') await numberNew(target, name, docs);
        for (const doc of docs) if (doc.made_from !== undefined) delete doc.made_from;
        if (name === 'sellers') {
          const storeName = (out[shop].settings || []).find((row) => row._id === (shop === 'agro' ? 'store_name' : `${shop}:store_name`));
          for (const doc of docs) if (doc.name === null) doc.name = (storeName && storeName.value) || (shop === 'agro' ? 'Kurinji Roots Agro' : 'Kurinji Roots');
        }
        for (let i = 0; i < docs.length; i += 1000) await target.collection(name).insertMany(docs.slice(i, i + 1000), { ordered: true });
        counts[name] = docs.length;
      }
      const settings = out[shop].settings || [];
      if (settings.length) await target.collection('settings').insertMany(settings);
      counts.settings = settings.length;
      result.made[shop] = counts;
    }
    // Last, once every shop's is copied: the databases are made
    const when = new Date().toISOString().slice(0, 19).replace('T', ' ');
    for (const shop of todo) await client.db(shopName(client, shop)).collection('settings').insertOne({ _id: MARK, value: `${from} ${when}` });
    return result;
  } finally {
    await client.close();
  }
}

// Whether any shop's database is made, i.e. the shops may have run apart (src/front.js never goes
// back to the shared database then). One the database user may not even read was never used.
async function anyMade(uri = process.env.MONGODB_URI) {
  const client = new MongoClient(uri);
  await client.connect();
  try {
    return Object.values(await marks(client)).some(Boolean);
  } catch (err) {
    if (unauthorized(err)) return false;
    throw err;
  } finally {
    await client.close();
  }
}

module.exports = { SEPARATE, LOGINS, MARK, settingShops, unauthorized, copyShops, anyMade };
