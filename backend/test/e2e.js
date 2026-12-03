// End-to-end check of the two shops, the admin and seller panels and the domains.
//
//   npm test          (from backend/; the GitHub pipeline runs it before every deploy)
//
// It starts its own MongoDB (a throwaway one, from mongodb-memory-server) and its own server on
// that fresh, empty database, so your real data is never touched. It works through the API
// exactly as the sites do, telling them apart by domain name, then stops both and cleans up.
// Exits with 1 if any check fails.
// If the frontend has been built (npm run build), it also checks each domain gets its own app.
const { spawn } = require('child_process');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { MongoMemoryServer } = require('mongodb-memory-server');

// The test server always uses the standard addresses, whatever a local .env says
for (const name of ['AGRO_URL', 'HILLS_URL', 'ADMIN_URL', 'SELLER_URL', 'API_URL', 'BASE_URL', 'DEFAULT_SITE']) process.env[name] = '';
// …and no contact details from a local .env, so the admin panel's values count (as on GitHub)
for (const name of ['CONTACT_PHONE', 'CONTACT_EMAIL', 'SALES_EMAIL', 'WHATSAPP_NUMBER']) process.env[name] = '';
const { URLS } = require('../src/config/sites');

const BACKEND = path.join(__dirname, '..');
const DIST = path.join(BACKEND, '..', 'frontend', 'dist');
const PORT = 39000 + Math.floor(Math.random() * 900);
const DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-test-'));
// Photos written by this process (the live-start check) go to the throwaway folder too
process.env.DATA_DIR = DATA_DIR;
const ADMIN = { email: 'test-admin@example.test', password: 'test-admin-password' };
const SELLER = { email: 'test-seller@example.test', password: 'test-seller-password' };
const HOSTS = Object.fromEntries(Object.entries(URLS).map(([site, url]) => [site, new URL(url).hostname]));
const local = (host) => host.replace(/\.[^.]+$/, '.localhost');

let mongo = null;
let server = null;
let serverLog = '';

// A throwaway MongoDB, then the server on it
async function startServer() {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  server = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test', SESSION_SECRET: 'test-only-secret', MONGODB_URI: mongo.getUri(), MONGODB_DB: '',
      ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, PAYMENT_PROVIDER: 'mock', SHIPROCKET_MODE: 'test',
      // No Shiprocket login, whatever the developer's .env holds
      SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk; });
  server.stderr.on('data', (chunk) => { serverLog += chunk; });
}

// ---- Talking to the server as a given domain, with a cookie jar per site ----

