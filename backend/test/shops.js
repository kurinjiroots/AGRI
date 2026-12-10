// Checks each shop as a project of its own, as on the live server: the app runs one shop (SHOP), on
// a database of its own filled once from the one both shops shared (IMPORT_FROM,
// config/importShop.js), which is left as it was. Kurinji Roots' app sends the Agro shop's old
// address on to kurinjiagro.com; each signs in only its own shop's logins.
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
for (const name of ['AGRO_URL', 'HILLS_URL', 'ADMIN_URL', 'SELLER_URL', 'API_URL', 'BASE_URL', 'DEFAULT_SITE', 'SHOP', 'MONGODB_DB', 'IMPORT_FROM', 'SEPARATE_SHOPS']) process.env[name] = '';
// …nor mailboxes, WhatsApp numbers, payment or courier accounts, shared or a shop's own
for (const name of ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID',
  'RAZORPAY_TEST_KEY_ID', 'RAZORPAY_TEST_KEY_SECRET', 'RAZORPAY_LIVE_KEY_ID', 'RAZORPAY_LIVE_KEY_SECRET', 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD']) {
  for (const shop of ['', 'AGRO_', 'HILLS_']) process.env[shop + name] = '';
}
const { URLS } = require('../src/config/sites');

const BACKEND = path.join(__dirname, '..');
const PORT = 39900 + Math.floor(Math.random() * 90);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-shops-'));
const HOSTS = Object.fromEntries(Object.entries(URLS).map(([site, url]) => [site, new URL(url).hostname]));
// The Agro shop's address before it was a project of its own
const OLD_AGRO = 'agro.kurinjiroots.com';
const MAIN_PASSWORD = 'main-admin-password';
const SALES_PASSWORD = 'sales-login-password';
// Kurinji Roots' own database on the live server (the deploy's), and the Agro project's
const HILLS_DB = 'kurinjiroots_shop';
const AGRO_DB = 'agrokurinji';

let mongo = null;
let authMongo = null;
let server = null;
let serverLog = '';
let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  (${detail})` : ''}`);
  if (!ok) failures++;
};

