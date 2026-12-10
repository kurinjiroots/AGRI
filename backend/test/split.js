// Checks the shops run apart, as on the live server (SEPARATE_SHOPS=1: config/separate.js and
// src/front.js): each shop's database made from the shared one, which is left as it was; each
// shop's app sees only its own; the front sends each visit to its shop's app and signs in to the
// panels in the shop the login belongs to.
//
//   npm test          (from backend/; runs after test/e2e.js)
//
// Like e2e.js it starts its own throwaway MongoDB and server, so no real data is touched. Exits with
// 1 if any check fails.
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const bcrypt = require('bcryptjs');
const { MongoClient } = require('mongodb');
const { MongoMemoryServer } = require('mongodb-memory-server');

// The standard addresses and no developer's own settings, whatever a local .env says
for (const name of ['AGRO_URL', 'HILLS_URL', 'ADMIN_URL', 'SELLER_URL', 'API_URL', 'BASE_URL', 'DEFAULT_SITE', 'SHOP', 'SEPARATE_SHOPS']) process.env[name] = '';
// …nor mailboxes, WhatsApp numbers, payment or courier accounts, shared or a shop's own
for (const name of ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID',
  'RAZORPAY_TEST_KEY_ID', 'RAZORPAY_TEST_KEY_SECRET', 'RAZORPAY_LIVE_KEY_ID', 'RAZORPAY_LIVE_KEY_SECRET', 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD']) {
  for (const shop of ['', 'AGRO_', 'HILLS_']) process.env[shop + name] = '';
}
const { URLS } = require('../src/config/sites');

const BACKEND = path.join(__dirname, '..');
const PORT = 39900 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-split-'));
const HOSTS = Object.fromEntries(Object.entries(URLS).map(([site, url]) => [site, new URL(url).hostname]));
const MAIN_PASSWORD = 'main-admin-password';
const SALES_PASSWORD = 'sales-login-password';

let mongo = null;
let authMongo = null;
let server = null;
let serverLog = '';
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  (${detail})` : ''}`);
  if (!ok) failures++;
};

function startServer(env) {
  serverLog = '';
  server = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test', SESSION_SECRET: 'test-only-secret', MONGODB_URI: mongo.getUri(), MONGODB_DB: '',
      ADMIN_EMAIL: 'admin@kurinjiroots.com', ADMIN_PASSWORD: MAIN_PASSWORD, PAYMENT_PROVIDER: 'mock', MAIL_MODE: 'log', WHATSAPP_MODE: 'log',
      SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '', ...env,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk; });
  server.stderr.on('data', (chunk) => { serverLog += chunk; });
}

function stopServer() {
  if (!server || server.exitCode !== null || server.signalCode !== null) return Promise.resolve();
  return new Promise((resolve) => { server.on('exit', resolve); server.kill('SIGINT'); });
}

// ---- Talking to the server as a given domain, with cookies kept per domain ----

const jars = {};
const jarOf = (host) => (jars[host] = jars[host] || new Map());
function keep(host, setCookies) {
  for (const line of [].concat(setCookies || [])) {
    const [pair, ...attributes] = line.split(';');
    const name = pair.slice(0, pair.indexOf('=')).trim();
    const value = pair.slice(pair.indexOf('=') + 1).trim();
    const gone = attributes.some((a) => /^\s*max-age=0\s*$/i.test(a) || /^\s*expires=.*1970/i.test(a));
    if (gone || value === '') jarOf(host).delete(name);
    else jarOf(host).set(name, value);
  }
}

function call(site, method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const host = HOSTS[site] || site;
    const sent = { Host: host, 'X-Requested-With': 'fetch', ...headers };
    const cookies = [...jarOf(host)].map(([name, value]) => `${name}=${value}`).join('; ');
    if (cookies) sent.Cookie = cookies;
    let data;
    if (body !== undefined) { data = JSON.stringify(body); sent['Content-Type'] = 'application/json'; }
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers: sent }, (res) => {
      keep(host, res.headers['set-cookie']);
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json;
        try { json = JSON.parse(text); } catch { json = text; }
        resolve({ status: res.statusCode, json, text, headers: res.headers });
      });
    });
    req.on('error', reject);
    if (data) req.write(data);
    req.end();
  });
}