const jars = {};
function call(site, method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const host = HOSTS[site] || site;
    const sent = { Host: host, 'X-Requested-With': 'fetch', ...headers };
    if (jars[host]) sent.Cookie = jars[host];
    let data;
    if (body !== undefined) { data = JSON.stringify(body); sent['Content-Type'] = 'application/json'; }
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers: sent }, (res) => {
      const set = res.headers['set-cookie'];
      if (set) jars[host] = set.map((c) => c.split(';')[0]).join('; ');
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

let failures = 0;
const check = (label, ok, detail = '') => {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${label}${detail !== '' ? `  (${detail})` : ''}`);
  if (!ok) failures++;
};

async function waitForServer() {
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`The server stopped while starting:\n${serverLog}`);
    try {
      if ((await call('hills', 'GET', '/api/store')).status === 200) return;
    } catch { /* not listening yet */ }
    await new Promise((r) => setTimeout(r, 200));
  }
  throw new Error(`The server did not start:\n${serverLog}`);
}

// A seller that the store has already approved, written straight into the test database
async function addApprovedSeller() {
  const bcrypt = require('bcryptjs');
  const Seller = require('../src/models/sellerModel');
  const { connect, close } = require('../src/config/db');
  await connect(mongo.getUri());
  await Seller.create({ name: 'Test Seller', email: SELLER.email, approval: 'approved' }, bcrypt.hashSync(SELLER.password, 4));
  await close();
}

async function run() {
  await startServer();
  await waitForServer();
  await addApprovedSeller();
  const HILLS = { 'X-Store': 'hills' };
  const AGRO = { 'X-Store': 'agro' };

  // ---- Admin, on the admin domain ----
  let r = await call('admin', 'POST', '/api/admin/login', ADMIN);
  check('admin signs in on the admin domain', r.status === 200, r.status);

  const agroCatsBefore = (await call('admin', 'GET', '/api/admin/categories', undefined, AGRO)).json;
  const agroProductsBefore = (await call('admin', 'GET', '/api/admin/products', undefined, AGRO)).json;
  const agroName = (await call('agro', 'GET', '/api/store')).json.settings.store_name;

  // Kurinji Roots starts with its sample range (src/config/seed.js), Agro's sample apart
  const hillsCatsBefore = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json;
  const hillsProductsBefore = (await call('admin', 'GET', '/api/admin/products', undefined, HILLS)).json;
  const { HILLS_PRODUCTS } = require('../src/config/seed');
  check('Kurinji Roots starts with its sample spices, tea and coffee',
    hillsProductsBefore.length === HILLS_PRODUCTS.length && hillsProductsBefore.every((p) => p.store === 'hills')
      && ['Nutmeg Flower (Mace)', 'Nilgiri Tea Powder', 'Clove'].every((name) => hillsProductsBefore.some((p) => p.name === name))
      && !agroProductsBefore.some((p) => p.store === 'hills'),
    `${hillsProductsBefore.length} products`);
  const withoutPhoto = hillsProductsBefore.filter((p) => !p.image || p.images.length !== 1).map((p) => p.name);
  check('every Kurinji Roots sample product has its photo', withoutPhoto.length === 0, withoutPhoto.join(', '));
  if (hillsProductsBefore[0] && hillsProductsBefore[0].image) {
    r = await call('hills', 'GET', `/uploads/${hillsProductsBefore[0].image}`);
    check('a sample photo opens on the shop', r.status === 200, r.status);
  }
  // ...and Agro with its range (development only): a photo, full details and the HSN code each, some in pack sizes
  const { AGRO_PRODUCTS } = require('../src/config/seed');
  const agroIncomplete = agroProductsBefore.filter((p) => !p.image || !p.hsn || p.description.length < 150 || p.mrp <= p.price).map((p) => p.name);
  check('Agro starts with its range, every product with a photo and full details',
    agroProductsBefore.length === AGRO_PRODUCTS.length && agroIncomplete.length === 0 && agroProductsBefore.filter((p) => p.variants.length > 1).length >= 8,
    `${agroProductsBefore.length} products; incomplete: ${agroIncomplete.join(', ')}`);
  const agroSlides = (await call('agro', 'GET', '/api/store')).json.banners;
  check('the Agro home page has two banner slides with photos', agroSlides.length === 2 && agroSlides.every((b) => b.image), JSON.stringify(agroSlides.map((b) => b.title)));

  r = await call('admin', 'POST', '/api/admin/categories', { name: 'Hill Honey' }, HILLS);
  check('admin adds a Kurinji Roots category', r.status === 201, JSON.stringify(r.json));
  const hillsCats = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json;
  const honey = hillsCats.find((c) => c.name === 'Hill Honey');
  check('Kurinji Roots has only its own categories', hillsCats.length === hillsCatsBefore.length + 1 && !!honey && hillsCats.every((c) => c.store === 'hills'), `${hillsCats.length}`);
  const agroCatsAfter = (await call('admin', 'GET', '/api/admin/categories', undefined, AGRO)).json;
  check('Agro categories are untouched', agroCatsAfter.length === agroCatsBefore.length, `${agroCatsBefore.length} -> ${agroCatsAfter.length}`);

  r = await call('admin', 'POST', '/api/admin/products', { name: 'No Codes', category_id: honey.id, unit: '500 g', price: '450', stock: '20' }, HILLS);
  check('a product needs its own tax rate, but not a SKU or barcode', r.status === 422 && !!(r.json.errors && r.json.errors.tax_rate && !r.json.errors.sku && !r.json.errors.barcode), JSON.stringify(r.json.errors));
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Wild Hill Honey', category_id: honey.id, unit: '500 g', price: '450', stock: '20', active: '1', sku: 'kr-hon-500 ', barcode: '890 1234 500002', tax_rate: '5' }, HILLS);
  check('admin adds a Kurinji Roots product, its SKU and barcode tidied', r.status === 201 && r.json.store === 'hills' && r.json.sku === 'KR-HON-500' && r.json.barcode === '8901234500002' && r.json.tax_rate === 5,
    `${r.status} ${r.json.store} ${r.json.sku} ${r.json.barcode} ${r.json.tax_rate}`);
  const honeyProduct = r.json;
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Same SKU', price: '10', stock: '1', sku: 'KR-HON-500', barcode: '8901234599999', tax_rate: '5' }, AGRO);
  check('a SKU belongs to one product only, across both shops', r.status === 422 && /already used by "Wild Hill Honey"/.test(r.json.errors && r.json.errors.sku), JSON.stringify(r.json.errors));
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Same Barcode', price: '10', stock: '1', sku: 'AG-OTHER-1', barcode: '8901234500002', tax_rate: '5' }, AGRO);
  check('so does a barcode', r.status === 422 && /already used/.test(r.json.errors && r.json.errors.barcode), JSON.stringify(r.json.errors));
  // Left empty, the SKU and barcode are made: the shop's letters and the product number, and an
  // EAN-13 starting 20 (a business's own range) with a correct last digit. Saving again keeps them.
  const gtinOk = (code) => code.slice(-1) === String((10 - ([...code.slice(0, -1)].reverse().reduce((t, d, i) => t + Number(d) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Coded For Me', price: '10', stock: '1', tax_rate: '0' }, AGRO);
  const autoCoded = r.json;
  check('an empty SKU and barcode are made automatically', r.status === 201 && autoCoded.sku === `KRA-${String(autoCoded.id).padStart(4, '0')}` && /^20\d{11}$/.test(autoCoded.barcode) && gtinOk(autoCoded.barcode),
    `${r.status} ${autoCoded.sku} ${autoCoded.barcode}`);
  r = await call('admin', 'PUT', `/api/admin/products/${autoCoded.id}`, { name: 'Coded For Me', price: '12', stock: '1', tax_rate: '0', sku: '', barcode: '' }, AGRO);
  check('saving it again keeps its codes', r.status === 200 && r.json.sku === autoCoded.sku && r.json.barcode === autoCoded.barcode, `${r.json.sku} ${r.json.barcode}`);
  await call('admin', 'DELETE', `/api/admin/products/${autoCoded.id}`, undefined, AGRO);
  if (agroCatsBefore.length) {
    r = await call('admin', 'POST', '/api/admin/products', { name: 'Wrong shop', category_id: agroCatsBefore[0].id, price: '10', stock: '1' }, HILLS);
    check('an Agro category is refused for a Kurinji Roots product', r.status === 422 && !!(r.json.errors && r.json.errors.category_id), r.status);
  }
  const hillsList = (await call('admin', 'GET', '/api/admin/products', undefined, HILLS)).json;
  const agroList = (await call('admin', 'GET', '/api/admin/products', undefined, AGRO)).json;
  check('admin product lists are per shop', hillsList.length === hillsProductsBefore.length + 1 && agroList.length === agroProductsBefore.length, `hills ${hillsList.length}, agro ${agroList.length}`);

  const hillsSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/settings', { ...hillsSettings, store_name: 'Kurinji Roots Test', shipping_fee: '60', free_shipping_over: '0' }, HILLS);
  check('admin saves Kurinji Roots settings', r.status === 200, JSON.stringify(r.json));
  const hillsStore = (await call('hills', 'GET', '/api/store')).json;
  check('Kurinji Roots shows its own name and delivery fee', hillsStore.settings.store_name === 'Kurinji Roots Test' && hillsStore.settings.shipping_fee === 6000);
  check('Agro keeps its own name', (await call('agro', 'GET', '/api/store')).json.settings.store_name === agroName);

  // ---- A shopper on Kurinji Roots ----
  const shopList = (await call('hills', 'GET', '/api/products')).json;
  check('Kurinji Roots lists only its own products', shopList.length === hillsProductsBefore.length + 1 && shopList.some((p) => p.id === honeyProduct.id) && shopList.every((p) => p.store === 'hills'), `${shopList.length}`);
  check('the product page opens on Kurinji Roots', (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).status === 200);
  check('the product is not found on Agro', (await call('agro', 'GET', `/api/products/${honeyProduct.slug}`)).status === 404);
  const agroProduct = agroList.find((p) => p.active && p.stock > 0 && p.approval === 'approved');
  if (agroProduct) {
    r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 2 }, { id: agroProduct.id, qty: 1 }] });
    check('the Kurinji Roots cart drops an Agro product', r.json.lines.length === 1 && r.json.adjusted === true);
  }

  const email = `shopper-${Date.now()}@example.test`;
  r = await call('hills', 'POST', '/api/account/register', { name: 'Test Shopper', email, password: 'shopper-password', phone: '9876543210' });
  check('a shopper registers', r.status === 201 || r.status === 200, r.status);
  r = await call('hills', 'POST', '/api/account/addresses', { label: 'Home', name: 'Test Shopper', phone: '9876543210', address: '12 Hill Road', address2: 'Charring Cross', city: 'Ooty', state: 'Tamil Nadu', pincode: '643001', billing_same: true, is_default_delivery: true });
  check('the shopper adds an address', r.status === 201 || r.status === 200, r.status);
  const addresses = (await call('hills', 'GET', '/api/account/addresses')).json;
  const addressId = (Array.isArray(addresses) ? addresses : addresses.addresses || [])[0]?.id;

  r = await call('hills', 'POST', '/api/checkout', { address_id: addressId, items: [{ id: honeyProduct.id, qty: 2 }] }, { Origin: URLS.hills });
  check('checkout sends the shopper back to Kurinji Roots after paying', r.status === 200 && String(r.json.url).startsWith(`${URLS.hills}/pay/mock/`), `${r.status} ${r.json.url || JSON.stringify(r.json)}`);
  const token = r.json.token;
  const unpaid = ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).find((o) => o.token === token);
  r = await call('admin', 'POST', `/api/admin/orders/${unpaid && unpaid.id}/verify`, undefined, HILLS);
  check('checking an unpaid order says why it is not paid', r.status === 200 && r.json.payment_status !== 'paid' && r.json.payment_check && r.json.payment_check.paid === false && /not paid/.test(r.json.payment_check.note),
    `${r.status} ${JSON.stringify(r.json.payment_check || r.json)}`);
  r = await call('hills', 'POST', `/api/pay/mock/${token}`);
  check('the test payment completes', r.json.payment_status === 'paid', r.json.payment_status);
  check('the order uses the Kurinji Roots delivery fee', r.json.shipping === 6000, r.json.shipping);
  // Razorpay and Stripe confirm a payment only when its currency is the order's
  check('the order is saved in the store\'s currency', r.json.currency === 'INR', String(r.json.currency));

  const hillsOrders = (await call('hills', 'GET', '/api/account/orders')).json;
  await call('agro', 'POST', '/api/account/login', { email, password: 'shopper-password' });
  const agroOrders = (await call('agro', 'GET', '/api/account/orders')).json;
  check('one account works on both shops and sees each shop\'s own orders', Array.isArray(agroOrders) && agroOrders.length === 0 && hillsOrders.length === 1);

  const adminHills = (await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json;
  const adminAgro = (await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, AGRO)).json;
  check('the order shows in admin under Kurinji Roots only', adminHills.length === 1 && !adminAgro.some((o) => o.token === token));

  // ---- Lists searched, filtered and paged by the server ----
  const placed = adminHills[0];
  r = await call('admin', 'GET', `/api/admin/orders?filter=all&page=0&limit=1&q=${encodeURIComponent(placed.order_no.toLowerCase())}`, undefined, HILLS);
  check('the admin order list is searched by the server, a page at a time', r.status === 200 && r.json.total === 1 && r.json.all === 1 && r.json.rows.length === 1
    && r.json.rows[0].id === placed.id && r.json.page === 0 && r.json.limit === 1 && r.json.rows[0].items === undefined, JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'GET', '/api/admin/orders?filter=all&page=0&q=kr-hon-500', undefined, HILLS);
  check('an order is found by the SKU of what is in it', r.json.total === 1, r.json.total);
  r = await call('admin', 'GET', '/api/admin/orders?filter=all&page=0&q=nothing-like-this', undefined, HILLS);
  check('a search that finds nothing still says how many there are', r.json.total === 0 && r.json.rows.length === 0 && r.json.all === 1, JSON.stringify(r.json));
  r = await call('admin', 'GET', '/api/admin/orders?filter=all&page=9&limit=10', undefined, HILLS);
  check('a page past the end gives the last page there is', r.json.page === 0 && r.json.rows.length === 1, r.json.page);
  r = await call('admin', 'GET', '/api/admin/products?page=0&limit=2&q=wild%20honey', undefined, HILLS);
  check('the admin product list is searched by the server', r.json.rows.some((p) => p.id === honeyProduct.id) && r.json.rows.length <= 2 && r.json.total < r.json.all && r.json.all === hillsProductsBefore.length + 1 && typeof r.json.on_sale === 'number',
    JSON.stringify(r.json && { total: r.json.total, all: r.json.all }));
  r = await call('admin', 'GET', '/api/admin/products?page=0&q=kr-hon', undefined, HILLS);
  check('a product is found by its SKU', r.json.rows.some((p) => p.id === honeyProduct.id));
  r = await call('admin', 'GET', `/api/admin/products?page=0&category=${honey.id}&show=active`, undefined, HILLS);
  check('the product filters are applied by the server', r.json.rows.some((p) => p.id === honeyProduct.id) && r.json.rows.every((p) => p.category_id === honey.id && p.active));
  r = await call('admin', 'GET', '/api/admin/products?page=0&show=hidden&q=wild', undefined, HILLS);
  check('a filter and a search together', r.json.total === 0, r.json.total);
  const dash = (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json;
  check('the Kurinji Roots dashboard counts its sale', dash.paidOrders === 1 && dash.toFulfil === 1 && dash.products === hillsProductsBefore.length + 1, `paid ${dash.paidOrders}, to ship ${dash.toFulfil}, products ${dash.products}`);

  r = await call('hills', 'POST', '/api/account/support', { topic: 'Order', subject: 'Where is it?', body: 'Checking on my honey order' });
  check('a support request is raised on Kurinji Roots', r.status === 201 && r.json.store === 'hills', r.status);
  const supportHills = (await call('admin', 'GET', '/api/admin/support?status=open', undefined, HILLS)).json;
  const supportAgro = (await call('admin', 'GET', '/api/admin/support?status=open', undefined, AGRO)).json;
  check('the support request shows under Kurinji Roots only', supportHills.some((t) => t.subject === 'Where is it?') && !supportAgro.some((t) => t.subject === 'Where is it?'));
  r = await call('admin', 'GET', '/api/admin/support?status=open&page=0&q=honey%20checking', undefined, HILLS);
  check('support requests are searched by the server, their messages too', r.json.total === 1 && r.json.rows[0].subject === 'Where is it?' && r.json.rows[0].customer_email === email, JSON.stringify(r.json).slice(0, 160));

  // ---- A seller, on the seller domain ----
  r = await call('seller', 'POST', '/api/seller/login', SELLER);
  check('a seller signs in on the seller domain', r.status === 200, r.status);
  const TEA_CODES = { sku: 'SL-TEA-1', barcode: '8901234509991', tax_rate: '5' };
  r = await call('seller', 'POST', '/api/seller/products', { store: 'hills', name: 'Hill Tea', category_id: honey.id, price: '200', stock: '5', ...TEA_CODES });
  check('the seller adds a Kurinji Roots product, waiting for approval', r.status === 201 && r.json.store === 'hills' && r.json.approval === 'pending', `${r.status}`);
  const sellerProduct = r.json;
  r = await call('seller', 'POST', '/api/seller/products', { store: 'agro', name: 'Mismatch', category_id: honey.id, price: '1', stock: '1' });
  check('the seller cannot use a Kurinji Roots category for Agro', r.status === 422, r.status);
  r = await call('seller', 'GET', '/api/seller/products?page=0&q=tea');
  check("the seller's products are searched by the server", r.json.total === 1 && r.json.rows[0].name === 'Hill Tea' && r.json.on_sale === 0, JSON.stringify(r.json).slice(0, 160));
  r = await call('seller', 'GET', '/api/seller/orders?page=0&status=processing');
  check("the seller's orders come a page at a time, with how many are at each status", r.status === 200 && Array.isArray(r.json.rows) && r.json.counts && r.json.counts.all === 0, JSON.stringify(r.json));
  check('the waiting product is counted under Kurinji Roots', (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.pendingProducts === 1);
  r = await call('seller', 'PUT', `/api/seller/products/${sellerProduct.id}`, { store: 'agro', name: 'Hill Tea', category_id: '', price: '200', stock: '5', ...TEA_CODES });
  check('the seller can move a product to Agro, keeping its own SKU', r.status === 200 && r.json.store === 'agro' && r.json.sku === 'SL-TEA-1', `${r.status} ${JSON.stringify(r.json.errors || '')}`);

  // ---- The rest of the API, each endpoint once ----
  const order = adminHills[0];
  r = await call('admin', 'GET', '/api/admin/dashboard/period?days=30', undefined, HILLS);
  check('dashboard period figures', r.status === 200 && r.json.orders === 1 && r.json.revenue === order.total && r.json.series.length >= 7, `${r.status} orders ${r.json.orders}`);
  r = await call('admin', 'GET', '/api/admin/orders/counts', undefined, HILLS);
  check('order counts per filter', r.status === 200 && r.json.total === 1 && r.json.processing === 1 && r.json.paid === 1, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS);
  check('one order with its lines', r.status === 200 && r.json.items.length === 1 && r.json.items[0].quantity === 2 && r.json.invoice === null);
  check('each order line keeps the SKU and barcode it was sold under', r.json.items[0].sku === 'KR-HON-500' && r.json.items[0].barcode === '8901234500002', JSON.stringify(r.json.items[0]).slice(0, 200));
  r = await call('admin', 'GET', '/api/admin/shipping/status', undefined, HILLS);
  check('Shiprocket test mode without a login says what to add', r.status === 200 && r.json.test === true && r.json.ok === true && /No Shiprocket API login/.test(r.json.message), JSON.stringify(r.json).slice(0, 160));
  const stockAfterSale = (await call('admin', 'GET', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS)).json.stock;
  check('paying takes the stock out', stockAfterSale === 18, stockAfterSale);
  r = await call('admin', 'POST', `/api/admin/orders/${order.id}/shipment`, undefined, HILLS);
  check('a shipment is entered (Shiprocket test mode)', r.status === 200 && !!r.json.shiprocket_shipment_id, `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  r = await call('admin', 'POST', `/api/admin/orders/${order.id}/shipment/awb`, undefined, HILLS);
  check('a courier is booked and the order is shipped, with an invoice', r.status === 200 && r.json.status === 'shipped' && !!r.json.awb && !!r.json.invoice, `${r.status} ${r.json.status}`);
  r = await call('hills', 'GET', `/api/orders/${token}`);
  check('the shopper sees the order shipped, with its invoice', r.status === 200 && r.json.status === 'shipped' && !!r.json.invoice && r.json.items.every((l) => l.commission === undefined));
  r = await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'cancelled' }, HILLS);
  const stockAfterCancel = (await call('admin', 'GET', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS)).json.stock;
  check('cancelling a paid order puts the stock back', r.status === 200 && r.json.status === 'cancelled' && stockAfterCancel === 20, `${r.json.status} stock ${stockAfterCancel}`);

  r = await call('admin', 'GET', '/api/admin/customers');
  const shopper = Array.isArray(r.json) && r.json.find((c) => c.email === email);
  check('customers list with their figures', r.status === 200 && !!shopper && shopper.order_count === 1 && shopper.city === 'Ooty', JSON.stringify(shopper));
  r = await call('admin', 'GET', `/api/admin/customers/${shopper.id}`);
  check('one customer with their orders', r.status === 200 && JSON.stringify(r.json).includes(token));
  r = await call('admin', 'GET', '/api/admin/customers?page=0&q=ooty');
  check('a customer is found by the town they live in', r.json.total >= 1 && r.json.rows.some((c) => c.id === shopper.id && c.order_count === 1), JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'GET', `/api/admin/orders?customer=${shopper.id}&filter=all&page=0`, undefined, AGRO);
  check("a customer's orders in both shops, a page at a time", r.json.total === 1 && r.json.rows[0].token === token, r.json.total);

  r = await call('admin', 'POST', '/api/admin/banners', { title: 'Second slide', text: 'More from the hills', button_text: 'Shop', button_link: '/shop' }, HILLS);
  const banner = r.json;
  check('a banner is added', r.status === 201 && banner.store === 'hills', r.status);
  const slides = (await call('admin', 'GET', '/api/admin/banners', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/banners/order', { ids: slides.map((b) => b.id).reverse() }, HILLS);
  check('banners are reordered', r.status === 200 && r.json[0].id === banner.id, r.status);
  check('the shop shows both slides', (await call('hills', 'GET', '/api/store')).json.banners.length === slides.length);
  r = await call('admin', 'DELETE', `/api/admin/banners/${banner.id}`, undefined, HILLS);
  check('a banner is deleted', r.status === 200 && (await call('admin', 'GET', '/api/admin/banners', undefined, HILLS)).json.length === slides.length - 1);
  check('an Agro banner cannot be changed from Kurinji Roots', (await call('admin', 'DELETE', `/api/admin/banners/${(await call('admin', 'GET', '/api/admin/banners', undefined, AGRO)).json[0].id}`, undefined, HILLS)).status === 404);

  r = await call('admin', 'PUT', `/api/admin/categories/${honey.id}`, { name: 'Hill Honey & Jams' }, HILLS);
  check('a category is renamed', r.status === 200);
  await call('admin', 'POST', '/api/admin/categories', { name: 'Raw Honey', parent_id: honey.id }, HILLS);
  const withSub = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json;
  check('a subcategory is added', withSub.length === hillsCatsBefore.length + 2 && withSub.some((c) => c.parent_id === honey.id));
  r = await call('admin', 'GET', '/api/admin/categories?page=0&q=jams', undefined, HILLS);
  check('categories are searched by the server, each with the ones above it in its path', r.json.total === 2 && r.json.all === withSub.length && r.json.rows[0].name === 'Hill Honey & Jams'
    && r.json.rows[0].inside === 1 && r.json.rows[1].depth === 1 && r.json.rows[1].path === 'Hill Honey & Jams › Raw Honey', JSON.stringify(r.json).slice(0, 200));

  for (const [query, label] of [['q=honey', 'search'], [`category=${honey.slug}`, 'a category'], ['sort=price_asc', 'sorted by price'], ['sort=name', 'sorted by name'], ['featured=1', 'featured'], [`ids=${honeyProduct.id}`, 'by id']]) {
    r = await call('hills', 'GET', `/api/products?${query}`);
    check(`the shop lists products: ${label}`, r.status === 200 && Array.isArray(r.json), r.status);
  }
  r = await call('agro', 'GET', '/api/products?sort=price_desc');
  check('Agro lists its products most expensive first', r.json.length > 1 && r.json[0].price >= r.json[r.json.length - 1].price);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643001&product=${honeyProduct.id}&qty=1`);
  check('the delivery check answers for a pincode', r.status === 200 && r.json.pincode === '643001', r.status);

  r = await call('hills', 'PUT', '/api/account', { name: 'Test Shopper Two', phone: '9876543211' });
  check('the shopper changes their name', r.status === 200, r.status);
  const address = (await call('hills', 'GET', '/api/account/addresses')).json;
  const firstAddress = (Array.isArray(address) ? address : address.addresses)[0];
  r = await call('hills', 'POST', '/api/account/addresses', { label: 'Work', name: 'Test Shopper', phone: '9876543210', address: '4 Tea Estate Road', address2: 'Coonoor', city: 'Coonoor', state: 'Tamil Nadu', pincode: '643101', billing_same: true, is_default: true });
  const book = (await call('hills', 'GET', '/api/account/addresses')).json;
  const entries = Array.isArray(book) ? book : book.addresses;
  check('a second address becomes the default', r.status === 201 && entries.length === 2 && entries.filter((a) => a.is_default).length === 1 && entries[0].city === 'Coonoor', JSON.stringify(entries.map((a) => [a.city, a.is_default])));
  r = await call('hills', 'DELETE', `/api/account/addresses/${entries[0].id}`);
  const after = (await call('hills', 'GET', '/api/account/addresses')).json;
  const left = Array.isArray(after) ? after : after.addresses;
  check('deleting the default makes the other one the default', r.status === 200 && left.length === 1 && left[0].id === firstAddress.id && !!left[0].is_default);

  const ticket = supportHills.find((t) => t.subject === 'Where is it?');
  r = await call('admin', 'POST', `/api/admin/support/${ticket.id}/messages`, { body: 'It is on its way.' }, HILLS);
  check('admin replies to a support request', r.status === 200 && r.json.status === 'answered' && r.json.messages.length === 2, r.status);
  r = await call('hills', 'GET', `/api/account/support/${ticket.id}`);
  check('the shopper sees the reply', r.status === 200 && r.json.messages[1].author === 'admin');
  r = await call('hills', 'POST', `/api/account/support/${ticket.id}/close`);
  check('the shopper closes the request', r.status === 200 && r.json.status === 'closed');

  for (const page of ['dashboard', 'orders', 'earnings', 'products']) {
    r = await call('seller', 'GET', `/api/seller/${page}`);
    check(`the seller panel: ${page}`, r.status === 200, r.status);
  }
  const sellers = (await call('admin', 'GET', '/api/admin/sellers')).json;
  const seller = sellers.sellers.find((s) => s.email === SELLER.email);
  check('admin lists sellers with their figures', !!seller && seller.products === 1 && seller.money && seller.money.due === 0);
  r = await call('admin', 'POST', `/api/admin/sellers/${seller.id}/payouts`, { amount: '100', note: 'Test payout' });
  check('admin cannot pay a seller more than they are owed', r.status === 422, r.status);
  r = await call('admin', 'GET', `/api/admin/sellers/${seller.id}`);
  check('one seller with their products and payouts', r.status === 200 && r.json.products.length === 1 && Array.isArray(r.json.payouts), r.status);

  // ---- Pack sizes ----
  r = await call('admin', 'POST', '/api/admin/products', {
    name: 'Hill Pepper in Sizes', category_id: honey.id, active: '1', description: 'Pepper in two pack sizes.', tax_rate: '5',
    variants: [{ label: '50 g', price: '60', mrp: '70', stock: '5', sku: 'KR-PEP-50', barcode: '8901234500050' }, { label: '100 g', price: '110', stock: '3', weight: '120', sku: 'KR-PEP-100', barcode: '8901234500100' }],
  }, HILLS);
  const sized = r.json;
  const [small, large] = sized.variants || [];
  check('a product is added in pack sizes; it lists from the lowest price, with all the stock',
    r.status === 201 && sized.variants.length === 2 && sized.price === 6000 && sized.mrp === 7000 && sized.unit === '50 g' && sized.stock === 8 && !!small.id && !!large.id,
    `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Bad Sizes', category_id: honey.id, variants: [{ label: '1 kg', price: '100', mrp: '50', stock: '1' }] }, HILLS);
  check('a size whose MRP is below its price is refused', r.status === 422 && /MRP/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Sizes Without Codes', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1' }, { label: '5 kg bag', price: '450', stock: '1', sku: 'MY-OWN-5' }] }, HILLS);
  const autoSizes = r.json.variants || [];
  check('each size gets its own SKU and barcode, unless one is typed', r.status === 201 && autoSizes[0].sku === `KR-${String(r.json.id).padStart(4, '0')}-1KG` && autoSizes[1].sku === 'MY-OWN-5'
    && /^20\d{11}$/.test(autoSizes[0].barcode) && /^20\d{11}$/.test(autoSizes[1].barcode) && autoSizes[0].barcode !== autoSizes[1].barcode && r.json.sku === '',
    `${r.status} ${JSON.stringify(autoSizes.map((z) => [z.sku, z.barcode]))}`);
  if (r.json.id) await call('admin', 'DELETE', `/api/admin/products/${r.json.id}`, undefined, HILLS);
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Sizes Sharing a SKU', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1', sku: 'X-1', barcode: '11112222' }, { label: '2 kg', price: '180', stock: '1', sku: 'x-1', barcode: '11113333' }] }, HILLS);
  check('two sizes cannot share a SKU', r.status === 422 && /another size/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Size Taking a Product SKU', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1', sku: 'KR-HON-500', barcode: '11114444' }] }, HILLS);
  check('a size cannot take another product\'s SKU', r.status === 422 && /Wild Hill Honey/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: large.id, qty: 2 }, { id: sized.id, variant: small.id, qty: 1 }] });
  check('each size is its own cart line at its own price', r.json.lines.length === 2 && r.json.subtotal === 28000
    && r.json.lines.some((l) => l.product.variant_id === large.id && l.product.unit === '100 g' && l.total === 22000), `${r.json.subtotal}`);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, qty: 1 }] });
  check('a product with sizes cannot be bought without choosing one', r.json.lines.length === 0 && r.json.adjusted === true);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643001&product=${sized.id}&variant=${large.id}&qty=1`);
  check('the delivery check works for a pack size', r.status === 200, r.status);

  // ---- Discount codes ----
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'hills10', type: 'percent', value: '10', min_order: '100', store: 'hills' }, HILLS);
  check('admin adds a discount code', r.status === 201 && r.json.code === 'HILLS10' && r.json.min_order === 10000, `${r.status} ${JSON.stringify(r.json)}`);
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'HILLS10', type: 'amount', value: '5' }, HILLS);
  check('a code cannot be added twice', r.status === 422 && !!r.json.errors.code);
  await call('admin', 'POST', '/api/admin/coupons', { code: 'BIGORDER', type: 'amount', value: '50', min_order: '1000', store: 'hills' }, HILLS);
  await call('admin', 'POST', '/api/admin/coupons', { code: 'AGROONLY', type: 'percent', value: '5', store: 'agro' }, HILLS);
  const sizedCart = [{ id: sized.id, variant: large.id, qty: 2 }, { id: sized.id, variant: small.id, qty: 1 }];
  r = await call('hills', 'POST', '/api/cart', { items: sizedCart, coupon: 'hills10' });
  check('a code takes its discount off the cart', r.json.coupon && r.json.coupon.valid && r.json.discount === 2800 && r.json.total === 28000 - 2800 + 6000,
    `${JSON.stringify(r.json.coupon)} total ${r.json.total}`);
  check('the discount is spread over the lines', r.json.lines.reduce((sum, l) => sum + l.discount, 0) === 2800);
  r = await call('hills', 'POST', '/api/cart', { items: sizedCart, coupon: 'BIGORDER' });
  check('a code below its minimum order says how much more to add', r.json.coupon && !r.json.coupon.valid && /more/.test(r.json.coupon.message) && r.json.discount === 0, JSON.stringify(r.json.coupon));
  r = await call('hills', 'POST', '/api/cart', { items: sizedCart, coupon: 'AGROONLY' });
  check('another shop\'s code does not work', r.json.coupon && !r.json.coupon.valid);
  r = await call('hills', 'POST', '/api/cart', { items: sizedCart, coupon: 'NOSUCHCODE' });
  check('an unknown code is refused', r.json.coupon && !r.json.coupon.valid && r.json.discount === 0);

  // ---- Reviews: only after buying ----
  r = await call('hills', 'POST', `/api/products/${sized.slug}/reviews`, { rating: 5, body: 'I have not bought this yet' });
  check('a shopper cannot review what they have not bought', r.status === 403, r.status);

  const shopperAddress = (await call('hills', 'GET', '/api/account/addresses')).json[0].id;
  r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: sizedCart, coupon: 'HILLS10' }, { Origin: URLS.hills });
  check('checkout takes the discount code', r.status === 200, `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  const sizedToken = r.json.token;
  r = await call('hills', 'POST', `/api/pay/mock/${sizedToken}`);
  check('the order is paid with its discount and sizes', r.json.payment_status === 'paid' && r.json.discount === 2800 && r.json.coupon_code === 'HILLS10'
    && r.json.total === 31200 && r.json.items.some((l) => l.variant_id === large.id && l.unit === '100 g' && l.quantity === 2), `${r.json.total} ${r.json.discount}`);
  r = await call('admin', 'GET', `/api/admin/products/${sized.id}`, undefined, HILLS);
  const sizesAfter = Object.fromEntries((r.json.variants || []).map((s) => [s.label, s.stock]));
  check('paying takes each size\'s stock', sizesAfter['100 g'] === 1 && sizesAfter['50 g'] === 4 && r.json.stock === 5, JSON.stringify(sizesAfter));
  r = await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS);
  check('the code counts its use once the order is paid', (r.json.find((c) => c.code === 'HILLS10') || {}).used === 1);

  await call('admin', 'POST', '/api/admin/coupons', { code: 'ONCEONLY', type: 'amount', value: '5', once_per_customer: '1', store: 'both' }, HILLS);
  r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: [{ id: sized.id, variant: small.id, qty: 1 }], coupon: 'ONCEONLY' }, { Origin: URLS.hills });
  await call('hills', 'POST', `/api/pay/mock/${r.json.token}`);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: small.id, qty: 1 }], coupon: 'ONCEONLY' });
  check('a once-per-customer code cannot be used twice', r.json.coupon && !r.json.coupon.valid && /already/.test(r.json.coupon.message), JSON.stringify(r.json.coupon));

  r = await call('hills', 'GET', `/api/products/${sized.slug}/reviews`);
  check('a buyer may review the product', r.json.can_review === true && r.json.summary.count === 0);
  r = await call('hills', 'POST', `/api/products/${sized.slug}/reviews`, { rating: 7 });
  check('a review needs 1 to 5 stars', r.status === 422 && !!r.json.errors.rating);
  r = await call('hills', 'POST', `/api/products/${sized.slug}/reviews`, { rating: 4, title: 'Fresh', body: 'Fresh and aromatic, well packed.' });
  // Shown with their first name and initial only ("Test Shopper Two" -> "Test T.")
  check('a buyer reviews the product', r.status === 201 && r.json.rating === 4 && r.json.name === 'Test T.', `${r.status} ${JSON.stringify(r.json)}`);
  r = await call('hills', 'POST', `/api/products/${sized.slug}/reviews`, { rating: 5, title: 'Even better', body: 'Ordered again, still excellent.' });
  r = await call('hills', 'GET', `/api/products/${sized.slug}/reviews`);
  check('changing the review keeps one review per buyer', r.json.summary.count === 1 && r.json.summary.rating === 5 && r.json.reviews[0].title === 'Even better' && r.json.reviews[0].customer_id === undefined);
  r = await call('hills', 'GET', `/api/products/${sized.slug}`);
  check('the product shows its stars', r.json.rating === 5 && r.json.rating_count === 1, `${r.json.rating} ${r.json.rating_count}`);
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${sized.slug}`)}`);
  const sizedData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , t]) => JSON.parse(t)).find((d) => d['@type'] === 'Product');
  check('Google gets the stars and the price range of the sizes', !!sizedData && sizedData.aggregateRating.ratingValue === 5 && sizedData.offers['@type'] === 'AggregateOffer'
    && sizedData.offers.lowPrice === '60.00' && sizedData.offers.highPrice === '110.00');
  r = await call('hills', 'GET', '/api/reviews');
  check('the shop\'s latest reviews come with their product, for the home page', r.json.length === 1 && r.json[0].product.slug === sized.slug && r.json[0].customer_id === undefined, JSON.stringify(r.json).slice(0, 120));
  check('another shop does not show them', (await call('agro', 'GET', '/api/reviews')).json.length === 0);
  r = await call('admin', 'GET', '/api/admin/reviews', undefined, HILLS);
  const review = (r.json || []).find((x) => x.product_id === sized.id);
  check('admin sees the review with its product', !!review && review.product_name === 'Hill Pepper in Sizes');
  r = await call('admin', 'GET', '/api/admin/reviews?page=0&q=pepper', undefined, HILLS);
  check('reviews are searched by the server, by product name too', r.json.total === 1 && r.json.rows[0].id === review.id, JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'hidden' }, HILLS);
  check('admin hides a review and the stars follow', r.status === 200 && (await call('hills', 'GET', `/api/products/${sized.slug}`)).json.rating_count === 0);

  // ---- Contact details ----
  r = await call('agro', 'GET', '/api/store');
  check("without contact details anywhere, the business's own are shown", r.json.settings.contact_phone === '9487617625'
    && r.json.settings.contact_email === 'info@kurinjiroots.com' && r.json.settings.sales_email === 'sales@kurinjiroots.com', JSON.stringify([r.json.settings.contact_phone, r.json.settings.contact_email, r.json.settings.sales_email]));

  // ---- WhatsApp chat number ----
  const hillsSettingsNow = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/settings', { ...hillsSettingsNow, whatsapp: '98765 43210' }, HILLS);
  check('each shop has its WhatsApp chat number', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.whatsapp === '9876543210'
    && (await call('agro', 'GET', '/api/store')).json.settings.whatsapp !== '9876543210', JSON.stringify(r.json).slice(0, 120));
  r = await call('admin', 'PUT', '/api/admin/settings', { ...hillsSettingsNow, whatsapp: '12345' }, HILLS);
  check('a WhatsApp number must be a mobile number', r.status === 422 && !!r.json.errors.whatsapp);

  // ---- Each part of the API only on its own domain ----
  check('admin sign-in is refused on a shop domain', (await call('hills', 'POST', '/api/admin/login', ADMIN)).status === 404);
  check('the seller API is refused on the admin domain', (await call('admin', 'GET', '/api/seller/me')).status === 404);
  r = await call('api', 'GET', '/');
  check('the API domain answers', r.status === 200 && r.json.ok === true, r.status);

  // ---- Search engines (src/seo.js) ----
  r = await call('hills', 'GET', '/robots.txt');
  check('Kurinji Roots robots.txt points to its sitemap', r.status === 200 && r.text.includes(`Sitemap: ${URLS.hills}/sitemap.xml`) && !/Disallow: \/api/.test(r.text), r.status);
  r = await call('admin', 'GET', '/robots.txt');
  check('the admin panel is kept out of search', /Disallow: \/\s*$/.test(r.text) && r.headers['x-robots-tag'] === 'noindex, nofollow');
  check('the seller panel and the API are kept out of search', (await call('seller', 'GET', '/robots.txt')).text.includes('Disallow: /')
    && (await call('api', 'GET', '/')).headers['x-robots-tag'] === 'noindex, nofollow');
  r = await call('hills', 'GET', '/sitemap.xml');
  const agroSlugs = agroList.map((p) => p.slug);
  check('the Kurinji Roots sitemap lists its products and not Agro\'s', r.status === 200 && r.text.includes(`<loc>${URLS.hills}/product/${honeyProduct.slug}</loc>`)
    && r.text.includes('<image:loc>') && !agroSlugs.some((slug) => r.text.includes(`/product/${slug}<`)), r.status);
  check('only the shops have a sitemap', (await call('admin', 'GET', '/sitemap.xml')).status === 404);
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${honeyProduct.slug}`)}`);
  const tag = (key) => (r.json.tags || []).find(([, attrs]) => attrs.name === key || attrs.property === key || attrs.rel === key);
  const productData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , text]) => JSON.parse(text)).find((d) => d['@type'] === 'Product');
  check('a product page has its own title, description and canonical address', r.status === 200 && r.json.title === `${honeyProduct.name} – Kurinji Roots Test`
    && !!tag('description') && tag('canonical')[1].href === `${URLS.hills}/product/${honeyProduct.slug}` && tag('robots')[1].content.startsWith('index'), JSON.stringify(r.json.title));
  check('a product page has Google product data with its price', !!productData && productData.offers.price === (honeyProduct.price / 100).toFixed(2) && productData.offers.priceCurrency === 'INR');
  check('Google product data carries the SKU and barcode', !!productData && productData.sku === 'KR-HON-500' && productData.gtin === '8901234500002', JSON.stringify(productData && [productData.sku, productData.gtin]));
  r = await call('hills', 'GET', '/api/meta?path=%2Fproduct%2Fno-such-product');
  check('a missing product is "not found" for search engines', r.json.status === 404 && tag('robots')[1].content.startsWith('noindex'));
  r = await call('hills', 'GET', '/api/meta?path=%2Fcart');
  check('the cart is kept out of search', r.json.status === 200 && tag('robots')[1].content.startsWith('noindex'));
  r = await call(`www.${HOSTS.hills}`, 'GET', '/shop?category=x');
  check('www addresses go to the main domain', r.status === 301 && r.headers.location.endsWith(`//${HOSTS.hills}/shop?category=x`), `${r.status} ${r.headers.location}`);
  if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
    r = await call('hills', 'GET', `/product/${honeyProduct.slug}`);
    check('the product page is sent with its title and product data in it', r.status === 200 && r.text.includes(`<title>${honeyProduct.name} – Kurinji Roots Test</title>`)
      && r.text.includes('application/ld+json') && r.text.includes('og:image'), r.status);
    check('a page that does not exist is sent as 404', (await call('hills', 'GET', '/no-such-page')).status === 404);
  }

  // ---- Each domain gets its own app (once the frontend is built) ----
  if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
    const entry = (site) => (/assets\/index-[\w-]+\.js/.exec(fs.readFileSync(path.join(DIST, site, 'index.html'), 'utf8')) || [])[0];
    for (const site of ['hills', 'agro', 'admin', 'seller']) {
      for (const host of [HOSTS[site], local(HOSTS[site])]) {
        // A page every site has (on the shops an unknown address is a 404, still with the app)
        r = await call(host, 'GET', '/about');
        check(`${host} serves the ${site} app`, r.status === 200 && r.text.includes(entry(site)), r.status);
      }
    }
  } else {
    console.log('(frontend not built: skipped the checks that each domain gets its own app)');
  }

  await checkLiveStart();
  await checkAgroRefresh();
}

