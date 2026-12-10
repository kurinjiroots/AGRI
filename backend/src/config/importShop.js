// A shop's records, moved into a database of its own. Until 10 Dec 2026 both shops were one app
// on one database (kurinjiroots); that day Kurinji Roots and Agro became separate businesses, each a
// project of its own with a database of its own (asked for: "Make different db for each project",
// then "agri individual project, kurinjiroots individual project"). Kurinji Roots keeps
// kurinjiroots; the Agro project's agrokurinji is filled from it, once, by this.
//
// With IMPORT_FROM in .env (the database to fill from: its name, on the same server as MONGODB_URI
// and reached with the same sign-in, or a whole address) and SHOP (the shop this app runs), the
// server fills its own database when it starts, before anything else: every record of its shop is
// copied in from IMPORT_FROM, which is only read, never changed. The database is then marked as
// made (`imported_from` in its settings) and is never copied into again, so IMPORT_FROM can stay.
// A copy cut short is emptied and made again the next time; a database that has records no copy
// made is never touched (the server then refuses to start, saying so). When MongoDB asks for
// sign-in, this app's database user needs readWrite on its own database and read on the other.
// checkImport() says beforehand whether a copy can be made (the deploy asks it).
//
// What goes where:
//   - every record of the shop (`store`): products, categories, orders, customers, banners, support
//     requests, enquiries, reviews, discount codes, pickup points, stock, accounts, notifications,
//     offers. One from before there were two shops (no `store`) is Agro's, as everywhere, and says
//     so in Agro's database. A discount code for both shops comes as the shop's own.
//   - customers' addresses go with their customer; a seller's pickup points with the seller
//   - settings: the shop's own; the rest (what has been done once, ...) too
//   - the numbers handed out so far (counters), so no number is handed out twice
//   - admin logins (asked for that day): admin@kurinjiroots.com is Kurinji Roots' main login, and
//     Agro's is admin@agrinanban.com, made with the password admin@kurinjiroots.com has. A shop's
//     own logins go to their shop; any other main login stays Kurinji Roots'.
//   - seller-panel logins: sales@kurinjiroots.com is Kurinji Roots' own (house) login, and Agro's
//     is sales@agrinanban.com, made with the password sales@kurinjiroots.com has. A shop's own
//     house logins go to their shop.
//   - sellers are each shop's own: one who sold in both is in both, with the same email and
//     password. Their payouts so far, which name no shop, stay with Kurinji Roots when they sold in
//     both.
const { MongoClient } = require('mongodb');
const { dbName } = require('./db');
const { STORES } = require('./sites');
const { PER_STORE } = require('../models/settingModel');

// Each shop's main admin login and its own seller-panel (house) login
const LOGINS = {
  hills: { admin: 'admin@kurinjiroots.com', seller: 'sales@kurinjiroots.com' },
  agro: { admin: 'admin@agrinanban.com', seller: 'sales@agrinanban.com' },
};
// Where what names no shop goes: other main logins, the payouts of a seller in both
const MAIN = 'hills';
// The setting that marks a database as made, and from what
const MARK = 'imported_from';
// Kept while a copy is under way, so one cut short is known as such
const UNDER_WAY = 'import_under_way';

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

// Whether MongoDB refused for want of permission
const unauthorized = (err) => !!err && (err.code === 13 || err.code === 18 || /not authorized|requires authentication|authentication failed/i.test(err.message || ''));

// A message about a database, without the password an address in it may carry
const scrub = (text) => String(text || '').replace(/\/\/[^@/\s]*@/g, '//…@');

// IMPORT_FROM: a whole address (mongodb://…), or else a database's name on MONGODB_URI's server
const isAddress = (from) => /^mongodb(\+srv)?:\/\//i.test(from);

// The database copied into (`db`: its name, else the one MONGODB_URI names) and, once asked for,
// the one copied from
async function open({ uri, from, db }) {
  from = String(from || '').trim();
  if (!from) throw new Error('IMPORT_FROM is empty');
  const client = new MongoClient(uri);
  let other = null;
  const close = async () => {
    await client.close();
    if (other) await other.close();
  };
  try {
    await client.connect();
  } catch (err) {
    await client.close().catch(() => {});
    throw err;
  }
  const target = client.db(db || dbName(client));
  if (!isAddress(from) && from === target.databaseName) {
    await close();
    throw new Error(`IMPORT_FROM names this app's own database (${from})`);
  }
  const source = async () => {
    if (!isAddress(from)) return client.db(from);
    other = new MongoClient(from);
    await other.connect();
    const shared = other.db(dbName(other, false));
    if (JSON.stringify(client.options.hosts) === JSON.stringify(other.options.hosts) && shared.databaseName === target.databaseName) {
      throw new Error(`IMPORT_FROM names this app's own database (${shared.databaseName})`);
    }
    return shared;
  };
  return { target, source, close };
}