async function waitFor(ready, what) {
  for (let i = 0; i < 300; i++) {
    if (server.exitCode !== null) throw new Error(`The server stopped while starting (${what}):\n${serverLog}`);
    try { if (await ready()) return; } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`The server did not start (${what}):\n${serverLog}`);
}
const bothReady = async () => {
  const r = await call('127.0.0.1', 'GET', '/__shops');
  return r.status === 200 && r.json.apps && r.json.apps.agro === 'ready' && r.json.apps.hills === 'ready';
};

// ---- The shared database, as the live one is before the shops run apart ----

async function fillShared(db) {
  const next = async (name) => (await db.collection('counters').findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' })).seq;
  const hash = (password) => bcrypt.hashSync(password, 4);
  const at = '2026-12-09 10:00:00';
  // The store's own seller-panel login, as on the live server
  await db.collection('sellers').updateOne({ house: 1 }, { $set: { email: 'sales@kurinjiroots.com', password_hash: hash(SALES_PASSWORD) } });
  for (const [email, store] of [['agro-staff@example.test', 'agro'], ['hills-staff@example.test', 'hills']]) {
    await db.collection('admins').insertOne({ id: await next('admins'), email, password_hash: hash('staff-password'), stores: [store], created_at: at });
  }
  const seller = async (fields) => {
    const id = await next('sellers');
    await db.collection('sellers').insertOne({ id, name: fields.email, contact_name: '', commission_rate: null, active: 1, approval: 'approved', created_at: at, ...fields });
    return id;
  };
  await seller({ email: 'agro-house@example.test', password_hash: hash('house-password'), house: 1, stores: ['agro'] });
  const agroSeller = await seller({ email: 'agro-seller@example.test', password_hash: hash('seller-password'), stores: ['agro'] });
  const bothSeller = await seller({ email: 'both-seller@example.test', password_hash: hash('both-password'), stores: ['agro', 'hills'] });
  for (const sellerId of [agroSeller, bothSeller]) await db.collection('seller_payouts').insertOne({ id: await next('seller_payouts'), seller_id: sellerId, amount: 10000, note: '', created_at: at });
  await db.collection('pickups').insertOne({ id: await next('pickups'), seller_id: bothSeller, store: null, name: 'Main', address: '', pincode: '636001', city: 'Salem', state: 'Tamil Nadu', is_default: true });
  const customers = {};
  for (const [email, store] of [['ravi@example.test', 'agro'], ['meena@example.test', 'hills']]) {
    customers[store] = await next('customers');
    await db.collection('customers').insertOne({ id: customers[store], store, email, name: email, password_hash: hash('customer-password'), created_at: at });
    await db.collection('addresses').insertOne({ id: await next('addresses'), customer_id: customers[store], name: email, line1: '1 Main Road', city: 'Salem', pincode: '636001' });
  }
  const order = async (store, extra = {}) => {
    const id = await next('orders');
    await db.collection('orders').insertOne({
      id, order_no: `T-${id}`, token: `token-${id}`, ...(store ? { store } : {}), customer_id: customers[store || 'agro'], name: 'Test', email: 'test@example.test', phone: '9000000000',
      address: '1 Main Road', city: 'Salem', state: 'Tamil Nadu', pincode: '636001', items: [], subtotal: 10000, shipping: 0, discount: 0, total: 10000, currency: 'INR',
      payment_status: 'paid', status: 'processing', created_at: at, ...extra,
    });
    return id;
  };
  const orders = { agro: await order('agro'), older: await order(null), hills: await order('hills') };
  for (const [code, store] of [['BOTHSHOPS', 'both'], ['AGROTEN', 'agro'], ['HILLSTEN', 'hills']]) {
    await db.collection('coupons').insertOne({ id: await next('coupons'), code, store, type: 'percent', value: 10, min_order: 0, max_discount: null, active: true, audience: 'all', customer_ids: [], used: 0, created_at: at });
  }
  await db.collection('settings').updateOne({ _id: 'notify_off' }, { $set: { value: '["order_shipped"]' } }, { upsert: true });
  await db.collection('scratch').insertOne({ note: 'no shop' });
  return { orders };
}

// Everything in a database, to see it is left as it was
async function snapshot(db) {
  const out = {};
  for (const { name } of await db.listCollections({}, { nameOnly: true }).toArray()) out[name] = await db.collection(name).find({}).sort({ _id: 1 }).toArray();
  return JSON.stringify(out);
}

async function run() {
  mongo = await MongoMemoryServer.create();
  const client = new MongoClient(mongo.getUri());
  await client.connect();
  const shared = client.db('kurinjiroots');
  const shopDb = { agro: client.db('kurinjiroots_agro'), hills: client.db('kurinjiroots_hills') };

  // 1. Both shops in one app on the shared database, as before
  startServer({});
  await waitFor(async () => (await call('hills', 'GET', '/api/store')).status === 200, 'one app');
  await stopServer();
  const { orders } = await fillShared(shared);
  const before = await snapshot(shared);
  const productsOf = async (db, store) => db.collection('products').countDocuments(store === 'agro' ? { store: { $in: ['agro', null] } } : { store });
  const sharedProducts = { agro: await productsOf(shared, 'agro'), hills: await productsOf(shared, 'hills') };
  // A copy cut short earlier: not marked as made, so made again
  await shopDb.agro.collection('junk').insertOne({ left: 'by a copy cut short' });

  // 2. The shops apart
  startServer({ SEPARATE_SHOPS: '1' });
  await waitFor(bothReady, 'the shops apart');
  check('the front starts each shop’s app', /Running each shop apart/.test(serverLog) && /the agro shop's app is ready/.test(serverLog) && /the hills shop's app is ready/.test(serverLog));
  check('each shop’s database is made from the shared one, which is left as it was', (await snapshot(shared)) === before && /left as it was, as a backup/.test(serverLog));
  check('…what belongs to no shop is said', /not copied, as no shop's: scratch/.test(serverLog), serverLog.split('\n').filter((l) => l.includes('[front]')).join(' | '));
  check('a database half-made by a copy cut short is made again', !(await shopDb.agro.listCollections({ name: 'junk' }).toArray()).length);
  for (const shop of ['agro', 'hills']) {
    const mark = await shopDb[shop].collection('settings').findOne({ _id: 'split_from' });
    check(`${shop}: marked as made from the shared database`, !!mark && mark.value.startsWith('kurinjiroots '), JSON.stringify(mark));
  }

  // What each database holds
  check('each shop has its own products, all of them', await productsOf(shopDb.agro, 'agro') === sharedProducts.agro && await productsOf(shopDb.hills, 'hills') === sharedProducts.hills
    && sharedProducts.agro > 0 && sharedProducts.hills > 0 && !(await shopDb.agro.collection('products').countDocuments({ store: 'hills' })) && !(await shopDb.hills.collection('products').countDocuments({ store: { $ne: 'hills' } })),
  JSON.stringify(sharedProducts));
  const orderIds = async (db) => (await db.collection('orders').find({}).toArray()).map((o) => o.id).sort((a, b) => a - b).join();
  check('…and orders, those from before there were two shops being Agro’s', await orderIds(shopDb.agro) === [orders.agro, orders.older].join() && await orderIds(shopDb.hills) === String(orders.hills)
    && (await shopDb.agro.collection('orders').findOne({ id: orders.older })).store === 'agro' && !(await shared.collection('orders').findOne({ id: orders.older })).store,
  `${await orderIds(shopDb.agro)} / ${await orderIds(shopDb.hills)}`);
  const customerEmails = async (db) => (await db.collection('customers').find({}).toArray()).map((c) => c.email).join();
  check('…and customers, with their addresses', await customerEmails(shopDb.agro) === 'ravi@example.test' && await customerEmails(shopDb.hills) === 'meena@example.test'
    && await shopDb.agro.collection('addresses').countDocuments() === 1 && await shopDb.hills.collection('addresses').countDocuments() === 1);
  const codes = async (db) => (await db.collection('coupons').find({}).sort({ code: 1 }).toArray()).map((c) => `${c.code}:${c.store}`).join();
  check('a discount code for both shops is each shop’s own', await codes(shopDb.agro) === 'AGROTEN:agro,BOTHSHOPS:agro' && await codes(shopDb.hills) === 'BOTHSHOPS:hills,HILLSTEN:hills',
    `${await codes(shopDb.agro)} / ${await codes(shopDb.hills)}`);
  const sharedCounter = await shared.collection('counters').findOne({ _id: 'orders' });
  check('order numbers carry on from the shared database’s in both', (await shopDb.agro.collection('counters').findOne({ _id: 'orders' })).seq === sharedCounter.seq
    && (await shopDb.hills.collection('counters').findOne({ _id: 'orders' })).seq === sharedCounter.seq);
  const settingIds = async (db) => (await db.collection('settings').find({}).toArray()).map((row) => row._id);
  const agroKeys = await settingIds(shopDb.agro);
  const hillsKeys = await settingIds(shopDb.hills);
  check('settings: each shop’s own, and what has been done once in both', !agroKeys.some((k) => k.startsWith('hills:')) && hillsKeys.includes('hills:store_name')
    && agroKeys.includes('store_emptied') && hillsKeys.includes('store_emptied') && agroKeys.includes('notify_off')
    && (await shopDb.hills.collection('settings').findOne({ _id: 'notify_off:hills' })).value === '["order_shipped"]', JSON.stringify({ agroKeys: agroKeys.length, hillsKeys: hillsKeys.length }));

  const logins = async (db, name) => (await db.collection(name).find({}).sort({ email: 1 }).toArray()).map((l) => `${l.email}${l.stores ? `[${l.stores}]` : ''}`).join(' ');
  const mainHash = (await shared.collection('admins').findOne({ email: 'admin@kurinjiroots.com' })).password_hash;
  const salesHash = (await shared.collection('sellers').findOne({ email: 'sales@kurinjiroots.com' })).password_hash;
  check('admin logins: admin@kurinjiroots.com is Kurinji Roots’ alone, admin@agrinanban.com Agro’s, each shop’s own with it',
    await logins(shopDb.hills, 'admins') === 'admin@kurinjiroots.com hills-staff@example.test[hills]' && await logins(shopDb.agro, 'admins') === 'admin@agrinanban.com agro-staff@example.test[agro]',
    `${await logins(shopDb.hills, 'admins')} / ${await logins(shopDb.agro, 'admins')}`);
  const agroAdmin = await shopDb.agro.collection('admins').findOne({ email: 'admin@agrinanban.com' });
  check('…admin@agrinanban.com starting with the password admin@kurinjiroots.com has, under a number of its own', agroAdmin.password_hash === mainHash
    && agroAdmin.id > (await shared.collection('counters').findOne({ _id: 'admins' })).seq && !('made_from' in agroAdmin));
  check('seller logins: sales@kurinjiroots.com is Kurinji Roots’, sales@agrinanban.com Agro’s; a seller of both in each, as that shop’s',
    await logins(shopDb.hills, 'sellers') === 'both-seller@example.test[hills] sales@kurinjiroots.com'
    && await logins(shopDb.agro, 'sellers') === 'agro-house@example.test[agro] agro-seller@example.test[agro] both-seller@example.test[agro] sales@agrinanban.com',
    `${await logins(shopDb.hills, 'sellers')} / ${await logins(shopDb.agro, 'sellers')}`);
  const agroHouse = await shopDb.agro.collection('sellers').findOne({ email: 'sales@agrinanban.com' });
  check('…sales@agrinanban.com starting with the password sales@kurinjiroots.com has, named after Agro', agroHouse.password_hash === salesHash && agroHouse.house === 1
    && !agroHouse.stores && agroHouse.name === 'Kurinji Roots Agro', JSON.stringify({ name: agroHouse.name, stores: agroHouse.stores }));
  check('payouts stay with their seller’s shop (Kurinji Roots for a seller of both)', await shopDb.agro.collection('seller_payouts').countDocuments() === 1
    && await shopDb.hills.collection('seller_payouts').countDocuments() === 1 && /payout\(s\) to sellers who sold in both shops are kept with hills/.test(serverLog));
  check('a seller’s pickup point goes with them to each shop', await shopDb.agro.collection('pickups').countDocuments({ seller_id: { $ne: null } }) === 1
    && await shopDb.hills.collection('pickups').countDocuments({ seller_id: { $ne: null } }) === 1);

  // 3. Through the front, as the sites are visited
  let r = await call('hills', 'GET', '/api/store');
  const agroStore = await call('agro', 'GET', '/api/store');
  check('kurinjiroots.com is Kurinji Roots’ app, agro.kurinjiroots.com Agro’s', r.json.settings.store_name === 'Kurinji Roots' && agroStore.json.settings.store_name === 'Kurinji Roots Agro');
  r = await call('hills', 'GET', '/api/products');
  check('…each listing only its own products', Array.isArray(r.json) && r.json.length > 0 && r.json.every((p) => p.store === 'hills'));
  r = await call('hills', 'GET', '/api/store', undefined, { 'X-Store': 'agro' });
  check('…whatever shop a request names', r.json.settings.store_name === 'Kurinji Roots');

  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@kurinjiroots.com', password: MAIN_PASSWORD });
  const adminJar = jarOf(HOSTS.admin);
  check('admin@kurinjiroots.com signs in to Kurinji Roots alone', r.status === 200 && JSON.stringify(r.json.stores) === '["hills"]' && r.json.main === true
    && adminJar.get('panel_shop') === 'hills' && adminJar.get('panel_shops') === 'hills' && adminJar.has('hills_session') && !adminJar.has('agro_session'), JSON.stringify(r.json));
  r = await call('admin', 'GET', '/api/admin/orders', undefined, { 'X-Store': 'agro' });
  check('…and sees Kurinji Roots’ orders only, whatever shop the panel asks for', r.status === 200 && r.json.map((o) => o.id).join() === String(orders.hills), JSON.stringify(r.json).slice(0, 200));
  r = await call('admin', 'GET', '/api/admin/logins');
  check('…its Logins page adds Kurinji Roots’ logins only', r.status === 200 && JSON.stringify(r.json.stores) === '["hills"]' && r.json.admins.map((a) => a.email).join() === 'admin@kurinjiroots.com,hills-staff@example.test');
  r = await call('admin', 'POST', '/api/admin/logins', { panel: 'admin', store: 'agro', email: 'sneaky@example.test', password: 'sneaky-password' });
  check('…never Agro’s', r.status === 422 && !!r.json.errors.store);
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'HILLSONLY5', store: 'both', type: 'percent', value: 5, audience: 'all' });
  check('a discount code made there is Kurinji Roots’ alone, in its own database', r.status === 201 || r.status === 200 ? (await shopDb.hills.collection('coupons').findOne({ code: 'HILLSONLY5' }))?.store === 'hills'
    && !(await shopDb.agro.collection('coupons').findOne({ code: 'HILLSONLY5' })) && !(await shared.collection('coupons').findOne({ code: 'HILLSONLY5' })) : false, `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);

  // A cookie of one shop's panel never signs anyone in to the other's
  const hillsCookie = { value: adminJar.get('hills_session'), sig: adminJar.get('hills_session.sig') };
  adminJar.set('agro_session', hillsCookie.value);
  adminJar.set('agro_session.sig', hillsCookie.sig);
  adminJar.set('panel_shop', 'agro');
  check('Kurinji Roots’ sign-in, put under Agro’s name, does not open Agro’s panel', (await call('admin', 'GET', '/api/admin/me')).status === 401);
  adminJar.delete('agro_session');
  adminJar.delete('agro_session.sig');
  adminJar.set('panel_shop', 'hills');
  // Signed in to a shop: whichever shop the panel is on
  const signedIn = async (site, shop) => {
    jarOf(HOSTS[site]).set('panel_shop', shop);
    return (await call(site, 'GET', `/api/${site}/me`)).status === 200;
  };
  r = await call('admin', 'POST', '/api/admin/logout');
  check('signing out signs out of every shop', r.status === 200 && !adminJar.has('panel_shops') && !(await signedIn('admin', 'hills')) && !(await signedIn('admin', 'agro')), [...adminJar.keys()].join());

  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@kurinjiroots.com', password: 'wrong-password' });
  check('a wrong password signs in nowhere', r.status === 401 && !adminJar.has('panel_shops') && !(await signedIn('admin', 'hills')) && !(await signedIn('admin', 'agro')));
  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@agrinanban.com', password: MAIN_PASSWORD });
  check('admin@agrinanban.com signs in to Agro alone', r.status === 200 && JSON.stringify(r.json.stores) === '["agro"]' && r.json.main === true && adminJar.get('panel_shop') === 'agro', JSON.stringify(r.json));
  r = await call('admin', 'GET', '/api/admin/orders', undefined, { 'X-Store': 'hills' });
  check('…and sees Agro’s orders only (those from before there were two shops among them)', r.status === 200 && r.json.map((o) => o.id).sort((a, b) => a - b).join() === [orders.agro, orders.older].join(), JSON.stringify(r.json).slice(0, 200));
  r = await call('admin', 'GET', '/api/admin/sellers');
  const sellerList = Array.isArray(r.json.sellers) ? r.json.sellers : (r.json.sellers && r.json.sellers.rows) || [];
  check('…and Agro’s own sellers', r.status === 200 && sellerList.some((s) => s.email === 'agro-seller@example.test') && sellerList.every((s) => JSON.stringify(s.stores) === '["agro"]'), JSON.stringify(sellerList.map((s) => [s.email, s.stores])));
  await call('admin', 'POST', '/api/admin/logout');
  r = await call('admin', 'POST', '/api/admin/login', { email: 'agro-staff@example.test', password: 'staff-password' });
  check('Agro’s own staff login signs in to Agro, without its owner’s pages', r.status === 200 && r.json.main === false && JSON.stringify(r.json.stores) === '["agro"]'
    && (await call('admin', 'GET', '/api/admin/logins')).status === 403, JSON.stringify(r.json));
  await call('admin', 'POST', '/api/admin/logout');

  // The seller panel
  r = await call('seller', 'POST', '/api/seller/login', { email: 'sales@kurinjiroots.com', password: SALES_PASSWORD });
  check('sales@kurinjiroots.com signs in to Kurinji Roots’ seller panel', r.status === 200 && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["hills"]');
  await call('seller', 'POST', '/api/seller/logout');
  r = await call('seller', 'POST', '/api/seller/login', { email: 'sales@agrinanban.com', password: SALES_PASSWORD });
  check('sales@agrinanban.com signs in to Agro’s', r.status === 200 && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["agro"]');
  await call('seller', 'POST', '/api/seller/logout');
  r = await call('seller', 'POST', '/api/seller/login', { email: 'both-seller@example.test', password: 'both-password' });
  const sellerJar = jarOf(HOSTS.seller);
  // The browser stays on the shop it was on (Agro, the last login's)
  check('a seller of both shops is signed in to both, on the shop the browser was on', r.status === 200 && sellerJar.get('panel_shops') === 'agro.hills' && sellerJar.get('panel_shop') === 'agro'
    && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["agro"]', [...sellerJar].map(([k, v]) => `${k}=${k.includes('session') ? '…' : v}`).join(' '));
  sellerJar.set('panel_shop', 'hills');
  check('…and switches to the other', JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["hills"]');
  r = await call('seller', 'GET', '/?shop=agro');
  check('…as a link naming the shop does', sellerJar.get('panel_shop') === 'agro' && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["agro"]', String(r.status));
  await call('seller', 'POST', '/api/seller/logout');
  check('…and signs out of both', !(await signedIn('seller', 'agro')) && !(await signedIn('seller', 'hills')) && !sellerJar.has('panel_shops'));

  r = await call('api', 'POST', '/webhooks/payment', { payload: {} });
  check('payment notifications reach both shops’ apps', r.status === 200 && r.json.received === true);
  r = await call(HOSTS.admin.replace(/\.[^.]+$/, '.localhost'), 'GET', '/api/admin/me', undefined, { Cookie: 'panel_shop=%E0%A4%A' });
  check('a cookie that cannot be read does the front no harm', r.status === 401 && await bothReady(), String(r.status));

  // 4. Started again: nothing copied again, nothing lost
  await stopServer();
  startServer({ SEPARATE_SHOPS: '1' });
  await waitFor(bothReady, 'started again');
  check('started again, the shops’ databases are not made again', /Each shop runs on its own database/.test(serverLog) && !/made from the shared one/.test(serverLog)
    && !!(await shopDb.hills.collection('coupons').findOne({ code: 'HILLSONLY5' })));

  // A lost password (scripts/set-password.js, as the deploy runs it): every shop's logins
  await stopServer();
  const reset = spawnSync(process.execPath, ['scripts/set-password.js'], {
    cwd: BACKEND, input: 'a-new-password-1\n', encoding: 'utf8',
    env: { ...process.env, SEPARATE_SHOPS: '1', MONGODB_URI: mongo.getUri(), MONGODB_DB: '', SESSION_SECRET: 'test-only-secret', DATA_DIR },
  });
  const after = async (db, name, email) => bcrypt.compareSync('a-new-password-1', (await db.collection(name).findOne({ email })).password_hash);
  check('a password reset sets every shop’s own logins', reset.status === 0 && await after(shopDb.hills, 'admins', 'admin@kurinjiroots.com') && await after(shopDb.agro, 'admins', 'admin@agrinanban.com')
    && await after(shopDb.hills, 'sellers', 'sales@kurinjiroots.com') && await after(shopDb.agro, 'sellers', 'sales@agrinanban.com') && (await snapshot(shared)) === before, reset.stdout + reset.stderr);
  await client.close();

  await checkSignIn();
}

// MongoDB that asks for sign-in, its shop user given only the shared database (as DEPLOY.md sets it
// up): the shops stay open as one app until the user is given the shops' databases
async function checkSignIn() {
  authMongo = await MongoMemoryServer.create({ auth: { enable: true, customRootName: 'root', customRootPwd: 'root-password',
    extraUsers: [{ createUser: 'kurinjiApp', pwd: 'app-password', roles: [{ role: 'readWrite', db: 'kurinjiroots' }], database: 'kurinjiroots' }] } });
  const { port } = new URL(authMongo.getUri());
  const appUri = `mongodb://kurinjiApp:app-password@127.0.0.1:${port}/kurinjiroots`;
  const rootUri = `mongodb://root:root-password@127.0.0.1:${port}/admin`;
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-split-auth-'));
  try {
    const env = { SEPARATE_SHOPS: '1', MONGODB_URI: appUri, DATA_DIR: dataDir };
    startServer(env);
    await waitFor(async () => (await call('hills', 'GET', '/api/store')).status === 200, 'as one app');
    const front = await call('127.0.0.1', 'GET', '/__shops');
    check('a database user that may not use the shops’ databases: the shops stay open as one app, saying why', !(front.json && front.json.separate)
      && /may not use them: give it access with the MONGODB_ADMIN_URI secret/.test(serverLog), serverLog.split('\n').filter((l) => l.includes('[front]')).join(' | '));
    await stopServer();
    const grant = (input) => spawnSync(process.execPath, ['scripts/grant-shop-dbs.js'], {
      cwd: BACKEND, input, encoding: 'utf8', env: { ...process.env, MONGODB_URI: appUri, MONGODB_DB: '', SEPARATE_SHOPS: '1' },
    });
    let given = grant(`${rootUri}\n`);
    check('a MongoDB admin’s address gives it the shops’ databases', given.status === 0 && /kurinjiApp may now use kurinjiroots_agro and kurinjiroots_hills/.test(given.stdout), given.stdout + given.stderr);
    given = grant(`${rootUri}\n`);
    check('…once', given.status === 0 && /already use/.test(given.stdout), given.stdout + given.stderr);
    given = grant('mongodb://root:wrong-password@127.0.0.1:1/admin\n');
    check('…and a failure never prints the address', given.status === 1 && !given.stderr.includes('wrong-password'), given.stderr.trim());
    startServer(env);
    await waitFor(bothReady, 'apart, with access');
    check('…after which the shops run apart', /The agro shop's own database made from the shared one/.test(serverLog), serverLog.split('\n').filter((l) => l.includes('[front]')).join(' | '));
    await stopServer();
  } finally {
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
}

run()
  .catch((err) => { console.error(err); failures++; })
  .finally(async () => {
    await stopServer();
    if (mongo) await mongo.stop();
    if (authMongo) await authMongo.stop();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks of the shops apart passed');
    process.exit(failures ? 1 : 0);
  });