// A first start on the live server (NODE_ENV=production), on a second empty database: Kurinji
// Roots gets its sample range, Agro stays empty, and starting again adds nothing twice.
async function checkLiveStart() {
  const { connect, close, col } = require('../src/config/db');
  const saved = { NODE_ENV: process.env.NODE_ENV, ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD };
  Object.assign(process.env, { NODE_ENV: 'production', ADMIN_EMAIL: 'live-admin@example.test', ADMIN_PASSWORD: 'live-admin-password' });
  try {
    await connect(mongo.getUri('live-start'));
    const bootstrap = require('../src/config/bootstrap');
    const counts = async () => Promise.all(['hills', 'agro'].map((store) => col('products').countDocuments({ store })));
    // A database from before the rename: the Agro shop and a banner still carry the old name
    await col('settings').insertOne({ _id: 'store_name', value: 'Agrinanban' });
    await col('banners').insertOne({ id: 9001, store: 'agro', title: 'Agrinanban', active: 1, sort: 0 });
    await bootstrap();
    const agroName = (await col('settings').findOne({ _id: 'store_name' })).value;
    const bannerTitle = (await col('banners').findOne({ id: 9001 })).title;
    // Contact details set in .env are used in both shops, whatever is saved
    const Setting = require('../src/models/settingModel');
    await Setting.set('contact_email', 'old@example.test', 'hills');
    Object.assign(process.env, { CONTACT_EMAIL: 'info@example.test', SALES_EMAIL: 'sales@example.test' });
    const [hillsSet, agroSet] = await Promise.all([Setting.all('hills'), Setting.all('agro')]);
    check('contact details in .env are used in both shops and marked as such', hillsSet.contact_email === 'info@example.test' && agroSet.sales_email === 'sales@example.test'
      && hillsSet.contact_from_env.includes('contact_email') && !hillsSet.contact_from_env.includes('contact_phone'), JSON.stringify(hillsSet.contact_from_env));
    Object.assign(process.env, { CONTACT_EMAIL: '', SALES_EMAIL: '' });
    check('the old name Agrinanban becomes Kurinji Roots Agro', agroName === 'Kurinji Roots Agro' && bannerTitle === 'Kurinji Roots Agro', `${agroName} / ${bannerTitle}`);
    const [hills, agro] = await counts();
    const { HILLS_PRODUCTS } = require('../src/config/seed');
    const photos = await col('products').countDocuments({ store: 'hills', image: { $ne: null } });
    check('the live server starts Kurinji Roots with its sample range and Agro empty', hills === HILLS_PRODUCTS.length && photos === hills && agro === 0, `hills ${hills} (${photos} with photos), agro ${agro}`);
    // A photo the admin removed stays removed after a restart
    const [first] = await col('products').find({ store: 'hills' }).limit(1).toArray();
    await col('products').updateOne({ id: first.id }, { $set: { images: [], image: null } });
    await bootstrap();
    const again = await counts();
    const cleared = await col('products').findOne({ id: first.id });
    check('starting again adds no sample products or photos twice', again[0] === hills && again[1] === 0 && cleared.image === null, `hills ${again[0]}, agro ${again[1]}`);
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    await close();
  }
}