// What the database copied into holds: { made } once marked; else its collections, and whether a
// copy was cut short. Throws when it has records that no copy made.
async function stateOf(target) {
  const mark = await target.collection('settings').findOne({ _id: MARK });
  if (mark) return { made: mark.value };
  const names = (await target.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name);
  if (names.includes(UNDER_WAY)) return { names, cutShort: true };
  for (const name of names) {
    if (await target.collection(name).countDocuments({}, { limit: 1 })) {
      throw new Error(`${target.databaseName} already has records, which no copy made, so nothing is copied into it`);
    }
  }
  return { names, cutShort: false };
}

// Fills this app's database (`uri`: MONGODB_URI) with `shop`'s records from IMPORT_FROM (`from`),
// unless it is made already. Answers { already: 'kurinjiroots 2026-12-10 …' } or
// { made: { collection: count }, from, to, notes: [...] }.
async function importShop({ uri = process.env.MONGODB_URI, from = process.env.IMPORT_FROM, shop, db }) {
  if (!STORES.includes(shop)) throw new Error(`no shop to fill the database for (SHOP is ${shop || 'not set'})`);
  const { target, source, close } = await open({ uri, from, db });
  try {
    // Made already: the database it was filled from is not even looked at
    const state = await stateOf(target);
    if (state.made) return { already: state.made };
    const shared = await source();

    // Half-made by a copy cut short (or only its collections set up): emptied a collection at a time,
    // which the app's database user may do (dropping a database it may not)
    for (const name of state.names) if (name !== UNDER_WAY) await target.collection(name).drop();
    await target.collection(UNDER_WAY).updateOne({ _id: 'copy' }, { $set: { from: shared.databaseName } }, { upsert: true });

    const { out, notes } = await share(shared);
    const mine = out[shop];
    const made = {};
    // Counters first, so records the copy makes are numbered after every copied one; settings last
    const collections = ['counters', ...Object.keys(mine).filter((name) => name !== 'counters' && name !== 'settings')];
    for (const name of collections) {
      const docs = mine[name] || [];
      if (name === 'admins' || name === 'sellers') await numberNew(target, name, docs);
      for (const doc of docs) if (doc.made_from !== undefined) delete doc.made_from;
      if (name === 'sellers') {
        const storeName = (mine.settings || []).find((row) => row._id === (shop === 'agro' ? 'store_name' : `${shop}:store_name`));
        for (const doc of docs) if (doc.name === null) doc.name = (storeName && storeName.value) || (shop === 'agro' ? 'Kurinji Roots Agro' : 'Kurinji Roots');
      }
      for (let i = 0; i < docs.length; i += 1000) await target.collection(name).insertMany(docs.slice(i, i + 1000), { ordered: true });
      made[name] = docs.length;
    }
    const settings = mine.settings || [];
    if (settings.length) await target.collection('settings').insertMany(settings);
    made.settings = settings.length;
    // Last: the database is made
    const when = new Date().toISOString().slice(0, 19).replace('T', ' ');
    await target.collection('settings').insertOne({ _id: MARK, value: `${shared.databaseName} ${when}` });
    await target.collection(UNDER_WAY).drop();
    return { made, from: shared.databaseName, to: target.databaseName, notes };
  } finally {
    await close();
  }
}

// Whether importShop() could fill the database `db` (else the one `uri` names) from `from`:
// { ready: true, already? } or { ready: false, why }. Only tries: reads the one, and writes into the
// other a record it deletes again, leaving it as it was.
async function checkImport({ uri = process.env.MONGODB_URI, from = process.env.IMPORT_FROM, db } = {}) {
  let opened = null;
  try {
    opened = await open({ uri, from, db });
    const state = await stateOf(opened.target);
    if (state.made) return { ready: true, already: state.made };
    const shared = await opened.source();
    await shared.listCollections({}, { nameOnly: true }).toArray();
    await shared.collection('settings').findOne({});
    const probe = opened.target.collection(UNDER_WAY);
    await probe.updateOne({ _id: 'probe' }, { $set: { at: new Date() } }, { upsert: true });
    await probe.deleteOne({ _id: 'probe' });
    if (!state.cutShort) await probe.drop();
    return { ready: true };
  } catch (err) {
    const why = unauthorized(err) ? `the database user may not use ${db || 'its own database'} and read ${from} (it needs readWrite on the one and read on the other)` : scrub(err.message);
    return { ready: false, why };
  } finally {
    if (opened) await opened.close().catch(() => {});
  }
}

module.exports = { LOGINS, MARK, settingShops, unauthorized, scrub, importShop, checkImport };