// The throwaway MongoDB's address, without a database
let base = '';
function startServer(env) {
  serverLog = '';
  server = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test', SESSION_SECRET: 'test-only-secret', MONGODB_URI: `${base}kurinjiroots`, MONGODB_DB: '',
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

// The exit code of a server that is to refuse to start
function refused() {
  if (server.exitCode !== null) return Promise.resolve(server.exitCode);
  return new Promise((resolve) => {
    const timer = setTimeout(() => { server.kill('SIGINT'); resolve('still running'); }, 30000);
    server.on('exit', (code) => { clearTimeout(timer); resolve(code); });
  });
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
const shopUp = (site) => async () => (await call(site, 'GET', '/api/store')).status === 200;
const logLines = () => serverLog.split('\n').filter((line) => /filled|Could not|copied|IMPORT_FROM/.test(line)).join(' | ');

// ---- The shared database, as the live one was before the shops were separated ----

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

// What the deploy asks before moving Kurinji Roots onto its own database
const ownDatabase = (env, shop, db) => spawnSync(process.execPath, ['scripts/own-database.js', shop, db], {
  cwd: BACKEND, encoding: 'utf8', env: { ...process.env, SESSION_SECRET: 'test-only-secret', DATA_DIR, ...env },
});

async function run() {
  mongo = await MongoMemoryServer.create();
  base = mongo.getUri();
  const client = new MongoClient(base);
  await client.connect();
  const shared = client.db('kurinjiroots');
  const shopDb = { agro: client.db(AGRO_DB), hills: client.db(HILLS_DB) };

  // 1. Both shops in one app on the shared database, as before (and as a computer the store is
  // developed on runs them)
  startServer({});
  await waitFor(shopUp('hills'), 'one app');
  await stopServer();
  const { orders } = await fillShared(shared);
  startServer({});
  await waitFor(shopUp('hills'), 'one app, filled');
  let r = await call(OLD_AGRO, 'GET', '/api/store');
  const atNew = await call('agro', 'GET', '/api/store');
  check('one app for both shops: the Agro shop answers at its old address and at kurinjiagro.com', r.status === 200 && r.json.settings.store_name === 'Kurinji Roots Agro'
    && atNew.json.settings.store_name === 'Kurinji Roots Agro' && HOSTS.agro === 'kurinjiagro.com', `${r.status} ${HOSTS.agro}`);
  await stopServer();
  const before = await snapshot(shared);
  const productsOf = async (db, store) => db.collection('products').countDocuments(store === 'agro' ? { store: { $in: ['agro', null] } } : { store });
  const sharedProducts = { agro: await productsOf(shared, 'agro'), hills: await productsOf(shared, 'hills') };
  const mainHash = (await shared.collection('admins').findOne({ email: 'admin@kurinjiroots.com' })).password_hash;
  const salesHash = (await shared.collection('sellers').findOne({ email: 'sales@kurinjiroots.com' })).password_hash;

  // 2. Whether Kurinji Roots' app can move onto its own database (asked by the deploy)
  let asked = ownDatabase({ MONGODB_URI: `${base}kurinjiroots` }, 'hills', HILLS_DB);
  check('the deploy is told Kurinji Roots can move onto its own database, from the one used now', asked.status === 0 && asked.stdout.trim() === 'ready kurinjiroots'
    && !(await shopDb.hills.listCollections().toArray()).length, (asked.stdout + asked.stderr).trim());
  asked = ownDatabase({ MONGODB_URI: `${base}kurinjiroots`, SHOP: 'hills', MONGODB_DB: HILLS_DB }, 'hills', HILLS_DB);
  check('…and that it is on it already, once it is', asked.status === 0 && asked.stdout.trim() === 'already', asked.stdout.trim());
  asked = ownDatabase({ MONGODB_URI: `${base}kurinjiroots` }, 'hills', 'kurinjiroots');
  check('…never onto the one used now', asked.status === 3 && /^not-yet /.test(asked.stdout), asked.stdout.trim());

  // 3. Kurinji Roots' app on its own database (as the deploy moves it), after a copy cut short
  await shopDb.hills.collection('import_under_way').insertOne({ _id: 'copy', from: 'kurinjiroots' });
  await shopDb.hills.collection('products').insertOne({ id: 1, name: 'left by a copy cut short' });
  const hillsEnv = { SHOP: 'hills', MONGODB_DB: HILLS_DB, IMPORT_FROM: 'kurinjiroots' };
  startServer(hillsEnv);
  await waitFor(shopUp('hills'), 'Kurinji Roots on its own');
  check('Kurinji Roots’ database is filled from the shared one, which is left as it was', /The hills shop's database \(kurinjiroots_shop\) is filled from kurinjiroots/.test(serverLog)
    && (await snapshot(shared)) === before, logLines());
  check('…a copy cut short before being made again', !(await shopDb.hills.collection('products').findOne({ name: 'left by a copy cut short' }))
    && !(await shopDb.hills.listCollections({ name: 'import_under_way' }).toArray()).length);
  const hillsMark = await shopDb.hills.collection('settings').findOne({ _id: 'imported_from' });
  check('…and marked as made from it', !!hillsMark && hillsMark.value.startsWith('kurinjiroots '), JSON.stringify(hillsMark));
  check('…with Kurinji Roots’ products only, all of them', await productsOf(shopDb.hills, 'hills') === sharedProducts.hills && sharedProducts.hills > 0
    && !(await shopDb.hills.collection('products').countDocuments({ store: { $ne: 'hills' } })), JSON.stringify(sharedProducts));
  const orderIds = async (db) => (await db.collection('orders').find({}).toArray()).map((o) => o.id).sort((a, b) => a - b).join();
  const customerEmails = async (db) => (await db.collection('customers').find({}).toArray()).map((c) => c.email).join();
  const codes = async (db) => (await db.collection('coupons').find({}).sort({ code: 1 }).toArray()).map((c) => `${c.code}:${c.store}`).join();
  const logins = async (db, name) => (await db.collection(name).find({}).sort({ email: 1 }).toArray()).map((l) => `${l.email}${l.stores ? `[${l.stores}]` : ''}`).join(' ');
  check('…its orders, customers (with addresses) and discount codes, a code for both shops as its own', await orderIds(shopDb.hills) === String(orders.hills)
    && await customerEmails(shopDb.hills) === 'meena@example.test' && await shopDb.hills.collection('addresses').countDocuments() === 1
    && await codes(shopDb.hills) === 'BOTHSHOPS:hills,HILLSTEN:hills', `${await orderIds(shopDb.hills)} / ${await codes(shopDb.hills)}`);
  const hillsKeys = (await shopDb.hills.collection('settings').find({}).toArray()).map((row) => row._id);
  check('…its own settings and what has been done once, its notification switches as they were', hillsKeys.includes('hills:store_name') && hillsKeys.includes('store_emptied')
    && (await shopDb.hills.collection('settings').findOne({ _id: 'hills:store_name' })).value === 'Kurinji Roots' && (await shopDb.hills.collection('settings').findOne({ _id: 'notify_off:hills' })).value === '["order_shipped"]', String(hillsKeys.length));
  check('…its logins: admin@kurinjiroots.com and its own staff; sales@kurinjiroots.com and its sellers',
    await logins(shopDb.hills, 'admins') === 'admin@kurinjiroots.com hills-staff@example.test[hills]' && await logins(shopDb.hills, 'sellers') === 'both-seller@example.test[hills] sales@kurinjiroots.com',
    `${await logins(shopDb.hills, 'admins')} / ${await logins(shopDb.hills, 'sellers')}`);
  check('…the payouts of a seller of both shops, and that seller’s pickup point', await shopDb.hills.collection('seller_payouts').countDocuments() === 1
    && await shopDb.hills.collection('pickups').countDocuments({ seller_id: { $ne: null } }) === 1 && /payout\(s\) to sellers who sold in both shops are kept with hills/.test(serverLog));
  const sharedCounter = await shared.collection('counters').findOne({ _id: 'orders' });
  check('…and order numbers carrying on from the shared database’s', (await shopDb.hills.collection('counters').findOne({ _id: 'orders' })).seq === sharedCounter.seq);

  r = await call('hills', 'GET', '/api/store');
  check('kurinjiroots.com is Kurinji Roots', r.json.settings.store_name === 'Kurinji Roots');
  r = await call('hills', 'GET', '/api/products');
  check('…listing its own products', Array.isArray(r.json) && r.json.length > 0 && r.json.every((p) => p.store === 'hills'));
  r = await call('hills', 'GET', '/api/store', undefined, { 'X-Store': 'agro' });
  check('…whatever shop a request names', r.json.settings.store_name === 'Kurinji Roots');
  r = await call(OLD_AGRO, 'GET', '/category/seeds?sort=new');
  check('the Agro shop’s old address sends visitors on to kurinjiagro.com, the same page', r.status === 301 && r.headers.location === 'https://kurinjiagro.com/category/seeds?sort=new', `${r.status} ${r.headers.location}`);
  r = await call(`www.${OLD_AGRO}`, 'GET', '/');
  const posted = await call(OLD_AGRO, 'POST', '/webhooks/payment', { payload: {} });
  check('…from www. too, and a payment notification sent there keeps its method', r.status === 301 && r.headers.location === 'https://kurinjiagro.com/'
    && posted.status === 308 && posted.headers.location === 'https://kurinjiagro.com/webhooks/payment', `${r.headers.location} ${posted.status}`);
  r = await call(`agro.kurinjiroots.localhost:${PORT}`, 'GET', '/cart');
  check('…and on this computer, to kurinjiagro.localhost', r.status === 301 && r.headers.location === `http://kurinjiagro.localhost:${PORT}/cart`, r.headers.location);

  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@kurinjiroots.com', password: MAIN_PASSWORD });
  check('admin@kurinjiroots.com signs in to Kurinji Roots alone', r.status === 200 && JSON.stringify(r.json.stores) === '["hills"]' && r.json.main === true, JSON.stringify(r.json));
  r = await call('admin', 'GET', '/api/admin/orders', undefined, { 'X-Store': 'agro' });
  check('…and sees Kurinji Roots’ orders only, whatever shop the panel asks for', r.status === 200 && r.json.map((o) => o.id).join() === String(orders.hills), JSON.stringify(r.json).slice(0, 200));
  r = await call('admin', 'GET', '/api/admin/logins');
  check('…its Logins page lists and adds Kurinji Roots’ logins only', r.status === 200 && JSON.stringify(r.json.stores) === '["hills"]' && r.json.admins.map((a) => a.email).join() === 'admin@kurinjiroots.com,hills-staff@example.test');
  r = await call('admin', 'POST', '/api/admin/logins', { panel: 'admin', store: 'agro', email: 'sneaky@example.test', password: 'sneaky-password' });
  check('…never Agro’s', r.status === 422 && !!r.json.errors.store);
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'HILLSONLY5', store: 'both', type: 'percent', value: 5, audience: 'all' });
  check('a discount code made there is Kurinji Roots’ alone, in its own database', [200, 201].includes(r.status) && (await shopDb.hills.collection('coupons').findOne({ code: 'HILLSONLY5' }))?.store === 'hills'
    && !(await shared.collection('coupons').findOne({ code: 'HILLSONLY5' })), `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  await call('admin', 'POST', '/api/admin/logout');
  r = await call('admin', 'POST', '/api/admin/login', { email: 'agro-staff@example.test', password: 'staff-password' });
  const agroAdminHere = await call('admin', 'POST', '/api/admin/login', { email: 'admin@agrinanban.com', password: MAIN_PASSWORD });
  check('Agro’s logins do not sign in to Kurinji Roots’ panel', r.status === 401 && agroAdminHere.status === 401, `${r.status} ${agroAdminHere.status}`);
  r = await call('seller', 'POST', '/api/seller/login', { email: 'sales@kurinjiroots.com', password: SALES_PASSWORD });
  check('sales@kurinjiroots.com signs in to Kurinji Roots’ seller panel', r.status === 200 && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["hills"]');
  await call('seller', 'POST', '/api/seller/logout');
  r = await call('seller', 'POST', '/api/seller/login', { email: 'agro-seller@example.test', password: 'seller-password' });
  check('…an Agro seller does not', r.status === 401, String(r.status));
  r = await call('seller', 'POST', '/api/seller/login', { email: 'both-seller@example.test', password: 'both-password' });
  check('…a seller of both shops does, to Kurinji Roots', r.status === 200 && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["hills"]');
  await call('seller', 'POST', '/api/seller/logout');
  await stopServer();

  // 4. The Agro project's app on its own database, filled from the shared one (named by its name)
  const agroEnv = { SHOP: 'agro', MONGODB_URI: `${base}${AGRO_DB}`, IMPORT_FROM: 'kurinjiroots' };
  startServer(agroEnv);
  await waitFor(shopUp('agro'), 'Agro on its own');
  check('Agro’s database is filled from the shared one, which is left as it was', /The agro shop's database \(agrokurinji\) is filled from kurinjiroots/.test(serverLog)
    && (await snapshot(shared)) === before, logLines());
  check('…what belongs to no shop is said', /not copied, as no shop's: scratch/.test(serverLog));
  check('…with Agro’s products only, all of them', await productsOf(shopDb.agro, 'agro') === sharedProducts.agro && sharedProducts.agro > 0
    && !(await shopDb.agro.collection('products').countDocuments({ store: { $ne: 'agro' } })));
  check('…and orders, those from before there were two shops being Agro’s', await orderIds(shopDb.agro) === [orders.agro, orders.older].join()
    && (await shopDb.agro.collection('orders').findOne({ id: orders.older })).store === 'agro' && !(await shared.collection('orders').findOne({ id: orders.older })).store, await orderIds(shopDb.agro));
  check('…its customers (with addresses) and discount codes', await customerEmails(shopDb.agro) === 'ravi@example.test' && await shopDb.agro.collection('addresses').countDocuments() === 1
    && await codes(shopDb.agro) === 'AGROTEN:agro,BOTHSHOPS:agro', await codes(shopDb.agro));
  const agroKeys = (await shopDb.agro.collection('settings').find({}).toArray()).map((row) => row._id);
  check('…its own settings and what has been done once', agroKeys.includes('store_name') && agroKeys.includes('store_emptied') && agroKeys.includes('notify_off')
    && !agroKeys.some((key) => key.startsWith('hills:') || key.endsWith(':hills')) && (await shopDb.agro.collection('counters').findOne({ _id: 'orders' })).seq === sharedCounter.seq);
  check('admin logins: admin@agrinanban.com and Agro’s own staff', await logins(shopDb.agro, 'admins') === 'admin@agrinanban.com agro-staff@example.test[agro]', await logins(shopDb.agro, 'admins'));
  const agroAdmin = await shopDb.agro.collection('admins').findOne({ email: 'admin@agrinanban.com' });
  check('…admin@agrinanban.com starting with the password admin@kurinjiroots.com has, under a number of its own', agroAdmin.password_hash === mainHash
    && agroAdmin.id > (await shared.collection('counters').findOne({ _id: 'admins' })).seq && !('made_from' in agroAdmin));
  check('seller logins: sales@agrinanban.com and Agro’s sellers, a seller of both shops among them',
    await logins(shopDb.agro, 'sellers') === 'agro-house@example.test[agro] agro-seller@example.test[agro] both-seller@example.test[agro] sales@agrinanban.com', await logins(shopDb.agro, 'sellers'));
  const agroHouse = await shopDb.agro.collection('sellers').findOne({ email: 'sales@agrinanban.com' });
  check('…sales@agrinanban.com starting with the password sales@kurinjiroots.com has, named after Agro', agroHouse.password_hash === salesHash && agroHouse.house === 1
    && !agroHouse.stores && agroHouse.name === 'Kurinji Roots Agro', JSON.stringify({ name: agroHouse.name, stores: agroHouse.stores }));
  check('…the payouts of its own seller, and the pickup point of the seller of both', await shopDb.agro.collection('seller_payouts').countDocuments() === 1
    && await shopDb.agro.collection('pickups').countDocuments({ seller_id: { $ne: null } }) === 1);

  r = await call('agro', 'GET', '/api/store');
  check('kurinjiagro.com is the Agro shop', r.json.settings.store_name === 'Kurinji Roots Agro');
  r = await call('agro', 'GET', '/api/products');
  check('…listing its own products', Array.isArray(r.json) && r.json.length > 0 && r.json.every((p) => p.store === 'agro'));
  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@agrinanban.com', password: MAIN_PASSWORD });
  check('admin@agrinanban.com signs in to Agro alone', r.status === 200 && JSON.stringify(r.json.stores) === '["agro"]' && r.json.main === true, JSON.stringify(r.json));
  r = await call('admin', 'GET', '/api/admin/orders', undefined, { 'X-Store': 'hills' });
  check('…and sees Agro’s orders only', r.status === 200 && r.json.map((o) => o.id).sort((a, b) => a - b).join() === [orders.agro, orders.older].join(), JSON.stringify(r.json).slice(0, 200));
  r = await call('admin', 'GET', '/api/admin/sellers');
  const sellerList = Array.isArray(r.json.sellers) ? r.json.sellers : [];
  check('…and Agro’s own sellers', r.status === 200 && sellerList.some((s) => s.email === 'agro-seller@example.test') && sellerList.every((s) => JSON.stringify(s.stores) === '["agro"]'), JSON.stringify(sellerList.map((s) => [s.email, s.stores])));
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'AGRONEW', store: 'agro', type: 'percent', value: 5, audience: 'all' });
  check('…and makes a discount code in Agro’s database', [200, 201].includes(r.status) && !!(await shopDb.agro.collection('coupons').findOne({ code: 'AGRONEW' })), String(r.status));
  await call('admin', 'POST', '/api/admin/logout');
  r = await call('admin', 'POST', '/api/admin/login', { email: 'admin@kurinjiroots.com', password: MAIN_PASSWORD });
  check('admin@kurinjiroots.com does not sign in to Agro’s panel', r.status === 401, String(r.status));
  r = await call('admin', 'POST', '/api/admin/login', { email: 'agro-staff@example.test', password: 'staff-password' });
  check('Agro’s own staff login signs in to Agro, without its owner’s pages', r.status === 200 && r.json.main === false && JSON.stringify(r.json.stores) === '["agro"]'
    && (await call('admin', 'GET', '/api/admin/logins')).status === 403, JSON.stringify(r.json));
  await call('admin', 'POST', '/api/admin/logout');
  r = await call('seller', 'POST', '/api/seller/login', { email: 'sales@agrinanban.com', password: SALES_PASSWORD });
  check('sales@agrinanban.com signs in to Agro’s seller panel', r.status === 200 && JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["agro"]');
  await call('seller', 'POST', '/api/seller/logout');
  r = await call('seller', 'POST', '/api/seller/login', { email: 'sales@kurinjiroots.com', password: SALES_PASSWORD });
  check('…sales@kurinjiroots.com does not', r.status === 401, String(r.status));

  // 5. Started again: nothing copied again, nothing lost
  await stopServer();
  startServer(agroEnv);
  await waitFor(shopUp('agro'), 'Agro again');
  check('started again, Agro’s database is not filled again', !/is filled from/.test(serverLog) && !!(await shopDb.agro.collection('coupons').findOne({ code: 'AGRONEW' })), logLines());
  await stopServer();

  // 6. What is never done
  const other = client.db('otherdb');
  await other.collection('products').insertOne({ id: 1, name: 'already here' });
  const otherBefore = await snapshot(other);
  startServer({ SHOP: 'agro', MONGODB_URI: `${base}otherdb`, IMPORT_FROM: 'kurinjiroots' });
  let code = await refused();
  check('a database that has records no copy made is never filled: the server refuses to start, saying why', code === 1 && /otherdb already has records, which no copy made/.test(serverLog)
    && (await snapshot(other)) === otherBefore, `${code} ${logLines()}`);
  startServer({ IMPORT_FROM: 'kurinjiroots', MONGODB_URI: `${base}somewhere` });
  code = await refused();
  check('…nor without SHOP', code === 1 && /IMPORT_FROM is set but SHOP is not/.test(serverLog), String(code));
  startServer({ SHOP: 'agro', IMPORT_FROM: 'kurinjiroots' });
  code = await refused();
  check('…nor from its own database', code === 1 && /IMPORT_FROM names this app's own database/.test(serverLog) && (await snapshot(shared)) === before, `${code} ${logLines()}`);

  // 7. A lost password (scripts/set-password.js, as the deploy runs it): the shop's own logins
  const reset = (env) => spawnSync(process.execPath, ['scripts/set-password.js'], {
    cwd: BACKEND, input: 'a-new-password-1\n', encoding: 'utf8', env: { ...process.env, SESSION_SECRET: 'test-only-secret', DATA_DIR, ...env },
  });
  const isNew = async (db, name, email) => bcrypt.compareSync('a-new-password-1', (await db.collection(name).findOne({ email })).password_hash);
  let done = reset(agroEnv);
  check('a password reset in the Agro project sets admin@agrinanban.com and sales@agrinanban.com', done.status === 0 && await isNew(shopDb.agro, 'admins', 'admin@agrinanban.com')
    && await isNew(shopDb.agro, 'sellers', 'sales@agrinanban.com') && !(await isNew(shopDb.hills, 'admins', 'admin@kurinjiroots.com')), done.stdout + done.stderr);
  done = reset({ ...hillsEnv, MONGODB_URI: `${base}kurinjiroots` });
  check('…in Kurinji Roots’, admin@kurinjiroots.com and sales@kurinjiroots.com, in its own database', done.status === 0 && await isNew(shopDb.hills, 'admins', 'admin@kurinjiroots.com')
    && await isNew(shopDb.hills, 'sellers', 'sales@kurinjiroots.com') && (await snapshot(shared)) === before, done.stdout + done.stderr);
  await client.close();

  await checkSignIn();
}

// MongoDB that asks for sign-in, set up as DEPLOY.md does: Kurinji Roots' user may use only the
// shared database until it is given its own; the Agro project has a user of its own
async function checkSignIn() {
  authMongo = await MongoMemoryServer.create({ auth: { enable: true, customRootName: 'root', customRootPwd: 'root-password',
    extraUsers: [{ createUser: 'kurinjiApp', pwd: 'app-password', roles: [{ role: 'readWrite', db: 'kurinjiroots' }], database: 'kurinjiroots' }] } });
  const { port } = new URL(authMongo.getUri());
  const appUri = `mongodb://kurinjiApp:app-password@127.0.0.1:${port}/kurinjiroots`;
  const root = new MongoClient(`mongodb://root:root-password@127.0.0.1:${port}/admin`);
  await root.connect();
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-shops-auth-'));
  try {
    startServer({ MONGODB_URI: appUri, DATA_DIR: dataDir });
    await waitFor(shopUp('hills'), 'one app, with sign-in');
    await stopServer();
    await fillShared(root.db('kurinjiroots'));
    const before = await snapshot(root.db('kurinjiroots'));

    let asked = ownDatabase({ MONGODB_URI: appUri }, 'hills', HILLS_DB);
    check('with sign-in: until its user may use its own database, Kurinji Roots stays as it is, saying why', asked.status === 3
      && /^not-yet the database user may not use kurinjiroots_shop/.test(asked.stdout) && !/app-password/.test(asked.stdout + asked.stderr), asked.stdout.trim());
    // What the server set-up script does (deploy/setup-server.sh in the Agro project)
    await root.db('kurinjiroots').command({ grantRolesToUser: 'kurinjiApp', roles: [{ role: 'readWrite', db: HILLS_DB }] });
    await root.db('admin').command({ createUser: 'agroApp', pwd: 'agro-password', roles: [{ role: 'readWrite', db: AGRO_DB }, { role: 'read', db: 'kurinjiroots' }] });
    await root.db('admin').command({ createUser: 'agroLimited', pwd: 'limited-password', roles: [{ role: 'readWrite', db: 'agro2' }] });
    asked = ownDatabase({ MONGODB_URI: appUri }, 'hills', HILLS_DB);
    check('…and once it may, it can move', asked.status === 0 && asked.stdout.trim() === 'ready kurinjiroots', asked.stdout.trim());

    startServer({ MONGODB_URI: appUri, DATA_DIR: dataDir, SHOP: 'hills', MONGODB_DB: HILLS_DB, IMPORT_FROM: 'kurinjiroots' });
    await waitFor(shopUp('hills'), 'Kurinji Roots on its own, with sign-in');
    check('…onto its own database, filled from the shared one', /is filled from kurinjiroots/.test(serverLog)
      && await root.db(HILLS_DB).collection('products').countDocuments({ store: 'hills' }) > 0, logLines());
    await stopServer();

    startServer({ MONGODB_URI: `mongodb://agroApp:agro-password@127.0.0.1:${port}/${AGRO_DB}?authSource=admin`, DATA_DIR: dataDir, SHOP: 'agro', IMPORT_FROM: 'kurinjiroots' });
    await waitFor(shopUp('agro'), 'Agro on its own, with sign-in');
    check('the Agro project’s user, allowed only to read the shared database, fills Agro’s from it', /is filled from kurinjiroots/.test(serverLog)
      && await root.db(AGRO_DB).collection('products').countDocuments() > 0 && (await snapshot(root.db('kurinjiroots'))) === before, logLines());
    await stopServer();

    startServer({ MONGODB_URI: `mongodb://agroLimited:limited-password@127.0.0.1:${port}/agro2?authSource=admin`, DATA_DIR: dataDir, SHOP: 'agro', IMPORT_FROM: 'kurinjiroots' });
    const code = await refused();
    check('…and one that may not read it is told so, without its password being shown', code === 1 && /may not use one of the two databases/.test(serverLog)
      && !/limited-password/.test(serverLog), `${code} ${logLines()}`);
  } finally {
    await stopServer();
    await root.close();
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
    console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks of each shop on its own passed');
    process.exit(failures ? 1 : 0);
  });