// The live server's Agro shop still has the first, thin sample. On a start, the products still as
// first added become the new range (photos, sizes, details), the range's new products are added, a
// product the admin edited is left alone, and the first banner slide gets its photo and a second
// slide. Starting again changes nothing.
async function checkAgroRefresh() {
  const { connect, close, col, nextId, UPLOAD_DIR } = require('../src/config/db');
  const { slugify } = require('../src/utils/helpers');
  const saved = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await connect(mongo.getUri('agro-refresh'));
    const bootstrap = require('../src/config/bootstrap');
    const { FIRST_AGRO_SAMPLE, AGRO_PRODUCTS } = require('../src/config/seed');
    const categories = new Map();
    for (const [category, name, unit, price, stock, featured, description] of FIRST_AGRO_SAMPLE) {
      if (!categories.has(category)) {
        const id = await nextId('categories');
        await col('categories').insertOne({ id, name: category, slug: slugify(category), sort: categories.size, parent_id: null, store: 'agro' });
        categories.set(category, id);
      }
      await col('products').insertOne({
        id: await nextId('products'), category_id: categories.get(category), name, slug: slugify(name), unit, price, stock, featured,
        description: name === 'Pruning Shears' ? 'Our own shears, as the admin described them.' : description,
        active: 1, tax_rate: null, hsn: '', brand: '', mrp: null, seller_id: null, approval: 'approved', approval_note: '', weight: null,
        store: 'agro', images: [], image: null, created_at: '2026-12-01 16:10:52',
      });
    }
    await col('banners').insertOne({ id: await nextId('banners'), store: 'agro', sort: 0, active: 1, image: '', badge: 'Trusted farm supplies', title: 'Kurinji Roots Agro',
      text: 'Quality seeds, fertilizers and farm supplies delivered to your door.', points: 'Fast delivery to your door\nSeeds, fertilizers, tools and feed in one place\nSecure card payment and order tracking',
      button_text: 'Shop all products', button_link: '/shop', button2_text: '', button2_link: '' });
    await bootstrap();

    const agro = await col('products').find({ store: 'agro' }).toArray();
    const named = (name) => agro.find((p) => p.name === name) || {};
    const neemCake = named('Neem Cake Powder');
    check('the first Agro sample becomes the new range, with photos, sizes and details',
      agro.length === AGRO_PRODUCTS.length && !named('Urea 46% Nitrogen').id && neemCake.slug === 'neem-cake-powder' && neemCake.variants.length === 2
        && neemCake.price === 9900 && neemCake.mrp === 12000 && neemCake.hsn === '2306' && neemCake.category_id === categories.get('Fertilizers')
        && fs.existsSync(path.join(UPLOAD_DIR, neemCake.image)) && agro.filter((p) => p.image).length === AGRO_PRODUCTS.length - 1,
      `${agro.length} products, ${agro.filter((p) => p.image).length} with photos`);
    check('the range\'s new products are added to their categories', named('Dairy Cattle Feed').category_id === categories.get('Animal Feed') && !!named('Yellow Sticky Traps').image);
    check('products from before codes were asked for get a SKU and barcode on start',
      agro.every((p) => ((p.variants || []).length ? p.variants : [p]).every((c) => !!c.sku && /^20\d{11}$/.test(c.barcode))) && named('Pruning Shears').sku === `KRA-${String(named('Pruning Shears').id).padStart(4, '0')}`,
      JSON.stringify(agro.slice(0, 3).map((p) => [p.sku, p.barcode, (p.variants || []).map((c) => c.sku)])));
    const shears = named('Pruning Shears');
    check('an Agro product the admin edited is left as it was', shears.description === 'Our own shears, as the admin described them.' && shears.image === null && shears.price === 7900);
    const slides = await col('banners').find({ store: 'agro' }).sort({ sort: 1 }).toArray();
    check('the first Agro banner gets its photo, and a second slide follows', slides.length === 2 && !!slides[0].image && slides[0].title === 'Kurinji Roots Agro'
      && slides[0].button2_link === '/shop?category=seeds' && slides[1].title === 'Drip irrigation made simple' && !!slides[1].image, JSON.stringify(slides.map((b) => [b.title, b.image])));

    await bootstrap();
    const again = await col('products').find({ store: 'agro' }).toArray();
    check('starting again changes no Agro product or banner', again.length === agro.length && (await col('banners').countDocuments({ store: 'agro' })) === 2
      && again.every((p) => p.image === (agro.find((x) => x.id === p.id) || {}).image && JSON.stringify([p.sku, p.barcode, p.variants]) === JSON.stringify([(agro.find((x) => x.id === p.id) || {}).sku, (agro.find((x) => x.id === p.id) || {}).barcode, (agro.find((x) => x.id === p.id) || {}).variants])));
  } finally {
    if (saved === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = saved;
    await close();
  }
}

run()
  .catch((err) => { console.error(err); failures++; })
  .finally(async () => {
    if (server && server.exitCode === null) {
      await new Promise((resolve) => { server.on('exit', resolve); server.kill(); });
    }
    if (mongo) await mongo.stop();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
    process.exit(failures ? 1 : 0);
  });
