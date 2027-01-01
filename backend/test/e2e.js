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
for (const name of ['AGRO_URL', 'HILLS_URL', 'ADMIN_URL', 'SELLER_URL', 'API_URL', 'BASE_URL', 'DEFAULT_SITE', 'SHOP', 'IMPORT_FROM', 'SEPARATE_SHOPS']) process.env[name] = '';
// …and no contact details from a local .env, so the admin panel's values count (as on GitHub)
for (const name of ['CONTACT_PHONE', 'CONTACT_EMAIL', 'SALES_EMAIL', 'WHATSAPP_NUMBER']) for (const shop of ['', 'AGRO_', 'HILLS_']) process.env[shop + name] = '';
// …nor a shop's own mailboxes, WhatsApp number or sales inbox (the checks set what they need)
const SHOP_CHANNELS = ['SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'MAIL_OFFERS_FROM', 'SMTP_HOST', 'SMTP_PORT',
  'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_LANG', 'SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'IMAP_HOST', 'IMAP_PORT'];
for (const name of SHOP_CHANNELS) for (const shop of ['AGRO_', 'HILLS_']) process.env[shop + name] = '';
const { URLS } = require('../src/config/sites');
const { startImap } = require('./imapStandIn');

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

// ---- The sales mailbox: a stand-in IMAP server holding it, and a stand-in SMTP server that
// catches what is sent from it ----

const b64 = (text) => Buffer.from(text, 'utf8').toString('base64');
const PIXEL = Buffer.from('89504e470d0a1a0a0000000d4948445200000001000000010806000000', 'hex');
const SALES_MAILBOX = {
  INBOX: [
    ['From: Meera Nair <meera@example.com>', 'To: sales@example.test', 'Subject: Thank you, parcel received', 'Date: Tue, 01 Dec 2026 09:00:00 +0530', 'Message-ID: <m1@example.com>', '', 'The cardamom reached today.', ''].join('\r\n'),
    [`From: =?UTF-8?B?${b64('ரவி')}?= =?UTF-8?B?${b64(' குமார்')}?= <Ravi@Example.com>`, 'To: sales@example.test', 'Cc: Priya <priya@example.com>', 'Subject: =?UTF-8?Q?Bulk_order_=E2=80=94_pepper?=', 'Date: Wed, 02 Dec 2026 10:15:00 +0530',
      'Message-ID: <r2@example.com>', 'References: <older@example.com>', 'MIME-Version: 1.0', 'Content-Type: multipart/mixed; boundary="mix"', '', '--mix', 'Content-Type: text/plain; charset=utf-8', 'Content-Transfer-Encoding: quoted-printable', '',
      'We need 50 kg of black pepper (=E0=AE=AE=E0=AE=BF=E0=AE=B3=E0=AE=95=E0=AF=81) every mo=', 'nth. Prices please.', '--mix', 'Content-Type: application/pdf; name="list.pdf"', 'Content-Disposition: attachment; filename="list.pdf"',
      'Content-Transfer-Encoding: base64', '', b64('%PDF-1.4 our list'), '--mix--', ''].join('\r\n'),
    ['From: Green Leaf <purchase@greenleaf.example>', 'To: sales@example.test', 'Subject: December order', 'Date: Thu, 03 Dec 2026 11:00:00 +0530', 'Message-ID: <g3@greenleaf.example>', 'MIME-Version: 1.0',
      'Content-Type: multipart/related; boundary="rel"', '', '--rel', 'Content-Type: text/html; charset=utf-8', '', '<p>Our logo <img src="cid:logo@x"> and <img src="https://example.com/banner.png"> for the மிளகு order</p>', '--rel',
      'Content-Type: image/png', 'Content-ID: <logo@x>', 'Content-Transfer-Encoding: base64', '', PIXEL.toString('base64'), '--rel--', ''].join('\r\n'),
  ],
};
const SALES = { user: 'sales@example.test', password: 'sales-password' };
let salesImap = null;
let salesSmtp = null;

// Takes emails like a mail server and keeps them: { port, received: [{ from, to: [...], data }], logins, close }
function catchMail() {
  const net = require('net');
  const received = [];
  const logins = [];
  const catcher = net.createServer((socket) => {
    let buffer = '';
    let current = { to: [] };
    let inData = false;
    socket.write('220 stand-in ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          received.push({ ...current, data: buffer.slice(0, end).replace(/\r\n\.\./g, '\r\n.') });
          buffer = buffer.slice(end + 5);
          inData = false;
          current = { to: [] };
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }
        const at = buffer.indexOf('\r\n');
        if (at < 0) return;
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (/^EHLO/i.test(line)) socket.write('250-stand-in\r\n250 AUTH PLAIN LOGIN\r\n');
        else if (/^AUTH PLAIN /i.test(line)) {
          const [, name, secret] = Buffer.from(line.slice(11), 'base64').toString().split('\0');
          logins.push(name);
          socket.write(name === SALES.user && secret === SALES.password ? '235 2.7.0 ok\r\n' : '535 5.7.8 bad login\r\n');
        } else if (/^MAIL FROM:/i.test(line)) { current.from = line.slice(10).replace(/[<>]/g, ''); socket.write('250 ok\r\n'); }
        else if (/^RCPT TO:/i.test(line)) { current.to.push(line.slice(8).replace(/[<>]/g, '')); socket.write('250 ok\r\n'); }
        else if (/^DATA/i.test(line)) { inData = true; socket.write('354 go on\r\n'); }
        else if (/^QUIT/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); return; }
        else socket.write('502 not here\r\n');
      }
    });
    socket.on('error', () => {});
  });
  return new Promise((resolve) => {
    catcher.listen(0, '127.0.0.1', () => resolve({ port: catcher.address().port, received, logins, close: () => catcher.close() }));
  });
}

// ---- Google's token address, stood in for ("Continue with Google", googleService) ----
// The Agro shop has its own Google client in the test server, Kurinji Roots none. A code is good
// once, for the callback address and PKCE challenge it was given for, and answers an ID token
// (unsigned: the shop takes it straight from Google, so it does not check the signature).
const GOOGLE_CLIENT = { id: 'agro-shop.apps.googleusercontent.com', secret: 'agro-google-secret' };
let googleStand = null;
function standInForGoogle() {
  const crypto = require('crypto');
  const codes = new Map(); // code -> { claims, challenge, redirectUri }
  const asked = [];
  const stand = http.createServer((req, res) => {
    let body = '';
    req.on('data', (chunk) => { body += chunk; });
    req.on('end', () => {
      const form = new URLSearchParams(body);
      const answer = (status, json) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(json)); };
      if (req.method !== 'POST' || req.url !== '/token') return answer(404, { error: 'not_found' });
      asked.push(Object.fromEntries(form));
      const given = codes.get(form.get('code'));
      codes.delete(form.get('code'));
      if (form.get('client_id') !== GOOGLE_CLIENT.id || form.get('client_secret') !== GOOGLE_CLIENT.secret) return answer(401, { error: 'invalid_client' });
      if (!given || form.get('grant_type') !== 'authorization_code' || form.get('redirect_uri') !== given.redirectUri) return answer(400, { error: 'invalid_grant' });
      if (crypto.createHash('sha256').update(form.get('code_verifier') || '').digest('base64url') !== given.challenge) return answer(400, { error: 'invalid_grant', error_description: 'Invalid code verifier.' });
      const part = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
      const now = Math.floor(Date.now() / 1000);
      const claims = { iss: 'https://accounts.google.com', aud: GOOGLE_CLIENT.id, azp: GOOGLE_CLIENT.id, iat: now, exp: now + 3600, ...given.claims };
      answer(200, { access_token: 'ya29.stand-in', expires_in: 3599, token_type: 'Bearer', scope: 'openid email profile', id_token: `${part({ alg: 'RS256', typ: 'JWT' })}.${part(claims)}.c2lnbmVk` });
    });
  });
  return new Promise((resolve) => stand.listen(0, '127.0.0.1', () => resolve({ port: stand.address().port, codes, asked, close: () => stand.close() })));
}

// A throwaway MongoDB, then the server on it
async function startServer() {
  mongo = await MongoMemoryServer.create();
  process.env.MONGODB_URI = mongo.getUri();
  salesImap = await startImap({ ...SALES, folders: SALES_MAILBOX, flags: { INBOX: [['\\Seen'], [], []] } });
  salesSmtp = await catchMail();
  googleStand = await standInForGoogle();
  server = spawn(process.execPath, ['server.js'], {
    cwd: BACKEND,
    env: {
      ...process.env, PORT: String(PORT), DATA_DIR, NODE_ENV: 'test', SESSION_SECRET: 'test-only-secret', MONGODB_URI: mongo.getUri(), MONGODB_DB: '',
      ADMIN_EMAIL: ADMIN.email, ADMIN_PASSWORD: ADMIN.password, PAYMENT_PROVIDER: 'mock', SHIPROCKET_MODE: 'test',
      // Orders not paid in time are looked for every second, not every minute
      UNPAID_CHECK_SECONDS: '1',
      // Cart and wishlist reminders too
      REMINDER_CHECK_SECONDS: '1',
      // No Shiprocket login, whatever the developer's .env holds, and no shop with accounts of its own
      SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
      AGRO_RAZORPAY_TEST_KEY_ID: '', AGRO_RAZORPAY_TEST_KEY_SECRET: '', AGRO_RAZORPAY_LIVE_KEY_ID: '', AGRO_RAZORPAY_LIVE_KEY_SECRET: '', AGRO_SHIPROCKET_EMAIL: '', AGRO_SHIPROCKET_PASSWORD: '', HILLS_RAZORPAY_TEST_KEY_ID: '', HILLS_RAZORPAY_TEST_KEY_SECRET: '', HILLS_RAZORPAY_LIVE_KEY_ID: '', HILLS_RAZORPAY_LIVE_KEY_SECRET: '', HILLS_SHIPROCKET_EMAIL: '', HILLS_SHIPROCKET_PASSWORD: '',
      // Emails and WhatsApp messages are only written to the notifications log, never sent
      MAIL_MODE: 'log', WHATSAPP_MODE: 'log', SMTP_USER: '', SMTP_PASSWORD: '', WHATSAPP_TOKEN: '', WHATSAPP_PHONE_NUMBER_ID: '',
      // Order emails from one mailbox, registration welcomes and offers from another
      MAIL_FROM: 'orders@example.test', MAIL_OFFERS_FROM: 'hello@example.test', SMTP_OFFERS_USER: '', SMTP_OFFERS_PASSWORD: '',
      // The sales inbox reads the stand-in mailbox and sends through the stand-in mail server
      SALES_MAIL_USER: SALES.user, SALES_MAIL_PASSWORD: SALES.password, IMAP_HOST: '127.0.0.1', IMAP_PORT: String(salesImap.port),
      SMTP_HOST: '127.0.0.1', SMTP_PORT: String(salesSmtp.port),
      // "Continue with Google": the Agro shop's own client, against the stand-in; none shared
      AGRO_GOOGLE_CLIENT_ID: GOOGLE_CLIENT.id, AGRO_GOOGLE_CLIENT_SECRET: GOOGLE_CLIENT.secret, GOOGLE_TOKEN_URL: `http://127.0.0.1:${googleStand.port}/token`,
      GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '', HILLS_GOOGLE_CLIENT_ID: '', HILLS_GOOGLE_CLIENT_SECRET: '', GOOGLE_AUTH_URL: '',
      // No Meta Conversions API token: purchases are sent to Meta only in checkMetaApi, against its stand-in
      META_CAPI_TOKEN: '', AGRO_META_CAPI_TOKEN: '', HILLS_META_CAPI_TOKEN: '', META_API_URL: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  server.stdout.on('data', (chunk) => { serverLog += chunk; });
  server.stderr.on('data', (chunk) => { serverLog += chunk; });
}

// ---- Talking to the server as a given domain, with a cookie jar per site ----

const jars = {};
// The address a browser calls from, where it is not this computer's usual one: the shop counts
// failed sign-ins for each address (middleware/rateLimit.js), and the checks before use most of them
const FROM = { 'agro.localhost': '::1' };
function call(site, method, url, body, headers = {}) {
  return new Promise((resolve, reject) => {
    const host = HOSTS[site] || site;
    const sent = { Host: host, 'X-Requested-With': 'fetch', ...headers };
    if (jars[host]) sent.Cookie = jars[host];
    let data;
    if (body !== undefined) { data = JSON.stringify(body); sent['Content-Type'] = 'application/json'; }
    const req = http.request({ host: FROM[host] || '127.0.0.1', port: PORT, method, path: url, headers: sent }, (res) => {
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

// A form with a file (multipart/form-data), as the panels send photos. `file`: { field, name, type, data }
function sendForm(site, method, url, fields, file, headers = {}) {
  const boundary = `----e2e${Date.now()}`;
  const parts = Object.entries(fields).map(([name, value]) => Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${name}"\r\n\r\n${value}\r\n`));
  if (file) parts.push(Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="${file.field}"; filename="${file.name}"\r\nContent-Type: ${file.type}\r\n\r\n`), file.data, Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${boundary}--\r\n`));
  const data = Buffer.concat(parts);
  return new Promise((resolve, reject) => {
    const host = HOSTS[site] || site;
    const sent = { Host: host, 'X-Requested-With': 'fetch', 'Content-Type': `multipart/form-data; boundary=${boundary}`, 'Content-Length': data.length, ...headers };
    if (jars[host]) sent.Cookie = jars[host];
    const req = http.request({ host: '127.0.0.1', port: PORT, method, path: url, headers: sent }, (res) => {
      let text = '';
      res.on('data', (c) => { text += c; });
      res.on('end', () => {
        let json;
        try { json = JSON.parse(text); } catch { json = text; }
        resolve({ status: res.statusCode, json, text });
      });
    });
    req.on('error', reject);
    req.end(data);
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

// Runs `work` on the test database directly, for states the panels no longer allow
async function inDb(work) {
  const { connect, close } = require('../src/config/db');
  await connect(mongo.getUri());
  try {
    await work();
  } finally {
    await close();
  }
}

// The emails and WhatsApp messages logged so far that match `filter` (notificationModel)
async function messagesWhere(filter) {
  let found = [];
  await inDb(async () => { found = await require('../src/config/db').col('notifications').find(filter).sort({ id: 1 }).toArray(); });
  return found;
}
// They go out just after the request that caused them is answered: waits for at least `count`
async function waitForMessages(filter, count = 1) {
  for (let i = 0; i < 50; i++) {
    const found = await messagesWhere(filter);
    if (found.length >= count) return found;
    await new Promise((r) => setTimeout(r, 100));
  }
  return messagesWhere(filter);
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
  const hillsSlides = (await call('hills', 'GET', '/api/store')).json.banners;
  check('the Kurinji Roots home page shows its banner design whole, its words and button under it', hillsSlides.length === 1 && !!hillsSlides[0].image
    && hillsSlides[0].text_place === 'below' && hillsSlides[0].badge === 'From the hills' && hillsSlides[0].title === 'Kurinji Roots' && hillsSlides[0].points.split('\n').length === 3
    && hillsSlides[0].button_text === 'Shop all products' && hillsSlides[0].button_link === '/shop', JSON.stringify(hillsSlides));
  check('other slides keep their words on the photo', agroSlides.every((b) => b.text_place === 'over'), JSON.stringify(agroSlides.map((b) => b.text_place)));

  r = await call('admin', 'POST', '/api/admin/categories', { name: 'Hill Honey' }, HILLS);
  check('admin adds a Kurinji Roots category', r.status === 201, JSON.stringify(r.json));
  const hillsCats = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json;
  const honey = hillsCats.find((c) => c.name === 'Hill Honey');
  check('Kurinji Roots has only its own categories', hillsCats.length === hillsCatsBefore.length + 1 && !!honey && hillsCats.every((c) => c.store === 'hills'), `${hillsCats.length}`);
  const agroCatsAfter = (await call('admin', 'GET', '/api/admin/categories', undefined, AGRO)).json;
  check('Agro categories are untouched', agroCatsAfter.length === agroCatsBefore.length, `${agroCatsBefore.length} -> ${agroCatsAfter.length}`);

  // ---- The shop's own products: added and edited in the seller panel with the house account ----
  // The admin panel no longer adds, edits or deletes products: it approves them, switches them on
  // and off and features them. The house account signs in with the admin's email and password.
  r = await call('admin', 'POST', '/api/admin/products', { name: 'Not Here', price: '10', stock: '1', tax_rate: '5' }, HILLS);
  check('the admin panel cannot add a product', r.status === 404, r.status);
  r = await call('seller', 'POST', '/api/seller/register', { name: 'Hill Spice Co', contact_name: 'Ravi K', email: 'spice@example.test', phone: '9876500000', address: '4 Market Road, Coimbatore', password: 'spice-password' });
  const signedUp = (await call('admin', 'GET', '/api/admin/sellers?page=0&q=spice')).json.sellers;
  check('nobody can sign up as a seller: the store opens seller accounts', r.status !== 201 && signedUp.total === 0, `${r.status}, ${signedUp.total} found`);
  const HOUSE = local(HOSTS.seller);
  r = await call(HOUSE, 'POST', '/api/seller/login', ADMIN);
  check('the house account signs in to the seller panel with the admin email and password', r.status === 200 && r.json.house === 1, `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  // Every product is sent from a pickup point, its delivery worked out from that point's PIN code
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Nowhere Yet', category_id: honey.id, unit: '500 g', price: '450', stock: '20', tax_rate: '5' });
  check('a product cannot be added before the shop has a pickup point in that shop', r.status === 422 && /pickup point for the Kurinji Roots shop/.test((r.json.errors || {}).pickup_id || ''), JSON.stringify(r.json));
  r = await call(HOUSE, 'POST', '/api/seller/pickups?store=hills', { name: 'Main', address: 'Charing Cross', pincode: '643001', city: 'Ooty', state: 'Tamil Nadu', location: 'Primary' });
  check('the house account adds the shop\'s first pickup point, the main one', r.status === 201 && r.json.is_default === 1 && r.json.store === 'hills', JSON.stringify(r.json));
  r = await call(HOUSE, 'POST', '/api/seller/pickups?store=agro', { name: 'Main', address: 'Market Road', pincode: '625001', city: 'Madurai', state: 'Tamil Nadu', location: 'Agro' });
  check('…and one for Agro', r.status === 201 && r.json.store === 'agro', JSON.stringify(r.json));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'No Codes', category_id: honey.id, unit: '500 g', price: '450', stock: '20' });
  check('a product needs its own tax rate, but not a SKU or barcode', r.status === 422 && !!(r.json.errors && r.json.errors.tax_rate && !r.json.errors.sku && !r.json.errors.barcode), JSON.stringify(r.json.errors));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Wild Hill Honey', category_id: honey.id, unit: '500 g', price: '450', stock: '20', active: '0', featured: '1', sku: 'kr-hon-500 ', barcode: '890 1234 500002', tax_rate: '5' });
  check("the house account adds one of the shop's own products, its SKU and barcode tidied", r.status === 201 && r.json.store === 'hills' && r.json.seller_id === null && r.json.sku === 'KR-HON-500' && r.json.barcode === '8901234500002' && r.json.tax_rate === 5,
    `${r.status} ${r.json.store} ${r.json.sku} ${r.json.barcode} ${r.json.tax_rate}`);
  check('it waits for the admin, switched on and not featured whatever the form says', r.json.approval === 'pending' && r.json.active === 1 && r.json.featured === 0, `${r.json.approval} ${r.json.active} ${r.json.featured}`);
  const honeyProduct = r.json;
  check('…with the HSN code of its kind, none having been typed', honeyProduct.hsn === '040900', honeyProduct.hsn);
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Odd Code', category_id: honey.id, unit: '1 jar', price: '10', stock: '1', tax_rate: '5', hsn: '409' });
  check('an HSN code typed must be 4, 6 or 8 digits', r.status === 422 && /4, 6 or 8 digits/.test((r.json.errors || {}).hsn || ''), JSON.stringify(r.json.errors));
  r = await call(HOUSE, 'GET', `/api/seller/hsn/suggest?store=hills&category_id=${honey.id}&name=Forest%20Honey&tax_rate=5`);
  check('the product form is told the HSN code of the kind being filled in', r.status === 200 && r.json.code === '040900' && r.json.name === 'Natural honey', JSON.stringify(r.json));
  r = await call(HOUSE, 'GET', '/api/seller/hsn/suggest?store=hills&name=Something%20Else');
  check('…none when its kind does not say', r.status === 200 && r.json.code === '', JSON.stringify(r.json));
  r = await call(HOUSE, 'GET', '/api/seller/hsn');
  check('…and is offered every code to pick from, with what it is for', r.status === 200 && r.json.length > 50 && r.json.some((entry) => entry.code === '380892' && entry.name === 'Fungicides'), r.status);
  check('a product waiting for approval is not in the shop', (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).status === 404);
  r = await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/approval`, { approval: 'approved' }, HILLS);
  check('the admin approves it', r.status === 200 && r.json.approval === 'approved' && (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).status === 200, r.status);
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'agro', name: 'Same SKU', price: '10', stock: '1', sku: 'KR-HON-500', barcode: '8901234599999', tax_rate: '5' });
  check('a SKU belongs to one product only, across both shops', r.status === 422 && /already used by "Wild Hill Honey"/.test(r.json.errors && r.json.errors.sku), JSON.stringify(r.json.errors));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'agro', name: 'Same Barcode', price: '10', stock: '1', sku: 'AG-OTHER-1', barcode: '8901234500002', tax_rate: '5' });
  check('so does a barcode', r.status === 422 && /already used/.test(r.json.errors && r.json.errors.barcode), JSON.stringify(r.json.errors));
  // Left empty, the SKU and barcode are made: the shop's letters and the product number, and an
  // EAN-13 starting 20 (a business's own range) with a correct last digit. Saving again keeps them.
  const gtinOk = (code) => code.slice(-1) === String((10 - ([...code.slice(0, -1)].reverse().reduce((t, d, i) => t + Number(d) * (i % 2 ? 1 : 3), 0) % 10)) % 10);
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'agro', name: 'Coded For Me', price: '10', stock: '1', tax_rate: '0' });
  const autoCoded = r.json;
  check('an empty SKU and barcode are made automatically', r.status === 201 && autoCoded.sku === `KRA-${String(autoCoded.id).padStart(4, '0')}` && /^20\d{11}$/.test(autoCoded.barcode) && gtinOk(autoCoded.barcode),
    `${r.status} ${autoCoded.sku} ${autoCoded.barcode}`);
  r = await call(HOUSE, 'PUT', `/api/seller/products/${autoCoded.id}`, { store: 'agro', name: 'Coded For Me', price: '12', stock: '1', tax_rate: '0', sku: '', barcode: '' });
  check('saving it again keeps its codes', r.status === 200 && r.json.sku === autoCoded.sku && r.json.barcode === autoCoded.barcode, `${r.json.sku} ${r.json.barcode}`);
  r = await call(HOUSE, 'DELETE', `/api/seller/products/${autoCoded.id}`);
  check('a product nobody has ordered can be deleted', r.status === 200, r.status);
  if (agroCatsBefore.length) {
    r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Wrong shop', category_id: agroCatsBefore[0].id, price: '10', stock: '1' });
    check('an Agro category is refused for a Kurinji Roots product', r.status === 422 && !!(r.json.errors && r.json.errors.category_id), r.status);
  }
  const hillsList = (await call('admin', 'GET', '/api/admin/products', undefined, HILLS)).json;
  const agroList = (await call('admin', 'GET', '/api/admin/products', undefined, AGRO)).json;
  check('admin product lists are per shop', hillsList.length === hillsProductsBefore.length + 1 && agroList.length === agroProductsBefore.length, `hills ${hillsList.length}, agro ${agroList.length}`);

  const hillsSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  // Online orders start switched off (until the payment gateway takes real payments), and the
  // settings say how the gateway is set up, for the page with the switch
  check('online orders start switched off', hillsSettings.orders_open === false && (await call('agro', 'GET', '/api/store')).json.settings.orders_open === false, String(hillsSettings.orders_open));
  check('the settings say how the payment gateway is set up', hillsSettings.payment && hillsSettings.payment.provider === 'mock' && hillsSettings.payment.test === true, JSON.stringify(hillsSettings.payment));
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
  r = await call('hills', 'POST', '/api/account/addresses', { label: 'Home', name: 'Test Shopper', phone: '9876543210', address: '12 Hill Road', address2: 'Fern Hill', city: 'Ooty', state: 'Tamil Nadu', pincode: '643004', billing_same: true, is_default_delivery: true });
  check('the shopper adds an address', r.status === 201 || r.status === 200, r.status);
  const addresses = (await call('hills', 'GET', '/api/account/addresses')).json;
  const addressId = (Array.isArray(addresses) ? addresses : addresses.addresses || [])[0]?.id;

  // Saves the shop's settings as the admin form does (money back in rupees), with `change`
  const resaveSettings = async (headers, change) => {
    const now = (await call('admin', 'GET', '/api/admin/settings', undefined, headers)).json;
    return call('admin', 'PUT', '/api/admin/settings', { ...now, shipping_fee: (now.shipping_fee / 100).toFixed(2), free_shipping_over: (now.free_shipping_over / 100).toFixed(2), ...change }, headers);
  };
  // Test or live payments and delivery, and the test customers (Settings › Online orders)
  check('payments and delivery start in test, with no test customers', hillsSettings.payment_mode === 'test' && hillsSettings.shipping_mode === 'test' && hillsSettings.test_customers === ''
    && hillsSettings.shipping && hillsSettings.shipping.login === false, JSON.stringify({ p: hillsSettings.payment_mode, s: hillsSettings.shipping_mode, t: hillsSettings.test_customers, sh: hillsSettings.shipping }));
  // Each shop can have its own Shiprocket account; with none, the shared login is the one used
  check('a shop without a Shiprocket account of its own uses the shared one, and is told the names for its own', hillsSettings.shipping.own === false
    && JSON.stringify(hillsSettings.shipping.names) === '["SHIPROCKET_EMAIL","SHIPROCKET_PASSWORD"]' && JSON.stringify(hillsSettings.shipping.ownLogin) === '["HILLS_SHIPROCKET_EMAIL","HILLS_SHIPROCKET_PASSWORD"]'
    && hillsSettings.payment.own === false, JSON.stringify({ sh: hillsSettings.shipping, own: hillsSettings.payment.own }));
  const publicSettings = (await call('hills', 'GET', '/api/store')).json.settings;
  check('shoppers are never told who the test customers are', !('test_customers' in publicSettings) && publicSettings.payment_mode === 'test', Object.keys(publicSettings).join(','));
  r = await resaveSettings(HILLS, { payment_mode: 'live' });
  check('payments cannot go live while they are only pretend', r.status === 422 && /PAYMENT_PROVIDER=mock/.test((r.json.errors || {}).payment_mode || ''), JSON.stringify(r.json));
  r = await resaveSettings(HILLS, { shipping_mode: 'live' });
  check('delivery cannot go live without the Shiprocket login', r.status === 422 && /SHIPROCKET_EMAIL/.test((r.json.errors || {}).shipping_mode || ''), JSON.stringify(r.json));
  r = await resaveSettings(HILLS, { test_customers: 'me@example.test\nnot-an-email' });
  check('a test customer must be an email address', r.status === 422 && /not-an-email/.test((r.json.errors || {}).test_customers || ''), JSON.stringify(r.json));
  check('…and nothing is saved then', (await call('admin', 'GET', '/api/admin/settings', undefined, AGRO)).json.test_customers === '');

  // While online orders are off nothing can be ordered, whatever the browser sends
  const ordersBefore = ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).length;
  r = await call('hills', 'POST', '/api/checkout', { address_id: addressId, items: [{ id: honeyProduct.id, qty: 2 }] }, { Origin: URLS.hills });
  check('while online orders are off, checkout is refused', r.status === 503 && r.json.closed === true && !r.json.url, `${r.status} ${JSON.stringify(r.json)}`);
  check('and no order is made', ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).length === ordersBefore);
  check('the dashboard says online ordering is off', (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.ordersOpen === false);
  // Each shop has its own switch (and its own gateway account): switched on in Agro, Kurinji Roots stays closed
  r = await resaveSettings(AGRO, { orders_open: true });
  check('admin switches online orders on in Agro', r.status === 200, JSON.stringify(r.json));
  check('online orders are then open in Agro only', (await call('agro', 'GET', '/api/store')).json.settings.orders_open === true && (await call('hills', 'GET', '/api/store')).json.settings.orders_open === false);
  r = await call('hills', 'POST', '/api/checkout', { address_id: addressId, items: [{ id: honeyProduct.id, qty: 2 }] }, { Origin: URLS.hills });
  check('…so the Kurinji Roots checkout is still refused', r.status === 503 && r.json.closed === true, `${r.status} ${JSON.stringify(r.json)}`);
  check('…and its dashboard says so, while the Agro dashboard says orders are on', (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.ordersOpen === false
    && (await call('admin', 'GET', '/api/admin/dashboard', undefined, AGRO)).json.ordersOpen === true);
  r = await resaveSettings(HILLS, { orders_open: true });
  check('admin switches online orders on in Kurinji Roots', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.orders_open === true, JSON.stringify(r.json));
  check('saving other settings without the switch leaves it as it is', (await resaveSettings(HILLS, { orders_open: undefined })).status === 200
    && (await call('hills', 'GET', '/api/store')).json.settings.orders_open === true);

  // Meta ads (asked for on 24 Dec 2026: "meta pixel needed i have planned to implement meta ads"):
  // each shop's Meta Pixel ID, loaded by its pages, and its paid orders sent to Meta from the server
  // too (the Conversions API, against a stand-in for Meta), never those paid with test keys
  const META_PIXEL = '123456789012345';
  r = await resaveSettings(HILLS, { meta_pixel_id: 'my pixel' });
  check('a Meta Pixel ID is digits', r.status === 422 && !!r.json.errors.meta_pixel_id, JSON.stringify(r.json.errors || r.json));
  r = await resaveSettings(HILLS, { meta_pixel_id: `<!-- Meta Pixel Code --><script>!function(f,b,e,v,n,t,s){}(window, document,'script','https://connect.facebook.net/en_US/fbevents.js');fbq('init', '${META_PIXEL}');fbq('track', 'PageView');</script>` });
  const metaSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  check('Meta’s base code pasted gives the pixel ID alone, and the admin is told where the Conversions API token goes', r.status === 200 && metaSettings.meta_pixel_id === META_PIXEL
    && metaSettings.meta && metaSettings.meta.capi === false && metaSettings.meta.token === 'META_CAPI_TOKEN' && metaSettings.meta.ownToken === 'HILLS_META_CAPI_TOKEN', JSON.stringify([r.json, metaSettings.meta_pixel_id, metaSettings.meta]));
  check('the shop’s pages get the pixel ID, and the other shop has none: each shop its own pixel', (await call('hills', 'GET', '/api/store')).json.settings.meta_pixel_id === META_PIXEL
    && (await call('agro', 'GET', '/api/store')).json.settings.meta_pixel_id === '');
  r = await call('hills', 'GET', '/');
  const policy = String(r.headers['content-security-policy'] || '');
  check('the shop’s pages may load Meta’s pixel script and send it what it records', /script-src 'self' https:\/\/connect\.facebook\.net/.test(policy) && /connect-src [^;]*https:\/\/www\.facebook\.com/.test(policy)
    && /img-src [^;]*https:\/\/www\.facebook\.com/.test(policy), policy);
  r = await call('admin', 'GET', '/api/admin/meta/status', undefined, HILLS);
  check('without a token, testing the connection says purchases are not sent from the server', r.status === 200 && r.json.ok === true && r.json.capi === false && /META_CAPI_TOKEN/.test(r.json.message), JSON.stringify(r.json));
  // The order placed next comes from a browser that came from a Meta ad (its _fbp and _fbc cookies)
  jars[HOSTS.hills] = `${jars[HOSTS.hills]}; _fbp=fb.1.1766500000000.1234567890; _fbc=fb.1.1766500000000.IwAR-test-click`;
  r = await call('hills', 'POST', '/api/checkout', { address_id: addressId, items: [{ id: honeyProduct.id, qty: 2 }] }, { Origin: URLS.hills, 'User-Agent': 'Mozilla/5.0 (meta test)' });
  jars[HOSTS.hills] = jars[HOSTS.hills].split('; ').filter((part) => !/^_fb[pc]=/.test(part)).join('; ');
  check('checkout sends the shopper back to Kurinji Roots after paying', r.status === 200 && String(r.json.url).startsWith(`${URLS.hills}/pay/mock/`), `${r.status} ${r.json.url || JSON.stringify(r.json)}`);
  const token = r.json.token;
  const unpaid = ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).find((o) => o.token === token);
  const unpaidOrder = unpaid && (await call('admin', 'GET', `/api/admin/orders/${unpaid.id}`, undefined, HILLS)).json;
  check('an order\'s address ends with its district, from the PIN code for an address saved without one',
    unpaidOrder && unpaidOrder.address === '12 Hill Road\nFern Hill\nDistrict: The Nilgiris' && unpaidOrder.billing_address === unpaidOrder.address, JSON.stringify(unpaidOrder && [unpaidOrder.address, unpaidOrder.billing_address]));
  r = await call('admin', 'POST', `/api/admin/orders/${unpaid && unpaid.id}/verify`, undefined, HILLS);
  check('checking an unpaid order says why it is not paid', r.status === 200 && r.json.payment_status !== 'paid' && r.json.payment_check && r.json.payment_check.paid === false && /not paid/.test(r.json.payment_check.note),
    `${r.status} ${JSON.stringify(r.json.payment_check || r.json)}`);
  // Switched off again, an order already placed cannot be paid for either
  r = await resaveSettings(HILLS, { orders_open: false });
  check('admin switches online orders off in Kurinji Roots, and Agro stays open', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.orders_open === false
    && (await call('agro', 'GET', '/api/store')).json.settings.orders_open === true, JSON.stringify(r.json));
  r = await call('hills', 'POST', `/api/orders/${token}/pay`, undefined, { Origin: URLS.hills });
  check('while online orders are off, an unpaid order cannot be paid', r.status === 503 && r.json.closed === true && !r.json.url, `${r.status} ${JSON.stringify(r.json)}`);
  r = await call('hills', 'POST', `/api/pay/mock/${token}`);
  check('nor paid on the test payment page', r.status === 503 && r.json.closed === true, `${r.status} ${JSON.stringify(r.json)}`);
  // A test customer can order all the same, to try the checkout on the real site
  check('a shopper is not a test customer at first', (await call('hills', 'GET', '/api/account')).json.customer.tester === false);
  r = await resaveSettings(AGRO, { test_customers: email });
  check('test customers are each shop\'s own: listed in Agro, the Kurinji Roots shopper is not one', r.status === 200 && (await call('hills', 'GET', '/api/account')).json.customer.tester === false, JSON.stringify(r.json));
  await resaveSettings(AGRO, { test_customers: '' });
  r = await resaveSettings(HILLS, { test_customers: `Someone@Example.test, ${email.toUpperCase()}` });
  check('admin adds test customers to Kurinji Roots', r.status === 200 && (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.test_customers === `someone@example.test\n${email}`
    && (await call('admin', 'GET', '/api/admin/settings', undefined, AGRO)).json.test_customers === '', JSON.stringify(r.json));
  check('the shopper is then told they are a test customer', (await call('hills', 'GET', '/api/account')).json.customer.tester === true);
  check('…while the shop stays closed to everyone else', (await call('hills', 'GET', '/api/store')).json.settings.orders_open === false);
  r = await call('hills', 'POST', '/api/checkout', { address_id: 0, items: [{ id: honeyProduct.id, qty: 1 }] }, { Origin: URLS.hills });
  check('a test customer gets past the closed checkout', r.status === 422 && !r.json.closed, `${r.status} ${JSON.stringify(r.json)}`);
  r = await call('hills', 'POST', `/api/orders/${token}/pay`, undefined, { Origin: URLS.hills });
  check('…and can pay for their order while orders are off', r.status === 200 && String(r.json.url).startsWith(`${URLS.hills}/pay/mock/`), `${r.status} ${JSON.stringify(r.json)}`);
  r = await resaveSettings(HILLS, { test_customers: '' });
  r = await call('hills', 'POST', '/api/checkout', { address_id: 0, items: [{ id: honeyProduct.id, qty: 1 }] }, { Origin: URLS.hills });
  check('taken off the list, they cannot', r.status === 503 && r.json.closed === true, `${r.status} ${JSON.stringify(r.json)}`);
  r = await resaveSettings(HILLS, { orders_open: true });
  check('admin switches online orders back on', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.orders_open === true, JSON.stringify(r.json));
  r = await call('hills', 'POST', `/api/orders/${token}/pay`, undefined, { Origin: URLS.hills });
  check('then the unpaid order can be paid again', r.status === 200 && String(r.json.url).startsWith(`${URLS.hills}/pay/mock/`), `${r.status} ${JSON.stringify(r.json)}`);

  r = await call('hills', 'POST', `/api/pay/mock/${token}`);
  check('the test payment completes', r.json.payment_status === 'paid', r.json.payment_status);
  check('the order says it was a test order', r.json.test === true && ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).find((o) => o.token === token)?.payment_mode === 'test', String(r.json.test));
  check('the order uses the Kurinji Roots delivery fee', r.json.shipping === 6000, r.json.shipping);
  // Razorpay and Stripe confirm a payment only when its currency is the order's
  check('the order is saved in the store\'s currency', r.json.currency === 'INR', String(r.json.currency));
  let metaOrder = null;
  await inDb(async () => { metaOrder = await require('../src/config/db').col('orders').findOne({ token }); });
  check('an order keeps what the browser said for its purchase event to Meta (Meta’s cookies, the browser, the checkout page)', metaOrder && metaOrder.meta_browser
    && metaOrder.meta_browser.fbp === 'fb.1.1766500000000.1234567890' && metaOrder.meta_browser.fbc === 'fb.1.1766500000000.IwAR-test-click' && metaOrder.meta_browser.ua === 'Mozilla/5.0 (meta test)'
    && metaOrder.meta_browser.url === `${URLS.hills}/checkout`, JSON.stringify(metaOrder && metaOrder.meta_browser));
  check('…and an order paid with test keys is not sent to Meta', metaOrder && !metaOrder.meta_sent);
  await checkMetaApi(metaOrder, META_PIXEL);
  r = await resaveSettings(HILLS, { meta_pixel_id: '' });
  check('emptied, the shop has no pixel', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.meta_pixel_id === '');

  // Each shop has its own customers: the Kurinji Roots account does not sign in to Agro, and the
  // same email makes a separate Agro account there, with nothing of the first one's
  const hillsOrders = (await call('hills', 'GET', '/api/account/orders')).json;
  r = await call('agro', 'POST', '/api/account/login', { email, password: 'shopper-password' });
  check('a Kurinji Roots account does not sign in to Agro', r.status === 401, r.status);
  r = await call('agro', 'POST', '/api/account/register', { name: 'Test Shopper', email, password: 'agro-password', phone: '9876543210' });
  check('the same email makes its own account in Agro', r.status === 201 && r.json.customer.store === 'agro', `${r.status} ${JSON.stringify(r.json)}`);
  const agroOrders = (await call('agro', 'GET', '/api/account/orders')).json;
  const agroAddresses = (await call('agro', 'GET', '/api/account/addresses')).json;
  check('each shop\'s account has its own orders and addresses', Array.isArray(agroOrders) && agroOrders.length === 0 && hillsOrders.length === 1 && Array.isArray(agroAddresses) && agroAddresses.length === 0);
  r = await call('hills', 'POST', '/api/account/register', { name: 'Test Shopper', email, password: 'another-password' });
  check('an email registers only once in the same shop', r.status === 422 && /already exists in this shop/.test(r.json.errors && r.json.errors.email), JSON.stringify(r.json));
  r = await call('hills', 'POST', '/api/account/login', { email, password: 'agro-password' });
  check('the Agro password does not open the Kurinji Roots account', r.status === 401, r.status);
  await call('hills', 'POST', '/api/account/login', { email, password: 'shopper-password' });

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
  check('the Kurinji Roots dashboard counts its sale', dash.paidOrders === 1 && dash.toApprove === 1 && dash.toFulfil === 0 && dash.products === hillsProductsBefore.length + 1, `paid ${dash.paidOrders}, to approve ${dash.toApprove}, to ship ${dash.toFulfil}, products ${dash.products}`);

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
  check('a seller cannot add a product before setting their pickup point', r.status === 422 && /Add your pickup point/.test((r.json.errors || {}).pickup_id || ''), JSON.stringify(r.json));
  r = await call('seller', 'PUT', '/api/seller/pickup', { pickup_pincode: '641001', pickup_city: 'Coimbatore', pickup_state: 'Tamil Nadu' });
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
  await checkSellerAccount();

  // ---- The rest of the API, each endpoint once ----
  const order = adminHills[0];
  r = await call('admin', 'GET', '/api/admin/dashboard/period?days=30', undefined, HILLS);
  check('dashboard period figures', r.status === 200 && r.json.orders === 1 && r.json.revenue === order.total && r.json.series.length >= 7, `${r.status} orders ${r.json.orders}`);
  r = await call('admin', 'GET', '/api/admin/orders/counts', undefined, HILLS);
  check('order counts per filter', r.status === 200 && r.json.total === 1 && r.json.processing === 1 && r.json.paid === 1, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS);
  check('one order with its lines', r.status === 200 && r.json.items.length === 1 && r.json.items[0].quantity === 2 && r.json.invoice === null);
  check('each order line keeps the SKU and barcode it was sold under', r.json.items[0].sku === 'KR-HON-500' && r.json.items[0].barcode === '8901234500002', JSON.stringify(r.json.items[0]).slice(0, 200));

  // ---- The business details printed on invoices ("Sold by") ----
  const invoiceSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  const sameMoney = { shipping_fee: (invoiceSettings.shipping_fee / 100).toFixed(2), free_shipping_over: (invoiceSettings.free_shipping_over / 100).toFixed(2) };
  r = await call('admin', 'PUT', '/api/admin/settings', { ...invoiceSettings, ...sameMoney, gstin: '33ABCDE1234F1Z' }, HILLS);
  check('a GSTIN that is not 15 characters is refused', r.status === 422 && !!r.json.errors.gstin, r.status);
  r = await call('admin', 'PUT', '/api/admin/settings', { ...invoiceSettings, ...sameMoney, fssai: '1234' }, HILLS);
  check('an FSSAI number that is not 14 digits is refused', r.status === 422 && !!r.json.errors.fssai, r.status);
  const LEGAL_NAME = 'Kurinji Roots Agro Private Limited';
  r = await call('admin', 'PUT', '/api/admin/settings', { ...invoiceSettings, ...sameMoney, legal_name: LEGAL_NAME, store_address: '1 Main Road\nGudalur 643212', gstin: '33abcde1234f1z5', fssai: '1234 5678 9012 34', store_state: 'Tamil Nadu', invoice_prefix: 'krh' }, HILLS);
  const savedInvoiceSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  check('the business details for invoices are saved, the GSTIN and FSSAI number tidied', r.status === 200 && savedInvoiceSettings.legal_name === LEGAL_NAME
    && savedInvoiceSettings.gstin === '33ABCDE1234F1Z5' && savedInvoiceSettings.fssai === '12345678901234', JSON.stringify([r.json, savedInvoiceSettings.gstin, savedInvoiceSettings.fssai]).slice(0, 200));
  check('…with the shop\'s own invoice prefix', savedInvoiceSettings.invoice_prefix === 'KRH', savedInvoiceSettings.invoice_prefix);
  const agroInvoiceSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, AGRO)).json;
  check('…for Kurinji Roots only: Agro keeps its own invoice details and numbers', agroInvoiceSettings.gstin !== '33ABCDE1234F1Z5' && agroInvoiceSettings.legal_name !== LEGAL_NAME && agroInvoiceSettings.invoice_prefix === 'INV',
    JSON.stringify({ g: agroInvoiceSettings.gstin, p: agroInvoiceSettings.invoice_prefix }));
  r = await call('admin', 'PUT', '/api/admin/settings', { ...invoiceSettings, ...sameMoney, invoice_prefix: 'K R/1' }, HILLS);
  check('an invoice prefix of other characters is refused', r.status === 422 && !!r.json.errors.invoice_prefix, r.status);
  check('saving the invoice details leaves the delivery fee as it was', savedInvoiceSettings.shipping_fee === invoiceSettings.shipping_fee, savedInvoiceSettings.shipping_fee);
  r = await call('admin', 'GET', '/api/admin/shipping/status', undefined, HILLS);
  check('Shiprocket test mode without a login says what to add', r.status === 200 && r.json.test === true && r.json.ok === true && /No Shiprocket API login/.test(r.json.message), JSON.stringify(r.json).slice(0, 160));
  const stockAfterSale = (await call('admin', 'GET', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS)).json.stock;
  check('paying takes the stock out', stockAfterSale === 18, stockAfterSale);
  // The order goes: placed (paid) → approved by the shop, ready for shipment → shipped → delivered
  r = await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS);
  check('a paid order is placed, waiting for the shop to approve it', r.json.status === 'processing' && !r.json.approved_at && r.json.items.every((l) => l.status === 'processing'), r.json.status);
  check('…with no invoice before the shop approves it', r.json.invoice === null && (await call('hills', 'GET', `/api/orders/${token}`)).json.invoice === null);
  r = await call('admin', 'POST', `/api/admin/orders/${order.id}/shipment`, undefined, HILLS);
  check('…and cannot be shipped before it is approved', r.status === 422 && /Approve the order first/.test(r.json.error), `${r.status} ${r.json.error}`);
  check('…nor marked shipped or delivered by hand', (await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'shipped' }, HILLS)).status === 422
    && (await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'delivered' }, HILLS)).status === 422);
  r = await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'ready' }, HILLS);
  check('approving it makes it ready for shipment, every line too', r.status === 200 && r.json.status === 'ready' && !!r.json.approved_at && r.json.items.every((l) => l.status === 'ready'), `${r.status} ${r.json.status}`);
  check('…the shopper sees it ready for shipment', (await call('hills', 'GET', `/api/orders/${token}`)).json.status === 'ready');
  // The invoice is issued on approval, before any courier is booked (asked for on 1 Jan 2027)
  const approvedInvoice = (await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS)).json.invoice;
  check('…and its invoice is issued on approval, before any courier is booked', !!approvedInvoice && /^KRH-\d{4}-\d{5}$/.test(approvedInvoice.number) && approvedInvoice.sheets.length === 1, approvedInvoice && approvedInvoice.number);
  check('…for the shop only: the shopper gets it once their delivery is booked', (await call('hills', 'GET', `/api/orders/${token}`)).json.invoice === null);
  r = await call('admin', 'GET', '/api/admin/orders/counts', undefined, HILLS);
  check('…and it moves from the orders to approve to those ready to ship', r.json.processing === 0 && r.json.ready === 1 && r.json.readyValue === order.total && r.json.processingValue === 0, JSON.stringify(r.json));
  const readyDash = (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json;
  check('…on the dashboard too', readyDash.toApprove === 0 && readyDash.toFulfil === 1, `${readyDash.toApprove} ${readyDash.toFulfil}`);
  r = await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'processing' }, HILLS);
  check('the approval can be taken back while nothing is sent', r.status === 200 && r.json.status === 'processing' && !r.json.approved_at && r.json.items.every((l) => l.status === 'processing'), `${r.status} ${r.json.status}`);
  check('…and the invoice waits for it again', (await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS)).json.invoice === null);
  r = await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'ready' }, HILLS);
  r = await call('admin', 'POST', `/api/admin/orders/${order.id}/shipment`, undefined, HILLS);
  check('a shipment is entered (Shiprocket test mode)', r.status === 200 && !!r.json.shiprocket_shipment_id, `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  r = await call('admin', 'POST', `/api/admin/orders/${order.id}/shipment/awb`, undefined, HILLS);
  check('a courier is booked and the order is shipped, with an invoice', r.status === 200 && r.json.status === 'shipped' && !!r.json.awb && !!r.json.invoice, `${r.status} ${r.json.status}`);
  const invoice = r.json.invoice;
  check('…the invoice it was approved with: the same number and date', invoice?.number === approvedInvoice?.number && invoice?.date === approvedInvoice?.date, `${invoice && invoice.date} ${approvedInvoice && approvedInvoice.date}`);
  check('a shipped order is not put back to ready or placed', (await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'ready' }, HILLS)).status === 422
    && (await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'processing' }, HILLS)).status === 422);
  const sheet = invoice && invoice.sheets && invoice.sheets[0];
  check('the invoice number is in the shop\'s own series', !!invoice && /^KRH-\d{4}-\d{5}$/.test(invoice.number), invoice && invoice.number);
  await call('admin', 'PUT', '/api/admin/settings', { ...savedInvoiceSettings, ...sameMoney, invoice_prefix: 'NEW' }, HILLS);
  check('…and keeps it when the prefix changes later', (await call('admin', 'GET', `/api/admin/orders/${order.id}`, undefined, HILLS)).json.invoice?.number === invoice?.number, invoice && invoice.number);
  await call('admin', 'PUT', '/api/admin/settings', { ...savedInvoiceSettings, ...sameMoney }, HILLS);
  check('the invoice is sold by the store: its registered name, GSTIN, FSSAI number and state', !!sheet && invoice.sheets.length === 1 && sheet.number === invoice.number
    && sheet.supplier.name === LEGAL_NAME && sheet.supplier.gstin === '33ABCDE1234F1Z5' && sheet.supplier.fssai === '12345678901234' && sheet.supplier.state_code === '33' && sheet.kind === (r.json.tax ? 'tax_invoice' : 'bill_of_supply'),
  JSON.stringify(sheet && { ...sheet.supplier, kind: sheet.kind }).slice(0, 240));
  // With tax charged, a shopper in the store's state pays CGST + SGST (the shop here charges none)
  check('the invoice adds up to the order, its tax split for a shopper in the same state', !!sheet && sheet.total === r.json.total && sheet.tax === r.json.tax && sheet.delivery === r.json.shipping
    && invoice.place_of_supply.code === '33' && sheet.split === (r.json.tax ? 'cgst_sgst' : 'none') && sheet.cgst + sheet.sgst === sheet.tax && sheet.igst === 0 && sheet.taxes.length === 1,
  JSON.stringify(sheet && { total: sheet.total, order: r.json.total, tax: sheet.tax, orderTax: r.json.tax, split: sheet.split, cgst: sheet.cgst, sgst: sheet.sgst }));
  // An issued invoice keeps the details it was issued with
  r = await call('admin', 'PUT', '/api/admin/settings', { ...savedInvoiceSettings, ...sameMoney, legal_name: 'Renamed Later Ltd' }, HILLS);
  r = await call('hills', 'GET', `/api/orders/${token}`);
  check('the shopper sees the order shipped, with its invoice', r.status === 200 && r.json.status === 'shipped' && !!r.json.invoice && r.json.invoice.number === approvedInvoice?.number && r.json.items.every((l) => l.commission === undefined));
  check('an issued invoice keeps the business details it was issued with', !!r.json.invoice && r.json.invoice.sheets[0].supplier.name === LEGAL_NAME, r.json.invoice && r.json.invoice.sheets[0].supplier.name);
  r = await call('admin', 'PUT', `/api/admin/orders/${order.id}/status`, { status: 'cancelled' }, HILLS);
  const stockAfterCancel = (await call('admin', 'GET', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS)).json.stock;
  check('cancelling a paid order puts the stock back', r.status === 200 && r.json.status === 'cancelled' && stockAfterCancel === 20, `${r.json.status} stock ${stockAfterCancel}`);

  r = await call('admin', 'GET', '/api/admin/customers', undefined, HILLS);
  const shopper = Array.isArray(r.json) && r.json.find((c) => c.email === email);
  check('customers list with their figures', r.status === 200 && !!shopper && shopper.order_count === 1 && shopper.city === 'Ooty' && shopper.store === 'hills', JSON.stringify(shopper));
  const agroCustomers = (await call('admin', 'GET', '/api/admin/customers', undefined, AGRO)).json;
  check('each shop lists only its own customers', agroCustomers.filter((c) => c.email === email).length === 1 && agroCustomers.every((c) => c.store === 'agro') && r.json.every((c) => c.store === 'hills'));
  r = await call('admin', 'GET', `/api/admin/customers/${shopper.id}`);
  check('one customer with their orders', r.status === 200 && JSON.stringify(r.json).includes(token));
  r = await call('admin', 'GET', '/api/admin/customers?page=0&q=ooty', undefined, HILLS);
  check('a customer is found by the town they live in', r.json.total >= 1 && r.json.rows.some((c) => c.id === shopper.id && c.order_count === 1), JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'GET', `/api/admin/orders?customer=${shopper.id}&filter=all&page=0`, undefined, AGRO);
  check("a customer's orders in both shops, a page at a time", r.json.total === 1 && r.json.rows[0].token === token, r.json.total);

  r = await call('admin', 'POST', '/api/admin/banners', { title: 'Second slide', text: 'More from the hills', button_text: 'Shop', button_link: '/shop' }, HILLS);
  const banner = r.json;
  check('a banner is added', r.status === 201 && banner.store === 'hills', r.status);
  const slides = (await call('admin', 'GET', '/api/admin/banners', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/banners/order', { ids: slides.map((b) => b.id).reverse() }, HILLS);
  check('banners are reordered', r.status === 200 && r.json[0].id === banner.id, r.status);
  check('the shop shows the slides that are switched on', (await call('hills', 'GET', '/api/store')).json.banners.length === slides.filter((b) => b.active).length);
  check('the starter slide was switched off for the banner design, not deleted', slides.some((b) => b.badge === 'From the hills' && !b.active));
  const design = slides.find((b) => b.image);
  r = await call('admin', 'PUT', `/api/admin/banners/${design.id}`, { title: 'Hill tea', button_text: 'Shop tea', button_link: '/shop', text_place: 'below' }, HILLS);
  check('where a slide\'s words go is saved', r.status === 200 && r.json.text_place === 'below' && r.json.title === 'Hill tea', JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'PUT', `/api/admin/banners/${design.id}`, { button_link: '/shop?category=honey' }, HILLS);
  check('a picture with no words keeps its link without button text (the picture opens it)', r.status === 200 && r.json.button_link === '/shop?category=honey' && r.json.image === design.image, JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'PUT', `/api/admin/banners/${design.id}`, { title: 'Words', button_link: '/shop' }, HILLS);
  check('a slide with words still needs button text for a link', r.status === 422 && !!(r.json.errors || {}).button_text, r.status);
  r = await call('admin', 'PUT', `/api/admin/banners/${slides.find((b) => !b.image).id}`, { button_link: '/shop' }, HILLS);
  check('so does a slide with no photo', r.status === 422, r.status);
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

  // ---- Switched off, never deleted ----
  const inShop = async (product) => (await call('hills', 'GET', `/api/products/${product.slug}`)).status === 200;
  r = await call('admin', 'DELETE', `/api/admin/categories/${honey.id}`, undefined, HILLS);
  check('a category cannot be deleted', r.status === 404, r.status);
  r = await call('admin', 'PUT', `/api/admin/categories/${honey.id}/active`, { active: false }, HILLS);
  let shopCats = (await call('hills', 'GET', '/api/store')).json.categories;
  check('a switched-off category and the ones inside it leave the shop', r.status === 200 && !shopCats.some((c) => c.id === honey.id || c.parent_id === honey.id), r.status);
  check('and so do the products filed in it', !(await inShop(honeyProduct)) && !(await call('hills', 'GET', '/api/products')).json.some((p) => p.id === honeyProduct.id));
  r = await call('admin', 'GET', '/api/admin/categories?page=0&q=jams', undefined, HILLS);
  check('the admin still lists it, and the one inside it says which category hides it', r.json.rows[0].active === 0 && r.json.rows[1].off_above === 'Hill Honey & Jams', JSON.stringify(r.json.rows).slice(0, 200));
  r = await call('admin', 'PUT', `/api/admin/categories/${honey.id}/active`, { active: true }, HILLS);
  shopCats = (await call('hills', 'GET', '/api/store')).json.categories;
  check('switched on again, it is back with its products', r.status === 200 && shopCats.some((c) => c.id === honey.id) && await inShop(honeyProduct));

  r = await call('admin', 'DELETE', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS);
  check('the admin panel cannot delete a product', r.status === 404, r.status);
  r = await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/active`, { active: false }, HILLS);
  check('the admin switches a product off; it says it has been ordered', r.status === 200 && r.json.active === 0 && r.json.ordered === true, `${r.status} ${r.json.active} ${r.json.ordered}`);
  check('a switched-off product leaves the shop', !(await inShop(honeyProduct)));
  const honeyForm = { store: 'hills', name: 'Wild Hill Honey', category_id: honey.id, unit: '500 g', price: '450', stock: '20', active: '1', featured: '1', sku: 'KR-HON-500', barcode: '8901234500002', tax_rate: '5' };
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, honeyForm);
  check('saving it in the seller panel cannot switch it back on or feature it', r.status === 200 && r.json.active === 0 && r.json.featured === 0 && r.json.approval === 'approved', `${r.status} ${r.json.active} ${r.json.featured} ${r.json.approval}`);
  r = await call(HOUSE, 'DELETE', `/api/seller/products/${honeyProduct.id}`);
  check('an ordered product cannot be deleted', r.status === 409 && /ordered/.test(r.json.error), r.status);
  r = await call(HOUSE, 'GET', '/api/seller/products?page=0&q=kr-hon');
  check('the seller panel shows it as ordered and switched off', r.json.rows.length === 1 && r.json.rows[0].ordered === true && r.json.rows[0].active === 0, JSON.stringify(r.json.rows).slice(0, 160));
  check('the admin on/off takes only on or off', (await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/active`, { active: 'maybe' }, HILLS)).status === 422);
  r = await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/featured`, { featured: true }, HILLS);
  check('the admin features a product', r.status === 200 && r.json.featured === 1, r.status);
  await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/featured`, { featured: false }, HILLS);
  r = await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/active`, { active: true }, HILLS);
  check('switched on again, it is back in the shop', r.status === 200 && r.json.active === 1 && await inShop(honeyProduct));

  for (const [query, label] of [['q=honey', 'search'], [`category=${honey.slug}`, 'a category'], ['sort=price_asc', 'sorted by price'], ['sort=name', 'sorted by name'], ['featured=1', 'featured'], [`ids=${honeyProduct.id}`, 'by id']]) {
    r = await call('hills', 'GET', `/api/products?${query}`);
    check(`the shop lists products: ${label}`, r.status === 200 && Array.isArray(r.json), r.status);
  }
  // Several categories ticked together: the products of each, and Google is told the page is not for listing
  {
    const idsOf = async (query) => (await call('hills', 'GET', `/api/products?${query}`)).json.map((p) => p.id).sort((a, b) => a - b);
    const inHoney = await idsOf(`category=${honey.slug}`);
    const everyProduct = (await call('hills', 'GET', '/api/products')).json;
    const other = everyProduct.find((p) => p.category_slug && p.category_slug !== honey.slug && !inHoney.includes(p.id));
    check('(a second Kurinji Roots category with products, to tick with honey)', !!other, JSON.stringify(everyProduct.map((p) => p.category_slug)));
    const inOther = await idsOf(`category=${other.category_slug}`);
    const both = await idsOf(`category=${encodeURIComponent(`${honey.slug},${other.category_slug}`)}`);
    check('two categories ticked together list the products of both', both.length === new Set([...inHoney, ...inOther]).size && [...inHoney, ...inOther].every((id) => both.includes(id)), JSON.stringify({ inHoney, inOther, both }));
    check('…a category ticked twice, or one that is not there, changes nothing', JSON.stringify(await idsOf(`category=${encodeURIComponent(`${honey.slug}, ${honey.slug},no-such-category`)}`)) === JSON.stringify(inHoney));
    r = await call('hills', 'GET', `/api/brands?category=${encodeURIComponent(`${honey.slug},${other.category_slug}`)}`);
    check('…the Brands filter lists the brands of both', r.status === 200 && Array.isArray(r.json.brands), JSON.stringify(r.json));
    const otherCat = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json.find((c) => c.slug === other.category_slug);
    r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/shop?category=${honey.slug},${other.category_slug}`)}`);
    const canonical = (r.json.tags || []).find(([, attrs]) => attrs.rel === 'canonical');
    check('…its page is titled with both names, kept out of Google, and points Google to the whole shop', r.json.status === 200 && r.json.title.includes(honey.name) && r.json.title.includes(otherCat.name)
      && /noindex/.test(JSON.stringify(r.json.tags)) && !!canonical && canonical[1].href.endsWith('/shop'), JSON.stringify({ title: r.json.title, status: r.json.status, canonical }));
    r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent('/shop?category=no-such,nor-this')}`);
    check('…and categories that are none of the shop\'s are a page not found', r.json.status === 404, JSON.stringify({ title: r.json.title, status: r.json.status }));
  }
  r = await call('agro', 'GET', '/api/products?sort=price_desc');
  check('Agro lists its products most expensive first', r.json.length > 1 && r.json[0].price >= r.json[r.json.length - 1].price);
  check('…and as few as asked for (the search box suggests a few as it is typed)', (await call('agro', 'GET', '/api/products?limit=1')).json.length === 1);
  r = await call('hills', 'GET', '/api/products?q=honey%20wild');
  check('the shop search finds each word, in any order', r.json.some((p) => p.id === honeyProduct.id), JSON.stringify(r.json.map((p) => p.name)));

  // Brands: the shop page's Brands filter is searched by the server, and the brands ticked are listed by it
  const honeyForm2 = (await call(HOUSE, 'GET', `/api/seller/products/${honeyProduct.id}`)).json;
  const withBrand = async (brandName) => {
    const p = honeyForm2;
    await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { store: p.store, name: p.name, category_id: p.category_id || '', unit: p.unit || '', price: (p.price / 100).toFixed(2), stock: String(p.stock), description: p.description || '',
      tax_rate: String(p.tax_rate), hsn: p.hsn || '', brand: brandName, mrp: p.mrp ? (p.mrp / 100).toFixed(2) : '', weight: p.weight ? String(p.weight) : '', sku: p.sku || '', barcode: p.barcode || '' });
    await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/approval`, { approval: 'approved' }, HILLS);
  };
  // Typed with a stray ": " in front, as copied from a label
  await withBrand(': Nilgiri Bee Farm');
  r = await call('hills', 'GET', '/api/brands');
  check('the shop lists the brands of its products, with how many each has (a ": " typed in front of the name dropped)', r.json.brands.some((b) => b.name === 'Nilgiri Bee Farm' && b.count === 1) && r.json.all >= 1, JSON.stringify(r.json));
  r = await call('hills', 'GET', '/api/brands?search=bee');
  const allBrands = r.json.all;
  check('…searched by the server as the shopper types', r.json.brands.length === 1 && r.json.brands[0].name === 'Nilgiri Bee Farm', JSON.stringify(r.json));
  r = await call('hills', 'GET', '/api/brands?search=nothing-like-it');
  check('…saying how many there are when none is found', r.json.brands.length === 0 && r.json.all === allBrands, JSON.stringify(r.json));
  r = await call('hills', 'GET', `/api/brands?category=${honey.slug}&q=honey`);
  check('…for the products of the category and search being looked at', r.json.brands.some((b) => b.name === 'Nilgiri Bee Farm'), JSON.stringify(r.json));
  r = await call('hills', 'GET', `/api/products?brands=${encodeURIComponent('nilgiri bee farm|Nobody')}`);
  check('the products of the brands ticked come from the server', r.json.length === 1 && r.json[0].id === honeyProduct.id, JSON.stringify(r.json.map((p) => p.name)));
  await withBrand('');
  check('…and a brand no product has any more is not listed', !(await call('hills', 'GET', '/api/brands')).json.brands.some((b) => b.name === 'Nilgiri Bee Farm') && await inShop(honeyProduct));

  // An HSN code typed is kept as typed; cleared, the product gets its kind's again
  const honeyForHsn = (await call(HOUSE, 'GET', `/api/seller/products/${honeyProduct.id}`)).json;
  const saveHsn = async (hsn) => {
    const p = honeyForHsn;
    const saved = await call(HOUSE, 'PUT', `/api/seller/products/${p.id}`, { store: p.store, name: p.name, category_id: p.category_id || '', unit: p.unit || '', price: (p.price / 100).toFixed(2), stock: String(p.stock), description: p.description || '',
      tax_rate: String(p.tax_rate), hsn, brand: p.brand || '', mrp: p.mrp ? (p.mrp / 100).toFixed(2) : '', weight: p.weight ? String(p.weight) : '', sku: p.sku || '', barcode: p.barcode || '' });
    await call('admin', 'PUT', `/api/admin/products/${p.id}/approval`, { approval: 'approved' }, HILLS);
    return saved.json.hsn;
  };
  const typedHsn = await saveHsn(' 04.09 ');
  const clearedHsn = await saveHsn('');
  check('an HSN code typed is kept (without spaces or dots); cleared, the product gets its kind\'s again', typedHsn === '0409' && clearedHsn === '040900' && await inShop(honeyProduct), `${typedHsn} ${clearedHsn}`);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643001&product=${honeyProduct.id}&qty=1`);
  check('the delivery check answers for a pincode', r.status === 200 && r.json.pincode === '643001', r.status);

  // The address forms fill in the town and state from the PIN code (India Post's list)
  r = await call('hills', 'GET', '/api/pincodes/643217');
  check('a PIN code gives its state, district and town, and the other places it serves',
    r.status === 200 && r.json.state === 'Tamil Nadu' && r.json.district === 'The Nilgiris' && r.json.town === 'Kotagiri'
      && r.json.places[0] === 'Kotagiri' && r.json.places.includes('Kodanad') && /max-age/.test(r.headers['cache-control'] || ''),
    JSON.stringify(r.json).slice(0, 200));
  const townOf = async (pin, site = 'hills') => (await call(site, 'GET', `/api/pincodes/${pin}`)).json.town;
  const cityTowns = [await townOf('600017'), await townOf('411038', 'agro'), await townOf('500032'), await townOf('110001'), await townOf('643001'), await townOf('422007')];
  check('a part of a city has the city for its town; elsewhere the post office that delivers there',
    cityTowns.join() === 'Chennai,Pune,Hyderabad,New Delhi,Udagamandalam,Nashik', cityTowns.join());
  r = await call('hills', 'GET', '/api/pincodes/999999');
  const notListed = r.status === 404 && /not on India Post/.test(r.json.error);
  r = await call('hills', 'GET', '/api/pincodes/6432');
  check('a PIN code not on the list is said to be unknown, and one that is not 6 digits is refused', notListed && r.status === 422, r.status);
  const { deliveryForOrder } = require('../src/models/addressModel');
  const linesFor = (a) => deliveryForOrder({ address: '9 Lake Road', address2: 'T Nagar', landmark: '', ...a }).address.split('\n');
  check('an order gets no district line where the district is the town itself, and a typed district before the PIN code\'s',
    linesFor({ district: 'Chennai', city: 'Chennai', pincode: '600017' }).length === 2 && linesFor({ district: '', city: 'Chennai', pincode: '600017' }).length === 2
      && linesFor({ district: 'Nilgiris', city: 'Kotagiri', pincode: '643217' })[2] === 'District: Nilgiris', JSON.stringify(linesFor({ district: '', city: 'Chennai', pincode: '600017' })));

  r = await call('hills', 'PUT', '/api/account', { name: 'Test Shopper Two', phone: '9876543211' });
  check('the shopper changes their name', r.status === 200, r.status);
  const address = (await call('hills', 'GET', '/api/account/addresses')).json;
  const firstAddress = (Array.isArray(address) ? address : address.addresses)[0];
  r = await call('hills', 'POST', '/api/account/addresses', { label: 'Work', name: 'Test Shopper', phone: '9876543210', address: '4 Tea Estate Road', address2: 'Coonoor', district: 'The Nilgiris', city: 'Coonoor', state: 'Tamil Nadu', pincode: '643101', billing_same: true, is_default: true });
  const book = (await call('hills', 'GET', '/api/account/addresses')).json;
  const entries = Array.isArray(book) ? book : book.addresses;
  check('a second address becomes the default', r.status === 201 && entries.length === 2 && entries.filter((a) => a.is_default).length === 1 && entries[0].city === 'Coonoor', JSON.stringify(entries.map((a) => [a.city, a.is_default])));
  check('an address keeps its district', entries[0].district === 'The Nilgiris' && entries[1].district === '', JSON.stringify(entries.map((a) => a.district)));
  r = await call('hills', 'DELETE', `/api/account/addresses/${entries[0].id}`);
  const after = (await call('hills', 'GET', '/api/account/addresses')).json;
  const left = Array.isArray(after) ? after : after.addresses;
  check('deleting the default makes the other one the default', r.status === 200 && left.length === 1 && left[0].id === firstAddress.id && !!left[0].is_default);
  const removedAddress = entries[0];
  let removedRow;
  await inDb(async () => { removedRow = await require('../src/config/db').col('addresses').findOne({ id: removedAddress.id }); });
  check('a removed address is kept, marked removed, and is no longer the default', !!removedRow && /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(removedRow.removed_at || '') && removedRow.is_default_delivery === 0, JSON.stringify(removedRow && [removedRow.removed_at, removedRow.is_default_delivery]));
  check('…cannot be changed or removed again', (await call('hills', 'PUT', `/api/account/addresses/${removedAddress.id}`, { ...removedAddress, billing_same: true })).status === 404
    && (await call('hills', 'DELETE', `/api/account/addresses/${removedAddress.id}`)).status === 404);
  r = await call('hills', 'POST', '/api/checkout', { address_id: removedAddress.id, items: [{ id: honeyProduct.id, qty: 1 }] }, { Origin: URLS.hills });
  check('…nor be ordered to', r.status === 422 && !!r.json.errors.address_id, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/customers/${removedRow.customer_id}`, undefined, HILLS);
  check('the admin still sees it, marked removed by the customer, after the ones in use', r.status === 200 && r.json.addresses.length === 2
    && r.json.addresses[1].id === removedAddress.id && !!r.json.addresses[1].removed_at && !r.json.addresses[0].removed_at, JSON.stringify((r.json.addresses || []).map((a) => [a.id, a.removed_at])));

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
  const sellerForm = { ...r.json, password: '' };
  r = await call('admin', 'PUT', `/api/admin/sellers/${seller.id}`, { ...sellerForm, gstin: '32ABCDE1234F1Z', fssai: '123' });
  check("a seller's GSTIN and FSSAI number are checked", r.status === 422 && !!r.json.errors.gstin && !!r.json.errors.fssai, JSON.stringify(r.json.errors));
  r = await call('admin', 'PUT', `/api/admin/sellers/${seller.id}`, { ...sellerForm, gstin: '32 abcde1234f1z5', fssai: '12345678901234' });
  check("a seller's GSTIN and FSSAI number are saved, for their invoices", r.status === 200 && r.json.gstin === '32ABCDE1234F1Z5' && r.json.fssai === '12345678901234', `${r.status} ${r.json.gstin} ${r.json.fssai}`);
  const shopOwn = (await call(HOUSE, 'GET', '/api/seller/products')).json;
  check("the house account manages the shop's own products, in both shops", Array.isArray(shopOwn) && shopOwn.length > 0 && shopOwn.every((p) => p.seller_id === null)
    && shopOwn.some((p) => p.store === 'hills') && shopOwn.some((p) => p.store === 'agro'), Array.isArray(shopOwn) ? shopOwn.length : JSON.stringify(shopOwn));
  check("but not a seller's", (await call(HOUSE, 'GET', `/api/seller/products/${sellerProduct.id}`)).status === 404);
  r = await call(HOUSE, 'GET', '/api/seller/orders');
  check("the house account sees the orders with the shop's own items, and only those items", r.status === 200 && Array.isArray(r.json)
    && r.json.every((o) => o.items.length > 0 && o.items.every((item) => item.seller_id === null)), JSON.stringify(r.json).slice(0, 200));
  r = await call(HOUSE, 'GET', '/api/seller/dashboard');
  check("the shop's money stays in the admin panel; the house dashboard charts the shop's own sales", (await call(HOUSE, 'GET', '/api/seller/earnings')).status === 403
    && r.json.house === true && r.json.money === undefined && Array.isArray(r.json.chart) && r.json.chart.length === 30 && typeof r.json.toShip === 'number', JSON.stringify(r.json).slice(0, 200));
  r = await call('seller', 'GET', '/api/seller/dashboard');
  check("a seller's dashboard charts their sales of the last 30 days", Array.isArray(r.json.chart) && r.json.chart.length === 30
    && r.json.chart.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.day) && Number.isInteger(d.orders) && Number.isInteger(d.revenue)), JSON.stringify(r.json.chart || r.json).slice(0, 160));
  const sellerDash = r.json;
  check("a seller's dashboard counts their products in the store and those running low", typeof sellerDash.stock?.live === 'number' && typeof sellerDash.stock.low === 'number' && Array.isArray(sellerDash.stock.lowStock), JSON.stringify(sellerDash.stock));
  r = await call('seller', 'GET', '/api/seller/dashboard/period?days=7');
  check("a seller's dashboard gives a period's figures, compared with the period before", r.status === 200 && r.json.days === 7 && r.json.chartDays === 7 && r.json.series.length === 7
    && [r.json.revenue, r.json.orders, r.json.items, r.json.customers].every(Number.isInteger) && !!r.json.before && typeof r.json.statusCounts.processing === 'number' && Array.isArray(r.json.topProducts), JSON.stringify(r.json).slice(0, 200));
  r = await call('seller', 'GET', '/api/seller/dashboard/period?days=all');
  check("a seller's all-time sales on the dashboard are what their earnings count", r.status === 200 && r.json.days === null && r.json.before === null && r.json.series.length === 90
    && r.json.revenue === sellerDash.money.sales && r.json.items === sellerDash.money.items, `${r.json.revenue}/${sellerDash.money.sales} ${r.json.items}/${sellerDash.money.items}`);
  r = await call(HOUSE, 'GET', '/api/seller/dashboard/period?days=365');
  check("the house dashboard's best sellers are the shop's own products", r.status === 200 && Array.isArray(r.json.byShop)
    && r.json.topProducts.every((p) => shopOwn.some((own) => own.id === p.product_id) || p.product_id === null), JSON.stringify(r.json.topProducts).slice(0, 200));
  const houseRow = sellers.sellers.find((s) => s.house === 1);
  check('the admin lists the house account with the shop\'s products', !!houseRow && houseRow.products === shopOwn.length, houseRow && houseRow.products);
  check('the dashboard does not count the house account as a seller', (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.sellers === 1);

  // ---- Delivery worked out from where each parcel is sent from (Shiprocket test mode) ----
  r = await call('seller', 'PUT', '/api/seller/pickup', { pickup_pincode: '6410', pickup_city: 'Coimbatore', pickup_state: 'Tamil Nadu' });
  check('a pickup PIN code needs six digits', r.status === 422 && !!r.json.errors.pickup_pincode);
  r = await call('seller', 'PUT', '/api/seller/pickup', { pickup_pincode: '641001', pickup_city: 'Coimbatore', pickup_state: 'Tamil Nadu' });
  check('the seller saves where their parcels are picked up', r.status === 200 && r.json.pickup_pincode === '641001' && r.json.pickup_city === 'Coimbatore');
  r = await call('seller', 'POST', '/api/seller/products', { store: 'hills', name: 'Seller Cardamom', category_id: honey.id, price: '150', stock: '10', weight: '250', tax_rate: '5' });
  const cardamom = r.json;
  await call('admin', 'PUT', `/api/admin/products/${cardamom.id}/approval`, { approval: 'approved' }, HILLS);
  const flatSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/settings', { ...flatSettings, shipping_fee: (flatSettings.shipping_fee / 100).toFixed(2), free_shipping_over: '0',
    delivery_mode: 'shiprocket', pickup_pincode: '643001', pickup_location: 'Primary', pickup_city: 'Ooty', pickup_state: 'Tamil Nadu', default_weight: '500' }, HILLS);
  check('live courier rates are switched on, with the shop\'s pickup town', r.status === 200, `${r.status} ${JSON.stringify(r.json.errors || '')}`);
  check('…in Kurinji Roots only: Agro keeps its own way of charging delivery', (await call('agro', 'GET', '/api/store')).json.settings.delivery_mode === 'flat');
  r = await call('hills', 'GET', `/api/shipping/check?pincode=600001&product=${cardamom.id}&qty=2`);
  check('a seller\'s product is quoted from the seller\'s PIN code', r.status === 200 && r.json.live && r.json.from.pincode === '641001' && r.json.from.seller === true && r.json.from.city === 'Coimbatore'
    && r.json.parcels.length === 1 && r.json.parcels[0].from.pincode === '641001' && r.json.weight === 500 && r.json.item_weight === 250 && r.json.qty === 2, JSON.stringify(r.json).slice(0, 300));
  check('the product page gets the whole calculation', r.json.charge > 0 && r.json.charge === r.json.parcels[0].charge && !!r.json.parcels[0].courier && !!r.json.etd && r.json.to.pincode === '600001' && r.json.free_left === 0);
  const fromSeller = r.json.charge;
  r = await call('hills', 'GET', `/api/shipping/check?pincode=641002&product=${cardamom.id}&qty=2`);
  check('nearer the seller, delivery costs less and is quicker', r.json.charge < fromSeller && r.json.days < 6, `${r.json.charge} vs ${fromSeller}, ${r.json.days} days`);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=600001&product=${honeyProduct.id}&qty=1`);
  check('the shop\'s own product is quoted from the shop\'s pickup PIN code', r.json.from.pincode === '643001' && r.json.from.seller === false && r.json.from.city === 'Ooty' && r.json.weight_known === false);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: cardamom.id, qty: 2 }], pincode: '600001' });
  const two = r.json.delivery;
  check('a cart with the shop\'s and a seller\'s products travels as two parcels, each priced for its route', two.parcels.length === 2 && two.parcels[0].from.pincode === '643001' && two.parcels[1].from.pincode === '641001'
    && two.charge === two.parcels[0].charge + two.parcels[1].charge && r.json.shipping === two.charge && two.parcels[1].items[0].name === 'Seller Cardamom' && two.parcels[1].weight === 500, JSON.stringify(two).slice(0, 300));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: cardamom.id, qty: 1 }], pincode: '990001' });
  check('a PIN code no courier serves cannot be ordered to', r.json.delivery.serviceable === false && r.json.delivery.charge === null && /990001/.test(r.json.delivery.message), JSON.stringify(r.json.delivery).slice(0, 160));
  // Delivery within the PIN code a parcel is sent from is free, whatever the order comes to
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643001&product=${honeyProduct.id}&qty=1`);
  check('sent within the customer\'s own PIN code, delivery is free', r.status === 200 && r.json.charge === 0 && r.json.local === true && r.json.parcels[0].local === true
    && r.json.parcels[0].charge === 0 && r.json.free_left === 0 && r.json.serviceable === true, JSON.stringify(r.json).slice(0, 300));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: cardamom.id, qty: 2 }], pincode: '643001' });
  const mixed = r.json.delivery;
  check('…only for the parcel sent from there: the other one is charged', mixed.parcels.length === 2 && mixed.parcels[0].local === true && mixed.parcels[0].charge === 0
    && !mixed.parcels[1].local && mixed.parcels[1].charge > 0 && mixed.charge === mixed.parcels[1].charge && r.json.shipping === mixed.charge && !mixed.local, JSON.stringify(mixed).slice(0, 300));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: cardamom.id, qty: 2 }], pincode: '641001' });
  check('…and a seller\'s parcel to the seller\'s own PIN code is free too', r.json.shipping === 0 && r.json.delivery.local === true && r.json.total === r.json.subtotal - (r.json.discount || 0) + (r.json.tax_inclusive ? 0 : r.json.tax), JSON.stringify(r.json.delivery).slice(0, 200));

  // A product the store takes out of free delivery (a heavy roll, say) is always charged for,
  // and does not count towards the free-delivery amount
  r = await call('admin', 'PUT', `/api/admin/products/${cardamom.id}/free-delivery`, { free_delivery: false }, HILLS);
  check('the store takes a product out of free delivery', r.status === 200 && r.json.no_free_delivery === 1, `${r.status} ${r.json.no_free_delivery}`);
  check('…on or off, nothing else', (await call('admin', 'PUT', `/api/admin/products/${cardamom.id}/free-delivery`, { free_delivery: 'maybe' }, HILLS)).status === 422);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=641001&product=${cardamom.id}&qty=2`);
  check('…so it is charged for even within the PIN code it is sent from', r.json.charge > 0 && !r.json.local && r.json.parcels[0].local === true && r.json.parcels[0].charge === r.json.parcels[0].cost
    && r.json.excluded[0] === 'Seller Cardamom' && r.json.free_left === 0, JSON.stringify(r.json).slice(0, 300));
  const liveSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  const freeOver = (rupees) => call('admin', 'PUT', '/api/admin/settings', { ...liveSettings, shipping_fee: (liveSettings.shipping_fee / 100).toFixed(2), free_shipping_over: rupees }, HILLS);
  r = await freeOver('1');
  check('(free delivery over ₹1, for the checks that follow)', r.status === 200, `${r.status} ${JSON.stringify(r.json.errors || '')}`);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: cardamom.id, qty: 2 }], pincode: '600001' });
  const overFree = r.json.delivery;
  check('over the free-delivery amount the rest goes free, but not a product taken out of it', overFree.free === true && overFree.parcels[0].charge === 0 && overFree.parcels[1].charge > 0
    && overFree.parcels[1].charge === overFree.parcels[1].cost && overFree.charge === overFree.parcels[1].charge && r.json.shipping === overFree.charge && overFree.excluded[0] === 'Seller Cardamom'
    && overFree.free_goods === r.json.lines.find((line) => line.product.id === honeyProduct.id).total, JSON.stringify(overFree).slice(0, 300));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: cardamom.id, qty: 2 }], pincode: '600001' });
  check('…and it does not count towards the free-delivery amount', r.json.delivery.free === false && r.json.delivery.free_goods === 0 && r.json.shipping > 0, JSON.stringify(r.json.delivery).slice(0, 200));
  await freeOver('0');
  r = await call('admin', 'PUT', `/api/admin/products/${cardamom.id}/free-delivery`, { free_delivery: true }, HILLS);
  check('…and put back, it goes free again', r.status === 200 && r.json.no_free_delivery === 0
    && (await call('hills', 'GET', `/api/shipping/check?pincode=641001&product=${cardamom.id}&qty=2`)).json.charge === 0);
  r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=643002&weight=500', undefined, HILLS);
  const near = r.json;
  r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=110001&weight=500', undefined, HILLS);
  check('admin tries a rate: far away costs more and takes longer', near.serviceable && r.json.serviceable && r.json.charge > near.charge && r.json.days > near.days && r.json.from === '643001', JSON.stringify([near, r.json]).slice(0, 200));
  check('admin rate needs real PIN codes', (await call('admin', 'GET', '/api/admin/shipping/rate?from=64&to=110001&weight=500', undefined, HILLS)).status === 422);
  // The rate calculator: a light but big box is charged for its volumetric weight (30 × 20 × 15 cm ÷ 5000 = 1.8 kg, so 2 kg)
  const calculator = (query) => call('admin', 'GET', `/api/admin/shipping/calculator?${query}`, undefined, HILLS);
  r = await calculator('from=643001&to=110001&weight=0.3&length=30&breadth=20&height=15&cod=1&value=1000');
  check('the rate calculator charges a big light box for its volumetric weight', r.status === 200 && r.json.weight.actual === 300 && r.json.weight.volumetric === 1800 && r.json.weight.applicable === 2000
    && r.json.from.city === 'Ooty' && r.json.value === 100000 && r.json.cod === true, JSON.stringify(r.json).slice(0, 240));
  const listed = r.json.couriers || [];
  check('it lists every courier, air and surface, cheapest first, with the cash on delivery charge', listed.length === 3 && listed.some((c) => c.mode === 'air') && listed.some((c) => c.mode === 'surface')
    && listed.every((c, i) => i === 0 || listed[i - 1].charge <= c.charge) && listed.every((c) => c.cod_charges > 0 && c.charge === c.freight + c.cod_charges)
    && r.json.cheapest === listed[0].id && listed.find((c) => c.id === r.json.fastest).days === Math.min(...listed.map((c) => c.days)), JSON.stringify(listed).slice(0, 240));
  r = await calculator('from=643001&to=643002&weight=0.3');
  check('a small parcel is charged for half a kilogram at least, and prepaid has no COD charge', r.json.weight.applicable === 500 && r.json.couriers.every((c) => c.cod_charges === 0) && r.json.couriers[0].charge < listed[0].freight, JSON.stringify(r.json.weight));
  r = await calculator('from=643001&to=110001&weight=0.3&length=30&cod=1');
  check('cash on delivery needs the value, and a box needs all three sides', r.status === 422 && !!r.json.errors.value && !!r.json.errors.dimensions, JSON.stringify(r.json.errors));
  r = await calculator('from=643001&to=990001&weight=1');
  check('the calculator says when no courier serves the route', r.status === 200 && r.json.serviceable === false && r.json.couriers.length === 0, JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'GET', '/api/admin/shipping/pickups', undefined, HILLS);
  check('admin lists the pickup addresses in Shiprocket', r.status === 200 && Array.isArray(r.json) && !!r.json[0].name && /^\d{6}$/.test(r.json[0].pincode), JSON.stringify(r.json).slice(0, 160));
  r = await call('admin', 'GET', `/api/admin/sellers/${seller.id}`);
  check('admin sees the seller\'s pickup address', r.json.seller ? r.json.seller.pickup_pincode === '641001' : r.json.pickup_pincode === '641001', JSON.stringify(r.json).slice(0, 160));
  // ---- Pickup points: a seller, or the shop, sends from several places ----
  r = await call('admin', 'GET', '/api/admin/pickups', undefined, HILLS);
  const shopMain = r.json[0];
  check('the shop\'s pickup address became its main pickup point', r.status === 200 && r.json.length === 1 && shopMain.name === 'Main' && shopMain.pincode === '643001' && shopMain.is_default === 1 && shopMain.location === 'Primary', JSON.stringify(r.json));
  check('a pickup point needs a whole address', (await call('admin', 'POST', '/api/admin/pickups', { name: 'Kumily', pincode: '68', city: 'Kumily', state: 'Kerala' }, HILLS)).status === 422);
  r = await call('admin', 'POST', '/api/admin/pickups', { name: 'Kumily warehouse', address: 'Spice market road', pincode: '685509', city: 'Kumily', state: 'Kerala', location: 'Kumily' }, HILLS);
  const kumily = r.json;
  check('admin adds a second pickup point for the shop', r.status === 201 && kumily.is_default === 0 && kumily.location === 'Kumily'
    && (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.pickup_pincode === '643001', JSON.stringify(kumily));
  r = await call('seller', 'GET', '/api/seller/pickups');
  check('the seller\'s pickup address became their main pickup point', r.status === 200 && r.json.editable === true && r.json.points.length === 1 && r.json.points[0].pincode === '641001', JSON.stringify(r.json));
  r = await call('seller', 'POST', '/api/seller/pickups', { name: 'Salem godown', pincode: '636001', city: 'Salem', state: 'Tamil Nadu' });
  const salem = r.json;
  check('a seller adds another pickup point', r.status === 201 && salem.seller_id === seller.id && salem.store === null, JSON.stringify(salem));
  r = await call(HOUSE, 'GET', '/api/seller/pickups');
  check('the house account sees the shop\'s points in both shops, and can change them', r.json.editable === true && r.json.points.some((p) => p.id === kumily.id && p.store === 'hills'), JSON.stringify(r.json).slice(0, 200));
  r = await call(HOUSE, 'GET', '/api/seller/pickups?store=agro');
  check('with a shop given, only that shop\'s points', r.status === 200 && r.json.store === 'agro' && r.json.points.every((p) => p.store === 'agro') && !r.json.points.some((p) => p.id === kumily.id), JSON.stringify(r.json).slice(0, 200));
  check('the house account says which shop a new point is for', (await call(HOUSE, 'POST', '/api/seller/pickups', { name: 'X', pincode: '600001', city: 'Chennai', state: 'Tamil Nadu' })).status === 422);
  r = await call(HOUSE, 'POST', '/api/seller/pickups?store=agro', { name: 'Chennai depot', address: 'Anna Salai', pincode: '600002', city: 'Chennai', state: 'Tamil Nadu', location: 'Chennai' });
  const chennai = r.json;
  check('the house account adds a pickup point to a shop, with its name in Shiprocket', r.status === 201 && chennai.store === 'agro' && chennai.seller_id === null && chennai.location === 'Chennai', JSON.stringify(r.json));
  check('a seller cannot change the shop\'s points', (await call('seller', 'PUT', `/api/seller/pickups/${chennai.id}?store=agro`, { name: 'Mine', pincode: '600002', city: 'Chennai', state: 'Tamil Nadu' })).status === 404
    && (await call('seller', 'GET', '/api/seller/shipping/pickups')).status === 403);
  r = await call(HOUSE, 'GET', '/api/seller/shipping/pickups');
  check('the house account lists the pickup addresses in Shiprocket', r.status === 200 && Array.isArray(r.json) && !!r.json[0].name, JSON.stringify(r.json).slice(0, 160));
  r = await call(HOUSE, 'DELETE', `/api/seller/pickups/${chennai.id}?store=agro`);
  check('the house account deletes one of the shop\'s points', r.status === 200 && !(await call('admin', 'GET', '/api/admin/pickups', undefined, AGRO)).json.some((p) => p.id === chennai.id), JSON.stringify(r.json));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Kumily Cardamom', category_id: honey.id, price: '200', stock: '20', weight: '100', tax_rate: '5', pickup_id: String(salem.id) });
  check('a product cannot ship from someone else\'s pickup point', r.status === 422 && !!r.json.errors.pickup_id, JSON.stringify(r.json));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Kumily Cardamom', category_id: honey.id, price: '200', stock: '20', weight: '100', tax_rate: '5', pickup_id: String(kumily.id) });
  const kumilyCardamom = r.json;
  check('a product ships from the pickup point chosen for it', r.status === 201 && kumilyCardamom.pickup_id === kumily.id, JSON.stringify(r.json).slice(0, 200));
  await call('admin', 'PUT', `/api/admin/products/${kumilyCardamom.id}/approval`, { approval: 'approved' }, HILLS);
  r = await call('seller', 'PUT', `/api/seller/products/${cardamom.id}`, { store: 'hills', name: 'Seller Cardamom', category_id: honey.id, price: '150', stock: '10', weight: '250', tax_rate: '5', pickup_id: String(salem.id) });
  check('changing only where a product ships from needs no approval again', r.status === 200 && r.json.pickup_id === salem.id && r.json.approval === 'approved', JSON.stringify(r.json).slice(0, 200));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: kumilyCardamom.id, qty: 1 }, { id: cardamom.id, qty: 1 }], pincode: '600001' });
  const three = r.json.delivery;
  check('a cart travels as one parcel per pickup point, the shop\'s first, each priced for its route', three.parcels.length === 3
    && three.parcels.map((p) => p.from.pincode).join() === '643001,685509,636001' && three.parcels[1].from.point === 'Kumily warehouse' && three.parcels[2].from.seller_id === seller.id
    && three.charge === three.parcels.reduce((sum, p) => sum + p.charge, 0), JSON.stringify(three.parcels && three.parcels.map((p) => p.from)).slice(0, 300));

  // ---- A seller sells only in the shops the store assigns them ----
  const sellerNow = (await call('admin', 'GET', `/api/admin/sellers/${seller.id}`)).json;
  check('a seller sells in both shops until the store chooses', JSON.stringify(sellerNow.stores) === '["hills","agro"]', JSON.stringify(sellerNow.stores));
  r = await call('admin', 'PUT', `/api/admin/sellers/${seller.id}`, { ...sellerNow, password: '', stores: [] });
  check('a seller sells in one shop at least', r.status === 422 && !!r.json.errors.stores, r.status);
  r = await call('admin', 'PUT', `/api/admin/sellers/${seller.id}`, { ...sellerNow, password: '', stores: ['agro'] });
  check('the store assigns a seller to Agro only', r.status === 200 && JSON.stringify(r.json.stores) === '["agro"]', JSON.stringify(r.json.stores));
  check('the seller panel knows', JSON.stringify((await call('seller', 'GET', '/api/seller/me')).json.stores) === '["agro"]');
  r = await call('seller', 'POST', '/api/seller/products', { store: 'hills', name: 'Not Here', category_id: honey.id, price: '10', stock: '1', tax_rate: '5' });
  check('the seller cannot add a product to a shop not assigned to them', r.status === 422 && /Agro shop only/.test(r.json.errors.store || ''), JSON.stringify(r.json.errors || r.json).slice(0, 160));
  r = await call('seller', 'GET', '/api/seller/products?page=0');
  check("…nor sees their products there", r.json.rows.every((p) => p.store === 'agro') && (await call('seller', 'GET', `/api/seller/products/${cardamom.id}`)).status === 404, JSON.stringify(r.json.rows.map((p) => p.store)));
  check('…and those products leave that shop', (await call('hills', 'GET', `/api/products/${cardamom.slug}`)).status === 404);
  r = await call('admin', 'PUT', `/api/admin/sellers/${seller.id}`, { ...sellerNow, password: '', stores: ['hills', 'agro'] });
  check('assigned to both shops again, the products are back', r.status === 200 && (await call('hills', 'GET', `/api/products/${cardamom.slug}`)).status === 200);

  // An order of the shop's products from two of its points is shipped as two parcels
  r = await call('hills', 'POST', '/api/checkout', { address_id: (await call('hills', 'GET', '/api/account/addresses')).json[0].id, items: [{ id: honeyProduct.id, qty: 1 }, { id: kumilyCardamom.id, qty: 1 }] }, { Origin: URLS.hills });
  const twoPointToken = r.json.token;
  r = await call('hills', 'POST', `/api/pay/mock/${twoPointToken}`);
  const twoPoint = r.json;
  check('each line of an order keeps the pickup point it is sent from', twoPoint.payment_status === 'paid'
    && twoPoint.items.find((l) => l.product_id === honeyProduct.id).pickup_id === shopMain.id && twoPoint.items.find((l) => l.product_id === kumilyCardamom.id).pickup_id === kumily.id, JSON.stringify(twoPoint.items).slice(0, 240));
  r = await call('admin', 'GET', `/api/admin/orders/${twoPoint.id}`, undefined, HILLS);
  check('admin sees the order\'s parcels, one per pickup point', r.json.shipments.length === 2 && r.json.shipments[0].pincode === '643001' && r.json.shipments[1].point === 'Kumily warehouse'
    && r.json.shipments[1].location === 'Kumily' && r.json.shipments[1].weight === 100, JSON.stringify(r.json.shipments).slice(0, 300));
  r = await call('admin', 'GET', `/api/admin/orders/${twoPoint.id}/rates`, undefined, HILLS);
  check('…and its courier rates for each, with the key each is booked by', r.status === 200 && r.json.parcels.length === 2 && r.json.parcels[1].from.pincode === '685509' && !!r.json.parcels[1].card
    && r.json.parcels.map((p) => p.key).join() === `pickup-${shopMain.id},pickup-${kumily.id}` && r.json.parcels.every((p) => p.booked === null), JSON.stringify(r.json.parcels.map((p) => [p.key, p.from.pincode])).slice(0, 200));
  await call('admin', 'PUT', `/api/admin/orders/${twoPoint.id}/status`, { status: 'ready' }, HILLS);
  r = await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment`, {}, HILLS);
  check('each parcel goes to Shiprocket on its own', r.status === 200 && !!r.json.shipments[0].shiprocket_shipment_id && !r.json.shipments[1].shiprocket_shipment_id, JSON.stringify(r.json.shipments || r.json).slice(0, 240));
  r = await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment/awb`, {}, HILLS);
  check('booking the first parcel (Shiprocket choosing) leaves the order ready for shipment', r.status === 200 && !!r.json.shipments[0].awb && r.json.shipments[0].courier_id === null && !r.json.shipments[1].awb && r.json.status === 'ready', `${r.status} ${r.json.status}`);
  check('…and, a parcel on its way, the approval cannot be taken back', (await call('admin', 'PUT', `/api/admin/orders/${twoPoint.id}/status`, { status: 'processing' }, HILLS)).status === 422);
  const kumilyKey = `pickup-${kumily.id}`;
  check('the courier chosen must be one from the rates', (await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment/awb`, { key: kumilyKey, courier_id: 'fast' }, HILLS)).status === 422
    && (await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment/awb`, { key: kumilyKey, courier_id: 99 }, HILLS)).status === 422
    && !(await call('admin', 'GET', `/api/admin/orders/${twoPoint.id}`, undefined, HILLS)).json.shipments[1].shiprocket_shipment_id);
  r = await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment/awb`, { key: kumilyKey, courier_id: 2 }, HILLS);
  check('choosing a courier enters the parcel in Shiprocket (-2 after the order number) and books that courier', r.status === 200 && r.json.shipments[1].courier === 'Test Air Express'
    && r.json.shipments[1].courier_id === 2 && r.json.shipments[1].charge > 0 && r.json.shipments[1].shiprocket_shipment_id === `${r.json.shipments[0].shiprocket_shipment_id}-2`, JSON.stringify(r.json.shipments || r.json).slice(0, 300));
  check('…and booking the last marks it shipped', r.status === 200 && r.json.shipments.every((x) => !!x.awb) && r.json.status === 'shipped', `${r.status} ${r.json.status}`);
  const secondAwb = r.json.shipments[1].awb;
  check('a booked parcel is not booked again', (await call('admin', 'POST', `/api/admin/orders/${twoPoint.id}/shipment/awb`, { key: kumilyKey, courier_id: 1 }, HILLS)).status === 422);
  r = await call('admin', 'GET', `/api/admin/orders/${twoPoint.id}/rates`, undefined, HILLS);
  check('the rates say who each parcel is booked with', r.json.parcels[1].booked && r.json.parcels[1].booked.courier === 'Test Air Express' && r.json.parcels[1].booked.awb === secondAwb && r.json.parcels[0].booked.courier_id === null, JSON.stringify(r.json.parcels.map((p) => p.booked)));
  r = await call('hills', 'GET', `/api/orders/${twoPointToken}`);
  check('the shopper sees both parcels\' tracking numbers', r.json.shipments.length === 2 && r.json.shipments[1].awb === secondAwb, JSON.stringify(r.json.shipments));
  check('…and can track each', (await call('hills', 'GET', `/api/orders/${twoPointToken}/track?awb=${secondAwb}`)).status === 200
    && (await call('hills', 'GET', `/api/orders/${twoPointToken}/track?awb=NOTOURS1`)).status === 404);

  // Parcels sent without Shiprocket: one with another courier the shop booked itself, the other by
  // the shop's own delivery. The customer gets the courier, tracking number and link once shipped.
  r = await call('hills', 'POST', '/api/checkout', { address_id: (await call('hills', 'GET', '/api/account/addresses')).json[0].id, items: [{ id: honeyProduct.id, qty: 1 }, { id: kumilyCardamom.id, qty: 1 }] }, { Origin: URLS.hills });
  const manualToken = r.json.token;
  const manualOrder = (await call('hills', 'POST', `/api/pay/mock/${manualToken}`)).json;
  await call('admin', 'PUT', `/api/admin/orders/${manualOrder.id}/status`, { status: 'ready' }, HILLS);
  const mainKey = `pickup-${shopMain.id}`;
  const sendManually = (body) => call('admin', 'POST', `/api/admin/orders/${manualOrder.id}/shipment/manual`, body, HILLS);
  r = await sendManually({ key: mainKey, method: 'other', courier: 'DTDC', awb: '', tracking_url: 'not a link' });
  check('another courier needs its tracking number, and its link must be a link', r.status === 422 && !!r.json.errors.awb && !!r.json.errors.tracking_url && !r.json.errors.courier, JSON.stringify(r.json));
  r = await sendManually({ key: mainKey, method: 'other', courier: 'DTDC', awb: 'd 1234 5678 9', tracking_url: 'https://www.dtdc.example/track' });
  check('a parcel sent with another courier keeps its name and tracking number', r.status === 200 && r.json.shipments[0].method === 'other' && r.json.shipments[0].courier === 'DTDC'
    && r.json.shipments[0].awb === 'D123456789' && r.json.status === 'ready', JSON.stringify(r.json.shipments || r.json).slice(0, 300));
  check('…and is not booked through Shiprocket as well', (await call('admin', 'POST', `/api/admin/orders/${manualOrder.id}/shipment/awb`, { key: mainKey }, HILLS)).status === 422
    && (await call('admin', 'POST', `/api/admin/orders/${manualOrder.id}/shipment`, { key: mainKey }, HILLS)).status === 422);
  r = await sendManually({ key: kumilyKey, method: 'direct', note: 'Our van brings it on Saturday' });
  check("the shop delivering the other parcel itself marks the order shipped", r.status === 200 && r.json.shipments[1].method === 'direct' && r.json.shipments[1].note === 'Our van brings it on Saturday'
    && r.json.status === 'shipped', `${r.status} ${r.json.status}`);
  r = await call('hills', 'GET', `/api/orders/${manualToken}`);
  check('the customer sees the courier, tracking number and link, and the own delivery note', r.json.shipments.length === 2 && r.json.shipments[0].courier === 'DTDC' && r.json.shipments[0].awb === 'D123456789'
    && r.json.shipments[0].tracking_url === 'https://www.dtdc.example/track' && r.json.shipments[1].method === 'direct' && r.json.shipments[1].note === 'Our van brings it on Saturday', JSON.stringify(r.json.shipments));
  r = await call('hills', 'GET', `/api/orders/${manualToken}/track?awb=D123456789`);
  check("…and its tracking is the courier's own page", r.status === 200 && r.json.manual === true && r.json.url === 'https://www.dtdc.example/track', JSON.stringify(r.json));
  const shippedChat = await waitForMessages({ order_id: manualOrder.id, event: 'order_shipped', channel: 'whatsapp' });
  check('the "order shipped" WhatsApp names the courier, the own delivery and the tracking number', shippedChat.length === 1
    && shippedChat[0].params[3] === 'DTDC, and partly with our own delivery team' && shippedChat[0].params[4] === 'D123456789', JSON.stringify(shippedChat.map((m) => m.params)));
  check('…and the email goes too', (await waitForMessages({ order_id: manualOrder.id, event: 'order_shipped', channel: 'email' })).length === 1);
  r = await sendManually({ key: mainKey, method: 'other', courier: 'DTDC', awb: 'D123456780', tracking_url: '' });
  check('a typing mistake can be corrected', r.status === 200 && r.json.shipments[0].awb === 'D123456780' && r.json.shipments[0].tracking_url === '' && r.json.status === 'shipped', JSON.stringify(r.json.shipments || r.json).slice(0, 200));
  await new Promise((done) => setTimeout(done, 400));
  check('…without telling the customer twice', (await messagesWhere({ order_id: manualOrder.id, event: 'order_shipped' })).length === 2);
  await call('admin', 'PUT', `/api/admin/orders/${manualOrder.id}/status`, { status: 'cancelled' }, HILLS);

  // Processing in the seller panel: a seller sends their own parcel with a courier they booked
  // themselves, and the customer gets its tracking number; the house account sends the shop's
  // parcel as the admin does, on the shop's Shiprocket. A seller cannot book on the shop's wallet.
  r = await call('hills', 'POST', '/api/checkout', { address_id: (await call('hills', 'GET', '/api/account/addresses')).json[0].id, items: [{ id: honeyProduct.id, qty: 1 }, { id: cardamom.id, qty: 1 }] }, { Origin: URLS.hills });
  const sharedToken = r.json.token;
  const shared = (await call('hills', 'POST', `/api/pay/mock/${sharedToken}`)).json;

  // The seller's split (asked for on 31 Dec 2026: what the website's commission and the GST on it
  // come to, on the days chosen): the order keeps the GST on the commission, 18% of it
  let sharedRow;
  await inDb(async () => { sharedRow = await require('../src/config/db').col('orders').findOne({ id: shared.id }); });
  const sellerLine = sharedRow.items.find((l) => l.seller_id === seller.id);
  check("a seller's item keeps the GST on its commission, 18% of it; the shop's own items have none", !!sellerLine && sellerLine.commission > 0 && sellerLine.commission_gst === Math.round((sellerLine.commission * 18) / 100)
    && sharedRow.items.filter((l) => l.seller_id !== seller.id).every((l) => !l.commission_gst), JSON.stringify(sharedRow.items.map((l) => [l.seller_id, l.commission, l.commission_gst])));
  const indiaToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const todayOnly = `from=${indiaToday}&to=${indiaToday}`;
  r = await call('admin', 'GET', `/api/admin/sellers/${seller.id}/split?${todayOnly}`, undefined, HILLS);
  const splitLine = (r.json.lines || []).find((l) => l.order_id === shared.id);
  check("the seller's split for today: the sales, the GST in them, the commission and the GST on it, and what is left for the seller", r.status === 200 && r.json.commission_gst_rate === 18 && typeof r.json.commission_rate === 'number'
    && !!splitLine && splitLine.commission === sellerLine.commission && splitLine.commission_gst === sellerLine.commission_gst && splitLine.sales === sellerLine.price * sellerLine.quantity
    && splitLine.net === splitLine.sales - splitLine.commission - splitLine.commission_gst && splitLine.order_no === shared.order_no
    && r.json.sales === r.json.lines.reduce((total, l) => total + l.sales, 0) && r.json.net === r.json.sales - r.json.commission - r.json.commission_gst && r.json.net === r.json.delivered + r.json.pending
    && r.json.orders >= 1 && r.json.from === indiaToday && r.json.to === indiaToday, JSON.stringify({ ...r.json, lines: (r.json.lines || []).length }));
  const adminSplit = r.json;
  r = await call('admin', 'GET', `/api/admin/sellers/${seller.id}/split?from=2020-01-01&to=2020-01-31`, undefined, HILLS);
  check('…nothing on days with no sales', r.status === 200 && r.json.orders === 0 && r.json.lines.length === 0 && r.json.net === 0 && r.json.commission_gst === 0);
  check('…and no split of a seller there is not', (await call('admin', 'GET', '/api/admin/sellers/999999/split', undefined, HILLS)).status === 404);
  r = await call('admin', 'GET', `/api/admin/sellers?${todayOnly}`, undefined, HILLS);
  const listedSeller = (r.json.sellers.rows || r.json.sellers).find((s) => s.id === seller.id);
  check("the sellers list splits each seller's sales for the days chosen", !!listedSeller && listedSeller.split.net === adminSplit.net && listedSeller.split.commission_gst === adminSplit.commission_gst
    && listedSeller.split.gst === adminSplit.gst && r.json.commission_gst_rate === 18, JSON.stringify(listedSeller && listedSeller.split));
  r = await call('seller', 'GET', `/api/seller/earnings/split?${todayOnly}`);
  check('the seller sees the same split on their Earnings page', r.status === 200 && r.json.net === adminSplit.net && r.json.lines.length === adminSplit.lines.length && r.json.commission_gst_rate === 18, JSON.stringify({ ...r.json, lines: undefined }));
  r = await call('seller', 'GET', '/api/seller/earnings');
  check('…and their earnings take the GST on the commission off what is theirs', r.json.money.commission_gst >= sellerLine.commission_gst && r.json.commission_gst === 18, JSON.stringify(r.json.money));
  check("…which the shop's own account has none of", (await call(HOUSE, 'GET', '/api/seller/earnings/split')).status === 403);
  const sellerKey = `seller-${seller.id}-${salem.id}`;
  const sellerShip = (body, who = 'seller') => call(who, 'POST', `/api/seller/orders/${shared.id}/shipment/manual`, body);
  r = await call('seller', 'GET', `/api/seller/orders/${shared.id}`);
  check("a seller's order says how their own parcel goes, from the point it is sent from", r.status === 200 && r.json.shipments.length === 1 && r.json.shipments[0].key === sellerKey
    && r.json.shipments[0].point === 'Salem godown' && r.json.shipments[0].method === null && r.json.shipments[0].items[0].name === 'Seller Cardamom' && r.json.parcels === undefined, JSON.stringify(r.json.shipments || r.json).slice(0, 300));
  check("a seller cannot book on the shop's Shiprocket, see the shop's rates or cancel the order", (await call('seller', 'POST', `/api/seller/orders/${shared.id}/shipment`, {})).status === 403
    && (await call('seller', 'POST', `/api/seller/orders/${shared.id}/shipment/awb`, { courier_id: 2 })).status === 403 && (await call('seller', 'GET', `/api/seller/orders/${shared.id}/rates`)).status === 403
    && (await call('seller', 'PUT', `/api/seller/orders/${shared.id}/cancel`)).status === 403);
  r = await sellerShip({ key: sellerKey, method: 'other', courier: 'Professional Couriers', awb: 'PC55512345' });
  check('nothing is sent before the shop approves the order', r.status === 422 && /Approve the order first/.test(r.json.error)
    && (await call('seller', 'PUT', `/api/seller/orders/${shared.id}/status`, { status: 'shipped' })).status === 422, `${r.status} ${r.json.error}`);
  check('…which a seller cannot do', (await call('seller', 'PUT', `/api/seller/orders/${shared.id}/approve`)).status === 403);
  r = await call(HOUSE, 'PUT', `/api/seller/orders/${shared.id}/approve`);
  check("the house account approves it: the shop's items and the seller's are ready for shipment", r.status === 200 && r.json.status === 'ready' && r.json.order_status === 'ready', `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  r = await call('seller', 'GET', `/api/seller/orders/${shared.id}`);
  check('…the seller sees their part ready for shipment', r.json.status === 'ready' && r.json.items.every((l) => l.status === 'ready'), r.json.status);
  check('…once', (await call(HOUSE, 'PUT', `/api/seller/orders/${shared.id}/approve`)).status === 422);
  check("a seller cannot send the shop's parcel", (await sellerShip({ key: mainKey, method: 'direct' })).status === 404);
  r = await sellerShip({ method: 'other', courier: 'DTDC', awb: '' });
  check("the seller's courier needs its tracking number", r.status === 422 && !!r.json.errors.awb, JSON.stringify(r.json));
  r = await sellerShip({ key: sellerKey, method: 'other', courier: 'Professional Couriers', awb: 'pc 5551 2345', tracking_url: 'https://www.tpcindia.example/track' });
  check("the seller sends their parcel with a courier they booked: their items are shipped, the order waits for the shop's", r.status === 200 && r.json.status === 'shipped' && r.json.order_status === 'ready'
    && r.json.shipments[0].method === 'other' && r.json.shipments[0].awb === 'PC55512345' && !!r.json.shipments[0].sent_at, JSON.stringify(r.json).slice(0, 300));
  r = await call('admin', 'GET', `/api/admin/orders/${shared.id}`, undefined, HILLS);
  check("the admin sees the seller's parcel on its way, and the shop's still to send", r.json.status === 'ready' && r.json.seller_shipments.length === 1 && r.json.seller_shipments[0].courier === 'Professional Couriers'
    && r.json.seller_shipments[0].seller_name === seller.name && r.json.shipments.length === 1 && r.json.shipments[0].key === mainKey && !r.json.shipments[0].awb, JSON.stringify([r.json.shipments, r.json.seller_shipments]).slice(0, 300));

  // An order keeps what it was placed with: renaming the seller, or changing the product's weight
  // or category, afterwards does not change it. (An order placed before its lines kept these goes
  // by the seller and product as they are now.)
  const sellerParcelNow = async () => (await call('seller', 'GET', `/api/seller/orders/${shared.id}`)).json.shipments[0];
  const categoryReport = async () => { let rows; await inDb(async () => { rows = await require('../src/models/orderModel').salesByCategory(100, null, 'hills'); }); return JSON.stringify(rows); };
  const otherCategory = hillsCats.find((c) => c.id !== honey.id && !c.parent_id);
  const weighedAtFirst = (await sellerParcelNow()).weight;
  const reportAtFirst = await categoryReport();
  const changeLater = (name, weight, categoryId) => inDb(async () => {
    const { col } = require('../src/config/db');
    await col('sellers').updateOne({ id: seller.id }, { $set: { name } });
    await col('products').updateOne({ id: cardamom.id }, { $set: { weight, category_id: categoryId } });
  });
  await changeLater('Renamed Spice Co', 900, otherCategory.id);
  r = await call('admin', 'GET', `/api/admin/orders/${shared.id}`, undefined, HILLS);
  check("an order keeps its seller's name as it was when it was placed", r.json.seller_shipments[0].seller_name === seller.name
    && r.json.items.find((i) => i.product_id === cardamom.id).seller_name === seller.name, JSON.stringify([r.json.seller_shipments[0].seller_name, r.json.items.map((i) => i.seller_name)]));
  check("…its parcel's weight as the product weighed then (250 g)", weighedAtFirst === 250 && (await sellerParcelNow()).weight === 250, `${weighedAtFirst} -> ${(await sellerParcelNow()).weight}`);
  check('…and its sales stay in the category they were made in', !!otherCategory && (await categoryReport()) === reportAtFirst, `${reportAtFirst} -> ${await categoryReport()}`);
  await inDb(async () => {
    const { col } = require('../src/config/db');
    await col('orders').updateOne({ id: shared.id }, { $unset: { 'items.$[].seller_name': '', 'items.$[].weight': '', 'items.$[].category_id': '' } });
  });
  r = await call('admin', 'GET', `/api/admin/orders/${shared.id}`, undefined, HILLS);
  check('an older order without them goes by the seller and product as they are now', r.json.seller_shipments[0].seller_name === 'Renamed Spice Co' && (await sellerParcelNow()).weight === 900
    && (await categoryReport()) !== reportAtFirst, JSON.stringify([r.json.seller_shipments[0].seller_name, (await sellerParcelNow()).weight]));
  await changeLater(seller.name, 250, honey.id);
  check('…the same again once they are changed back', (await categoryReport()) === reportAtFirst && (await sellerParcelNow()).weight === 250);
  r = await call(HOUSE, 'GET', `/api/seller/orders/${shared.id}`);
  check("the house account's order has the shop's parcel, the delivery charged at checkout, and that a seller sends the rest", r.status === 200 && r.json.shipments.length === 1 && r.json.shipments[0].key === mainKey
    && r.json.sellers_too === true && r.json.parcels.length === 2 && typeof r.json.shipping === 'number', JSON.stringify(r.json).slice(0, 300));
  r = await call(HOUSE, 'GET', `/api/seller/orders/${shared.id}/rates`);
  check("…and every parcel's courier rates", r.status === 200 && r.json.parcels.length === 2 && r.json.parcels[0].key === mainKey && !!r.json.parcels[0].card && r.json.parcels[1].from.seller_id === seller.id, JSON.stringify(r.json).slice(0, 200));
  check("the house account cannot send a seller's parcel", (await sellerShip({ key: sellerKey, method: 'direct' }, HOUSE)).status === 404);
  r = await call(HOUSE, 'POST', `/api/seller/orders/${shared.id}/shipment/awb`, { key: mainKey, courier_id: 2 });
  check("the house account books the shop's parcel with a courier from the rates, and the order is shipped", r.status === 200 && r.json.shipments[0].courier === 'Test Air Express' && !!r.json.shipments[0].awb
    && r.json.status === 'shipped' && r.json.order_status === 'shipped', JSON.stringify(r.json).slice(0, 300));
  const houseAwb = r.json.shipments[0].awb;
  r = await call('hills', 'GET', `/api/orders/${sharedToken}`);
  check("the customer gets both parcels' couriers and tracking numbers, the seller's marked so", r.json.status === 'shipped' && r.json.shipments.length === 2 && r.json.shipments[0].awb === houseAwb && !r.json.shipments[0].seller
    && r.json.shipments[1].courier === 'Professional Couriers' && r.json.shipments[1].awb === 'PC55512345' && r.json.shipments[1].seller === true, JSON.stringify(r.json.shipments));
  r = await call('hills', 'GET', `/api/orders/${sharedToken}/track?awb=PC55512345`);
  check("…and the seller's courier's own tracking page", r.status === 200 && r.json.manual === true && r.json.url === 'https://www.tpcindia.example/track', JSON.stringify(r.json));
  const sharedChat = await waitForMessages({ order_id: shared.id, event: 'order_shipped', channel: 'whatsapp' });
  check('the "order shipped" WhatsApp names both couriers and both tracking numbers', sharedChat.length === 1 && sharedChat[0].params[3].includes('Test Air Express') && sharedChat[0].params[3].includes('Professional Couriers')
    && sharedChat[0].params[4] === `${houseAwb}, PC55512345`, JSON.stringify(sharedChat.map((m) => m.params)));
  check('the seller tracks their own parcel, not the shop\'s', (await call('seller', 'GET', `/api/seller/orders/${shared.id}/shipment/track?awb=PC55512345`)).status === 200
    && (await call('seller', 'GET', `/api/seller/orders/${shared.id}/shipment/track?awb=${houseAwb}`)).status === 404);
  // With a sale of theirs shipped, the seller's dashboard figures for all time are what their earnings count
  const dashNow = (await call('seller', 'GET', '/api/seller/dashboard')).json;
  r = await call('seller', 'GET', '/api/seller/dashboard/period?days=all');
  check("with a sale, a seller's dashboard figures match their earnings, and their best sellers are their own", r.status === 200 && r.json.revenue > 0 && r.json.revenue === dashNow.money.sales
    && r.json.items === dashNow.money.items && r.json.orders >= 1 && r.json.customers >= 1 && r.json.topProducts.some((p) => p.name === 'Seller Cardamom')
    && r.json.statusCounts.shipped + r.json.statusCounts.delivered >= 1, JSON.stringify({ ...r.json, series: undefined }).slice(0, 300));
  r = await sellerShip({ key: sellerKey, method: 'other', courier: 'Professional Couriers', awb: 'PC55512346', tracking_url: '' });
  check('the seller corrects a typing mistake, keeping the shop\'s parcel as it was', r.status === 200 && r.json.shipments[0].awb === 'PC55512346'
    && (await call('admin', 'GET', `/api/admin/orders/${shared.id}`, undefined, HILLS)).json.shipments[0].awb === houseAwb, JSON.stringify(r.json.shipments));
  r = await call('hills', 'POST', '/api/checkout', { address_id: (await call('hills', 'GET', '/api/account/addresses')).json[0].id, items: [{ id: honeyProduct.id, qty: 1 }] }, { Origin: URLS.hills });
  const toCancel = (await call('hills', 'POST', `/api/pay/mock/${r.json.token}`)).json;
  r = await call(HOUSE, 'PUT', `/api/seller/orders/${toCancel.id}/cancel`);
  check('the house account cancels an order, as the admin can', r.status === 200 && r.json.status === 'cancelled' && (await call('admin', 'GET', `/api/admin/orders/${toCancel.id}`, undefined, HILLS)).json.status === 'cancelled', `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  check('…once', (await call(HOUSE, 'PUT', `/api/seller/orders/${toCancel.id}/cancel`)).status === 422);
  await call('admin', 'PUT', `/api/admin/orders/${shared.id}/status`, { status: 'cancelled' }, HILLS);

  // An order not paid within 15 minutes is checked with the payment gateway one last time and, if
  // still not paid, cancelled (the test server looks every second: UNPAID_CHECK_SECONDS)
  const placeUnpaid = async () => (await call('hills', 'POST', '/api/checkout', { address_id: (await call('hills', 'GET', '/api/account/addresses')).json[0].id, items: [{ id: honeyProduct.id, qty: 1 }] }, { Origin: URLS.hills })).json.token;
  const orderDoc = async (token) => { let found = null; await inDb(async () => { found = await require('../src/config/db').col('orders').findOne({ token }); }); return found; };
  const setOrder = (token, set) => inDb(async () => { await require('../src/config/db').col('orders').updateOne({ token }, { $set: set }); });
  const waitForOrder = async (token, done, ms = 8000) => {
    const until = Date.now() + ms;
    let found = await orderDoc(token);
    while (!done(found) && Date.now() < until) {
      await new Promise((wake) => setTimeout(wake, 250));
      found = await orderDoc(token);
    }
    return found;
  };
  const minutesFromNow = (minutes) => new Date(Date.now() + minutes * 60000).toISOString().slice(0, 19).replace('T', ' ');
  const honeyStock = async () => { let stock = null; await inDb(async () => { stock = (await require('../src/config/db').col('products').findOne({ id: honeyProduct.id })).stock; }); return stock; };
  const stockBefore = await honeyStock();

  const lateToken = await placeUnpaid();
  let late = await orderDoc(lateToken);
  const payByIn = new Date(`${String(late.pay_by).replace(' ', 'T')}Z`).getTime() - Date.now();
  check('an order has 15 minutes to be paid', late.status === 'awaiting_payment' && Math.abs(payByIn - 15 * 60000) < 60000, String(late.pay_by));
  r = await call('hills', 'GET', `/api/orders/${lateToken}`);
  check('…which the customer is told', r.json.pay_by === late.pay_by && r.json.pay_within === 15 && r.json.cancel_reason === '', JSON.stringify({ pay_by: r.json.pay_by, pay_within: r.json.pay_within }));
  await setOrder(lateToken, { pay_by: minutesFromNow(-1) });
  late = await waitForOrder(lateToken, (found) => found.status !== 'awaiting_payment');
  check('not paid in time, it is cancelled, lines and all', late.status === 'cancelled' && late.cancel_reason === 'unpaid' && late.payment_status === 'unpaid' && !!late.cancelled_at
    && late.items.every((line) => line.status === 'cancelled'), `${late.status} ${late.cancel_reason}`);
  check('…with no stock to put back (an unpaid order never took any)', (await honeyStock()) === stockBefore, `${stockBefore} → ${await honeyStock()}`);
  r = await call('hills', 'GET', `/api/orders/${lateToken}`);
  check('the customer sees why it was cancelled, and cannot pay it any more', r.json.status === 'cancelled' && r.json.cancel_reason === 'unpaid' && r.json.pay_by === null
    && (await call('hills', 'POST', `/api/orders/${lateToken}/pay`)).status === 400 && (await call('hills', 'POST', `/api/pay/mock/${lateToken}`)).status === 404, JSON.stringify({ status: r.json.status, reason: r.json.cancel_reason }));

  // Paid at the gateway, but the shop had not heard yet when the time was up: it goes through
  const justInTime = await placeUnpaid();
  await setOrder(justInTime, { payment_ref: 'mock-paid', pay_by: minutesFromNow(-1) });
  let inTime = await waitForOrder(justInTime, (found) => found.payment_status === 'paid' || found.status === 'cancelled');
  check('paid at the gateway just before the time was up, it goes through instead of being cancelled', inTime.payment_status === 'paid' && inTime.status === 'processing' && !inTime.paid_after_cancel, `${inTime.payment_status} ${inTime.status}`);

  // A payment that was already under way when the order was cancelled still went through: the
  // order comes back when the customer opens it (or the gateway's webhook arrives)
  await setOrder(lateToken, { payment_ref: 'mock-paid' });
  r = await call('hills', 'GET', `/api/orders/${lateToken}`);
  late = await orderDoc(lateToken);
  check('a payment that still went through brings the cancelled order back, for the admin to see', r.json.payment_status === 'paid' && r.json.status === 'processing' && r.json.cancel_reason === ''
    && late.paid_after_cancel === true && late.items.every((line) => line.status === 'processing') && (await honeyStock()) === stockBefore - 2, `${r.json.payment_status} ${r.json.status} stock ${await honeyStock()}`);

  // An unpaid order from before orders had their own time to pay goes 15 minutes after it was placed
  const olderToken = await placeUnpaid();
  await setOrder(olderToken, { pay_by: null, created_at: minutesFromNow(-16) });
  check('an unpaid order from before goes 15 minutes after it was placed', (await waitForOrder(olderToken, (found) => found.status !== 'awaiting_payment')).status === 'cancelled');

  // Paying again starts the 15 minutes again; paid meanwhile, it goes back to the order page
  const againToken = await placeUnpaid();
  await setOrder(againToken, { pay_by: minutesFromNow(5) });
  r = await call('hills', 'POST', `/api/orders/${againToken}/pay`, {}, { Origin: URLS.hills });
  const again = await orderDoc(againToken);
  check('paying again starts the 15 minutes again', r.status === 200 && /\/pay\/mock\//.test(r.json.url || '') && new Date(`${String(again.pay_by).replace(' ', 'T')}Z`).getTime() - Date.now() > 14 * 60000, `${r.status} ${again.pay_by}`);
  await setOrder(againToken, { payment_ref: 'mock-paid' });
  r = await call('hills', 'POST', `/api/orders/${againToken}/pay`, {}, { Origin: URLS.hills });
  check('…and an order found paid meanwhile goes to its own page instead of a new payment', r.status === 200 && (r.json.url || '').endsWith(`/order/${againToken}`)
    && (await orderDoc(againToken)).payment_status === 'paid', `${r.status} ${r.json.url}`);
  for (const token of [lateToken, justInTime, againToken]) await call('admin', 'PUT', `/api/admin/orders/${(await orderDoc(token)).id}/status`, { status: 'cancelled' }, HILLS);
  check('…and cancelling those paid orders puts their stock back', (await honeyStock()) === stockBefore, `${stockBefore} → ${await honeyStock()}`);

  // The house account processes the shop's own items in the seller panel, as a seller does theirs
  r = await call(HOUSE, 'GET', '/api/seller/orders?page=1&limit=50&status=shipped');
  const houseOrder = (r.json.rows || []).find((o) => o.id === twoPoint.id);
  check("the house account lists the shop's shipped order with its items", r.status === 200 && !!houseOrder && houseOrder.items.length === 2 && houseOrder.items.every((item) => item.seller_id === null), JSON.stringify(r.json).slice(0, 200));
  const adminStatus = async () => (await call('admin', 'GET', `/api/admin/orders/${twoPoint.id}`, undefined, HILLS)).json.status;
  r = await call(HOUSE, 'PUT', `/api/seller/orders/${twoPoint.id}/status`, { status: 'processing' });
  check('…moves it back to "not shipped yet" (ready for shipment, as it is approved), and the order follows', r.status === 200 && r.json.status === 'ready' && (await adminStatus()) === 'ready', `${r.status} ${JSON.stringify(r.json).slice(0, 120)}`);
  r = await call(HOUSE, 'PUT', `/api/seller/orders/${twoPoint.id}/status`, { status: 'shipped' });
  check('…and marks it shipped again', r.status === 200 && r.json.status === 'shipped' && (await adminStatus()) === 'shipped', `${r.status}`);
  check("…but cannot touch an order without the shop's items", (await call(HOUSE, 'PUT', '/api/seller/orders/999999/status', { status: 'shipped' })).status === 404);
  r = await call(HOUSE, 'GET', `/api/seller/orders/${twoPoint.id}`);
  check("the house account opens one order, with the shop's items in it", r.status === 200 && r.json.items.length === 2 && r.json.status === 'shipped', `${r.status}`);
  check("…which a seller with nothing in it cannot", (await call('seller', 'GET', `/api/seller/orders/${twoPoint.id}`)).status === 404);
  r = await call(HOUSE, 'GET', '/api/seller/orders?page=1&status=processing');
  check('the orders list says what the orders waiting to ship are worth', typeof r.json.counts.processingValue === 'number' && typeof r.json.counts.readyValue === 'number' && typeof r.json.counts.ready === 'number' && r.json.counts.currency === 'INR' && typeof r.json.counts.cancelled === 'number', JSON.stringify(r.json.counts));
  r = await call('admin', 'DELETE', `/api/admin/pickups/${kumily.id}`, undefined, HILLS);
  check('deleting a pickup point sends its products from the main one', r.status === 200 && r.json.moved === 1 && (await call('admin', 'GET', `/api/admin/products/${kumilyCardamom.id}`, undefined, HILLS)).json.pickup_id === null, JSON.stringify(r.json));
  r = await call('seller', 'PUT', `/api/seller/pickups/${salem.id}`, { name: 'Salem godown', pincode: '636001', city: 'Salem', state: 'Tamil Nadu', is_default: true });
  check('a seller makes another point their main one, which becomes their pickup address', r.status === 200 && r.json.is_default === 1
    && (await call('seller', 'GET', '/api/seller/me')).json.pickup_pincode === '636001', JSON.stringify(r.json));
  await call('admin', 'PUT', `/api/admin/orders/${twoPoint.id}/status`, { status: 'cancelled' }, HILLS);
  await call('admin', 'PUT', `/api/admin/products/${kumilyCardamom.id}/active`, { active: false }, HILLS);

  // Back to the fixed fee and without the seller's product, for the checks that follow
  await call('seller', 'DELETE', `/api/seller/products/${cardamom.id}`);
  r = await call('admin', 'PUT', '/api/admin/settings', { ...flatSettings, shipping_fee: (flatSettings.shipping_fee / 100).toFixed(2), free_shipping_over: (flatSettings.free_shipping_over / 100).toFixed(2), delivery_mode: 'flat' }, HILLS);
  check('the fixed delivery fee is back', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.delivery_mode === 'flat');
  // With the fixed fee too, delivery within the PIN code it is sent from is free
  const honeyFrom = (await call('hills', 'GET', `/api/shipping/check?pincode=600001&product=${honeyProduct.id}&qty=1`)).json;
  r = await call('hills', 'GET', `/api/shipping/check?pincode=${honeyFrom.from.pincode}&product=${honeyProduct.id}&qty=1`);
  check('with the fixed fee, delivery within the PIN code it is sent from is free, and elsewhere costs the fee', honeyFrom.charge === flatSettings.shipping_fee && honeyFrom.charge > 0 && !honeyFrom.local
    && r.json.charge === 0 && r.json.local === true && r.json.free_left === 0, JSON.stringify({ elsewhere: honeyFrom.charge, from: honeyFrom.from.pincode, there: r.json.charge, local: r.json.local }));
  await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/free-delivery`, { free_delivery: false }, HILLS);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=${honeyFrom.from.pincode}&product=${honeyProduct.id}&qty=1`);
  check('…but not for a product taken out of free delivery: it costs the fee', r.json.charge === flatSettings.shipping_fee && !r.json.local && r.json.excluded[0] === honeyProduct.name, JSON.stringify({ charge: r.json.charge, excluded: r.json.excluded }));
  await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/free-delivery`, { free_delivery: true }, HILLS);

  // ---- Pack sizes ----
  r = await call(HOUSE, 'POST', '/api/seller/products', {
    store: 'hills', name: 'Hill Pepper in Sizes', category_id: honey.id, description: 'Pepper in two pack sizes.', tax_rate: '5',
    variants: [{ label: '50 g', price: '60', mrp: '70', stock: '5', sku: 'KR-PEP-50', barcode: '8901234500050' }, { label: '100 g', price: '110', stock: '3', weight: '120', sku: 'KR-PEP-100', barcode: '8901234500100' }],
  });
  const sized = r.json;
  if (sized.id) await call('admin', 'PUT', `/api/admin/products/${sized.id}/approval`, { approval: 'approved' }, HILLS);
  const [small, large] = sized.variants || [];
  check('a product is added in pack sizes; it lists from the lowest price, with all the stock',
    r.status === 201 && sized.variants.length === 2 && sized.price === 6000 && sized.mrp === 7000 && sized.unit === '50 g' && sized.stock === 8 && !!small.id && !!large.id,
    `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Bad Sizes', category_id: honey.id, variants: [{ label: '1 kg', price: '100', mrp: '50', stock: '1' }] });
  check('a size whose MRP is below its price is refused', r.status === 422 && /MRP/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Sizes Without Codes', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1' }, { label: '5 kg bag', price: '450', stock: '1', sku: 'MY-OWN-5' }] });
  const autoSizes = r.json.variants || [];
  check('each size gets its own SKU and barcode, unless one is typed', r.status === 201 && autoSizes[0].sku === `KR-${String(r.json.id).padStart(4, '0')}-1KG` && autoSizes[1].sku === 'MY-OWN-5'
    && /^20\d{11}$/.test(autoSizes[0].barcode) && /^20\d{11}$/.test(autoSizes[1].barcode) && autoSizes[0].barcode !== autoSizes[1].barcode && r.json.sku === '',
    `${r.status} ${JSON.stringify(autoSizes.map((z) => [z.sku, z.barcode]))}`);
  if (r.json.id) await call(HOUSE, 'DELETE', `/api/seller/products/${r.json.id}`);
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Sizes Sharing a SKU', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1', sku: 'X-1', barcode: '11112222' }, { label: '2 kg', price: '180', stock: '1', sku: 'x-1', barcode: '11113333' }] });
  check('two sizes cannot share a SKU', r.status === 422 && /another size/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Size Taking a Product SKU', tax_rate: '5', variants: [{ label: '1 kg', price: '100', stock: '1', sku: 'KR-HON-500', barcode: '11114444' }] });
  check('a size cannot take another product\'s SKU', r.status === 422 && /Wild Hill Honey/.test(r.json.errors && r.json.errors.variants), JSON.stringify(r.json.errors));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: large.id, qty: 2 }, { id: sized.id, variant: small.id, qty: 1 }] });
  check('each size is its own cart line at its own price', r.json.lines.length === 2 && r.json.subtotal === 28000
    && r.json.lines.some((l) => l.product.variant_id === large.id && l.product.unit === '100 g' && l.total === 22000), `${r.json.subtotal}`);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, qty: 1 }] });
  check('a product with sizes cannot be bought without choosing one', r.json.lines.length === 0 && r.json.adjusted === true);
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643001&product=${sized.id}&variant=${large.id}&qty=1`);
  check('the delivery check works for a pack size', r.status === 200, r.status);
  r = await call('hills', 'POST', '/api/enquiries', { product: sized.slug, variant: large.id, name: 'Size Asker', phone: '9876500000', quantity: '5 kg' });
  const sizeAsked = r.json.id;
  r = await call('admin', 'GET', `/api/admin/enquiries?page=0&q=${encodeURIComponent('Size Asker')}`, undefined, HILLS);
  check('a bulk enquiry names the pack size it was asked about', r.json.rows.length === 1 && r.json.rows[0].id === sizeAsked && r.json.rows[0].size === '100 g', JSON.stringify(r.json.rows));
  await call('admin', 'DELETE', `/api/admin/enquiries/${sizeAsked}`, undefined, HILLS);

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

  // ---- Reviews: only after buying, from the customer's account, shown once the store approves ----
  r = await call('hills', 'POST', `/api/account/reviews/${sized.slug}`, { rating: 5, body: 'I have not bought this yet' });
  check('a shopper cannot review what they have not bought', r.status === 403, r.status);
  r = await call('hills', 'GET', `/api/account/reviews/${sized.slug}`);
  check('the review page says so before buying', r.status === 200 && r.json.can_review === false && r.json.review === null, JSON.stringify(r.json).slice(0, 120));
  r = await call('hills', 'POST', `/api/products/${sized.slug}/reviews`, { rating: 5 });
  check('reviews are not written from the product page', r.status === 404, r.status);
  check('signed out, there is no review page', (await call(local(HOSTS.hills), 'GET', `/api/account/reviews/${sized.slug}`)).status === 401);

  const shopperAddress = (await call('hills', 'GET', '/api/account/addresses')).json[0].id;
  r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: sizedCart, coupon: 'HILLS10' }, { Origin: URLS.hills });
  check('checkout takes the discount code', r.status === 200, `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  const sizedToken = r.json.token;
  r = await call('hills', 'POST', `/api/pay/mock/${sizedToken}`);
  check('the order is paid with its discount and sizes', r.json.payment_status === 'paid' && r.json.discount === 2800 && r.json.coupon_code === 'HILLS10'
    && r.json.total === 31200 && r.json.items.some((l) => l.variant_id === large.id && l.unit === '100 g' && l.quantity === 2), `${r.json.total} ${r.json.discount}`);

  // ---- Courier rates for an order, worked out from its products' weights ----
  const sizedOrderId = r.json.id;
  check('courier rates for an order that does not exist', (await call('admin', 'GET', '/api/admin/orders/999999/rates', undefined, HILLS)).status === 404);
  // The panels keep the last pickup point while there are products. Without any (as older data may
  // be), the shop's points are deleted in the database; its address in the settings goes with them.
  const shopPoints = async () => (await call('admin', 'GET', '/api/admin/pickups', undefined, HILLS)).json;
  const lastPoint = (await shopPoints())[0];
  check('the shop\'s last pickup point cannot be deleted while it has products', (await shopPoints()).length === 1
    && (await call('admin', 'DELETE', `/api/admin/pickups/${lastPoint.id}`, undefined, HILLS)).status === 422
    && (await call(HOUSE, 'DELETE', `/api/seller/pickups/${lastPoint.id}?store=hills`)).status === 422);
  const removeShopPoints = () => inDb(async () => {
    const Pickup = require('../src/models/pickupModel');
    for (const point of await Pickup.list(Pickup.shopOf('hills'))) await Pickup.remove(Pickup.shopOf('hills'), point.id);
  });
  await removeShopPoints();
  r = await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}/rates`, undefined, HILLS);
  check("without a pickup point, an order's courier rates say what to add", r.status === 200 && r.json.parcels.length === 1 && /pickup point/.test(r.json.parcels[0].error || ''), JSON.stringify(r.json).slice(0, 200));
  const beforeRates = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  const ratesMoney = { shipping_fee: (beforeRates.shipping_fee / 100).toFixed(2), free_shipping_over: (beforeRates.free_shipping_over / 100).toFixed(2) };
  // Every delivery is checked with Shiprocket from where it is sent: nothing gets the fixed fee
  // for want of a pickup point
  // for want of a pickup point. (The settings only switch live rates on with a pickup point; a shop
  // can still be left without one, as the live shop was, so that state is set in the database.)
  await inDb(async () => {
    const Setting = require('../src/models/settingModel');
    await Setting.set('delivery_mode', 'shiprocket', 'hills');
    await Setting.set('free_shipping_over', 0, 'hills');
  });
  r = await call('hills', 'GET', `/api/shipping/check?pincode=600001&product=${honeyProduct.id}`);
  check('a product whose shop has no pickup point is not given the fixed fee: it cannot be delivered yet', r.status === 200 && r.json.serviceable === false && r.json.charge === null && r.json.unset === true && !r.json.fallback
    && /cannot be delivered yet/.test(r.json.message || ''), JSON.stringify(r.json).slice(0, 240));
  const pepper = (await call('seller', 'POST', '/api/seller/products', { store: 'hills', name: 'Seller Pepper', category_id: honey.id, price: '120', stock: '10', weight: '200', tax_rate: '5' })).json;
  await call('admin', 'PUT', `/api/admin/products/${pepper.id}/approval`, { approval: 'approved' }, HILLS);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: honeyProduct.id, qty: 1 }, { id: pepper.id, qty: 1 }], pincode: '600001' });
  const sellerParcel = ((r.json.delivery || {}).parcels || []).find((p) => p.from.seller_id === seller.id);
  check('…while a seller\'s parcel is still priced from the seller\'s own PIN code', r.json.delivery.serviceable === false && !!sellerParcel && sellerParcel.from.pincode === '636001' && sellerParcel.charge > 0,
    JSON.stringify({ lines: (r.json.lines || []).map((l) => l.name), parcels: ((r.json.delivery || {}).parcels || []).map((p) => [p.from.seller_id, p.from.pincode, p.charge]) }));
  await call('admin', 'PUT', '/api/admin/settings', { ...beforeRates, ...ratesMoney, delivery_mode: 'flat', pickup_pincode: '643001', pickup_location: 'Primary', pickup_city: 'Ooty', pickup_state: 'Tamil Nadu', default_weight: '500' }, HILLS);
  r = await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}/rates`, undefined, HILLS);
  const rateParcel = r.json.parcels && r.json.parcels[0];
  check("an order's courier rates weigh its products: 2 × the 100 g size (120 g) and the store's usual 500 g for the size with no weight", r.status === 200 && r.json.test === true && !!rateParcel
    && rateParcel.weight === 740 && rateParcel.items.some((i) => i.guessed && i.weight === 500) && rateParcel.items.some((i) => !i.guessed && i.weight === 240),
  JSON.stringify(rateParcel && { weight: rateParcel.weight, items: rateParcel.items, error: rateParcel.error }));
  check("…from the shop's pickup PIN code to the order's, for what the goods cost, with every courier", !!rateParcel && !!rateParcel.card && rateParcel.from.pincode === '643001' && /^\d{6}$/.test(r.json.to.pincode)
    && rateParcel.value === 28000 - 2800 && rateParcel.card.weight.applicable === 1000 && rateParcel.card.couriers.length === 3 && r.json.charged === 6000,
  JSON.stringify(rateParcel && rateParcel.card && { value: rateParcel.value, applicable: rateParcel.card.weight.applicable, couriers: rateParcel.card.couriers.length, charged: r.json.charged }));
  const sizeWeights = (weights) => inDb(async () => {
    const { col } = require('../src/config/db');
    const product = await col('products').findOne({ id: sized.id });
    await col('products').updateOne({ id: sized.id }, { $set: { variants: product.variants.map((v) => ({ ...v, weight: weights(v) })) } });
  });
  const sizesWeighed = (await call('admin', 'GET', `/api/admin/products/${sized.id}`, undefined, HILLS)).json.variants.map((v) => [v.id, v.weight ?? null]);
  await sizeWeights(() => 2000);
  r = await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}/rates`, undefined, HILLS);
  check("…with the sizes' weights as they were when it was ordered, not as they are now", r.status === 200 && r.json.parcels[0].weight === 740, JSON.stringify(r.json.parcels && r.json.parcels[0] && r.json.parcels[0].items));
  await sizeWeights((v) => (sizesWeighed.find(([id]) => id === v.id) || [])[1] ?? null);
  // The packed weight and box of a parcel, entered on the order's page before booking: its rates are
  // worked out from them
  r = await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}`, undefined, HILLS);
  const packKey = r.json.shipments[0].key;
  const unpacked = r.json.shipments[0].weight;
  const packIt = (body) => call('admin', 'PUT', `/api/admin/orders/${sizedOrderId}/shipment/packing`, { key: packKey, ...body }, HILLS);
  r = await packIt({ weight: 1200, length: 30, breadth: 20, height: 15 });
  const packedShipment = (r.json.shipments || [])[0] || {};
  check("a parcel's packed weight and box are kept on the order", r.status === 200 && packedShipment.weight === 1200 && packedShipment.product_weight === unpacked && unpacked > 0
    && JSON.stringify(packedShipment.packed) === JSON.stringify({ weight: 1200, length: 30, breadth: 20, height: 15 }) && (packedShipment.dims || {}).length === 30, JSON.stringify(r.json.shipments || r.json).slice(0, 300));
  r = await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}/rates`, undefined, HILLS);
  const packedParcel = r.json.parcels[0];
  check('…and its courier rates are worked out from them: charged for the box’s volumetric weight (30 × 20 × 15 ÷ 5000 = 1.8 kg, so 2 kg), as it is more', r.status === 200 && packedParcel.weight === 1200 && packedParcel.product_weight === 740
    && packedParcel.volumetric === 1800 && packedParcel.card.weight.applicable === 2000 && packedParcel.card.weight.volumetric === 1800 && packedParcel.card.couriers[0].charge > rateParcel.card.couriers[0].charge && packedParcel.in_shiprocket === false,
  JSON.stringify(packedParcel && { weight: packedParcel.weight, volumetric: packedParcel.volumetric, card: packedParcel.card && packedParcel.card.weight }));
  r = await packIt({ weight: 2600 });
  const heavierRates = (await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}/rates`, undefined, HILLS)).json.parcels[0];
  check('…a packed weight with no box is charged as it weighs (2.6 kg, so 3 kg)', r.status === 200 && r.json.shipments[0].weight === 2600 && r.json.shipments[0].dims === null
    && heavierRates.card.weight.applicable === 3000 && !heavierRates.dims, JSON.stringify(r.json.shipments && r.json.shipments[0]).slice(0, 200));
  const badPacking = await Promise.all([{ weight: 0 }, { weight: 'heavy' }, { weight: 100001 }, { length: 30, breadth: 20 }, { weight: 500, length: 30, breadth: 20, height: 400 }, { length: 0, breadth: 20, height: 10 }].map(packIt));
  check('a packed weight or box that cannot be right is refused, saying which', badPacking.every((x) => x.status === 422 && !!(x.json.errors && (x.json.errors.weight || x.json.errors.box))),
    badPacking.map((x) => `${x.status} ${JSON.stringify(x.json.errors)}`).join(' | '));
  check('…as is a parcel the order does not have', (await call('admin', 'PUT', `/api/admin/orders/${sizedOrderId}/shipment/packing`, { key: 'pickup-999999', weight: 900 }, HILLS)).status === 404);
  r = await packIt({ weight: '', length: '', breadth: '', height: '' });
  check('…and with nothing entered the parcel weighs as its products again', r.status === 200 && r.json.shipments[0].weight === unpacked && r.json.shipments[0].packed === null, JSON.stringify(r.json.shipments && r.json.shipments[0]).slice(0, 200));
  await call('admin', 'PUT', '/api/admin/settings', { ...beforeRates, ...ratesMoney }, HILLS);
  check('the shop keeps the pickup point its address made', (await shopPoints()).some((point) => point.pincode === '643001' && point.is_default === 1), JSON.stringify(await shopPoints()));
  r = await call('admin', 'GET', `/api/admin/products/${sized.id}`, undefined, HILLS);
  const sizesAfter = Object.fromEntries((r.json.variants || []).map((s) => [s.label, s.stock]));
  check('paying takes each size\'s stock', sizesAfter['100 g'] === 1 && sizesAfter['50 g'] === 4 && r.json.stock === 5, JSON.stringify(sizesAfter));
  // The cart says what it had to change, item by item, so the shopper sees which went out of stock
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: large.id, qty: 3 }, { id: sized.id, variant: 999999, qty: 1 }, { id: 999999, qty: 1 }] });
  const lowered = (r.json.changes || []).find((c) => c.why === 'fewer');
  const sizeGone = (r.json.changes || []).find((c) => c.why === 'not_sold');
  check('a cart asking for more than is left keeps what there is, and says so', r.json.adjusted === true && r.json.lines.length === 1 && r.json.lines[0].qty === 1
    && !!lowered && lowered.name === sized.name && lowered.unit === '100 g' && lowered.wanted === 3 && lowered.kept === 1 && lowered.slug === sized.slug, JSON.stringify(r.json.changes));
  check('…a size no longer sold is named as no longer available; a product never known is just left out', !!sizeGone && sizeGone.name === sized.name && sizeGone.unit === '' && sizeGone.kept === 0
    && r.json.changes.length === 2, JSON.stringify(r.json.changes));
  const sizeStock = (stock) => inDb(async () => {
    await require('../src/config/db').col('products').updateOne({ id: sized.id, 'variants.id': large.id }, { $set: { 'variants.$.stock': stock } });
  });
  await sizeStock(0);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: large.id, qty: 1 }, { id: sized.id, variant: small.id, qty: 1 }] });
  check('a size that sold out is taken out of the cart, named as out of stock', r.json.adjusted === true && r.json.lines.length === 1 && r.json.lines[0].product.variant_id === small.id
    && r.json.changes.length === 1 && r.json.changes[0].why === 'out_of_stock' && r.json.changes[0].unit === '100 g' && r.json.changes[0].kept === 0, JSON.stringify(r.json.changes));
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: small.id, qty: 1 }] });
  check('…and a cart with nothing to change says nothing', r.json.adjusted === false && Array.isArray(r.json.changes) && r.json.changes.length === 0);
  await sizeStock(1);
  r = await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS);
  check('the code counts its use once the order is paid', (r.json.find((c) => c.code === 'HILLS10') || {}).used === 1);

  await call('admin', 'POST', '/api/admin/coupons', { code: 'ONCEONLY', type: 'amount', value: '5', once_per_customer: '1', store: 'both' }, HILLS);
  r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: [{ id: sized.id, variant: small.id, qty: 1 }], coupon: 'ONCEONLY' }, { Origin: URLS.hills });
  await call('hills', 'POST', `/api/pay/mock/${r.json.token}`);
  r = await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: small.id, qty: 1 }], coupon: 'ONCEONLY' });
  check('a once-per-customer code cannot be used twice', r.json.coupon && !r.json.coupon.valid && /already/.test(r.json.coupon.message), JSON.stringify(r.json.coupon));

  // Codes for new customers only, and for chosen customers only
  const oneSmall = [{ id: sized.id, variant: small.id, qty: 1 }];
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'FIRSTBUY', type: 'percent', value: '10', store: 'hills', audience: 'new' }, HILLS);
  check('a code can be for new customers only', r.status === 201 && r.json.audience === 'new' && r.json.customer_ids.length === 0, JSON.stringify(r.json));
  r = await call('hills', 'POST', '/api/cart', { items: oneSmall, coupon: 'FIRSTBUY' });
  check('…which a customer with a paid order cannot use, nor is offered', !r.json.coupon.valid && /new customers/.test(r.json.coupon.message) && !r.json.offers.some((o) => o.code === 'FIRSTBUY'), JSON.stringify(r.json.coupon));
  r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: oneSmall, coupon: 'FIRSTBUY' }, { Origin: URLS.hills });
  check('…not even at checkout', r.status === 409 && /new customers/.test(r.json.errors.coupon), `${r.status} ${JSON.stringify(r.json.errors)}`);
  const NEWCOMER = local(HOSTS.hills);
  r = await call(NEWCOMER, 'POST', '/api/cart', { items: oneSmall, coupon: 'FIRSTBUY' });
  check('a shopper not signed in sees it apply (checked again at checkout) and offered in the cart', r.json.coupon.valid && r.json.discount === Math.round(r.json.subtotal / 10)
    && r.json.offers.some((o) => o.code === 'FIRSTBUY' && o.audience === 'new' && o.message === '10% off your first order'), JSON.stringify({ coupon: r.json.coupon, offers: r.json.offers }));
  check('…each offer saying what it takes off this cart, for the shop to apply the best one by itself', r.json.offers.find((o) => o.code === 'FIRSTBUY').discount === Math.round(r.json.subtotal / 10), JSON.stringify(r.json.offers));
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'FIRSTBIG', type: 'amount', value: '50', min_order: '100000', store: 'hills', audience: 'new' }, HILLS);
  const firstBig = r.json;
  r = await call(NEWCOMER, 'POST', '/api/cart', { items: oneSmall });
  const big = r.json.offers.find((o) => o.code === 'FIRSTBIG');
  check('…nothing under its minimum order (so it is shown, not applied)', !!big && big.discount === 0 && big.min_order === 10000000 && !r.json.coupon, JSON.stringify(r.json.offers));
  await call('admin', 'DELETE', `/api/admin/coupons/${firstBig.id}`, undefined, HILLS);
  const shopperAccount = (await call('hills', 'GET', '/api/account')).json.customer;
  const shopperId = shopperAccount.id;
  check('a code for chosen customers needs them chosen', (await call('admin', 'POST', '/api/admin/coupons', { code: 'NOBODY', type: 'amount', value: '20', store: 'hills', audience: 'chosen', customer_ids: [] }, HILLS)).json.errors.customer_ids
    && (await call('admin', 'POST', '/api/admin/coupons', { code: 'NOBODY', type: 'amount', value: '20', store: 'agro', audience: 'chosen', customer_ids: [shopperId] }, HILLS)).status === 422);
  r = await call('admin', 'POST', '/api/admin/coupons', { code: 'JUSTYOU', type: 'amount', value: '20', store: 'hills', audience: 'chosen', customer_ids: [shopperId, 999999] }, HILLS);
  const justYou = r.json;
  check('…and keeps only real customers of its shop', r.status === 201 && justYou.audience === 'chosen' && JSON.stringify(justYou.customer_ids) === JSON.stringify([shopperId]), JSON.stringify(r.json));
  r = await call(NEWCOMER, 'POST', '/api/cart', { items: oneSmall, coupon: 'JUSTYOU' });
  check('a shopper not signed in is asked to sign in for it, and not offered it', !r.json.coupon.valid && /Sign in/.test(r.json.coupon.message) && !r.json.offers.some((o) => o.code === 'JUSTYOU'), JSON.stringify(r.json.coupon));
  r = await call('hills', 'POST', '/api/cart', { items: oneSmall, coupon: 'JUSTYOU' });
  check('the chosen customer can use it, and their cart offers it', r.json.coupon.valid && r.json.discount === Math.min(2000, r.json.subtotal) && /just for you/.test(r.json.coupon.message)
    && r.json.offers.some((o) => o.code === 'JUSTYOU' && o.audience === 'chosen' && o.message === '₹20.00 off your order' && o.discount === Math.min(2000, r.json.subtotal)), JSON.stringify({ coupon: r.json.coupon, offers: r.json.offers }));
  r = await call(NEWCOMER, 'POST', '/api/account/register', { name: 'New Comer', email: 'newcomer@example.test', password: 'newcomer-password' });
  r = await call(NEWCOMER, 'POST', '/api/cart', { items: oneSmall, coupon: 'JUSTYOU' });
  check('another customer cannot', !r.json.coupon.valid && /not available on your account/.test(r.json.coupon.message), JSON.stringify(r.json.coupon));
  r = await call(NEWCOMER, 'POST', '/api/cart', { items: oneSmall, coupon: 'FIRSTBUY' });
  check('…while a new customer can use the code for new customers, offered in their cart', r.json.coupon.valid && r.json.offers.map((o) => o.code).join() === 'FIRSTBUY', JSON.stringify({ coupon: r.json.coupon, offers: r.json.offers }));
  await call(NEWCOMER, 'POST', '/api/account/logout');
  r = await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS);
  const listedCode = r.json.find((c) => c.code === 'JUSTYOU');
  check('the admin sees who a code is for', listedCode.customers.length === 1 && listedCode.customers[0].id === shopperId && listedCode.customers[0].name === shopperAccount.name
    && r.json.find((c) => c.code === 'HILLS10').audience === 'all', JSON.stringify(listedCode.customers));
  r = await call('admin', 'POST', `/api/admin/coupons/${justYou.id}/send`, {}, HILLS);
  check('emailing it goes to the chosen customers who asked for offers, and skips the others', r.status === 200
    && (shopperAccount.offers ? r.json.sending.join() === shopperAccount.name && !r.json.skipped.length : r.json.skipped.join() === shopperAccount.name && !r.json.sending.length), JSON.stringify(r.json));
  const firstBuy = (await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS)).json.find((c) => c.code === 'FIRSTBUY');
  check('…and only a code for chosen customers is sent', (await call('admin', 'POST', `/api/admin/coupons/${firstBuy.id}/send`, {}, HILLS)).status === 422);
  // Out of the way of the checks that follow
  for (const id of [firstBuy.id, justYou.id]) await call('admin', 'DELETE', `/api/admin/coupons/${id}`, undefined, HILLS);

  r = await call('hills', 'GET', '/api/account/reviews');
  const bought = (r.json || []).find((x) => x.product.slug === sized.slug);
  check('My reviews lists what the buyer bought, not yet reviewed', !!bought && bought.review === null && !!bought.bought_at, JSON.stringify(r.json).slice(0, 160));
  check('but not what they bought in the other shop', (await call('agro', 'GET', '/api/account/reviews')).json.every((x) => x.product.slug !== sized.slug));
  r = await call('hills', 'GET', `/api/account/reviews/${sized.slug}`);
  check('a buyer may review the product', r.json.can_review === true && r.json.review === null && r.json.product.name === 'Hill Pepper in Sizes');
  r = await call('hills', 'POST', `/api/account/reviews/${sized.slug}`, { rating: 7 });
  check('a review needs 1 to 5 stars', r.status === 422 && !!r.json.errors.rating);
  r = await call('hills', 'POST', `/api/account/reviews/${sized.slug}`, { rating: 4, title: 'Fresh', body: 'Fresh and aromatic, well packed.' });
  // Shown with their first name and initial only ("Test Shopper Two" -> "Test T.")
  check('a buyer reviews the product and it waits for approval', r.status === 201 && r.json.rating === 4 && r.json.name === 'Test T.' && r.json.status === 'pending', `${r.status} ${JSON.stringify(r.json)}`);
  r = await call('hills', 'GET', `/api/products/${sized.slug}/reviews`);
  check('a review waiting for approval is not on the website', r.json.summary.count === 0 && r.json.reviews.length === 0 && r.json.can_review === undefined);
  check('nor among the shop\'s latest reviews', (await call('hills', 'GET', '/api/reviews')).json.length === 0);
  check('the dashboard counts the reviews to approve', (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.pendingReviews === 1);
  r = await call('admin', 'GET', '/api/admin/reviews?status=pending', undefined, HILLS);
  const review = (r.json || []).find((x) => x.product_id === sized.id);
  check('admin sees the review waiting, with its product', !!review && review.status === 'pending' && review.product_name === 'Hill Pepper in Sizes');
  r = await call('admin', 'GET', '/api/admin/reviews?status=pending&page=0&q=pepper', undefined, HILLS);
  check('reviews are searched by the server, by product name too, with how many of each', r.json.total === 1 && r.json.rows[0].id === review.id
    && r.json.counts.pending === 1 && r.json.counts.published === 0, JSON.stringify(r.json).slice(0, 160));
  check('the other shop cannot approve it', (await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published' }, AGRO)).status === 404);
  check('approving needs a known choice', (await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'pending' }, HILLS)).status === 422);
  r = await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published' }, HILLS);
  check('admin approves the review', r.status === 200 && r.json.status === 'published');
  r = await call('hills', 'GET', `/api/products/${sized.slug}/reviews`);
  check('an approved review is on the website', r.json.summary.count === 1 && r.json.summary.rating === 4 && r.json.reviews[0].title === 'Fresh' && r.json.reviews[0].customer_id === undefined);
  r = await call('hills', 'POST', `/api/account/reviews/${sized.slug}`, { rating: 5, title: 'Even better', body: 'Ordered again, still excellent.' });
  check('a changed review waits for approval again', r.status === 201 && r.json.status === 'pending' && r.json.id === review.id);
  check('and is off the website until then', (await call('hills', 'GET', `/api/products/${sized.slug}`)).json.rating_count === 0);
  r = await call('hills', 'GET', '/api/account/reviews');
  check('My reviews shows where the review is', ((r.json || []).find((x) => x.product.slug === sized.slug) || {}).review?.status === 'pending');
  await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'published' }, HILLS);
  r = await call('hills', 'GET', `/api/products/${sized.slug}/reviews`);
  check('changing the review keeps one review per buyer', r.json.summary.count === 1 && r.json.summary.rating === 5 && r.json.reviews[0].title === 'Even better');
  r = await call('hills', 'GET', `/api/products/${sized.slug}`);
  check('the product shows its stars', r.json.rating === 5 && r.json.rating_count === 1, `${r.json.rating} ${r.json.rating_count}`);
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${sized.slug}`)}`);
  const sizedData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , t]) => JSON.parse(t)).find((d) => d['@type'] === 'Product');
  check('Google gets the stars and the price range of the sizes', !!sizedData && sizedData.aggregateRating.ratingValue === 5 && sizedData.offers['@type'] === 'AggregateOffer'
    && sizedData.offers.lowPrice === '60.00' && sizedData.offers.highPrice === '110.00');
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${sized.slug}?size=${large.id}`)}`);
  const largeData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , t]) => JSON.parse(t)).find((d) => d['@type'] === 'Product');
  check('a link to one pack size (?size=) gives Google that size’s price, with the product’s own address',
    !!largeData && largeData.offers['@type'] === 'Offer' && largeData.offers.price === '110.00' && !(r.json.tags || []).some(([, a]) => a && a.rel === 'canonical' && String(a.href).includes('size=')));

  // ---- The product feed (Google Shopping, Facebook, Instagram, Bing) ----
  r = await call('hills', 'GET', '/product-feed.xml');
  check('a product without a photo is left out of the product feed', r.status === 200 && /<rss version="2.0" xmlns:g="http:\/\/base.google.com\/ns\/1.0">/.test(r.text)
    && !r.text.includes(`/product/${sized.slug}`), r.status);
  await inDb(async () => { await require('../src/config/db').col('products').updateOne({ id: sized.id }, { $set: { image: 'e2e-pepper.webp', images: ['e2e-pepper.webp', 'e2e-pepper-2.webp'] } }); });
  r = await call('hills', 'GET', '/product-feed.xml');
  const feedItems = r.text.split('<item>').slice(1);
  const feedItem = (link) => feedItems.find((item) => item.includes(`<g:link>${link}</g:link>`)) || '';
  const smallItem = feedItem(`${URLS.hills}/product/${sized.slug}?size=${small.id}`);
  const largeItem = feedItem(`${URLS.hills}/product/${sized.slug}?size=${large.id}`);
  check('the product feed has each pack size as an item of its own, grouped, linking to its page with that size chosen',
    smallItem.includes('<g:id>KR-PEP-50</g:id>') && largeItem.includes('<g:id>KR-PEP-100</g:id>') && smallItem.includes('<g:title>Hill Pepper in Sizes – 50 g</g:title>')
    && smallItem.includes(`<g:item_group_id>P${sized.id}</g:item_group_id>`) && largeItem.includes(`<g:item_group_id>P${sized.id}</g:item_group_id>`)
    && largeItem.includes('<g:size>100 g</g:size>'), smallItem || r.text.slice(0, 400));
  check('…each with its price, and below the MRP the MRP with the price as the sale price',
    smallItem.includes('<g:price>70.00 INR</g:price>') && smallItem.includes('<g:sale_price>60.00 INR</g:sale_price>')
    && largeItem.includes('<g:price>110.00 INR</g:price>') && !largeItem.includes('<g:sale_price>'), smallItem);
  check('…its photos, stock, condition, brand and category',
    smallItem.includes(`<g:image_link>${URLS.hills}/uploads/e2e-pepper.webp</g:image_link>`) && smallItem.includes(`<g:additional_image_link>${URLS.hills}/uploads/e2e-pepper-2.webp</g:additional_image_link>`)
    && smallItem.includes('<g:availability>in_stock</g:availability>') && smallItem.includes('<g:condition>new</g:condition>') && smallItem.includes('<g:brand>')
    && /<g:product_type>Hill Honey[^<]*<\/g:product_type>/.test(smallItem), smallItem);
  check('…and a real barcode as its GTIN, or says it has none',
    feedItems.every((item) => /<g:gtin>\d{8,14}<\/g:gtin>/.test(item) !== item.includes('<g:identifier_exists>no</g:identifier_exists>'))
    && !feedItems.some((item) => /<g:gtin>2\d{12}<\/g:gtin>/.test(item)));
  check('the product feed is only the shop\'s own products', !agroList.some((p) => r.text.includes(`/product/${p.slug}<`) || r.text.includes(`/product/${p.slug}?`)));
  check('only the shops have a product feed', (await call('admin', 'GET', '/product-feed.xml')).status === 404);
  {
    // Delivery for Google: free from the free-delivery amount the admin sets (Settings › Shipping),
    // the fixed fee below it when delivery is charged that way; with live courier rates below it,
    // left out (it depends on the PIN code)
    const shippingBefore = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
    let excludedBefore;
    await inDb(async () => { excludedBefore = (await require('../src/config/db').col('products').findOne({ id: sized.id })).no_free_delivery; });
    const deliveryIs = (values, neverFree) => inDb(async () => {
      for (const [key, value] of Object.entries(values)) await require('../src/models/settingModel').set(key, value, 'hills');
      if (neverFree !== undefined) await require('../src/config/db').col('products').updateOne({ id: sized.id }, { $set: { no_free_delivery: neverFree ? 1 : 0 } });
    });
    const feedNow = async () => {
      const items = (await call('hills', 'GET', '/product-feed.xml')).text.split('<item>').slice(1);
      return (size) => items.find((item) => item.includes(`?size=${size.id}</g:link>`)) || '';
    };
    const shippingIn = (item) => (item.match(/<g:shipping>\s*<g:country>IN<\/g:country>\s*<g:price>([^<]+)<\/g:price>/) || [])[1] || null;
    const freeFromIn = (item) => (item.match(/<g:free_shipping_threshold>\s*<g:country>IN<\/g:country>\s*<g:price_threshold>([^<]+)<\/g:price_threshold>/) || [])[1] || null;
    // The product page's delivery for Google, for one pack size or (none named) for all of them
    const pageShipping = async (size) => {
      const res = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${sized.slug}${size ? `?size=${size.id}` : ''}`)}`);
      const data = (res.json.tags || []).filter(([name]) => name === 'script').map(([, , t]) => JSON.parse(t)).find((d) => d['@type'] === 'Product');
      const details = data && data.offers.shippingDetails;
      return details ? `${details.shippingRate.value} ${details.shippingRate.currency} ${details.shippingDestination.addressCountry}` : null;
    };
    await deliveryIs({ delivery_mode: 'flat', shipping_fee: 6000, free_shipping_over: 10000 }, false);
    let item = await feedNow();
    check('the product feed gives the delivery charge: the fixed fee below the free-delivery amount set in the admin, nothing from it, and that amount',
      shippingIn(item(small)) === '60.00 INR' && shippingIn(item(large)) === '0.00 INR' && freeFromIn(item(small)) === '100.00 INR' && freeFromIn(item(large)) === '100.00 INR', item(small));
    let seen = [await pageShipping(small), await pageShipping(large), await pageShipping(null)];
    check('…and so does Google product data on the product page, for one pack size; for all of them only when it is the same for each',
      seen.join() === '60 INR IN,0 INR IN,', JSON.stringify(seen));
    await deliveryIs({ free_shipping_over: 5000 });
    item = await feedNow();
    seen = await pageShipping(null);
    check('…changed in the admin, the amount changes with it', freeFromIn(item(small)) === '50.00 INR' && shippingIn(item(small)) === '0.00 INR' && seen === '0 INR IN', `${item(small)} ${seen}`);
    // The 50 g sells at 60 below its MRP of 70: Google weighs the amount against the MRP
    await deliveryIs({ free_shipping_over: 6500 });
    item = await feedNow();
    check('…left out for a size whose MRP reaches it while the price it sells at does not (Google would call its delivery free)',
      freeFromIn(item(small)) === null && shippingIn(item(small)) === '60.00 INR' && freeFromIn(item(large)) === '65.00 INR' && shippingIn(item(large)) === '0.00 INR', item(small));
    await deliveryIs({ delivery_mode: 'delhivery', free_shipping_over: 10000 });
    item = await feedNow();
    seen = [await pageShipping(small), await pageShipping(large)];
    check('with live courier rates, a charge below the free-delivery amount depends on the PIN code and is left out, the amount still given; from it, delivery is free',
      shippingIn(item(small)) === null && freeFromIn(item(small)) === '100.00 INR' && shippingIn(item(large)) === '0.00 INR' && seen.join() === ',0 INR IN', `${item(small)} ${JSON.stringify(seen)}`);
    await deliveryIs({}, true);
    item = await feedNow();
    seen = await pageShipping(large);
    check('…a product never delivered free is not said to be', shippingIn(item(large)) === null && freeFromIn(item(large)) === null && seen === null, `${item(large)} ${seen}`);
    await deliveryIs({ delivery_mode: 'flat', free_shipping_over: 0 }, false);
    item = await feedNow();
    seen = await pageShipping(null);
    check('free delivery turned off (0): no free-delivery amount, and the fixed fee for each size', freeFromIn(item(small)) === null && freeFromIn(item(large)) === null
      && shippingIn(item(large)) === '60.00 INR' && seen === '60 INR IN', `${item(large)} ${seen}`);
    await deliveryIs({ delivery_mode: shippingBefore.delivery_mode, shipping_fee: shippingBefore.shipping_fee, free_shipping_over: shippingBefore.free_shipping_over });
    await inDb(() => require('../src/config/db').col('products').updateOne({ id: sized.id }, excludedBefore === undefined ? { $unset: { no_free_delivery: '' } } : { $set: { no_free_delivery: excludedBefore } }));
  }
  await inDb(async () => { await require('../src/config/db').col('products').updateOne({ id: sized.id }, { $set: { image: null, images: [] } }); });
  r = await call('hills', 'GET', '/api/reviews');
  check('the shop\'s latest reviews come with their product, for the home page', r.json.length === 1 && r.json[0].product.slug === sized.slug && r.json[0].customer_id === undefined, JSON.stringify(r.json).slice(0, 120));
  check('another shop does not show them', (await call('agro', 'GET', '/api/reviews')).json.length === 0);
  r = await call('admin', 'PUT', `/api/admin/reviews/${review.id}`, { status: 'hidden' }, HILLS);
  check('admin hides a review and the stars follow', r.status === 200 && (await call('hills', 'GET', `/api/products/${sized.slug}`)).json.rating_count === 0);

  // ---- Stock and accounts: loose tea bought by the kg, packed, sold online, at the counter and wholesale ----
  {
    const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
    const stockPage = async () => (await call('admin', 'GET', '/api/admin/stock', undefined, HILLS)).json;
    const sizeRow = async (variant) => (await stockPage()).products.find((p) => p.product_id === sized.id && p.variant_id === variant);
    const LARGE = `product:${sized.id}:${large.id}`;
    const SMALL = `product:${sized.id}:${small.id}`;
    let page = await stockPage();
    check('the stock page lists the shop\'s own products by pack size', !!page.products.find((p) => p.product_id === sized.id && p.variant_id === large.id) && !page.products.some((p) => p.product_id === sellerProduct.id), JSON.stringify(page.products.slice(0, 2)));
    r = await call('admin', 'GET', '/api/admin/stock/products?page=0&limit=5&q=hill%20pepper%20100', undefined, HILLS);
    check('its list is searched by the server, down to the pack size', r.json.total === 1 && r.json.rows.length === 1 && r.json.rows[0].product_id === sized.id && r.json.rows[0].variant_id === large.id
      && r.json.all === page.products.length, JSON.stringify(r.json).slice(0, 240));
    r = await call('admin', 'GET', '/api/admin/stock/products?page=0&q=KR-PEP-50', undefined, HILLS);
    check('…by a pack size\'s SKU', r.json.total === 1 && r.json.rows[0].variant_id === small.id, JSON.stringify(r.json.rows));
    r = await call('admin', 'GET', '/api/admin/stock/products?page=0&limit=1', undefined, HILLS);
    check('…a page at a time', r.json.rows.length === 1 && r.json.total === page.products.length, JSON.stringify(r.json).slice(0, 160));
    check('…and never lists a seller\'s products', !(await call('admin', 'GET', `/api/admin/stock/products?page=0&q=${encodeURIComponent(sellerProduct.name)}`, undefined, HILLS)).json.rows.some((p) => p.product_id === sellerProduct.id));
    r = await call('admin', 'GET', `/api/admin/stock/moves?page=0&item=${encodeURIComponent(LARGE)}`, undefined, HILLS);
    const opening = r.json.rows.find((m) => m.type === 'opening');
    const sold = r.json.rows.find((m) => m.type === 'order' && m.ref_id === sizedOrderId);
    check('stock typed when the product was added, and the online order that took it, are in its record', !!opening && opening.qty === 3 && !!sold && sold.qty === -2 && sold.ref_no.startsWith('AR'), JSON.stringify(r.json.rows.map((m) => [m.type, m.qty])));
    const largeBefore = (await sizeRow(large.id)).stock;

    // Loose stock and packing materials
    r = await call('admin', 'POST', '/api/admin/stock/items', { name: 'Darmona Premium Tea (loose)', kind: 'loose', stock: '10', cost: '400', low_at: '5' }, HILLS);
    const tea = r.json;
    check('loose tea is added with the kg there are and what a kg cost', r.status === 201 && tea.unit === 'kg' && tea.stock === 10000 && tea.cost === 40000 && tea.low_at === 5000, JSON.stringify(r.json));
    check('…not twice under one name', (await call('admin', 'POST', '/api/admin/stock/items', { name: 'darmona premium tea (LOOSE)', kind: 'loose' }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/stock/items', { name: 'Stock Without Cost', kind: 'loose', stock: '3' }, HILLS);
    check('stock comes with what it cost', r.status === 422 && !!r.json.errors.cost, JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/items', { name: '100 g pouch', kind: 'material', stock: '200', cost: '3' }, HILLS);
    const pouch = r.json;
    check('a packing material is counted in pieces', r.status === 201 && pouch.unit === 'pcs' && pouch.stock === 200 && pouch.cost === 300, JSON.stringify(r.json));
    check('another shop has its own stock', !(await call('admin', 'GET', '/api/admin/stock', undefined, AGRO)).json.items.some((i) => i.id === tea.id)
      && (await call('admin', 'POST', '/api/admin/stock/out', { ref: `item:${tea.id}`, qty: '1', reason: 'sample' }, AGRO)).status === 404);

    // A supplier's bill: 10 kg at ₹500 + 5% GST, ₹200 transport, ₹1,000 paid
    check('a supplier needs a name, and a GSTIN has 15 characters', (await call('admin', 'POST', '/api/admin/suppliers', { name: 'X', gstin: '12AB' }, HILLS)).status === 422
      && (await call('admin', 'POST', '/api/admin/suppliers', { gstin: '' }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/suppliers', { name: 'Darmona Tea Estate', phone: '9876511111', gstin: '33abcde1234f1z5' }, HILLS);
    const supplier = r.json;
    check('a supplier is added', r.status === 201 && supplier.gstin === '33ABCDE1234F1Z5', JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/purchases', { supplier_id: supplier.id, lines: [{ ref: `item:${tea.id}`, qty: '', rate: '500' }] }, HILLS);
    check('a bill line needs its quantity', r.status === 422 && !!r.json.errors['lines.0'], JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/purchases', {
      supplier_id: supplier.id, bill_no: 'DT-101', day: '2026-12-01', other: '200', paid_now: '1000', method: 'upi',
      lines: [{ ref: `item:${tea.id}`, qty: '10', rate: '500', gst_rate: '5' }],
    }, HILLS);
    const bill = r.json;
    check('the bill adds up: goods, GST and transport, with what was paid', r.status === 201 && bill.amount === 500000 && bill.gst === 25000 && bill.other === 20000 && bill.total === 545000 && bill.paid === 100000
      && bill.lines[0].landed === 52000, JSON.stringify(r.json).slice(0, 300));
    page = await stockPage();
    let teaNow = page.items.find((i) => i.id === tea.id);
    check('the tea comes into stock, its average cost now ₹460 a kg (with the transport)', teaNow.stock === 20000 && teaNow.cost === 46000, `${teaNow.stock} ${teaNow.cost}`);
    check('the supplier is owed the rest', (await call('admin', 'GET', '/api/admin/suppliers', undefined, HILLS)).json.find((s) => s.id === supplier.id).due === 445000);
    check('more cannot be paid than is owed', (await call('admin', 'POST', `/api/admin/purchases/${bill.id}/payments`, { amount: '5000' }, HILLS)).status === 422);

    // Packing: 5.1 kg of tea (0.1 kg lost) and 50 pouches into 50 packs of 100 g
    r = await call('admin', 'GET', `/api/admin/stock/packing?ref=${encodeURIComponent(LARGE)}`, undefined, HILLS);
    check('packing suggests the grams in a pack from its size', r.status === 200 && r.json.grams_each === 100 && r.json.last === null, JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/packings', { item_id: tea.id, ref: LARGE, packs: '500', grams_each: '100' }, HILLS);
    check('there must be enough tea to pack', r.status === 422 && /Only 20 kg/.test(r.json.errors.packs), JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/packings', { item_id: tea.id, ref: LARGE, packs: '50', grams_each: '100', used: '4' }, HILLS);
    check('the packs cannot hold more than was used', r.status === 422 && !!r.json.errors.used, JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/packings', { item_id: tea.id, ref: LARGE, packs: '50', grams_each: '100', used: '5.1', materials: [{ item_id: pouch.id, qty: '50' }] }, HILLS);
    const packing = r.json;
    check('a pack costs its tea (lost tea included) and its pouch: ₹49.92', r.status === 201 && packing.used === 5100 && packing.loose_cost === 234600 && packing.material_cost === 15000 && packing.cost_each === 4992, JSON.stringify(r.json));
    const largeCost = Math.round((largeBefore * 0 + 50 * 4992) / (largeBefore + 50));
    let largeRow = await sizeRow(large.id);
    page = await stockPage();
    check('the packs are in stock at their cost; the tea and pouches have gone out', largeRow.stock === largeBefore + 50 && largeRow.cost === largeCost
      && page.items.find((i) => i.id === tea.id).stock === 14900 && page.items.find((i) => i.id === pouch.id).stock === 150, JSON.stringify(largeRow));
    check('the next packing suggests the same again', (await call('admin', 'GET', `/api/admin/stock/packing?ref=${encodeURIComponent(LARGE)}`, undefined, HILLS)).json.last.id === packing.id);

    // The pack size keeps its cost when the product is saved in the seller panel
    r = await call('admin', 'PUT', '/api/admin/stock/cost', { ref: SMALL, cost: '30' }, HILLS);
    check('a cost can be set for stock from before costs were kept', r.status === 200 && r.json.cost === 3000, JSON.stringify(r.json).slice(0, 200));
    const smallBefore = (await sizeRow(small.id)).stock;
    r = await call(HOUSE, 'PUT', `/api/seller/products/${sized.id}`, {
      store: 'hills', name: 'Hill Pepper in Sizes', category_id: honey.id, description: 'Pepper in two pack sizes.', tax_rate: '5',
      variants: [{ id: small.id, label: '50 g', price: '60', mrp: '70', stock: String(smallBefore + 6), sku: 'KR-PEP-50', barcode: '8901234500050' }, { id: large.id, label: '100 g', price: '110', stock: String(largeRow.stock), weight: '120', sku: 'KR-PEP-100', barcode: '8901234500100' }],
    });
    const smallRow = await sizeRow(small.id);
    largeRow = await sizeRow(large.id);
    r = await call('admin', 'GET', `/api/admin/stock/moves?page=0&type=edit&item=${encodeURIComponent(SMALL)}`, undefined, HILLS);
    check('saving the product keeps each size\'s cost, and the stock typed is recorded', smallRow.cost === 3000 && largeRow.cost === largeCost && smallRow.stock === smallBefore + 6 && r.json.rows[0] && r.json.rows[0].qty === 6 && r.json.rows[0].value === 18000,
      JSON.stringify({ smallRow, moves: r.json.rows && r.json.rows.slice(0, 1) }));
    // What the goods cost the shop is its own business: shoppers are never sent it (asked for on 24 Dec 2026)
    const costIn = (value) => JSON.stringify(value).includes('"cost"');
    r = await call('hills', 'GET', `/api/products/${sized.slug}`);
    const shownList = (await call('hills', 'GET', `/api/products?ids=${sized.id}`)).json;
    const pricedCart = (await call('hills', 'POST', '/api/cart', { items: [{ id: sized.id, variant: small.id, qty: 1 }] })).json;
    check('shoppers are never sent what the goods cost the shop: not on the product’s page, in the shop’s lists or in the cart', r.status === 200 && r.json.variants.length === 2 && !costIn(r.json)
      && Array.isArray(shownList) && shownList.length === 1 && shownList[0].variants.length === 2 && !costIn(shownList) && pricedCart.lines && pricedCart.lines.length === 1 && !costIn(pricedCart.lines),
      JSON.stringify([r.json.variants, shownList[0] && shownList[0].variants, pricedCart.lines && pricedCart.lines[0] && pricedCart.lines[0].product.variants]));
    check('…while the admin panel still has them', (await call('admin', 'GET', `/api/admin/products/${sized.id}`, undefined, HILLS)).json.variants.some((size) => size.cost === 3000));

    // Sold at the counter and wholesale
    r = await call('admin', 'POST', '/api/admin/sales', { kind: 'counter', lines: [{ ref: LARGE, qty: '1000', price: '110' }] }, HILLS);
    check('nothing is sold that is not in stock', r.status === 422 && /Only \d+ packs/.test(r.json.errors['lines.0']), JSON.stringify(r.json));
    check('loose tea is not sold at the counter, and materials not at all', (await call('admin', 'POST', '/api/admin/sales', { kind: 'counter', lines: [{ ref: `item:${tea.id}`, qty: '1', price: '700' }] }, HILLS)).status === 422
      && (await call('admin', 'POST', '/api/admin/sales', { kind: 'wholesale', buyer_name: 'A', lines: [{ ref: `item:${pouch.id}`, qty: '1', price: '5' }] }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/sales', { kind: 'counter', lines: [{ ref: LARGE, qty: '3', price: '110' }], method: 'upi' }, HILLS);
    const counter = r.json;
    check('a counter sale is paid there and then, its goods out of stock at their cost', r.status === 201 && counter.no === `CS-${String(counter.id).padStart(4, '0')}` && counter.paid === counter.total
      && counter.amount + counter.gst === counter.total && (!counter.inclusive || counter.total === 33000) && counter.lines[0].cost === 3 * largeCost && counter.payments[0].method === 'upi', JSON.stringify(r.json).slice(0, 300));
    check('wholesale says who bought it', (await call('admin', 'POST', '/api/admin/sales', { kind: 'wholesale', lines: [{ ref: `item:${tea.id}`, qty: '1', price: '700' }] }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/sales', { kind: 'wholesale', buyer_name: 'Ooty Tea Stall', inclusive: '0', paid_now: '500', lines: [{ ref: `item:${tea.id}`, qty: '2', price: '700', gst_rate: '5' }] }, HILLS);
    const wholesale = r.json;
    check('2 kg of loose tea sold wholesale at ₹700 a kg + GST, ₹500 paid', r.status === 201 && wholesale.amount === 140000 && wholesale.gst === 7000 && wholesale.total === 147000 && wholesale.paid === 50000 && wholesale.lines[0].cost === 92000, JSON.stringify(r.json).slice(0, 300));
    check('…and the buyer pays the rest later', (await call('admin', 'POST', `/api/admin/sales/${wholesale.id}/payments`, { amount: '970', method: 'bank' }, HILLS)).json.paid === 147000);

    // Their invoices: the shop's, numbered as the sale
    const shopGstin = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.gstin;
    r = await call('admin', 'GET', `/api/admin/sales/${counter.id}/invoice`, undefined, HILLS);
    const counterBill = r.json;
    check('a counter sale has an invoice: the shop\'s, numbered as the sale, with the size\'s SKU', r.status === 200 && counterBill.number === counter.no && counterBill.sale_kind === 'counter'
      && !!shopGstin && counterBill.supplier.gstin === shopGstin && counterBill.total === counter.total && counterBill.lines[0].sku === 'KR-PEP-100' && counterBill.lines[0].qty === 3
      && counterBill.place_of_supply.code === counterBill.supplier.state_code && counterBill.split === (counter.gst ? 'cgst_sgst' : 'none') && counterBill.cgst + counterBill.sgst === counter.gst, JSON.stringify(r.json).slice(0, 300));
    r = await call('admin', 'GET', `/api/admin/sales/${wholesale.id}/invoice`, undefined, HILLS);
    check('…and wholesale too: to the buyer, 5% GST split into CGST and SGST in the shop\'s state, paid in full', r.status === 200 && r.json.kind === 'tax_invoice' && r.json.buyer.name === 'Ooty Tea Stall'
      && r.json.taxable === 140000 && r.json.cgst === 3500 && r.json.sgst === 3500 && r.json.igst === 0 && r.json.total === 147000 && r.json.paid === 147000 && r.json.taxes.length === 1 && r.json.taxes[0].rate === 5, JSON.stringify(r.json).slice(0, 300));
    let keralaBill = null;
    await inDb(async () => { keralaBill = await require('../src/services/invoiceService').saleInvoice({ ...wholesale, buyer: { ...wholesale.buyer, gstin: '32ABCDE1234F1Z5' } }); });
    check('…to a buyer whose GSTIN is in another state: IGST, that state the place of supply', keralaBill.split === 'igst' && keralaBill.igst === 7000 && keralaBill.cgst === 0
      && keralaBill.place_of_supply.code === '32' && keralaBill.place_of_supply.state === 'Kerala', JSON.stringify(keralaBill.place_of_supply));
    check("…and one shop's sale has no invoice in the other", (await call('admin', 'GET', `/api/admin/sales/${counter.id}/invoice`, undefined, AGRO)).status === 404);

    // Taken out without being sold, and a count
    check('more cannot be taken out than there is', (await call('admin', 'POST', '/api/admin/stock/out', { ref: LARGE, qty: '1000', reason: 'damaged' }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/stock/out', { ref: LARGE, qty: '2', reason: 'damaged', note: 'Torn pouches' }, HILLS);
    check('damaged packs go out at their cost', r.status === 201 && r.json.qty === -2 && r.json.value === -2 * largeCost, JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/out', { ref: `item:${tea.id}`, qty: '0.1', reason: 'sample' }, HILLS);
    check('a 100 g sample of loose tea goes out at ₹46', r.status === 201 && r.json.qty === -100 && r.json.value === -4600, JSON.stringify(r.json));
    r = await call('admin', 'POST', '/api/admin/stock/count', { ref: `item:${pouch.id}`, counted: '148' }, HILLS);
    check('a count records the difference', r.status === 201 && r.json.qty === -2 && r.json.balance === 148 && r.json.value === -600, JSON.stringify(r.json));

    // Expenses
    check('an expense says what it was for', (await call('admin', 'POST', '/api/admin/expenses', { amount: '100' }, HILLS)).status === 422);
    r = await call('admin', 'POST', '/api/admin/expenses', { category: 'rent', payee: 'Shop owner', amount: '5000', gst: '900', method: 'bank', day: today }, HILLS);
    check('an expense is added with the GST paid on it', r.status === 201 && r.json.total === 590000, JSON.stringify(r.json));

    // The accounts
    r = await call('admin', 'GET', `/api/admin/accounts/report?from=2026-01-01&to=${today}`, undefined, HILLS);
    const a = r.json;
    check('profit and loss: what was sold, what it cost, and what was spent', r.status === 200 && a.income.counter === counter.amount && a.income.wholesale === 140000 && a.income.online > 0
      && a.cost.counter === 3 * largeCost && a.cost.wholesale === 92000 && a.expenses.damaged === 2 * largeCost && a.expenses.sample === 4600 && a.expenses.count === 600
      && a.expenses.categories.find((c) => c.key === 'rent').amount === 500000 && a.net === a.income.total - a.cost.total - a.expenses.total && a.gross === a.income.total - a.cost.total,
    JSON.stringify(a).slice(0, 400));
    check('GST: collected on sales, paid on the bill and the rent', a.gst.purchases === 25000 && a.gst.expenses === 90000 && a.gst.input === 115000 && a.gst.payable === a.gst.output - a.gst.input, JSON.stringify(a.gst));
    check('who owes what, and what the stock is worth', a.owed.suppliers === 445000 && a.owed.buyers === 0 && a.stock.loose === Math.round((12800 * 46000) / 1000) && a.stock.materials === 148 * 300, JSON.stringify({ owed: a.owed, stock: a.stock }));
    check('money in and out in the period', a.money.sales === counter.total + 147000 && a.money.suppliers === 100000 && a.money.expenses === 590000, JSON.stringify(a.money));
    check('the days of a report are in order', (await call('admin', 'GET', '/api/admin/accounts/report?from=2026-12-05&to=2026-12-01', undefined, HILLS)).status === 422);

    // Taking things back
    r = await call('admin', 'DELETE', `/api/admin/stock/packings/${packing.id}`, undefined, HILLS);
    check('a packing whose packs have been sold cannot be undone', r.status === 409, r.status);
    check('a bill with payments against it cannot be deleted', (await call('admin', 'DELETE', `/api/admin/purchases/${bill.id}`, undefined, HILLS)).status === 409);
    r = await call('admin', 'POST', '/api/admin/purchases', { supplier_id: supplier.id, lines: [{ ref: `item:${pouch.id}`, qty: '100', rate: '2.50' }] }, HILLS);
    const pouchBill = r.json;
    check('a bill for packing materials', r.status === 201 && pouchBill.total === 25000 && (await stockPage()).items.find((i) => i.id === pouch.id).stock === 248);
    r = await call('admin', 'DELETE', `/api/admin/purchases/${pouchBill.id}`, undefined, HILLS);
    const pouchNow = (await stockPage()).items.find((i) => i.id === pouch.id);
    check('a bill deleted takes its goods back out, and the average goes back', r.status === 200 && pouchNow.stock === 148 && pouchNow.cost === 300, JSON.stringify(pouchNow));
    const largeAfterSales = (await sizeRow(large.id)).stock;
    r = await call('admin', 'DELETE', `/api/admin/sales/${counter.id}`, undefined, HILLS);
    check('a sale deleted puts its goods back', r.status === 200 && (await sizeRow(large.id)).stock === largeAfterSales + 3);
    r = await call('admin', 'GET', '/api/admin/stock/moves?page=0&q=DT-101', undefined, HILLS);
    check('the record of movements is searched by bill number', r.json.total === 1 && r.json.rows[0].type === 'purchase', JSON.stringify(r.json.rows));
    r = await call('admin', 'GET', '/api/admin/stock/moves?page=0&type=packing', undefined, HILLS);
    check('…and filtered by kind', r.json.total === 2 && r.json.rows.every((m) => m.type === 'packing'), String(r.json.total));
  }

  // ---- Emails and WhatsApp messages (written to the log only: MAIL_MODE=log, WHATSAPP_MODE=log) ----
  const welcomed = await waitForMessages({ event: 'customer_welcome', store: 'hills', to: email, channel: 'email' });
  check('a shopper who registers is welcomed by email, from the registration and offers mailbox', welcomed.length === 1 && welcomed[0].status === 'logged' && /^Welcome to /.test(welcomed[0].subject)
    && welcomed[0].from === 'hello@example.test' && welcomed[0].sender === 'offers', JSON.stringify(welcomed));
  check('…but not on WhatsApp, as they did not ask for messages', (await messagesWhere({ event: 'customer_welcome', channel: 'whatsapp', to: '919876543210' })).length === 0);

  // ---- Confirming the email address (ordering never waits for it) ----
  const confirmMail = await waitForMessages({ event: 'email_confirm', store: 'hills', to: email, channel: 'email' });
  check('a shopper who registers is sent a link to confirm their email, from the orders mailbox', confirmMail.length === 1 && /^Confirm your email for /.test(confirmMail[0].subject)
    && confirmMail[0].sender === 'orders', JSON.stringify(confirmMail));
  const confirming = (await call('hills', 'GET', '/api/account')).json.customer;
  check('…and their account says it is not confirmed yet', confirming.email_confirmed === false, JSON.stringify(confirming));
  // A link made here (the emailed one is only in the email); `minutesOld` makes it that old
  const linkFor = async (id, minutesOld = 0) => {
    let token;
    await inDb(async () => {
      token = await require('../src/models/customerModel').newEmailToken(id);
      if (minutesOld) await require('../src/config/db').col('customers').updateOne({ id }, { $set: { email_token_at: new Date(Date.now() - minutesOld * 60000).toISOString().slice(0, 19).replace('T', ' ') } });
    });
    return token;
  };
  check('a new link waits a minute after the last', (await call('hills', 'POST', '/api/account/confirm-email/send')).status === 429);
  await linkFor(confirming.id, 2);
  r = await call('hills', 'POST', '/api/account/confirm-email/send');
  check('…then the shopper can send themselves a new one', r.status === 200 && (await waitForMessages({ event: 'email_confirm', to: email, store: 'hills' }, 2)).length === 2, JSON.stringify(r.json));
  const oldLink = await linkFor(confirming.id, 16);
  check('a link older than 15 minutes does not work', (await call('hills', 'POST', '/api/account/confirm-email', { token: oldLink })).status === 410);
  const goodLink = await linkFor(confirming.id, 14);
  check('nor does a made-up one, or one from the other shop', (await call('hills', 'POST', '/api/account/confirm-email', { token: 'f'.repeat(48) })).status === 410
    && (await call('hills', 'POST', '/api/account/confirm-email', { token: '<x>' })).status === 410 && (await call('agro', 'POST', '/api/account/confirm-email', { token: goodLink })).status === 410);
  r = await call('hills', 'POST', '/api/account/confirm-email', { token: goodLink });
  check('the link confirms the email (14 minutes after it was sent)', r.status === 200 && r.json.email === email && r.json.customer.email_confirmed === true
    && (await call('hills', 'GET', '/api/account')).json.customer.email_confirmed === true, JSON.stringify(r.json));
  check('…once', (await call('hills', 'POST', '/api/account/confirm-email', { token: goodLink })).status === 410);
  check('a confirmed email needs no new link', (await call('hills', 'POST', '/api/account/confirm-email/send')).status === 422);
  r = await call('admin', 'GET', `/api/admin/customers/${confirming.id}`, undefined, HILLS);
  check('the admin sees the email is confirmed', r.json.email_confirmed === true && r.json.email_token === undefined, JSON.stringify(r.json).slice(0, 200));
  r = await call('admin', 'GET', `/api/admin/customers?page=0&q=${encodeURIComponent(email)}`, undefined, HILLS);
  check('…in the customer list too, which never shows the link or a kept cart', r.json.rows.length === 1 && r.json.rows[0].email_confirmed === true
    && !('email_token' in r.json.rows[0]) && !('saved_cart' in r.json.rows[0]), JSON.stringify(r.json.rows));
  let newcomerId;
  await inDb(async () => { newcomerId = (await require('../src/config/db').col('customers').findOne({ email: 'newcomer@example.test', store: 'hills' })).id; });
  r = await call(NEWCOMER, 'POST', '/api/account/confirm-email', { token: await linkFor(newcomerId) });
  check('the link works without being signed in', r.status === 200 && r.json.email === 'newcomer@example.test' && r.json.customer === null, JSON.stringify(r.json));

  // ---- The cart and wishlist, kept with the account so they come back after signing in ----
  check('only a signed-in customer has them', (await call(NEWCOMER, 'GET', '/api/account/saved')).status === 401
    && (await call(NEWCOMER, 'PUT', '/api/account/saved', { cart: { 1: 1 } })).status === 401);

  // ---- A forgotten password: a link by email, on the shop the account is in ----
  {
    const NEW_EMAIL = 'newcomer@example.test';
    r = await call(NEWCOMER, 'POST', '/api/account/forgot-password', { email: 'not an email' });
    check('asking for a new password needs an email', r.status === 422 && !!r.json.errors.email, JSON.stringify(r.json));
    const nobodyAsks = await call(NEWCOMER, 'POST', '/api/account/forgot-password', { email: 'nobody-shops@example.test' });
    const otherShopAsks = await call('agro', 'POST', '/api/account/forgot-password', { email: NEW_EMAIL });
    r = await call(NEWCOMER, 'POST', '/api/account/forgot-password', { email: ` ${NEW_EMAIL.toUpperCase()} ` });
    const forgotMail = await waitForMessages({ event: 'password_reset', store: 'hills', to: NEW_EMAIL, channel: 'email' });
    check('a shopper who forgot their password is emailed a link, from the orders mailbox of their shop', r.status === 200 && r.json.minutes === 30 && forgotMail.length === 1
      && /^Reset your password at /.test(forgotMail[0].subject) && forgotMail[0].sender === 'orders' && forgotMail[0].customer_id === newcomerId, JSON.stringify(forgotMail));
    check('…and an email without an account in this shop gets the same answer and no email', JSON.stringify(nobodyAsks.json) === JSON.stringify(r.json)
      && JSON.stringify(otherShopAsks.json) === JSON.stringify(r.json) && (await messagesWhere({ event: 'password_reset', to: 'nobody-shops@example.test' })).length === 0
      && (await messagesWhere({ event: 'password_reset', store: 'agro' })).length === 0, `${JSON.stringify(nobodyAsks.json)} ${JSON.stringify(otherShopAsks.json)}`);
    r = await call(NEWCOMER, 'POST', '/api/account/forgot-password', { email: NEW_EMAIL });
    await new Promise((done) => setTimeout(done, 300));
    check('…a new link waits a minute after the last', r.status === 200 && (await messagesWhere({ event: 'password_reset', to: NEW_EMAIL })).length === 1);

    // A link made here (the emailed one is only in the email); `minutesOld` makes it that old
    const resetLinkFor = async (minutesOld = 0) => {
      let token;
      await inDb(async () => {
        token = await require('../src/models/customerModel').newResetToken(newcomerId);
        if (minutesOld) await require('../src/config/db').col('customers').updateOne({ id: newcomerId }, { $set: { reset_token_at: new Date(Date.now() - minutesOld * 60000).toISOString().slice(0, 19).replace('T', ' ') } });
      });
      return token;
    };
    const resetTo = (token, password) => call(NEWCOMER, 'POST', '/api/account/reset-password', { token, password });
    const linkWorks = async (token, client = NEWCOMER) => (await call(client, 'POST', '/api/account/reset-password/check', { token })).status === 200;
    const staleLink = await resetLinkFor(31);
    check('a link older than 30 minutes does not work', !(await linkWorks(staleLink)) && (await resetTo(staleLink, 'reset-newcomer-password')).status === 410);
    const resetLink = await resetLinkFor(29);
    check('nor does a made-up one, or one opened on the other shop', (await resetTo('f'.repeat(48), 'reset-newcomer-password')).status === 410 && !(await linkWorks(resetLink, 'agro')));
    r = await call(NEWCOMER, 'POST', '/api/account/reset-password/check', { token: resetLink });
    check('a link that works says whose account it is for', r.status === 200 && r.json.email === NEW_EMAIL, JSON.stringify(r.json));
    r = await resetTo(resetLink, 'short');
    check('the new password needs 8 characters, and the link still works after that', r.status === 422 && !!r.json.errors.password && await linkWorks(resetLink), JSON.stringify(r.json));
    await inDb(async () => { await require('../src/config/db').col('customers').updateOne({ id: newcomerId }, { $set: { email_confirmed_at: null } }); });
    r = await resetTo(resetLink, 'reset-newcomer-password');
    check('the link sets the new password and signs the shopper in, their email confirmed by it', r.status === 200 && r.json.customer.email === NEW_EMAIL
      && r.json.customer.email_confirmed === true && !('reset_token' in r.json.customer) && (await call(NEWCOMER, 'GET', '/api/account')).json.customer.id === newcomerId, JSON.stringify(r.json).slice(0, 200));
    check('…once', (await resetTo(resetLink, 'another-newcomer-password')).status === 410 && !(await linkWorks(resetLink)));
    await call(NEWCOMER, 'POST', '/api/account/logout');
    // (The password before is checked in the database: a wrong sign-in here would count towards the
    // shop's limit of failed sign-ins, which the shoppers registering further on need)
    let oldStillWorks = true;
    await inDb(async () => {
      const kept = await require('../src/config/db').col('customers').findOne({ id: newcomerId });
      oldStillWorks = await require('bcryptjs').compare('newcomer-password', kept.password_hash);
    });
    check('the password before no longer works, the new one does', !oldStillWorks
      && (await call(NEWCOMER, 'POST', '/api/account/login', { email: NEW_EMAIL, password: 'reset-newcomer-password' })).status === 200);
    const unusedLink = await resetLinkFor();
    r = await call(NEWCOMER, 'PUT', '/api/account/password', { current: 'reset-newcomer-password', next: 'newcomer-password' });
    check('a password changed from the account stops a link sent before it', r.status === 200 && !(await linkWorks(unusedLink)));
    r = await call('admin', 'GET', `/api/admin/customers/${newcomerId}`, undefined, HILLS);
    check('the admin never sees the link', r.status === 200 && !('reset_token' in r.json) && !('reset_token_at' in r.json) && !('password_hash' in r.json), JSON.stringify(r.json).slice(0, 200));
    r = await call('hills', 'GET', '/api/meta?path=%2Freset-password');
    const forgotPage = (await call('hills', 'GET', '/api/meta?path=%2Fforgot-password')).json;
    check('the forgotten-password pages open, kept out of search', r.json.status === 200 && /^Choose a new password/.test(r.json.title) && /noindex/.test(JSON.stringify(r.json.tags || r.json))
      && forgotPage.status === 200 && /^Forgot your password/.test(forgotPage.title), `${r.json.status} ${r.json.title} | ${forgotPage.status} ${forgotPage.title}`);
    await call(NEWCOMER, 'POST', '/api/account/logout');
  }
  r = await call('hills', 'GET', '/api/account/saved');
  check('nothing is kept until the shop first keeps it', r.status === 200 && r.json.cart === null && r.json.wishlist === null, JSON.stringify(r.json));
  r = await call('hills', 'PUT', '/api/account/saved', { cart: { [honeyProduct.id]: 2, '12:4': 1 }, wishlist: [honeyProduct.id, 7, honeyProduct.id] });
  check('the cart and wishlist are kept (a product once in the wishlist)', r.status === 200 && r.json.cart[honeyProduct.id] === 2 && r.json.cart['12:4'] === 1
    && JSON.stringify(r.json.wishlist) === JSON.stringify([honeyProduct.id, 7]), JSON.stringify(r.json));
  r = await call('hills', 'PUT', '/api/account/saved', { wishlist: [] });
  check('…each on its own', r.status === 200 && r.json.cart[honeyProduct.id] === 2 && r.json.wishlist.length === 0, JSON.stringify(r.json));
  const refused = await Promise.all([{ cart: { abc: 1 } }, { cart: { 1: 0 } }, { cart: { 1: 1.5 } }, { cart: [1] }, { wishlist: ['x'] }, { wishlist: 5 }, { wishlist: [0] }]
    .map((body) => call('hills', 'PUT', '/api/account/saved', body)));
  check('…and only when they make sense', refused.every((x) => x.status === 422), refused.map((x) => x.status).join());
  // A pack size's id is picked at random below 2^31, so it can have 10 digits
  r = await call('hills', 'PUT', '/api/account/saved', { cart: { [honeyProduct.id]: 2, '12:4': 1, [`${honeyProduct.id}:2147483000`]: 1 } });
  check('…a pack size with a 10-digit id included', r.status === 200 && r.json.cart[`${honeyProduct.id}:2147483000`] === 1, `${r.status} ${JSON.stringify(r.json)}`);
  await call('hills', 'PUT', '/api/account/saved', { cart: { [honeyProduct.id]: 2, '12:4': 1 } });
  check("…kept for that shop's account only", (await call('agro', 'GET', '/api/account/saved')).json.cart === null);
  await checkReminders(honeyProduct);
  await checkFreeDelivery(honeyProduct, HILLS);
  await checkOfflineOrders(honeyProduct, HILLS);
  await checkStoreChange(honeyProduct, sized, HILLS, HOUSE);
  await checkPeriods(HILLS);
  await call('hills', 'PUT', '/api/account/saved', { cart: {}, wishlist: [] });
  const firstOrder = ((await call('admin', 'GET', '/api/admin/orders?filter=all', undefined, HILLS)).json || []).find((o) => o.token === token);
  const told = await messagesWhere({ order_id: firstOrder.id });
  const toldOf = (event, channel) => told.filter((m) => m.event === event && m.channel === channel);
  check('paying confirms the order to the customer by email and WhatsApp', toldOf('order_confirmed', 'email').length === 1 && toldOf('order_confirmed', 'email')[0].to === email
    && toldOf('order_confirmed', 'email')[0].subject.includes(firstOrder.order_no) && toldOf('order_confirmed', 'whatsapp').length === 1
    && toldOf('order_confirmed', 'whatsapp')[0].to === '919876543210' && toldOf('order_confirmed', 'whatsapp')[0].template === 'order_confirmed', JSON.stringify(told.map((m) => [m.event, m.channel, m.to])));
  check('the store hears of the new order by email', toldOf('store_new_order', 'email').length === 1 && /@/.test(toldOf('store_new_order', 'email')[0].to));
  check('order emails come from the orders mailbox', told.filter((m) => m.channel === 'email').every((m) => m.from === 'orders@example.test' && m.sender === 'orders'),
    JSON.stringify(told.filter((m) => m.channel === 'email').map((m) => [m.event, m.from])));
  check('shipping and cancelling tell the customer, once each', toldOf('order_shipped', 'email').length === 1 && toldOf('order_shipped', 'whatsapp').length === 1
    && toldOf('order_cancelled', 'email').length === 1 && toldOf('order_cancelled', 'whatsapp').length === 1, JSON.stringify(told.map((m) => [m.event, m.channel])));

  r = await call('admin', 'GET', '/api/admin/notifications', undefined, HILLS);
  check('the admin sees which mailbox sends which emails', r.json.email.senders.orders.from === 'orders@example.test' && r.json.email.senders.offers.from === 'hello@example.test' && r.json.email.senders.offers.own === true
    && r.json.events.find((e) => e.key === 'customer_welcome').mailbox === 'offers' && r.json.events.find((e) => e.key === 'order_shipped').mailbox === 'orders', JSON.stringify(r.json.email.senders));
  check('the admin sees what the store sends and the templates', r.status === 200 && r.json.events.length === 15 && r.json.email.mode === 'log' && r.json.whatsapp.mode === 'log'
    && r.json.templates.some((t) => t.name === 'offer_message'), JSON.stringify({ events: (r.json.events || []).length, email: r.json.email }));

  // Settings › Notifications › Recent messages: a page at a time, searched and filtered by the server
  r = await call('admin', 'GET', '/api/admin/notifications/log?page=0&limit=5', undefined, HILLS);
  const logPage = r.json;
  const newestFirst = (rows) => rows.every((m, i) => !i || rows[i - 1].id > m.id);
  check('recent messages come a page at a time, newest first', r.status === 200 && logPage.rows.length === 5 && logPage.total > 5 && logPage.page === 0 && logPage.limit === 5
    && newestFirst(logPage.rows) && logPage.rows.every((m) => m._id === undefined), JSON.stringify({ total: logPage.total, ids: (logPage.rows || []).map((m) => m.id) }));
  r = await call('admin', 'GET', '/api/admin/notifications/log?page=1&limit=5', undefined, HILLS);
  check('…the next page goes on from there', r.status === 200 && r.json.page === 1 && r.json.rows.length > 0 && r.json.rows[0].id < logPage.rows[4].id && newestFirst(r.json.rows),
    JSON.stringify((r.json.rows || []).map((m) => m.id)));
  const anEmail = (await call('admin', 'GET', '/api/admin/notifications/log?page=0&limit=100&channel=email', undefined, HILLS)).json.rows[0].to;
  r = await call('admin', 'GET', `/api/admin/notifications/log?page=0&limit=100&channel=email&q=${encodeURIComponent(anEmail)}`, undefined, HILLS);
  check('…can be searched by address and narrowed to one channel', r.status === 200 && r.json.total > 0 && r.json.total < r.json.all
    && r.json.rows.every((m) => m.to === anEmail && m.channel === 'email'), JSON.stringify({ to: anEmail, total: r.json.total, all: r.json.all }));
  r = await call('admin', 'GET', '/api/admin/notifications/log?page=0&limit=100&status=logged', undefined, HILLS);
  const loggedOnly = r.json;
  r = await call('admin', 'GET', '/api/admin/notifications/log?page=0&limit=100&status=sent', undefined, HILLS);
  check('…and narrowed to how they went (here everything is only logged)', loggedOnly.total > 0 && loggedOnly.total === loggedOnly.all && loggedOnly.rows.every((m) => m.status === 'logged') && r.json.total === 0,
    JSON.stringify({ logged: loggedOnly.total, all: loggedOnly.all, sent: r.json.total }));
  r = await call('admin', 'PUT', '/api/admin/notifications', { on: {}, alert: 'not an email' }, HILLS);
  check('an order alert address must be an email address', r.status === 422 && !!r.json.errors.alert, JSON.stringify(r.json));
  r = await call('admin', 'PUT', '/api/admin/notifications', { on: { order_delivered: { email: false } }, alert: 'Orders@Example.test' }, HILLS);
  const deliveredSwitch = r.json.events && r.json.events.find((e) => e.key === 'order_delivered');
  check('the admin turns a message off, and sends new order alerts to another address', r.status === 200 && deliveredSwitch.on.email === false && deliveredSwitch.on.whatsapp === true
    && r.json.alert === 'orders@example.test' && r.json.store === 'hills', JSON.stringify(r.json.alert));
  r = await call('admin', 'GET', '/api/admin/notifications', undefined, AGRO);
  check('…in Kurinji Roots only: Agro keeps its own messages on and its alerts where they were', r.status === 200 && r.json.store === 'agro' && r.json.alert === ''
    && r.json.events.find((e) => e.key === 'order_delivered').on.email === true, JSON.stringify([r.json.alert, (r.json.events || []).find((e) => e.key === 'order_delivered')]));

  // A second shopper, in their own browser, who asks for offers
  const FAN = local(HOSTS.hills);
  r = await call(FAN, 'POST', '/api/account/register', { name: 'Offer Fan', email: 'fan@example.test', password: 'fan-password', phone: '12345' });
  check('a mobile number given when registering must be a real one', r.status === 422 && !!(r.json.errors || {}).phone, JSON.stringify(r.json));
  r = await call(FAN, 'POST', '/api/account/register', { name: 'Offer Fan', email: 'fan@example.test', password: 'fan-password', phone: '98400 12345', offers: true });
  const fan = r.json.customer || {};
  check('a shopper registers asking for offers', r.status === 201 && fan.offers === true && fan.phone === '98400 12345', JSON.stringify(r.json));
  const fanWelcome = await waitForMessages({ event: 'customer_welcome', customer_id: fan.id }, 2);
  check('…and is welcomed by email and on WhatsApp', fanWelcome.some((m) => m.channel === 'email' && m.to === 'fan@example.test')
    && fanWelcome.some((m) => m.channel === 'whatsapp' && m.to === '919840012345' && m.template === 'welcome_customer'), JSON.stringify(fanWelcome.map((m) => [m.channel, m.to])));
  const fanJoined = await messagesWhere({ event: 'store_new_customer', customer_id: fan.id });
  check('…and the shop hears of its new customer at the alert address the admin chose, from the orders mailbox', fanJoined.length === 1 && fanJoined[0].to === 'orders@example.test'
    && fanJoined[0].sender === 'orders' && fanJoined[0].store === 'hills' && fanJoined[0].subject === 'New customer: Offer Fan', JSON.stringify(fanJoined));
  await call(FAN, 'POST', '/api/account/addresses', { label: 'Home', name: 'Offer Fan', phone: '9840012345', address: '3 Lake View', address2: 'Charring Cross', city: 'Ooty', state: 'Tamil Nadu', pincode: '643001', billing_same: true, is_default_delivery: true });
  const fanAddress = ((await call(FAN, 'GET', '/api/account/addresses')).json || [])[0];
  r = await call(FAN, 'POST', '/api/checkout', { address_id: fanAddress && fanAddress.id, items: [{ id: sized.id, variant: small.id, qty: 1 }, { id: pepper.id, qty: 1 }], whatsapp_updates: false }, { Origin: URLS.hills });
  check('they check out without WhatsApp updates', r.status === 200 && !!r.json.token, `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  const fanOrder = (await call(FAN, 'POST', `/api/pay/mock/${r.json.token}`)).json || {};
  // (a missing id would match every message that is not about an order)
  fanOrder.id = fanOrder.id || -1;
  const fanTold = await waitForMessages({ order_id: fanOrder.id }, 3);
  check('their order is confirmed by email only, as they asked', fanTold.some((m) => m.event === 'order_confirmed' && m.channel === 'email' && m.to === 'fan@example.test')
    && !fanTold.some((m) => m.channel === 'whatsapp'), JSON.stringify(fanTold.map((m) => [m.event, m.channel, m.to])));
  check('the new order alert goes to the address the admin chose', fanTold.some((m) => m.event === 'store_new_order' && m.to === 'orders@example.test'));
  check('the seller hears of the order with their product', fanTold.some((m) => m.event === 'seller_new_order' && m.to === SELLER.email && m.seller_id === seller.id));
  r = await call('admin', 'PUT', '/api/admin/notifications', { on: { order_delivered: { email: false }, store_new_customer: { email: false } }, alert: 'orders@example.test' }, HILLS);
  check('the admin turns the new customer alert off', r.status === 200 && r.json.events.find((e) => e.key === 'store_new_customer').on.email === false
    && r.json.events.find((e) => e.key === 'store_new_order').on.email === true, JSON.stringify((r.json.events || []).find((e) => e.key === 'store_new_customer')));
  // (in a browser of their own: the shopper signed in here stays so)
  const fanJar = jars[FAN];
  delete jars[FAN];
  r = await call(FAN, 'POST', '/api/account/register', { name: 'Quiet Shopper', email: 'quiet@example.test', password: 'quiet-password' });
  jars[FAN] = fanJar;
  const quiet = r.json.customer || {};
  // (the shop would be told before the welcome is sent)
  const quietWelcome = await waitForMessages({ event: 'customer_welcome', customer_id: quiet.id || -1 });
  check('…so a shopper who registers then is welcomed, and the shop is not told', r.status === 201 && quietWelcome.length === 1
    && (await messagesWhere({ event: 'store_new_customer', customer_id: quiet.id })).length === 0, JSON.stringify(r.json));
  await call('admin', 'PUT', '/api/admin/notifications', { on: { order_delivered: { email: false } }, alert: 'orders@example.test' }, HILLS);
  for (const status of ['ready', 'shipped', 'delivered']) await call('admin', 'PUT', `/api/admin/orders/${fanOrder.id}/status`, { status }, HILLS);
  await new Promise((resolve) => { setTimeout(resolve, 500); });
  check('a message the admin turned off is not sent', (await messagesWhere({ order_id: fanOrder.id, event: 'order_delivered' })).length === 0);
  await call('admin', 'PUT', '/api/admin/notifications', { on: { order_delivered: { email: true } }, alert: '' }, HILLS);

  r = await call('admin', 'POST', '/api/admin/notifications/test-email', {}, HILLS);
  check('a test email goes to the admin', r.status === 200 && r.json.ok === true && /logged only/.test(r.json.message)
    && (await messagesWhere({ event: 'test', channel: 'email' })).some((m) => m.to === ADMIN.email), JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/notifications/test-email', { sender: 'offers' }, HILLS);
  check('…or from the registration and offers mailbox', r.status === 200 && /from hello@example\.test/.test(r.json.message)
    && (await messagesWhere({ event: 'test', channel: 'email', sender: 'offers' })).some((m) => m.from === 'hello@example.test'), JSON.stringify(r.json));
  check('a WhatsApp test needs a mobile number',(await call('admin', 'POST', '/api/admin/notifications/test-whatsapp', { phone: '123' }, HILLS)).status === 422);
  r = await call('admin', 'POST', '/api/admin/notifications/test-whatsapp', { phone: '9840012345' }, HILLS);
  check("…and uses Meta's own hello_world template", r.status === 200 && (await messagesWhere({ event: 'test', channel: 'whatsapp' })).some((m) => m.template === 'hello_world'), JSON.stringify(r.json));

  // Offers: written by the admin, sent to the shop's customers who asked for them
  r = await call('admin', 'GET', '/api/admin/offers', undefined, HILLS);
  check('Offers counts the customers who asked for them', r.status === 200 && r.json.audience.customers === 1 && r.json.audience.email === 1 && r.json.audience.whatsapp === 1 && r.json.offers.length === 0,
    JSON.stringify(r.json.audience));
  check('…in that shop only', (await call('admin', 'GET', '/api/admin/offers', undefined, AGRO)).json.audience.customers === 0);
  const offer = { title: 'Monsoon sale', message: '  Twenty percent off all spices this week.\r\n\r\n\r\n\r\n•  Fresh   pepper \n• Green cardamom\n', code: 'hills10', link: '', email: true, whatsapp: true };
  const OFFER_LINES = 'Twenty percent off all spices this week.\n\n• Fresh pepper\n• Green cardamom';
  r = await call('admin', 'POST', '/api/admin/offers', { ...offer, code: 'NOSUCH' }, HILLS);
  check("an offer's code must be one of the shop's discount codes", r.status === 422 && !!r.json.errors.code, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/offers', { ...offer, email: false, whatsapp: false }, HILLS);
  check('…and it goes by email, WhatsApp or both', r.status === 422 && !!r.json.errors.channels, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/offers/test', { ...offer, test_phone: '9840012345' }, HILLS);
  check('the admin sends themselves a test of the offer, both ways', r.status === 200 && r.json.results.length === 2 && r.json.results.every((x) => x.ok)
    && r.json.results[0].to === ADMIN.email, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/offers', offer, HILLS);
  let sentOffer = r.json;
  check('the offer goes out', r.status === 201 && sentOffer.status === 'sending' && sentOffer.code === 'HILLS10', `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  for (let i = 0; i < 50 && sentOffer.status === 'sending'; i++) {
    await new Promise((resolve) => { setTimeout(resolve, 100); });
    sentOffer = (await call('admin', 'GET', `/api/admin/offers/${sentOffer.id}`, undefined, HILLS)).json;
  }
  check('…to the customer who asked, by email and WhatsApp', sentOffer.status === 'sent' && sentOffer.audience === 1 && sentOffer.email.sent === 1 && sentOffer.whatsapp.sent === 1, JSON.stringify(sentOffer));
  const offerMails = await messagesWhere({ campaign_id: sentOffer.id });
  check('…the email under the offer\'s title, from the offers mailbox; the WhatsApp message on the offer template', offerMails.some((m) => m.channel === 'email' && m.to === 'fan@example.test' && m.subject === 'Monsoon sale' && m.from === 'hello@example.test')
    && offerMails.some((m) => m.channel === 'whatsapp' && m.template === 'offer_message'), JSON.stringify(offerMails.map((m) => [m.channel, m.to])));
  check('the other shop cannot open it', (await call('admin', 'GET', `/api/admin/offers/${sentOffer.id}`, undefined, AGRO)).status === 404);
  check('the offer keeps the lines of its message, tidied (no more than one empty line, no extra spaces)', sentOffer.message === OFFER_LINES, JSON.stringify(sentOffer.message));
  {
    const notify = require('../src/services/notifyService');
    const shop = { store: 'hills', name: 'Kurinji Roots', contact: {}, colours: require('../src/services/emailLayout').COLOURS.hills, url: 'https://kurinjiroots.com' };
    const person = { id: 1, store: 'hills', name: 'Ravi Kumar', email: 'ravi@example.test', phone: '9840012345' };
    const mailed = notify.offerEmail(sentOffer, person, shop);
    check('…in the email: a paragraph after the empty line, and the lines inside it kept', mailed.html.includes('Twenty percent off all spices this week.</p>') && mailed.html.includes('• Fresh pepper<br>• Green cardamom</p>')
      && mailed.text.includes('• Fresh pepper\n• Green cardamom'), mailed.html.slice(0, 200));
    const chatted = notify.offerChat(sentOffer, person, shop);
    check('…and on WhatsApp all on one line, which a template needs', chatted.params[3] === 'Twenty percent off all spices this week. • Fresh pepper • Green cardamom Use code HILLS10 at checkout.', chatted.params[3]);
  }
  check('the offer says who it went to: the customer by name, by email and by WhatsApp, each with how it went', sentOffer.recipients.length === 2 && sentOffer.kept_days === 120
    && sentOffer.recipients.every((x) => x.customer_id === fan.id && x.name === fan.name && x.status === 'logged' && x.at)
    && sentOffer.recipients.some((x) => x.channel === 'email' && x.to === 'fan@example.test') && sentOffer.recipients.some((x) => x.channel === 'whatsapp' && x.to.endsWith('9840012345')), JSON.stringify(sentOffer.recipients));

  // Every offer email has an unsubscribe link, signed for that customer
  const unsubscribeToken = require('crypto').createHmac('sha256', 'test-only-secret').update(`unsubscribe:${fan.id}`).digest('hex').slice(0, 32);
  r = await call(FAN, 'POST', '/api/unsubscribe', { c: fan.id, t: 'not-the-token' });
  check('an unsubscribe link the store did not sign does nothing', r.status === 400 && (await call(FAN, 'GET', '/api/account')).json.customer.offers === true, r.status);
  r = await call(local(HOSTS.agro), 'POST', '/api/unsubscribe', { c: fan.id, t: unsubscribeToken });
  check('the unsubscribe link turns offers off, without signing in', r.status === 200 && (await call(FAN, 'GET', '/api/account')).json.customer.offers === false, r.status);
  check('…so the next offer has nobody to go to', (await call('admin', 'GET', '/api/admin/offers', undefined, HILLS)).json.audience.customers === 0);
  r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345', offers: true });
  check('the customer switches offers back on in their account', r.status === 200 && r.json.customer.offers === true, JSON.stringify(r.json));
  r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345' });
  check('…and saving the profile without it leaves it as it was', r.json.customer.offers === true);
  // An email program's own unsubscribe button: a plain POST to the link, without the header the API asks for
  r = await call('hills', 'POST', `/api/unsubscribe/one-click?c=${fan.id}&t=${unsubscribeToken}`, undefined, { 'X-Requested-With': '' });
  check("the email program's one-click unsubscribe works too", r.status === 200 && (await call(FAN, 'GET', '/api/account')).json.customer.offers === false, `${r.status} ${JSON.stringify(r.json)}`);
  check('…but only with a signed link', (await call('hills', 'POST', `/api/unsubscribe/one-click?c=${fan.id}&t=nope`, undefined, { 'X-Requested-With': '' })).status === 400);

  // ---- An offer to all customers (asked 31 Dec 2026: "Need to sent email for all customers also
  // including non subcribers for offers"): by email to every customer of the shop but those who said
  // no, those who never asked too; on WhatsApp still only those who asked, as WhatsApp's rules want ----
  {
    const notify = require('../src/services/notifyService');
    const { EMAIL } = require('../src/services/mailService');
    check('a customer who unsubscribed has said no to offers, as their account shows', (await call(FAN, 'GET', '/api/account')).json.customer.offers_stopped === true);
    // Two customers of Kurinji Roots who never said either way, one without an email (the shop made it)
    const quiet = [];
    let everyone = [];
    await inDb(async () => {
      const { col, nextId, now } = require('../src/config/db');
      for (const [name, email] of [['Quiet Buyer', 'never-asked@example.test'], ['Phone Buyer', '']]) {
        const id = await nextId('customers');
        await col('customers').insertOne({ id, store: 'hills', name, email, phone: '9840055555', password_hash: null, created_at: now(), marketing_opt_in: false, marketing_opt_in_at: null });
        quiet.push(id);
      }
      // Who it should reach by email: the shop's customers with an email, but those who said no
      const all = await col('customers').find({ store: 'hills' }).toArray();
      everyone = all.filter((c) => EMAIL.test(c.email || '') && (c.marketing_opt_in || !c.marketing_opt_in_at)).map((c) => c.id).sort((a, b) => a - b);
    });
    check('(the shop has customers who never asked for offers, and the one who said no is not among those it reaches)', everyone.includes(quiet[0]) && !everyone.includes(quiet[1]) && !everyone.includes(fan.id), JSON.stringify(everyone));
    r = await call('admin', 'GET', '/api/admin/offers', undefined, HILLS);
    const counts = r.json.audience;
    check('Offers counts who an offer to all customers reaches by email, and who said no', r.status === 200 && counts.customers === 0 && counts.all_email === everyone.length && counts.said_no >= 1, JSON.stringify(counts));
    r = await call('admin', 'POST', '/api/admin/offers', offer, HILLS);
    check('an offer to those who asked still finds nobody (the one who asked said no)', r.status === 422, `${r.status} ${JSON.stringify(r.json)}`);
    r = await call('admin', 'POST', '/api/admin/offers', { ...offer, to: 'all' }, HILLS);
    let allOffer = r.json;
    check('an offer to all customers goes out', r.status === 201 && allOffer.to === 'all', `${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
    for (let i = 0; i < 50 && allOffer.status === 'sending'; i++) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      allOffer = (await call('admin', 'GET', `/api/admin/offers/${allOffer.id}`, undefined, HILLS)).json;
    }
    let sentTo = await messagesWhere({ campaign_id: allOffer.id });
    const mailed = sentTo.filter((m) => m.channel === 'email').map((m) => m.customer_id).sort((a, b) => a - b);
    check('…by email to every customer of the shop with an email, those who never asked too, but not the one who said no', allOffer.status === 'sent' && allOffer.audience === everyone.length
      && allOffer.email.sent === everyone.length && mailed.join() === everyone.join() && sentTo.some((m) => m.to === 'never-asked@example.test') && !sentTo.some((m) => m.customer_id === fan.id), JSON.stringify({ allOffer, mailed }));
    check('…and on WhatsApp to nobody, as none of them asked for offers', allOffer.whatsapp.sent === 0 && !sentTo.some((m) => m.channel === 'whatsapp'), JSON.stringify(allOffer.whatsapp));
    check('the offers sent say which went to all customers', (await call('admin', 'GET', '/api/admin/offers', undefined, HILLS)).json.offers.map((o) => o.to).slice(0, 2).join() === 'all,asked');
    const shop = { store: 'hills', name: 'Kurinji Roots', contact: {}, colours: require('../src/services/emailLayout').COLOURS.hills, url: 'https://kurinjiroots.com' };
    const never = notify.offerEmail(allOffer, { id: quiet[0], store: 'hills', name: 'Quiet Buyer', email: 'never-asked@example.test', asked: false }, shop);
    const asked = notify.offerEmail(allOffer, { id: fan.id, store: 'hills', name: 'Offer Fan', email: 'fan@example.test', asked: true }, shop);
    check("one who never asked reads that it comes because they have an account, with an unsubscribe link like everyone's", never.text.includes("You get this email because you have an account at Kurinji Roots. Don't want offers?")
      && asked.text.includes('because you asked Kurinji Roots for offers') && /one-click\?c=\d+&t=[0-9a-f]{32}/.test(never.headers['List-Unsubscribe']) && never.html.includes('Unsubscribe</a>'), never.text.slice(-300));

    // One who never asked unsubscribes: no offer reaches them again, not even one to all customers
    const quietToken = require('crypto').createHmac('sha256', 'test-only-secret').update(`unsubscribe:${quiet[0]}`).digest('hex').slice(0, 32);
    r = await call('hills', 'POST', '/api/unsubscribe', { c: quiet[0], t: quietToken });
    let after = (await call('admin', 'GET', '/api/admin/offers', undefined, HILLS)).json.audience;
    check('one who never asked can unsubscribe too, and is left out of offers to all customers from then on', r.status === 200 && after.all_email === counts.all_email - 1 && after.said_no === counts.said_no + 1, JSON.stringify(after));

    // In their account: one who never said either way is told offers may come, and can say no there
    await inDb(async () => { await require('../src/config/db').col('customers').updateOne({ id: fan.id }, { $set: { marketing_opt_in: false, marketing_opt_in_at: null } }); });
    r = await call(FAN, 'GET', '/api/account');
    check('a customer who never said either way has not said no', r.json.customer.offers === false && r.json.customer.offers_stopped === false, JSON.stringify(r.json.customer));
    r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345' });
    check('…nor says it by saving their profile', r.status === 200 && r.json.customer.offers_stopped === false);
    r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345', offers: false });
    check('…and says no in their account ("No offer emails, thanks")', r.status === 200 && r.json.customer.offers === false && r.json.customer.offers_stopped === true, JSON.stringify(r.json.customer));
    r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345', offers: true });
    check('…which switching offers on undoes', r.status === 200 && r.json.customer.offers === true && r.json.customer.offers_stopped === false);

    // To all customers, by email and WhatsApp: WhatsApp goes to the one who asked, and to them alone
    r = await call('admin', 'POST', '/api/admin/offers', { ...offer, to: 'all' }, HILLS);
    let both = r.json;
    for (let i = 0; i < 50 && both.status === 'sending'; i++) {
      await new Promise((resolve) => { setTimeout(resolve, 100); });
      both = (await call('admin', 'GET', `/api/admin/offers/${both.id}`, undefined, HILLS)).json;
    }
    sentTo = await messagesWhere({ campaign_id: both.id });
    const chats = sentTo.filter((m) => m.channel === 'whatsapp');
    check('an offer to all customers goes on WhatsApp to the one who asked, and to them alone', r.status === 201 && both.status === 'sent' && both.whatsapp.sent === 1 && chats.length === 1 && chats[0].customer_id === fan.id
      && both.email.sent === after.all_email + 1 && !sentTo.some((m) => m.customer_id === quiet[0]), JSON.stringify({ email: both.email, whatsapp: both.whatsapp, to: sentTo.map((m) => [m.channel, m.customer_id]) }));
    r = await call(FAN, 'PUT', '/api/account', { name: 'Offer Fan', phone: '98400 12345', offers: false });
    check('(the fan says no again, as before)', r.json.customer.offers === false && r.json.customer.offers_stopped === true);
    await inDb(async () => { await require('../src/config/db').col('customers').deleteMany({ id: { $in: quiet } }); });
  }
  check("mail apps may show the shop's logo at the top of its emails (and the icon older emails show)", (await call('hills', 'GET', '/email-logo.png')).headers['cross-origin-resource-policy'] === 'cross-origin'
    && (await call('agro', 'GET', '/email-logo.png')).headers['cross-origin-resource-policy'] === 'cross-origin'
    && (await call('hills', 'GET', '/apple-touch-icon.png')).headers['cross-origin-resource-policy'] === 'cross-origin'
    && (await call('hills', 'GET', '/api/store')).headers['cross-origin-resource-policy'] === 'same-origin');
  const pictured = ((await call('agro', 'GET', '/api/products')).json || []).find((p) => p.image);
  r = pictured ? await call('agro', 'GET', `/uploads/${pictured.image}`) : { status: 0, headers: {} };
  check('…and the product photos in the list of what was ordered', r.status === 200 && r.headers['cross-origin-resource-policy'] === 'cross-origin', `${pictured && pictured.image} ${r.status} ${r.headers['cross-origin-resource-policy']}`);

  // ---- Smaller photos: WebP copies as wide as the page draws them (services/photoSizes.js) ----
  {
    const { UPLOAD_DIR } = require('../src/config/db');
    const PHOTO = require('../src/config/photo-sizes.json');
    const sharp = require('sharp');
    const photo = pictured.image;
    const original = await call('agro', 'GET', `/uploads/${photo}`);
    r = await call('agro', 'GET', `/uploads/w/320/${photo}`);
    const copy = path.join(UPLOAD_DIR, '.sized', '320', `${photo}.webp`);
    check('a photo is sent 320 pixels wide as a WebP copy, a fraction of its size, kept by browsers for a year (a new photo gets a new name)',
      r.status === 200 && r.headers['content-type'] === 'image/webp' && Number(r.headers['content-length']) * 4 < Number(original.headers['content-length'])
        && /max-age=31536000/.test(r.headers['cache-control']) && /immutable/.test(r.headers['cache-control']) && r.headers['cross-origin-resource-policy'] === 'cross-origin',
      `${r.status} ${r.headers['content-type']} ${r.headers['content-length']} of ${original.headers['content-length']} bytes, ${r.headers['cache-control']}`);
    const made = fs.existsSync(copy) ? await sharp(copy).metadata() : {};
    check('…the copy is made once and kept, 320 pixels wide', made.format === 'webp' && made.width === 320, JSON.stringify([made.format, made.width]));
    const madeAt = fs.statSync(copy).mtimeMs;
    r = await call('agro', 'GET', `/uploads/w/320/${photo}`);
    check('…and sent again as kept', r.status === 200 && fs.statSync(copy).mtimeMs === madeAt);
    r = await call('agro', 'GET', `/uploads/w/1920/${photo}`);
    const wide = await sharp(path.join(UPLOAD_DIR, '.sized', '1920', `${photo}.webp`)).metadata();
    const own = await sharp(path.join(UPLOAD_DIR, photo)).metadata();
    check('a copy is never wider than the photo', r.status === 200 && wide.width <= own.width, `${wide.width} of ${own.width}`);
    check('only the set widths are made, so the copies cannot fill the disk', (await call('agro', 'GET', `/uploads/w/333/${photo}`)).status === 404
      && !fs.existsSync(path.join(UPLOAD_DIR, '.sized', '333')));
    check('…only of photos in the uploads', (await call('agro', 'GET', '/uploads/w/320/no-such-photo.jpg')).status === 404
      && (await call('agro', 'GET', `/uploads/w/320/${encodeURIComponent('../package.json')}`)).status === 404
      && (await call('agro', 'GET', '/uploads/w/320/..%5Cpackage.json')).status === 404);
    check('the copies themselves are not open as uploads', (await call('agro', 'GET', `/uploads/.sized/320/${photo}.webp`)).status === 404);
    fs.writeFileSync(path.join(UPLOAD_DIR, 'e2e-not-a-photo.jpg'), 'not really a photo');
    r = await call('agro', 'GET', '/uploads/w/320/e2e-not-a-photo.jpg');
    check('a photo no copy can be made of is sent as it is, and not kept by browsers', r.status === 200 && r.text === 'not really a photo' && r.headers['cache-control'] === 'no-cache'
      && !fs.existsSync(path.join(UPLOAD_DIR, '.sized', '320', 'e2e-not-a-photo.jpg.webp')), `${r.status} ${r.headers['cache-control']}`);
    fs.rmSync(path.join(UPLOAD_DIR, 'e2e-not-a-photo.jpg'), { force: true });

    // The first picture is asked for with the page, before the app starts
    const preloadOf = (html) => (html.match(/<link [^>]*rel="preload" as="image"[^>]*>/) || [''])[0];
    const srcsetOf = (image) => PHOTO.widths.map((width) => `/uploads/w/${width}/${image} ${width}w`).join(', ');
    if (fs.existsSync(path.join(DIST, 'agro', 'index.html'))) {
      const [agroSlide] = (await call('agro', 'GET', '/api/store')).json.banners;
      let link = preloadOf((await call('agro', 'GET', '/')).text);
      check('the Agro home page as sent asks for its first banner photo at once, in the size its box needs', link.includes(`imagesrcset="${srcsetOf(agroSlide.image)}"`)
        && link.includes(`imagesizes="${PHOTO.sizes[PHOTO.home.agro]}"`) && link.includes('fetchpriority="high"'), link || 'no link');
      r = await call('agro', 'GET', `/product/${pictured.slug}`);
      link = preloadOf(r.text);
      check('…and a product page its first photo', link.includes(`imagesrcset="${srcsetOf(pictured.images[0])}"`) && link.includes(`imagesizes="${PHOTO.sizes.gallery}"`), link || 'no link');
      const words = r.text.slice(r.text.indexOf('data-seo-page'));
      check('…the page words show the smaller copies too', words.includes(`/uploads/w/640/${pictured.images[0]}`) && !/src="\/uploads\/(?!w\/)/.test(words), words.slice(0, 300));
      check('…pages without a photo of their own ask for none', !preloadOf((await call('agro', 'GET', '/cart')).text));
      r = await call('agro', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${pictured.slug}`)}`);
      check('…and moving between pages in the app, the link is not added again', !(r.json.tags || []).some(([, attrs]) => attrs.rel === 'preload'));
    }
    if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
      const [hillsSlide] = (await call('hills', 'GET', '/api/store')).json.banners;
      const link = preloadOf((await call('hills', 'GET', '/')).text);
      check('the Kurinji Roots home page asks for its banner photo, the width of the page', hillsSlide && hillsSlide.image
        ? link.includes(`imagesrcset="${srcsetOf(hillsSlide.image)}"`) && link.includes(`imagesizes="${PHOTO.sizes.hero}"`)
        : !link, link || 'no link');
    }
  }

  // ---- Switched-off products deleted for good, with their orders (test products and test orders) ----
  {
    r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Test Tea To Delete', category_id: honey.id, unit: '100 g', price: '100', stock: '10', tax_rate: '5' });
    const doomed = r.json;
    await call('admin', 'PUT', `/api/admin/products/${doomed.id}/approval`, { approval: 'approved' }, HILLS);
    await call('admin', 'PUT', `/api/admin/products/${doomed.id}/active`, { active: true }, HILLS);
    await call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/active`, { active: true }, HILLS);
    const honeyStock = async () => (await call('admin', 'GET', `/api/admin/products/${honeyProduct.id}`, undefined, HILLS)).json.stock;
    const honeyBefore = await honeyStock();
    await call('admin', 'POST', '/api/admin/coupons', { code: 'GOESWITHIT', type: 'amount', value: '5', store: 'hills' }, HILLS);
    // A test order of it and of a product that stays, paid with a code, asked about in a support request
    r = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: [{ id: doomed.id, qty: 2 }, { id: honeyProduct.id, qty: 1 }], coupon: 'GOESWITHIT' }, { Origin: URLS.hills });
    const testOrder = r.json;
    await call('hills', 'POST', `/api/pay/mock/${testOrder.token}`);
    const orderNo = (await call('hills', 'GET', `/api/orders/${testOrder.token}`)).json.order_no;
    const testOrderId = (await call('hills', 'GET', `/api/orders/${testOrder.token}`)).json.id;
    r = await call('hills', 'POST', '/api/account/support', { topic: 'Order', subject: 'About my test order', body: 'Is it coming?', order_id: testOrderId });
    const ticketId = r.json.id;
    const usedNow = async () => ((await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS)).json.find((c) => c.code === 'GOESWITHIT') || {}).used;
    const logged = async () => (await call('admin', 'GET', `/api/admin/notifications/log?page=0&q=${orderNo}`, undefined, HILLS)).json.total;
    for (let i = 0; i < 30 && !(await logged()); i++) await new Promise((done) => setTimeout(done, 100));
    check('a test order is placed and paid (taking stock, counting its code, with emails about it)', !!orderNo && await honeyStock() === honeyBefore - 1 && await usedNow() === 1 && await logged() > 0, `${orderNo} ${honeyBefore} ${await usedNow()}`);

    r = await call('admin', 'GET', '/api/admin/products?page=0', undefined, HILLS);
    const offBefore = r.json.switched_off;
    check('an on-sale product cannot be deleted (it is switched off first)', (await call('admin', 'POST', '/api/admin/products/delete', { ids: [doomed.id], confirm: 'DELETE' }, HILLS)).json.products === 0);
    await call('admin', 'PUT', `/api/admin/products/${doomed.id}/active`, { active: false }, HILLS);
    check('the products list counts the switched-off products', (await call('admin', 'GET', '/api/admin/products?page=0', undefined, HILLS)).json.switched_off === offBefore + 1);
    r = await call('admin', 'GET', `/api/admin/products/removal?ids=${doomed.id}`, undefined, HILLS);
    const listed = r.json.products.find((p) => p.id === doomed.id);
    const going = r.json.orders.find((o) => o.order_no === orderNo);
    check('before deleting, the admin sees the switched-off products and every order that has the ones chosen',
      r.status === 200 && !!listed && listed.orders === 1 && JSON.stringify(r.json.chosen) === JSON.stringify([doomed.id]) && r.json.orders.length === 1 && !!going
      && going.payment_status === 'paid' && going.lines.find((l) => l.name === 'Test Tea To Delete').going === true && going.lines.find((l) => l.name === 'Wild Hill Honey').going === false,
      JSON.stringify(r.json).slice(0, 300));
    check('…only the switched-off ones', !r.json.products.some((p) => p.id === honeyProduct.id));
    check('…in the shop being managed', !(await call('admin', 'GET', '/api/admin/products/removal', undefined, AGRO)).json.products.some((p) => p.id === doomed.id));
    check('nothing is deleted without DELETE typed', (await call('admin', 'POST', '/api/admin/products/delete', { ids: [doomed.id], confirm: 'yes' }, HILLS)).status === 422
      && (await call('admin', 'GET', `/api/admin/products/${doomed.id}`, undefined, HILLS)).status === 200);
    check('…nor from the other shop', (await call('admin', 'POST', '/api/admin/products/delete', { ids: [doomed.id], confirm: 'DELETE' }, AGRO)).json.products === 0);
    r = await call('admin', 'POST', '/api/admin/products/delete', { ids: [doomed.id], confirm: 'DELETE' }, HILLS);
    check('the switched-off product is deleted for good, with its order', r.status === 200 && r.json.products === 1 && r.json.orders === 1
      && (await call('admin', 'GET', `/api/admin/products/${doomed.id}`, undefined, HILLS)).status === 404 && (await call('hills', 'GET', `/api/orders/${testOrder.token}`)).status === 404, JSON.stringify(r.json));
    check('…the stock the order took of the product that stays is back', await honeyStock() === honeyBefore, `${await honeyStock()} vs ${honeyBefore}`);
    check('…its stock movements are gone', !(await call('admin', 'GET', `/api/admin/stock/moves?page=0&q=${orderNo}`, undefined, HILLS)).json.rows.length);
    check('…its code counts as unused again', await usedNow() === 0);
    check('…the log of the emails about it is gone', await logged() === 0);
    r = await call('hills', 'GET', `/api/account/support/${ticketId}`);
    check('…and the support request about it stays, no longer linked to it', r.status === 200 && !r.json.order_id, JSON.stringify(r.json).slice(0, 160));
    check('…and the products list no longer counts it', (await call('admin', 'GET', '/api/admin/products?page=0', undefined, HILLS)).json.switched_off === offBefore);
    const goesWithIt = (await call('admin', 'GET', '/api/admin/coupons', undefined, HILLS)).json.find((c) => c.code === 'GOESWITHIT');
    await call('admin', 'DELETE', `/api/admin/coupons/${goesWithIt.id}`, undefined, HILLS);
  }

  // ---- Bulk enquiries from a product's page ----
  {
    const enquiriesOf = async (headers = HILLS, query = '') => (await call('admin', 'GET', `/api/admin/enquiries?page=0&limit=50${query}`, undefined, headers)).json;
    const before = (await enquiriesOf()).all;
    const newCount = async () => (await call('admin', 'GET', '/api/admin/dashboard', undefined, HILLS)).json.enquiriesNew;
    const newBefore = await newCount();
    r = await call('hills', 'POST', '/api/enquiries', { product: honeyProduct.slug });
    check('a bulk enquiry needs a name, a mobile number and a quantity', r.status === 422 && !!r.json.errors.name && !!r.json.errors.phone && !!r.json.errors.quantity, JSON.stringify(r.json));
    r = await call('hills', 'POST', '/api/enquiries', { product: honeyProduct.slug, name: 'Ravi', phone: '98765 43210', quantity: '20 kg', email: 'not-an-email' });
    check('…and a real email address when one is given', r.status === 422 && !!r.json.errors.email && !r.json.errors.name, JSON.stringify(r.json));
    r = await call('hills', 'POST', '/api/enquiries', { product: 'no-such-product', name: 'Ravi', phone: '9876543210', quantity: '20 kg' });
    check('…about a product on sale in the shop', r.status === 404);
    r = await call('hills', 'POST', '/api/enquiries', { product: honeyProduct.slug, name: 'Ravi Stores', business: 'Ravi Stores, Ooty', phone: '98765 43210', email: email, city: 'Ooty', quantity: '20 kg', message: 'For our shop, every month.' });
    check('a signed-in shopper sends a bulk enquiry', r.status === 201 && r.json.ok === true && Number.isInteger(r.json.id), JSON.stringify(r.json));
    const signedInId = r.json.id;
    // Not signed in, and without an email
    const shopperJar = jars[HOSTS.hills];
    delete jars[HOSTS.hills];
    r = await call('hills', 'POST', '/api/enquiries', { product: honeyProduct.slug, name: 'Meera Caterers', phone: '9123456780', quantity: '200 jars' });
    const guestId = r.json.id;
    check('…and so does anyone not signed in', r.status === 201 && Number.isInteger(guestId) && guestId !== signedInId, JSON.stringify(r.json));
    r = await call('hills', 'POST', '/api/enquiries', { product: honeyProduct.slug, name: 'Robot', phone: '9000000000', quantity: '1', website: 'http://spam.example' });
    check('a robot filling in the hidden field is thanked, and nothing is kept', r.status === 201 && (await enquiriesOf()).all === before + 2, JSON.stringify(r.json));
    jars[HOSTS.hills] = shopperJar;

    let list = await enquiriesOf();
    const mine = list.rows.find((e) => e.id === signedInId);
    const guest = list.rows.find((e) => e.id === guestId);
    check('the admin sees the enquiries, with the product as it was asked about', list.all === before + 2 && !!mine && mine.product_name === honeyProduct.name && mine.product_slug === honeyProduct.slug
      && mine.quantity === '20 kg' && mine.business === 'Ravi Stores, Ooty' && mine.city === 'Ooty' && mine.status === 'new' && mine.note === '' && mine._id === undefined, JSON.stringify(mine));
    check('…which shopper sent one, when they were signed in', !!mine.customer_id && !!guest && guest.customer_id === null && guest.email === '');
    check('…only in the shop it was sent in', !(await enquiriesOf(AGRO)).rows.some((e) => e.id === signedInId));
    check('…found by phone number, product or quantity', (await enquiriesOf(HILLS, '&q=91234')).rows.map((e) => e.id).join() === String(guestId)
      && (await enquiriesOf(HILLS, `&q=${encodeURIComponent('200 jars')}`)).rows.length === 1 && (await enquiriesOf(HILLS, '&q=honey')).total >= 2);
    check('the dashboard counts the new enquiries', await newCount() === newBefore + 2);

    const toStore = await waitForMessages({ event: 'store_new_enquiry', subject: /20 kg/ });
    check('the shop hears of an enquiry by email, with replies going to the shopper', toStore.length === 1 && /@/.test(toStore[0].to) && toStore[0].subject.includes(honeyProduct.name), JSON.stringify(toStore));
    const toShopper = await waitForMessages({ event: 'enquiry_received', to: email });
    check('…and the shopper who gave an email gets a copy', toShopper.length === 1 && toShopper[0].from === 'orders@example.test', JSON.stringify(toShopper));
    await waitForMessages({ event: 'store_new_enquiry', subject: /200 jars/ });
    check('…and one who gave none gets nothing', (await messagesWhere({ event: 'enquiry_received' })).length === 1);

    r = await call('admin', 'PUT', `/api/admin/enquiries/${signedInId}`, { status: 'contacted', note: 'Quoted ₹520 a kg, calling back Monday' }, HILLS);
    check('the admin marks an enquiry contacted, with a note', r.status === 200 && r.json.status === 'contacted' && r.json.note === 'Quoted ₹520 a kg, calling back Monday', JSON.stringify(r.json));
    check('…and it no longer counts as new', await newCount() === newBefore + 1);
    list = await enquiriesOf(HILLS, '&status=new');
    check('the New tab lists only the new ones', list.rows.every((e) => e.status === 'new') && list.rows.some((e) => e.id === guestId) && !list.rows.some((e) => e.id === signedInId));
    check('an unknown status is refused', (await call('admin', 'PUT', `/api/admin/enquiries/${guestId}`, { status: 'sold' }, HILLS)).status === 422);
    check('…and another shop cannot change it', (await call('admin', 'PUT', `/api/admin/enquiries/${guestId}`, { status: 'closed' }, AGRO)).status === 404);
    check('an enquiry can be deleted', (await call('admin', 'DELETE', `/api/admin/enquiries/${guestId}`, undefined, HILLS)).status === 200
      && (await call('admin', 'DELETE', `/api/admin/enquiries/${guestId}`, undefined, HILLS)).status === 404 && (await enquiriesOf()).all === before + 1);
    check('shoppers cannot read the enquiries', (await call('hills', 'GET', '/api/admin/enquiries')).status === 404);
  }

  // ---- Link previews: a JPEG copy of each main photo, made in the panels' browser ----
  {
    const { UPLOAD_DIR } = require('../src/config/db');
    const products = () => require('../src/config/db').col('products');
    let honeyPhotos;
    await inDb(async () => {
      honeyPhotos = await products().findOne({ id: honeyProduct.id }, { projection: { _id: 0, image: 1, images: 1 } });
      await products().updateOne({ id: honeyProduct.id }, { $set: { image: 'e2e-honey.webp', images: ['e2e-honey.webp'] }, $unset: { share_image: '', share_of: '' } });
    });
    const jpeg = { field: 'image', name: 'honey.jpg', type: 'image/jpeg', data: Buffer.from('ffd8ffe000104a46494600010100000100010000ffd9', 'hex') };
    const ogImage = async () => ((await call('hills', 'GET', `/product/${honeyProduct.slug}`)).text.match(/property="og:image" content="([^"]+)"/) || [])[1] || '';
    // Files are deleted just after the answer: waits a moment for `done()`
    const soon = async (done) => { for (let i = 0; i < 40 && !done(); i++) await new Promise((r2) => setTimeout(r2, 50)); return done(); };
    const asked = async (site = HOUSE, url = '/api/seller/products/share-pictures', headers = {}) => (await call(site, 'GET', url, undefined, headers)).json;
    check('without a JPEG copy, a product page names its main photo for link previews', (await ogImage()).endsWith('/uploads/e2e-honey.webp'), await ogImage());
    check('the seller panel is told which of its main photos still need a copy', (await asked()).some((p) => p.id === honeyProduct.id && p.image === 'e2e-honey.webp'), JSON.stringify(await asked()).slice(0, 200));
    check('…and the admin panel, of every product', (await asked('admin', '/api/admin/products/share-pictures', HILLS)).some((p) => p.id === honeyProduct.id)
      && !(await asked('seller')).some((p) => p.id === honeyProduct.id));
    const filesBefore = fs.readdirSync(UPLOAD_DIR).length;
    r = await sendForm(HOUSE, 'POST', `/api/seller/products/${honeyProduct.id}/share-picture`, { of: 'e2e-honey.webp' }, { ...jpeg, name: 'honey.png', type: 'image/png', data: PIXEL });
    check('only a JPEG copy is kept', r.status === 422, JSON.stringify(r.json));
    r = await sendForm(HOUSE, 'POST', `/api/seller/products/${honeyProduct.id}/share-picture`, { of: 'an-older-photo.webp' }, jpeg);
    check('a copy of a photo that is no longer the main one is refused', r.status === 409, JSON.stringify(r.json));
    check('…as is one for another seller\'s product', (await sendForm('seller', 'POST', `/api/seller/products/${honeyProduct.id}/share-picture`, { of: 'e2e-honey.webp' }, jpeg)).status === 404);
    check('…and nothing refused is left in the uploads', await soon(() => fs.readdirSync(UPLOAD_DIR).length === filesBefore), `${fs.readdirSync(UPLOAD_DIR).length} vs ${filesBefore}`);
    r = await sendForm(HOUSE, 'POST', `/api/seller/products/${honeyProduct.id}/share-picture`, { of: 'e2e-honey.webp' }, jpeg);
    const first = r.json.share_image;
    check('the seller panel sends the copy it made', r.status === 200 && /\.jpg$/.test(first) && fs.existsSync(path.join(UPLOAD_DIR, first)), JSON.stringify(r.json));
    check('…link previews show it', (await ogImage()).endsWith(`/uploads/${first}`), await ogImage());
    check('…and it is no longer asked for', !(await asked()).some((p) => p.id === honeyProduct.id));
    // A smaller copy of it, as pages ask for (services/photoSizes.js)
    const firstSmaller = path.join(UPLOAD_DIR, '.sized', '320', `${first}.webp`);
    fs.mkdirSync(path.dirname(firstSmaller), { recursive: true });
    fs.writeFileSync(firstSmaller, 'a smaller copy');
    r = await sendForm('admin', 'POST', `/api/admin/products/${honeyProduct.id}/share-picture`, { of: 'e2e-honey.webp' }, jpeg, HILLS);
    check('a new copy (from the admin panel) replaces the old one, whose file is deleted', r.status === 200 && r.json.share_image !== first && await soon(() => !fs.existsSync(path.join(UPLOAD_DIR, first)))
      && (await ogImage()).endsWith(`/uploads/${r.json.share_image}`), JSON.stringify(r.json));
    check('…with its smaller copies', await soon(() => !fs.existsSync(firstSmaller)));
    const second = r.json.share_image;
    await inDb(async () => { await products().updateOne({ id: honeyProduct.id }, { $set: { image: 'e2e-honey-2.webp', images: ['e2e-honey-2.webp'] } }); });
    check('once the main photo changes, previews show it until its own copy is made', (await ogImage()).endsWith('/uploads/e2e-honey-2.webp')
      && (await asked()).some((p) => p.id === honeyProduct.id && p.image === 'e2e-honey-2.webp'), await ogImage());
    check('the products API still answers with the photos as before', (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).json.image === 'e2e-honey-2.webp');
    await inDb(async () => { await products().updateOne({ id: honeyProduct.id }, { $set: honeyPhotos, $unset: { share_image: '', share_of: '' } }); });
    fs.rmSync(path.join(UPLOAD_DIR, second), { force: true });
  }

  // ---- Contact details ----
  r = await call('agro', 'GET', '/api/store');
  check("without contact details anywhere, the business's own are shown", r.json.settings.contact_phone === '8682995445'
    && r.json.settings.contact_email === 'info@kurinjiroots.com' && r.json.settings.sales_email === 'sales@kurinjiroots.com', JSON.stringify([r.json.settings.contact_phone, r.json.settings.contact_email, r.json.settings.sales_email]));

  // ---- WhatsApp chat number ----
  const hillsSettingsNow = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  r = await call('admin', 'PUT', '/api/admin/settings', { ...hillsSettingsNow, whatsapp: '98765 43210' }, HILLS);
  check('each shop has its WhatsApp chat number', r.status === 200 && (await call('hills', 'GET', '/api/store')).json.settings.whatsapp === '9876543210'
    && (await call('agro', 'GET', '/api/store')).json.settings.whatsapp !== '9876543210', JSON.stringify(r.json).slice(0, 120));
  r = await call('admin', 'PUT', '/api/admin/settings', { ...hillsSettingsNow, whatsapp: '12345' }, HILLS);
  check('a WhatsApp number must be a mobile number', r.status === 422 && !!r.json.errors.whatsapp);

  // ---- Each shop's own logins: an admin login and a seller-panel login that see one shop only ----
  // (Admin › Logins, the main login only. The main logins keep working on both shops.)
  const SHOP_ADMIN = local(HOSTS.admin);
  r = await call('admin', 'POST', '/api/admin/logins', { panel: 'admin', store: 'agro', email: 'Agro-Admin@Example.test', password: 'short' });
  check('a shop login needs a password of 8 characters', r.status === 422 && !!r.json.errors.password, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/logins', { panel: 'admin', store: 'agro', email: 'Agro-Admin@Example.test', password: 'agro-admin-password' });
  const agroAdmin = (r.json.admins || []).find((a) => a.email === 'agro-admin@example.test');
  check('the main admin adds an admin login for Agro alone', r.status === 200 && !!agroAdmin && agroAdmin.stores.join() === 'agro' && agroAdmin.main === false
    && r.json.admins.some((a) => a.main && a.you && a.stores.length === 2), JSON.stringify(r.json.admins));
  r = await call(SHOP_ADMIN, 'POST', '/api/admin/login', { email: 'agro-admin@example.test', password: 'agro-admin-password' });
  check('…which signs in, and is told it works on Agro only', r.status === 200 && r.json.main === false && r.json.stores.join() === 'agro', JSON.stringify(r.json));
  check('…can see who is signed in whichever shop the panel asks for', (await call(SHOP_ADMIN, 'GET', '/api/admin/me', undefined, HILLS)).status === 200);
  r = await call(SHOP_ADMIN, 'GET', '/api/admin/orders', undefined, HILLS);
  check('…but nothing of Kurinji Roots', r.status === 403 && /Agro shop only/.test(r.json.error) && r.json.shops.join() === 'agro', JSON.stringify(r.json));
  check('…while Agro’s orders are its own', (await call(SHOP_ADMIN, 'GET', '/api/admin/orders', undefined, AGRO)).status === 200);
  const otherShop = await Promise.all([
    call(SHOP_ADMIN, 'GET', `/api/admin/orders/${sizedOrderId}`, undefined, AGRO),
    call(SHOP_ADMIN, 'PUT', `/api/admin/orders/${sizedOrderId}/status`, { status: 'cancelled' }, AGRO),
    call(SHOP_ADMIN, 'GET', `/api/admin/products/${sized.id}`, undefined, AGRO),
    call(SHOP_ADMIN, 'PUT', `/api/admin/products/${sized.id}/active`, { active: false }, AGRO),
    call(SHOP_ADMIN, 'GET', `/api/admin/customers/${fan.id}`, undefined, AGRO),
    call(SHOP_ADMIN, 'GET', `/api/admin/orders?customer=${fan.id}&filter=all`, undefined, AGRO),
  ]);
  check('…and a Kurinji Roots order, product or customer cannot be opened or changed from Agro by its number', otherShop.slice(0, 5).every((x) => x.status === 404)
    && otherShop[5].status === 200 && otherShop[5].json.length === 0, otherShop.map((x) => x.status).join());
  check('…nor was the order touched', (await call('admin', 'GET', `/api/admin/orders/${sizedOrderId}`, undefined, HILLS)).json.status !== 'cancelled'
    && ![0, false].includes((await call('admin', 'GET', `/api/admin/products/${sized.id}`, undefined, HILLS)).json.active));
  r = await call(SHOP_ADMIN, 'GET', '/api/admin/sellers', undefined, AGRO);
  check('sellers (who sell in either shop) and the logins are the main login’s', r.status === 403 && (await call(SHOP_ADMIN, 'GET', '/api/admin/logins', undefined, AGRO)).status === 403
    && (await call(SHOP_ADMIN, 'GET', `/api/admin/pickups?seller=${seller.id}`, undefined, AGRO)).status === 404, r.status);
  r = await call(SHOP_ADMIN, 'GET', '/api/admin/inbox', undefined, AGRO);
  check('the shared sales mailbox is not shown to a shop’s own login', r.status === 200 && r.json.ready === false && /AGRO_SALES_MAIL_USER/.test(r.json.error)
    && (await call(SHOP_ADMIN, 'GET', '/api/admin/inbox/message?folder=inbox&uid=2', undefined, AGRO)).status === 409, JSON.stringify(r.json).slice(0, 200));
  r = await call(SHOP_ADMIN, 'POST', '/api/admin/coupons', { code: 'AGROLOGIN5', store: 'both', type: 'percent', value: '5' }, AGRO);
  check('a code a shop’s own login makes works in its shop only', r.status === 201 && r.json.store === 'agro', JSON.stringify(r.json));
  r = await call(SHOP_ADMIN, 'GET', '/api/admin/notifications/log?page=0&limit=100', undefined, AGRO);
  check('its messages log has only Agro’s messages', r.status === 200 && r.json.rows.every((m) => !m.store || m.store === 'agro')
    && (await call('admin', 'GET', '/api/admin/notifications/log?page=0&limit=100', undefined, HILLS)).json.rows.every((m) => m.store === 'hills'), JSON.stringify((r.json.rows || []).map((m) => m.store)));
  r = await call(SHOP_ADMIN, 'GET', '/api/admin/dashboard', undefined, AGRO);
  check('its dashboard leaves out the sellers’ money, which covers both shops', r.status === 200 && r.json.pendingSellers === 0 && r.json.money.owedToSellers === 0, JSON.stringify(r.json.money));

  // The seller-panel login for Agro's own products
  r = await call('admin', 'POST', '/api/admin/logins', { panel: 'seller', store: 'agro', email: 'agro-shop@example.test', password: 'agro-shop-password' });
  const agroHouse = (r.json.sellers || []).find((s) => s.email === 'agro-shop@example.test');
  check('the main admin adds a seller-panel login for Agro’s own products', r.status === 200 && !!agroHouse && agroHouse.stores.join() === 'agro' && !agroHouse.main
    && r.json.sellers.some((s) => s.main && s.stores.length === 2), JSON.stringify(r.json.sellers));
  const sellerJar = jars[HOSTS.seller];
  delete jars[HOSTS.seller];
  try {
    r = await call('seller', 'POST', '/api/seller/login', { email: 'agro-shop@example.test', password: 'agro-shop-password' });
    check('…which signs in to the seller panel as the shop, for Agro only', r.status === 200 && r.json.house === 1 && r.json.stores.join() === 'agro', JSON.stringify(r.json).slice(0, 160));
    r = await call('seller', 'GET', '/api/seller/products');
    const agroOwn = r.json;
    check('…sees Agro’s own products only', Array.isArray(agroOwn) && agroOwn.length > 0 && agroOwn.every((p) => p.store === 'agro' && p.seller_id === null), `${(agroOwn || []).length}`);
    r = await call('seller', 'GET', '/api/seller/orders');
    check('…and Agro’s orders only', Array.isArray(r.json) && r.json.every((o) => o.store !== 'hills') && (await call('seller', 'GET', `/api/seller/orders/${sizedOrderId}`)).status === 404,
      JSON.stringify((r.json || []).map((o) => o.store)));
    r = await call('seller', 'POST', '/api/seller/products', { store: 'hills', name: 'Not Mine', price: '10', stock: '1', tax_rate: '5' });
    check('…cannot add to Kurinji Roots', r.status === 422 && /Agro shop only/.test((r.json.errors || {}).store || ''), JSON.stringify(r.json).slice(0, 160));
    check('…nor see or change its pickup points', (await call('seller', 'GET', '/api/seller/pickups?store=hills')).status === 404
      && (await call('seller', 'POST', '/api/seller/pickups?store=hills', { name: 'X', address: 'Y', pincode: '643001', city: 'Ooty', state: 'Tamil Nadu' })).status === 422);
    check('…nor book couriers on a Kurinji Roots order', (await call('seller', 'GET', `/api/seller/orders/${sizedOrderId}/rates`)).status === 404);
    r = await call(HOUSE, 'GET', '/api/seller/products');
    check('the main house login still works on both shops’ own products', ['agro', 'hills'].every((shop) => (r.json || []).some((p) => p.store === shop)), `${(r.json || []).length}`);

    // A new password, then the logins removed: they can no longer sign in
    r = await call('admin', 'PUT', `/api/admin/logins/admin/${agroAdmin.id}/password`, { password: 'agro-admin-new-password' });
    check('the main admin sets a new password for a shop login', r.status === 200
      && (await call(SHOP_ADMIN, 'POST', '/api/admin/login', { email: 'agro-admin@example.test', password: 'agro-admin-new-password' })).status === 200, JSON.stringify(r.json));
    const mainLogin = (await call('admin', 'GET', '/api/admin/logins')).json.admins.find((a) => a.main);
    check('the main admin login cannot be removed there', (await call('admin', 'DELETE', `/api/admin/logins/admin/${mainLogin.id}`)).status === 422);
    r = await call('admin', 'DELETE', `/api/admin/logins/admin/${agroAdmin.id}`);
    const gone = await call('admin', 'DELETE', `/api/admin/logins/seller/${agroHouse.id}`);
    check('a shop’s logins are removed, and whoever used them is signed out', r.status === 200 && gone.status === 200 && !gone.json.sellers.some((s) => s.id === agroHouse.id)
      && (await call(SHOP_ADMIN, 'GET', '/api/admin/me')).status === 401 && (await call('seller', 'GET', '/api/seller/me')).status === 401, `${r.status} ${gone.status}`);
    check('…while the shop’s own products stay', (await call(HOUSE, 'GET', '/api/seller/products')).json.filter((p) => p.store === 'agro').length === agroOwn.length);
  } finally {
    jars[HOSTS.seller] = sellerJar;
  }

  // ---- Each part of the API only on its own domain ----
  check('admin sign-in is refused on a shop domain', (await call('hills', 'POST', '/api/admin/login', ADMIN)).status === 404);
  check('the seller API is refused on the admin domain', (await call('admin', 'GET', '/api/seller/me')).status === 404);
  r = await call('api', 'GET', '/');
  check('the API domain answers', r.status === 200 && r.json.ok === true, r.status);

  // ---- Search engines (src/seo.js) ----
  {
    // A product's title in Google, made for it when it has none of its own: brand, name, kind, and
    // its other name or else the active ingredient its description gives
    const { productTitle } = require('../src/seo');
    const { activeIngredient, namesOf } = require('../src/utils/productNames');
    const titled = (t) => `${t} – Kurinji Agro`;
    const ingredients = [
      'Syngenta CURACRON is a broad-spectrum insecticide containing Profenofos 50% EC. It provides contact action.',
      'Bayer Folicur is a systemic fungicide containing Tebuconazole 25.9% w/w EC. It works fast.',
      'A fungicide containing Azoxystrobin 4.8% and Chlorothalonil 40% w/w SC. It combines two actions.',
      'Category: Fungicides. Active Ingredient: Fosetyl-Aluminium 80% WP. Formulation: Wettable Powder (WP).',
      'Technical Composition: Carbendazim 25% w/w. Mancozeb 50% w/w. Formulation: WS.',
      'Nutrient Composition: Nitrogen (N) 4% w/v. Particle Size: 20–50 nm.',
      'Active Ingredient: Gibberellic Acid (GA₃). Category: Plant Growth Regulator.',
      'A fertilizer containing NPK 25:16:12 enriched with micronutrients.',
    ].map(activeIngredient);
    check('the active ingredient is read from a product\'s description, as farmers search for it', JSON.stringify(ingredients) === JSON.stringify([
      'Profenofos 50% EC', 'Tebuconazole 25.9% EC', 'Azoxystrobin + Chlorothalonil', 'Fosetyl-Aluminium 80% WP', 'Carbendazim + Mancozeb', 'Nitrogen 4%', 'Gibberellic Acid', 'NPK 25:16:12',
    ]), JSON.stringify(ingredients));
    const none = [
      'Composition: Verify from the physical product label. Formulation: Liquid.',
      'A biostimulant containing a balanced mixture of free amino acids and peptides.',
      'A spray adjuvant containing 82% active ingredients.',
      'Kurinji Roots Premium Tea is a Nilgiris CTC tea with a rich taste.',
      '',
    ].map(activeIngredient);
    check('…and nothing that is not one (a note to check the label, a mixture, no ingredient)', none.every((x) => x === ''), JSON.stringify(none));
    const curacron = { name: 'CURACRON', brand: 'Syngenta India Pvt. Ltd.', category_name: 'Insecticide', description: 'A broad-spectrum insecticide containing Profenofos 50% EC. It works.' };
    check('a product without a title of its own is titled with its brand, kind and active ingredient', productTitle(curacron, titled) === 'Syngenta CURACRON Insecticide (Profenofos 50% EC) – Kurinji Agro', productTitle(curacron, titled));
    check('…its other name before the ingredient', productTitle({ ...curacron, other_names: 'க்யூராக்ரான், Profenofos' }, titled) === 'Syngenta CURACRON Insecticide (க்யூராக்ரான்) – Kurinji Agro');
    const vidyut = { name: 'VIDYUT', brand: 'SUMITOMO', category_name: 'Plant Growth Regulators(PGR)', description: 'A regulator containing Paclobutrazol 40% SC. It helps.' };
    check('…and when all of it is too long for Google, the kind goes before the ingredient', productTitle(vidyut, titled) === 'SUMITOMO VIDYUT (Paclobutrazol 40% SC) – Kurinji Agro', productTitle(vidyut, titled));
    check('…nor is the brand or kind said twice', productTitle({ name: 'Indofil Sprint Fungicide', brand: 'Indofil Industries', category_name: 'Fungicide', description: '' }, titled) === 'Indofil Sprint Fungicide – Kurinji Agro');
    const folicur = { name: 'folicur', brand: 'bayer', category_name: 'Fungicide', description: 'A fungicide containing Tebuconazole 25.9% w/w EC. It works.' };
    check('…and a name or brand typed in small letters starts with capitals', productTitle(folicur, titled) === 'Bayer Folicur Fungicide (Tebuconazole 25.9% EC) – Kurinji Agro', productTitle(folicur, titled));
    const decor = { name: 'DECOR', brand: 'Indofil', category_name: 'Fungicide', description: 'Category: To be confirmed from product label.' };
    check('…without an ingredient, the title has none (and not the kind again, in Tamil)', productTitle(decor, titled) === 'Indofil DECOR Fungicide – Kurinji Agro', productTitle(decor, titled));
    // Its other names: those typed in its form, or else its active ingredient and its kind in Tamil
    const given = [curacron, decor, { ...curacron, other_names: 'Curacron 50 EC, க்யூராக்ரான்' }, { name: 'Wild Honey', category_name: 'Hills Honey', description: 'Raw forest honey.' },
      { name: 'TAG START', category_name: 'fertilizer', description: 'A fertilizer containing NPK 25:16:12 enriched with micronutrients.' }].map((p) => namesOf(p));
    check('a product without other names typed in is given its active ingredient and its kind in Tamil; typed ones are its own', JSON.stringify(given) === JSON.stringify([
      ['Profenofos 50% EC', 'பூச்சிக்கொல்லி'], ['பூஞ்சைக்கொல்லி'], ['Curacron 50 EC', 'க்யூராக்ரான்'], [], ['NPK 25:16:12', 'உரம்'],
    ]), JSON.stringify(given));
  }
  // ---- HSN codes (utils/hsn.js): from a product's kind, as the live products are filed ----
  {
    const { hsnFor, readHsn } = require('../src/utils/hsn');
    const codeOf = (category_name, name, more = {}) => (hsnFor({ category_name, name, ...more }) || {}).code || '';
    const got = [
      codeOf('Fungicide', 'FOLICUR'), codeOf('Insecticide', 'CURACRON'), codeOf('Herbicide / Weedicide', 'TABAH'),
      codeOf('Plant Growth Regulators(PGR)', 'VIDYUT', { tax_rate: 18, description: 'A plant growth regulator containing Paclobutrazol 40% SC.' }),
      codeOf('Plant Growth Regulators(PGR)', 'ISABION', { tax_rate: 5, description: 'Syngenta ISABION is a natural-origin biostimulant containing free amino acids and peptides.' }),
      codeOf('Nutrients', 'NASA', { tax_rate: 5, description: 'Tropical Agro NASA GOLD – Granulated Organic Manure. It helps.' }),
      codeOf('fertilizer', 'TAG START', { description: 'A fertilizer containing NPK 25:16:12 enriched with micronutrients.' }),
      codeOf('nano fertilizer', 'IFFCO Nano Urea (Liquid)'), codeOf('Seeds', 'A. KARTIK Pea Seeds'), codeOf('Seeds', 'Cauliflower Seeds'),
      codeOf('Mulching Sheet', 'Onion / Garlic Mulch Film 25 Micron'), codeOf('Tools & Equipment', 'Knapsack Sprayer 16 L'),
      codeOf('Hills Honey', 'Farm Honey'), codeOf('Hills Garlic', 'Malai Poondu – Kodaikanal Hill Garlic'), codeOf('Spices', 'Nilgiris Black Pepper (Milagu)'),
      codeOf('Spice Powders', 'Cardamom Powder'), codeOf('Tea', 'Kurinji Roots Nilgiris Green Tea'), codeOf('Tea', 'Kurinji Roots Premium Tea – Nilgiris CTC Tea'),
      codeOf('Spices', 'Nilgiris Bamboo Rice (Moongil Arisi)'), codeOf('Whole Spices', 'Nutmeg Flower (Mace)'), codeOf('Spices', 'Kurinji Roots Turmeric'),
    ];
    check('a product\'s HSN code comes from its kind: its category, then its name and first lines', JSON.stringify(got) === JSON.stringify([
      '380892', '380891', '380893', '380893', '310100', '310100', '310520', '310210', '071310', '120991', '392010', '842441',
      '040900', '070320', '090411', '090832', '090210', '090230', '100890', '090821', '091030',
    ]), JSON.stringify(got));
    const unclear = [
      codeOf('Plant Growth Regulators(PGR)', 'AGRI 82', { tax_rate: 18, description: 'Vestige AGRI 82 – Advanced Non-Ionic Spray Adjuvant. It spreads.' }),
      codeOf('Tea', 'Tulsi Herbal Tea'), codeOf('Seeds', 'Cluster Beans'), codeOf('Tools', 'Power Tiller'), codeOf(null, 'Something Else'),
    ];
    check('…and none where its kind does not make it clear (a spray adjuvant, a herbal tea, a pulse or machine not listed)', unclear.every((code) => code === ''), JSON.stringify(unclear));
    check('a typed code loses its spaces and dots, and is 4, 6 or 8 digits', readHsn(' 3808 92 ').code === '380892' && !readHsn('0409').error && !readHsn('3808.92.90').error
      && !!readHsn('38089').error && !!readHsn('N/A').error && readHsn('').code === '' && !readHsn('').error);
  }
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
  r = await call('hills', 'GET', '/sitemap.xml');
  const sitemapEntry = (loc) => (r.text.split('<url>').find((part) => part.includes(`<loc>${loc}</loc>`)) || '');
  check('the sitemap says when the home page, the shop and each category last changed', /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemapEntry(`${URLS.hills}/`))
    && /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/.test(sitemapEntry(`${URLS.hills}/shop`))
    && [...r.text.matchAll(/<loc>[^<]*\/shop\?category=[^<]*<\/loc>\s*<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/g)].length > 0, sitemapEntry(`${URLS.hills}/`));
  // A category whose products are all in a category inside it still has them on its page
  await inDb(async () => {
    const { col } = require('../src/config/db');
    await col('categories').insertMany([
      { id: 990001, name: 'Sitemap Gifts', slug: 'sitemap-gifts', sort: 99, parent_id: null, store: 'hills', active: 1 },
      { id: 990002, name: 'Sitemap Gift Tins', slug: 'sitemap-gift-tins', sort: 0, parent_id: 990001, store: 'hills', active: 1 },
    ]);
    await col('products').updateOne({ id: honeyProduct.id }, { $set: { sitemap_was: (await col('products').findOne({ id: honeyProduct.id })).category_id, category_id: 990002 } });
  });
  r = await call('hills', 'GET', '/sitemap.xml');
  check('…so the sitemap lists a category with products only inside it', r.text.includes(`<loc>${URLS.hills}/shop?category=sitemap-gifts</loc>`) && r.text.includes(`<loc>${URLS.hills}/shop?category=sitemap-gift-tins</loc>`));
  await inDb(async () => {
    const { col } = require('../src/config/db');
    const moved = await col('products').findOne({ id: honeyProduct.id });
    await col('products').updateOne({ id: honeyProduct.id }, { $set: { category_id: moved.sitemap_was }, $unset: { sitemap_was: '' } });
    await col('categories').deleteMany({ id: { $in: [990001, 990002] } });
  });
  r = await call('hills', 'GET', '/sitemap.xml');
  check('…and leaves out categories with no products', !r.text.includes('sitemap-gift'));

  // Google search (Settings › Google search): the home page's title and description, and Search Console's code
  const seoTag = (key) => (r.json.tags || []).find(([, attrs]) => attrs.name === key || attrs.property === key || attrs.rel === key);
  const searchSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
  const searchMoney = { shipping_fee: (searchSettings.shipping_fee / 100).toFixed(2), free_shipping_over: (searchSettings.free_shipping_over / 100).toFixed(2) };
  check('the admin sees the title and description made for the home page in Google', searchSettings.search && searchSettings.search.auto.title.startsWith('Kurinji Roots Test')
    && searchSettings.search.title === searchSettings.search.auto.title && searchSettings.search.auto.description.length > 20, JSON.stringify(searchSettings.search));
  r = await call('admin', 'PUT', '/api/admin/settings', { ...searchSettings, ...searchMoney, google_verification: '<meta name="msvalidate.01" content="ABCDEF0123456789ABCDEF0123456789" />' }, HILLS);
  check("another search engine's tag is not taken for Google's", r.status === 422 && !!r.json.errors.google_verification, JSON.stringify(r.json));
  r = await call('admin', 'PUT', '/api/admin/settings', { ...searchSettings, ...searchMoney, google_verification: 'my code' }, HILLS);
  check('…nor something that is not a code', r.status === 422 && !!r.json.errors.google_verification);
  const GOOGLE_CODE = 'Ab3dEf6hIj9kLm2nOp5qRs8tUv1wXy4z_-AbCdEfGh';
  r = await call('admin', 'PUT', '/api/admin/settings', { ...searchSettings, ...searchMoney, seo_title: '  Kurinji Roots Test – Nilgiri Tea,   Coffee & Spices ', seo_description: 'Tea, coffee and spices from the Nilgiri hills, packed fresh.',
    google_verification: `<meta name="google-site-verification" content="${GOOGLE_CODE}" />` }, HILLS);
  check("the admin writes the home page's title and description for Google and pastes Search Console's tag", r.status === 200, JSON.stringify(r.json));
  r = await call('hills', 'GET', '/api/meta?path=%2F');
  check('the home page carries them, and the code from the tag', r.json.title === 'Kurinji Roots Test – Nilgiri Tea, Coffee & Spices' && seoTag('description')[1].content === 'Tea, coffee and spices from the Nilgiri hills, packed fresh.'
    && seoTag('og:title')[1].content === r.json.title && (seoTag('google-site-verification') || [])[1]?.content === GOOGLE_CODE, JSON.stringify([r.json.title, seoTag('google-site-verification')]));
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${honeyProduct.slug}`)}`);
  check('…only the home page carries the code', r.json.status === 200 && !seoTag('google-site-verification'));
  r = await call('agro', 'GET', '/api/meta?path=%2F');
  check("…and Agro's home page has neither: each shop is its own site to Google", !seoTag('google-site-verification') && !r.json.title.includes('Nilgiri'), r.json.title);
  check('the admin sees the code alone', (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.google_verification === GOOGLE_CODE);
  r = await call('admin', 'PUT', '/api/admin/settings', { ...searchSettings, ...searchMoney, seo_title: '', seo_description: '', google_verification: '' }, HILLS);
  r = await call('hills', 'GET', '/api/meta?path=%2F');
  check('emptied, the home page goes back to the title made for it, without a code', r.json.title === searchSettings.search.auto.title && !seoTag('google-site-verification'), r.json.title);

  // Each category's and product's own title and description in Google (Admin › Categories, the product form)
  const honeyCat = (await call('admin', 'GET', '/api/admin/categories', undefined, HILLS)).json.find((c) => c.id === honey.id);
  const honeyCatMeta = () => call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/shop?category=${honeyCat.slug}`)}`);
  r = await call('admin', 'PUT', `/api/admin/categories/${honey.id}`, { name: honeyCat.name, seo_title: '  Raw Hill Honey   and Jams ', seo_description: 'Raw forest honey and small-batch jams from the hills.' }, HILLS);
  check('the admin gives a category its own title and description in Google', r.status === 200, JSON.stringify(r.json));
  r = await honeyCatMeta();
  check('…and its page carries them', r.json.title === 'Raw Hill Honey and Jams' && seoTag('description')[1].content === 'Raw forest honey and small-batch jams from the hills.', JSON.stringify(r.json.title));
  await call('admin', 'PUT', `/api/admin/categories/${honey.id}`, { name: honeyCat.name }, HILLS);
  r = await honeyCatMeta();
  check('…renaming it without them keeps them', r.json.title === 'Raw Hill Honey and Jams', r.json.title);
  await call('admin', 'PUT', `/api/admin/categories/${honey.id}`, { name: honeyCat.name, seo_title: '', seo_description: '' }, HILLS);
  r = await honeyCatMeta();
  check('…and emptied, its page goes back to the title made for it', r.json.title === `${honeyCat.name} – Kurinji Roots Test`, r.json.title);

  // A product's form as it is saved now, as the seller panel sends it
  const formOf = (p) => ({ store: p.store, name: p.name, category_id: p.category_id || '', unit: p.unit || '', price: (p.price / 100).toFixed(2), stock: String(p.stock), description: p.description || '',
    tax_rate: String(p.tax_rate), hsn: p.hsn || '', brand: p.brand || '', mrp: p.mrp ? (p.mrp / 100).toFixed(2) : '', weight: p.weight ? String(p.weight) : '', sku: p.sku || '', barcode: p.barcode || '' });
  const honeyNow = (await call(HOUSE, 'GET', `/api/seller/products/${honeyProduct.id}`)).json;
  const honeyMeta = () => call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${honeyProduct.slug}`)}`);
  const approveHoney = () => call('admin', 'PUT', `/api/admin/products/${honeyProduct.id}/approval`, { approval: 'approved' }, HILLS);
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { ...formOf(honeyNow), seo_title: 'Wild Hill Honey 500 g – Raw Forest Honey', seo_description: 'Raw, unheated wild honey from hill forests, in a 500 g jar.' });
  check('a product is given its own title and description in Google in the product form; like its other words, they go to the store for approval', r.status === 200
    && r.json.seo_title === 'Wild Hill Honey 500 g – Raw Forest Honey' && honeyNow.approval === 'approved' && r.json.approval === 'pending', JSON.stringify(r.json.errors || [r.json.seo_title, honeyNow.approval, r.json.approval]));
  await approveHoney();
  r = await honeyMeta();
  check('…approved, its page carries them, its Google product data still with its own description', r.json.title === 'Wild Hill Honey 500 g – Raw Forest Honey' && seoTag('description')[1].content === 'Raw, unheated wild honey from hill forests, in a 500 g jar.'
    && (r.json.tags || []).some(([name, , text]) => name === 'script' && JSON.parse(text)['@type'] === 'Product'), JSON.stringify(r.json.title));
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, formOf(honeyNow));
  const keptApproval = r.json.approval;
  r = await honeyMeta();
  check('…a form without them keeps them, and needs no approval again', keptApproval === 'approved' && r.json.title === 'Wild Hill Honey 500 g – Raw Forest Honey', `${keptApproval} ${r.json.title}`);
  await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { ...formOf(honeyNow), seo_title: '', seo_description: '' });
  await approveHoney();
  r = await honeyMeta();
  check('…and emptied, its name is the title again', r.json.title === `${honeyNow.name} – Kurinji Roots Test`, r.json.title);
  r = await call('hills', 'GET', `/api/meta?path=${encodeURIComponent(`/product/${honeyProduct.slug}`)}`);
  const tag = (key) => (r.json.tags || []).find(([, attrs]) => attrs.name === key || attrs.property === key || attrs.rel === key);
  const productData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , text]) => JSON.parse(text)).find((d) => d['@type'] === 'Product');
  check('a product page has its own title, description and canonical address', r.status === 200 && r.json.title === `${honeyProduct.name} – Kurinji Roots Test`
    && !!tag('description') && tag('canonical')[1].href === `${URLS.hills}/product/${honeyProduct.slug}` && tag('robots')[1].content.startsWith('index'), JSON.stringify(r.json.title));
  check('a product page has Google product data with its price', !!productData && productData.offers.price === (honeyProduct.price / 100).toFixed(2) && productData.offers.priceCurrency === 'INR');
  const returns = productData && productData.offers.hasMerchantReturnPolicy;
  check('…and the returns policy, as the Returns page puts it: 7 days from delivery, back by courier, free when the mistake is the shop’s', !!returns
    && returns.applicableCountry === 'IN' && returns.merchantReturnDays === 7 && /FiniteReturnWindow$/.test(returns.returnPolicyCategory) && /FreeReturn$/.test(returns.itemDefectReturnFees)
    && returns.merchantReturnLink === `${URLS.hills}/returns`
    && fs.readFileSync(path.join(__dirname, '..', '..', 'frontend', 'src', 'pages', 'Policies.jsx'), 'utf8').includes('within 7 days of delivery'), JSON.stringify(returns));
  check('Google product data carries the SKU and barcode', !!productData && productData.sku === 'KR-HON-500' && productData.gtin === '8901234500002', JSON.stringify(productData && [productData.sku, productData.gtin]));
  r = await call('hills', 'GET', '/api/meta?path=%2Fproduct%2Fno-such-product');
  check('a missing product is "not found" for search engines', r.json.status === 404 && tag('robots')[1].content.startsWith('noindex'));
  r = await call('hills', 'GET', '/api/meta?path=%2Fcart');
  check('the cart is kept out of search', r.json.status === 200 && tag('robots')[1].content.startsWith('noindex'));
  r = await call('hills', 'GET', '/api/meta?path=%2Fdelivery');
  check('the delivery policy is a page for search engines', r.json.status === 200 && r.json.title === 'Delivery policy – Kurinji Roots Test' && tag('robots')[1].content.startsWith('index'), r.json.title);
  r = await call('hills', 'GET', '/api/meta?path=%2Freturns');
  check('…and so are returns and refunds', r.json.status === 200 && /^Returns and refunds/.test(r.json.title) && /once we approve it/.test(tag('description')[1].content), r.json.title);
  r = await call('hills', 'GET', '/api/meta?path=%2Fconfirm-email');
  check('the confirm-email page opens, kept out of search', r.json.status === 200 && tag('robots')[1].content.startsWith('noindex'), r.json.title);
  r = await call('hills', 'GET', '/sitemap.xml');
  check('the sitemap lists both policies', r.text.includes(`<loc>${URLS.hills}/delivery</loc>`) && r.text.includes(`<loc>${URLS.hills}/returns</loc>`));
  r = await call('hills', 'GET', '/api/meta?path=%2Funsubscribe');
  check('the unsubscribe page of offer emails opens, kept out of search', r.json.status === 200 && tag('robots')[1].content.startsWith('noindex') && /Unsubscribe/.test(r.json.title), r.json.title);
  r = await call(`www.${HOSTS.hills}`, 'GET', '/shop?category=x');
  check('www addresses go to the main domain', r.status === 301 && r.headers.location.endsWith(`//${HOSTS.hills}/shop?category=x`), `${r.status} ${r.headers.location}`);
  if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
    r = await call('hills', 'GET', `/product/${honeyProduct.slug}`);
    check('the product page is sent with its title and product data in it', r.status === 200 && r.text.includes(`<title>${honeyProduct.name} – Kurinji Roots Test</title>`)
      && r.text.includes('application/ld+json') && r.text.includes('og:image'), r.status);
    check('a page that does not exist is sent as 404', (await call('hills', 'GET', '/no-such-page')).status === 404);
  }

  // ---- Other names: the Tamil and local names a product is searched for by ----
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { ...formOf(honeyNow), other_names: ' தேன் ;  Then, Madhu,  then , ' });
  check('a product is given its other names in the product form, each once; like its other words, they go to the store for approval', r.status === 200
    && r.json.other_names === 'தேன், Then, Madhu' && r.json.approval === 'pending', JSON.stringify(r.json.errors || [r.json.other_names, r.json.approval]));
  await approveHoney();
  r = await call('hills', 'GET', `/api/products?q=${encodeURIComponent('தேன்')}`);
  check('…the shop’s search finds it by one in Tamil', r.json.some((p) => p.id === honeyProduct.id), JSON.stringify(r.json.map((p) => p.name)));
  r = await call('hills', 'GET', '/api/products?q=madhu');
  check('…and by a local name written in English letters', r.json.some((p) => p.id === honeyProduct.id), JSON.stringify(r.json.map((p) => p.name)));
  r = await honeyMeta();
  const namedData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , text]) => JSON.parse(text)).find((d) => d['@type'] === 'Product');
  check('…its title in Google carries the first of them, and its Google product data all of them', r.json.title === `${honeyNow.name} (தேன்) – Kurinji Roots Test`
    && JSON.stringify(namedData && namedData.alternateName) === JSON.stringify(['தேன்', 'Then', 'Madhu']), JSON.stringify([r.json.title, namedData && namedData.alternateName]));
  check('…and the app is told no page words: only the page as sent carries them', r.json.html === undefined);
  {
    // Only products with a photo are in the feed: the honey has one for this check
    const products = () => require('../src/config/db').col('products');
    let photos;
    await inDb(async () => {
      photos = await products().findOne({ id: honeyProduct.id }, { projection: { _id: 0, image: 1, images: 1 } });
      await products().updateOne({ id: honeyProduct.id }, { $set: { image: 'e2e-honey.webp', images: ['e2e-honey.webp'] } });
    });
    r = await call('hills', 'GET', '/product-feed.xml');
    await inDb(() => products().updateOne({ id: honeyProduct.id }, { $set: { image: photos.image ?? null, images: photos.images ?? [] } }));
    const honeyItems = r.text.split('<item>').filter((item) => item.includes(`/product/${honeyProduct.slug}`));
    check('…the product feed ends its description with them', honeyItems.length > 0 && honeyItems.every((item) => item.includes('Also called: தேன், Then, Madhu.')), honeyItems.length);
  }
  if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
    const wordsIn = (html) => (html.includes('data-seo-page') ? html.slice(html.indexOf('data-seo-page')) : '');
    r = await call('hills', 'GET', `/product/${honeyProduct.slug}`);
    const words = wordsIn(r.text);
    check('the product page as sent carries what it shows, after the loading screen in the app’s box: its name as the heading, its other names, price, description and links',
      r.text.indexOf('data-seo-page') > r.text.indexOf('class="boot"') && r.text.indexOf('data-seo-page') < r.text.lastIndexOf('</div>')
      && words.includes(`<h1>${honeyNow.name}</h1>`) && words.includes('Also called: தேன், Then, Madhu') && words.includes('₹')
      && (!honeyNow.description || words.includes(`<h2>About ${honeyNow.name}</h2>`)) && words.includes(`href="/shop?category=`) && words.includes('href="/about"'), JSON.stringify({ name: honeyNow.name, boot: r.text.indexOf('class="boot"'), at: r.text.indexOf('data-seo-page'), main: words.slice(words.indexOf('<main>'), words.indexOf('<main>') + 700) }));
    r = await call('hills', 'GET', '/');
    check('…the home page as sent links to the categories and products', wordsIn(r.text).includes(`href="/product/${honeyProduct.slug}"`) && wordsIn(r.text).includes(`href="/shop?category=${honeyCat.slug}"`));
    r = await call('hills', 'GET', `/shop?category=${honeyCat.slug}`);
    check('…a category page as sent, its name and products', wordsIn(r.text).includes(`<h1>${honeyCat.name.replace(/&/g, '&amp;')}</h1>`) && wordsIn(r.text).includes(`href="/product/${honeyProduct.slug}"`), JSON.stringify({ cat: honeyCat.name, main: wordsIn(r.text).slice(wordsIn(r.text).indexOf('<main>'), wordsIn(r.text).indexOf('<main>') + 600) }));
    check('…search results and pages that do not exist carry none', !(await call('hills', 'GET', '/shop?q=honey')).text.includes('data-seo-page')
      && !(await call('hills', 'GET', '/no-such-page')).text.includes('data-seo-page'));
  }
  await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { ...formOf(honeyNow), other_names: '' });
  await approveHoney();
  r = await honeyMeta();
  check('…and emptied, they are gone again', r.json.title === `${honeyNow.name} – Kurinji Roots Test`, r.json.title);
  check('…from its page too, its description giving no ingredient', (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).json.other_names === '');
  {
    // A description that gives an active ingredient: the page shows it, as Google is given it, and the product form stays empty
    const products = () => require('../src/config/db').col('products');
    let description;
    await inDb(async () => {
      description = (await products().findOne({ id: honeyProduct.id })).description;
      await products().updateOne({ id: honeyProduct.id }, { $set: { description: 'A test product containing Profenofos 50% EC. It works.' } });
    });
    const page = (await call('hills', 'GET', `/api/products/${honeyProduct.slug}`)).json;
    const form = (await call(HOUSE, 'GET', `/api/seller/products/${honeyProduct.id}`)).json;
    r = await honeyMeta();
    await inDb(() => products().updateOne({ id: honeyProduct.id }, { $set: { description } }));
    check('a product page shows the active ingredient its description gives as its other name, and Google is given it, its form left as typed',
      page.other_names === 'Profenofos 50% EC' && r.json.title === `${honeyNow.name} (Profenofos 50% EC) – Kurinji Roots Test` && form.other_names === '',
      JSON.stringify([page.other_names, r.json.title, form.other_names]));
  }

  // ---- Keywords found for the shops' products, put into their Other names once (config/productKeywords.js) ----
  {
    const products = () => require('../src/config/db').col('products');
    const { fillNames, KEYWORDS } = require('../src/config/productKeywords');
    let before, done, again, flag;
    await inDb(async () => {
      flag = await require('../src/models/settingModel').get('product_keywords_added');
      before = await products().findOne({ id: honeyProduct.id }, { projection: { _id: 0, slug: 1, other_names: 1, approval: 1 } });
      // Sentences typed in the box instead of names, as on Kurinji Roots' cloves
      await products().updateOne({ id: honeyProduct.id }, { $set: { slug: 'whole-cloves', other_names: 'Discover the rich aroma of Whole Cloves from KURINJI ROOTS. Carefully selected dried cloves, ideal for biryani, tea' } });
      done = await fillNames(['hills']);
      again = await fillNames(['hills']);
    });
    const cloves = await call('hills', 'GET', '/api/products/whole-cloves');
    check('the keywords found for a product go into its Other names once the server starts, in place of sentences typed there, and it stays on sale',
      flag === '1' && done.includes(`hills: ${honeyProduct.name}`) && cloves.status === 200 && cloves.json.other_names === KEYWORDS.hills['whole-cloves'].names,
      JSON.stringify([flag, done, cloves.status, cloves.json.other_names]));
    check('…and done again, they change nothing', !again.includes(`hills: ${honeyProduct.name}`), JSON.stringify(again));
    let kept;
    await inDb(async () => {
      // Names typed that are names stay first, the keywords added after them, each once
      await products().updateOne({ id: honeyProduct.id }, { $set: { slug: 'whole-cinnamon', other_names: 'Pattai, Cinnamon Online' } });
      await fillNames(['agro']);
      kept = (await products().findOne({ id: honeyProduct.id })).other_names;
      await fillNames(['hills']);
    });
    const cinnamon = (await call('hills', 'GET', '/api/products/whole-cinnamon')).json.other_names;
    check('…names already typed stay first, with the keywords after them, each once; another shop\'s keywords are not given to it',
      kept === 'Pattai, Cinnamon Online' && cinnamon === 'Pattai, Cinnamon Online, பட்டை, லவங்கப்பட்டை, Lavanga pattai, Dalchini, Cinnamon sticks, Whole cinnamon', JSON.stringify([kept, cinnamon]));
    check('…each shop\'s keywords fit the Other names box (200 characters)', Object.values(KEYWORDS).every((list) => Object.values(list).every((k) => k.names && k.names.length <= 200)));
    await inDb(() => products().updateOne({ id: honeyProduct.id }, { $set: { slug: before.slug, other_names: before.other_names || '' } }));
  }

  // ---- Each category page's own title and description in Google, put into the category once (config/categoryWords.js) ----
  {
    const categories = () => require('../src/config/db').col('categories');
    const { fillCategories, WORDS } = require('../src/config/categoryWords');
    const seedsPage = async () => {
      const page = (await call('agro', 'GET', `/api/meta?path=${encodeURIComponent('/shop?category=seeds')}`)).json;
      return { title: page.title, description: ((page.tags || []).find(([, attrs]) => attrs.name === 'description') || [])[1]?.content };
    };
    let flag;
    let seeds;
    await inDb(async () => {
      flag = await require('../src/models/settingModel').get('category_words_added');
      seeds = await categories().findOne({ store: 'agro', slug: 'seeds' }, { projection: { _id: 0 } });
    });
    let page = await seedsPage();
    const shown = ((await call('agro', 'GET', '/api/store')).json.categories || []).find((c) => c.slug === 'seeds');
    check('a category is given its own title and description in Google once the server starts, and the shop has the description to show on its page',
      flag === '1' && seeds && seeds.seo_title === WORDS.agro.seeds.seo_title && page.title === WORDS.agro.seeds.seo_title && page.description === WORDS.agro.seeds.seo_description
      && shown && shown.seo_description === WORDS.agro.seeds.seo_description, JSON.stringify([flag, page, shown && shown.seo_description]));
    let changed;
    await inDb(async () => {
      await categories().updateOne({ id: seeds.id }, { $set: { seo_title: 'Seeds the shop named itself', seo_description: '' } });
      changed = await fillCategories(['agro', 'hills']);
    });
    page = await seedsPage();
    check('…words the shop typed itself stay, and only an empty box is filled again', changed.includes(`agro: ${seeds.name}`) && page.title === 'Seeds the shop named itself'
      && page.description === WORDS.agro.seeds.seo_description, JSON.stringify([changed, page]));
    await inDb(async () => { changed = await fillCategories(['agro', 'hills']); });
    check('…and done again, nothing changes', !changed.includes(`agro: ${seeds.name}`), JSON.stringify(changed));
    check('…every title and description fits its box in Admin › Categories (120 and 320 characters)', Object.values(WORDS).every((shop) => Object.values(shop)
      .every((w) => w.seo_title && w.seo_title.length <= 120 && w.seo_description && w.seo_description.length <= 320)));
    await inDb(() => categories().updateOne({ id: seeds.id }, { $set: { seo_title: seeds.seo_title || '', seo_description: seeds.seo_description || '' } }));
  }

  // ---- A description typed with marks of formatting (### heading, **bold**, - bullet points) ----
  {
    const marked = '### Wild Hill Honey – Raw and Unheated\r\n\r\nGathered from hill forests.\r\n\r\n**Key Benefits:**\r\n- Raw and unheated\r\n- No sugar added.\r\n\r\n**Origin:** Nilgiris  \r\n1. Warm the jar\r\n2. Stir *gently*';
    r = await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, { ...formOf(honeyNow), description: marked });
    check('a description typed with marks of formatting is saved as typed', r.status === 200 && r.json.description === marked, JSON.stringify(r.json.errors || r.json.description));
    await approveHoney();
    const plain = 'Wild Hill Honey – Raw and Unheated. Gathered from hill forests. Key Benefits: Raw and unheated. No sugar added. Origin: Nilgiris. Warm the jar. Stir gently.';
    r = await honeyMeta();
    const markedData = (r.json.tags || []).filter(([name]) => name === 'script').map(([, , text]) => JSON.parse(text)).find((d) => d['@type'] === 'Product');
    const metaDescription = ((r.json.tags || []).find(([, attrs]) => attrs.name === 'description') || [])[1];
    check('…Google is given it in plain sentences, its marks taken out: in search results and in the product data', !!metaDescription && metaDescription.content === plain
      && !!markedData && markedData.description === plain, JSON.stringify([metaDescription && metaDescription.content, markedData && markedData.description]));
    {
      const products = () => require('../src/config/db').col('products');
      let photos;
      await inDb(async () => {
        photos = await products().findOne({ id: honeyProduct.id }, { projection: { _id: 0, image: 1, images: 1 } });
        await products().updateOne({ id: honeyProduct.id }, { $set: { image: 'e2e-honey.webp', images: ['e2e-honey.webp'] } });
      });
      r = await call('hills', 'GET', '/product-feed.xml');
      await inDb(() => products().updateOne({ id: honeyProduct.id }, { $set: { image: photos.image ?? null, images: photos.images ?? [] } }));
      const honeyItems = r.text.split('<item>').filter((item) => item.includes(`/product/${honeyProduct.slug}`));
      check('…and in the product feed', honeyItems.length > 0 && honeyItems.every((item) => item.includes(`<g:description>${plain}</g:description>`)), honeyItems[0]);
    }
    if (fs.existsSync(path.join(DIST, 'hills', 'index.html'))) {
      r = await call('hills', 'GET', `/product/${honeyProduct.slug}`);
      const words = r.text.slice(r.text.indexOf('data-seo-page'));
      check('…and the page as sent shows it as a heading, paragraphs, bold words and lists', words.includes('<h3>Wild Hill Honey – Raw and Unheated</h3><p>Gathered from hill forests.</p><p><strong>Key Benefits:</strong></p><ul><li>Raw and unheated</li><li>No sugar added.</li></ul><p><strong>Origin:</strong> Nilgiris</p><ol><li>Warm the jar</li><li>Stir <em>gently</em></li></ol>')
        && !words.includes('**') && !words.includes('###'), words.slice(words.indexOf('About'), words.indexOf('About') + 500));
    }
    await call(HOUSE, 'PUT', `/api/seller/products/${honeyProduct.id}`, formOf(honeyNow));
    await approveHoney();
  }

  // ---- Couriers: the shop's own choice of Shiprocket couriers, Delhivery booked directly, and Shiprocket turned off ----
  check('Shiprocket starts turned off in the Agro shop, which sends with Delhivery, and on in Kurinji Roots', (await call('agro', 'GET', '/api/store')).json.settings.shiprocket === false
    && (await call('hills', 'GET', '/api/store')).json.settings.shiprocket === true);
  {
    const before = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
    // The settings form as the panel sends it, keeping the way delivery is charged until it is changed
    let chargedBy = before.delivery_mode;
    const saveCouriers = (change) => {
      if (change.delivery_mode) chargedBy = change.delivery_mode;
      return call('admin', 'PUT', '/api/admin/settings', {
        ...before, shipping_fee: (before.shipping_fee / 100).toFixed(2), free_shipping_over: '0', pickup_pincode: undefined, ...change, delivery_mode: chargedBy,
      }, HILLS);
    };
    const point = (await shopPoints()).find((p) => p.pincode === '643001');
    check('the couriers start from the shop’s pickup point in Ooty', !!point, JSON.stringify(await shopPoints()));
    // Delhivery collects from the pickup point's street address
    await inDb(async () => { await require('../src/config/db').col('pickups').updateOne({ id: point.id }, { $set: { address: '12 Charing Cross' } }); });
    r = await call(HOUSE, 'POST', '/api/seller/products', { store: 'hills', name: 'Courier Test Honey', category_id: honey.id, unit: '250 g', price: '300', stock: '10', weight: '400', tax_rate: '5' });
    const courierHoney = r.json;
    await call('admin', 'PUT', `/api/admin/products/${courierHoney.id}/approval`, { approval: 'approved' }, HILLS);
    const quoteTo = async (pincode = '600001', qty = 1) => (await call('hills', 'GET', `/api/shipping/check?pincode=${pincode}&product=${courierHoney.id}&qty=${qty}`)).json;

    r = await call('admin', 'GET', '/api/admin/shipping/couriers', undefined, HILLS);
    check('the couriers to choose from are those collecting from the main pickup point (made up without a Shiprocket login)', r.status === 200 && r.json.test === true && r.json.from === '643001'
      && r.json.couriers.length === 3 && r.json.couriers.every((c) => c.id && c.name && c.mode), JSON.stringify(r.json).slice(0, 240));
    const offered = r.json.couriers;
    const air = offered.find((c) => c.mode === 'air');
    const economy = offered.find((c) => c.name === 'Test Economy Surface');
    const pick = (...couriers) => couriers.map(({ id, name }) => ({ id, name }));
    r = await saveCouriers({ delivery_mode: 'shiprocket', couriers: [], courier_rule: 'preferred' });
    check('"my couriers in my order" needs couriers ticked', r.status === 422 && !!r.json.errors.courier_rule, JSON.stringify(r.json));
    r = await saveCouriers({ delivery_mode: 'shiprocket', couriers: [{ id: 'x', name: '' }] });
    check('only couriers from the list can be ticked', r.status === 422 && !!r.json.errors.couriers, JSON.stringify(r.json));
    r = await saveCouriers({ delivery_mode: 'shiprocket', couriers: [], courier_rule: 'cheapest' });
    check('live Shiprocket rates with every courier', r.status === 200, JSON.stringify(r.json));
    const cheapest = await quoteTo();
    check('with every courier, checkout charges the cheapest', cheapest.serviceable === true && cheapest.parcels[0].courier === 'Test Economy Surface' && cheapest.charge > 0, JSON.stringify(cheapest).slice(0, 240));
    await saveCouriers({ couriers: pick(air), courier_rule: 'cheapest' });
    const onlyAir = await quoteTo();
    check("with one courier ticked, checkout charges that courier's price", onlyAir.parcels[0].courier === air.name && onlyAir.charge > cheapest.charge, JSON.stringify(onlyAir.parcels));
    await saveCouriers({ couriers: [], courier_rule: 'fastest' });
    const fastest = await quoteTo();
    check('with "the quickest", the courier that delivers soonest is charged', fastest.parcels[0].courier === air.name && fastest.days < cheapest.days, JSON.stringify({ fastest: fastest.parcels, cheapest: cheapest.days }));
    await saveCouriers({ couriers: pick(economy, air), courier_rule: 'preferred' });
    const economyFirst = await quoteTo();
    await saveCouriers({ couriers: pick(air, economy), courier_rule: 'preferred' });
    const airFirst = await quoteTo();
    check('with "my couriers in my order", the first that serves the PIN code is charged', economyFirst.parcels[0].courier === economy.name && airFirst.parcels[0].courier === air.name,
      JSON.stringify([economyFirst.parcels[0].courier, airFirst.parcels[0].courier]));
    await saveCouriers({ couriers: [{ id: 999, name: 'Gone Courier' }], courier_rule: 'cheapest' });
    const nobody = await quoteTo();
    check("a PIN code none of the shop's couriers serves cannot be ordered to", nobody.serviceable === false && nobody.charge === null, JSON.stringify(nobody).slice(0, 200));
    r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=600001&weight=500', undefined, HILLS);
    check('…and the rate tester says other couriers do', r.json.serviceable === false && r.json.others === 3, JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/shipping/couriers', undefined, HILLS);
    check('a ticked courier no longer offered stays in the list, marked', r.json.couriers.some((c) => c.id === 999 && c.missing === true), JSON.stringify(r.json.couriers));

    // Booking: without choosing, the shop's courier is booked
    await saveCouriers({ couriers: pick(air), courier_rule: 'cheapest' });
    const placeCourierOrder = async () => {
      const made = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: [{ id: courierHoney.id, qty: 1 }] }, { Origin: URLS.hills });
      const paid = await call('hills', 'POST', `/api/pay/mock/${made.json.token}`);
      await call('admin', 'PUT', `/api/admin/orders/${paid.json.id}/status`, { status: 'ready' }, HILLS);
      return { ...paid.json, token: made.json.token, status_code: made.status };
    };
    const byAir = await placeCourierOrder();
    check('an order is placed at the price of the shop’s courier', byAir.status_code === 200 && byAir.payment_status === 'paid' && byAir.shipping > 0 && (byAir.parcels || [])[0].courier === air.name,
      JSON.stringify({ status: byAir.status_code, paid: byAir.payment_status, parcels: byAir.parcels }).slice(0, 240));
    r = await call('admin', 'GET', `/api/admin/orders/${byAir.id}`, undefined, HILLS);
    check("the order's page knows the shop has chosen its couriers", r.json.sending && r.json.sending.courier_choice === true && Array.isArray(r.json.sending.partners) && !r.json.sending.partners.length, JSON.stringify(r.json.sending));
    r = await call('admin', 'GET', `/api/admin/orders/${byAir.id}/rates`, undefined, HILLS);
    const airCard = r.json.parcels[0].card;
    check("the courier rates mark the shop's couriers and its pick", airCard.limited === true && airCard.chosen === air.id && airCard.couriers.filter((c) => c.allowed).length === 1
      && airCard.couriers.find((c) => c.id === air.id).allowed === true, JSON.stringify(airCard).slice(0, 240));
    const airKey = r.json.parcels[0].key;
    r = await call('admin', 'PUT', `/api/admin/orders/${byAir.id}/shipment/packing`, { key: airKey, weight: 1500, length: 25, breadth: 20, height: 10 }, HILLS);
    check('the packed weight and box can be entered before the parcel goes to Shiprocket', r.status === 200 && r.json.shipments[0].weight === 1500, JSON.stringify(r.json.shipments || r.json).slice(0, 200));
    await call('admin', 'POST', `/api/admin/orders/${byAir.id}/shipment`, { key: airKey }, HILLS);
    r = await call('admin', 'PUT', `/api/admin/orders/${byAir.id}/shipment/packing`, { key: airKey, weight: 900 }, HILLS);
    check('…but not once it is in Shiprocket with them (they are changed there)', r.status === 422 && /Shiprocket/.test(r.json.error || ''), JSON.stringify(r.json));
    r = await call('admin', 'GET', `/api/admin/orders/${byAir.id}/rates`, undefined, HILLS);
    check('…and its rates say so', r.json.parcels[0].in_shiprocket === true && r.json.parcels[0].weight === 1500 && r.json.parcels[0].card.weight.applicable === 1500, JSON.stringify(r.json.parcels[0]).slice(0, 240));
    r = await call('admin', 'POST', `/api/admin/orders/${byAir.id}/shipment/awb`, { key: airKey }, HILLS);
    check("booking without choosing books the shop's courier", r.status === 200 && r.json.shipments[0].courier_id === air.id && r.json.shipments[0].courier === air.name && !!r.json.shipments[0].awb,
      JSON.stringify(r.json.shipments || r.json).slice(0, 240));
    check('…with the packed weight and box', r.json.shipments[0].weight === 1500 && (r.json.shipments[0].dims || {}).length === 25
      && (await call('admin', 'PUT', `/api/admin/orders/${byAir.id}/shipment/packing`, { key: airKey, weight: 900 }, HILLS)).status === 422, JSON.stringify(r.json.shipments[0]).slice(0, 240));

    check('there is no connection check for a partner the shop cannot book (DTDC was taken out)', (await call('admin', 'GET', '/api/admin/shipping/partner/fedex/status', undefined, HILLS)).status === 404
      && (await call('admin', 'GET', '/api/admin/shipping/partner/dtdc/status', undefined, HILLS)).status === 404);

    // Delhivery booked directly, priced by Delhivery itself for the shop's contract (made up in
    // test without a token: the zones' prices, Express dearer and quicker)
    r = await saveCouriers({ couriers: [], courier_rule: 'cheapest', delivery_mode: 'delhivery', delhivery_mode: 'airmail' });
    check("Delhivery's service is Surface or Express", r.status === 422 && !!r.json.errors.delhivery_mode, JSON.stringify(r.json));
    r = await saveCouriers({ delivery_mode: 'delhivery', delhivery_mode: 'surface', delhivery_warehouse: '  Ooty Store  ' });
    check('Delhivery rates are switched on', r.status === 200, JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/settings', undefined, HILLS);
    // The settings as read, saved again (the money ones as the form types them), change nothing
    const { shipping_fee: fee, free_shipping_over: freeOver, ...kept } = r.json; // eslint-disable-line no-unused-vars
    await saveCouriers({ ...kept });
    r = await call('admin', 'GET', '/api/admin/settings', undefined, HILLS);
    check('…with its service and pickup location name (saving the settings as read changes nothing), and Delhivery says it has no token', r.json.delivery_mode === 'delhivery' && r.json.shiprocket === true && !('dtdc' in r.json.partners) && r.json.delhivery_mode === 'surface' && r.json.delhivery_warehouse === 'Ooty Store'
      && r.json.partners.delhivery.login === false && r.json.partners.delhivery.loginNames.join() === 'DELHIVERY_TOKEN' && r.json.partners.delhivery.ownLogin.join() === 'HILLS_DELHIVERY_TOKEN'
      && r.json.partners.delhivery.modes.join() === 'surface,express', JSON.stringify({ mode: r.json.delivery_mode, partners: r.json.partners }).slice(0, 300));
    r = await saveCouriers({ delivery_mode: 'delhivery', shipping_mode: 'live' });
    check('live delivery with Delhivery needs its token', r.status === 422 && /Delhivery/.test(r.json.errors.shipping_mode || '') && /DELHIVERY_TOKEN/.test(r.json.errors.shipping_mode || ''), JSON.stringify(r.json));
    const bySurface = await quoteTo('600001');
    check('checkout charges Delhivery’s price: Ooty to Chennai by road (made up in test)', bySurface.serviceable === true && bySurface.charge === 4500 && bySurface.parcels[0].courier === 'Delhivery' && bySurface.days === 3,
      JSON.stringify(bySurface).slice(0, 240));
    await saveCouriers({ delivery_mode: 'delhivery', delhivery_mode: 'express' });
    const byExpress = await quoteTo('600001');
    check('…and Express costs more and comes sooner', byExpress.charge === 7200 && byExpress.days === 1, JSON.stringify(byExpress).slice(0, 200));
    check('a PIN code Delhivery does not serve cannot be ordered to (made up in test)', (await quoteTo('990001')).serviceable === false);
    r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=600001&weight=400', undefined, HILLS);
    check("Settings' rate tester asks Delhivery", r.status === 200 && r.json.partner === 'delhivery' && r.json.charge === 7200 && r.json.courier === 'Delhivery', JSON.stringify(r.json));

    const byDelhivery = await placeCourierOrder();
    check('an order pays the Delhivery rate (Ooty to Ooty by Express)', byDelhivery.payment_status === 'paid' && byDelhivery.shipping === 5600 && (byDelhivery.parcels || [])[0].courier === 'Delhivery', JSON.stringify(byDelhivery.parcels).slice(0, 200));
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}`, undefined, HILLS);
    check("the order's page offers Delhivery, with Shiprocket", r.json.sending.partners.map((p) => `${p.key}:${p.name}`).join() === 'delhivery:Delhivery' && r.json.sending.shiprocket === true, JSON.stringify(r.json.sending));
    await saveCouriers({ delhivery_mode: 'express', delhivery_warehouse: 'Ooty Store' });
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}`, undefined, HILLS);
    check("…with the shop's usual Delhivery pickup location, chosen first", r.json.sending.partners[0].usual === 'Ooty Store', JSON.stringify(r.json.sending));
    r = await call('admin', 'GET', '/api/admin/shipping/partner/delhivery/locations', undefined, HILLS);
    check("the order's page lists the shop's Delhivery pickup locations (without a token: the usual one alone)", r.status === 200 && r.json.listed === false && r.json.login === false
      && r.json.locations.map((l) => `${l.name}:${l.saved}`).join() === 'Ooty Store:true', JSON.stringify(r.json));
    check('…and no other partner has any', (await call('admin', 'GET', '/api/admin/shipping/partner/dtdc/locations', undefined, HILLS)).status === 404);
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}/rates`, undefined, HILLS);
    const delhiveryParcel = r.json.parcels[0];
    const delhiveryQuote = (delhiveryParcel.direct || {}).delhivery || {};
    check('the courier rates show Delhivery’s price for the parcel', r.status === 200 && delhiveryQuote.serviceable === true && delhiveryQuote.charge === byDelhivery.shipping && delhiveryQuote.service === 'Express'
      && Object.keys(delhiveryParcel.direct || {}).join() === 'delhivery' && !!delhiveryParcel.card && r.json.shiprocket === true && r.json.partners.delhivery.made_up === true, JSON.stringify(r.json).slice(0, 300));
    // Packed in a bigger box: Delhivery is asked its price for the heavier of the packed weight and the box's volumetric weight
    await call('admin', 'PUT', `/api/admin/orders/${byDelhivery.id}/shipment/packing`, { key: delhiveryParcel.key, weight: 900, length: 40, breadth: 30, height: 20 }, HILLS);
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}/rates`, undefined, HILLS);
    const boxedQuote = ((r.json.parcels[0] || {}).direct || {}).delhivery || {};
    check('…and, packed in a box, Delhivery’s price for its volumetric weight (40 × 30 × 20 ÷ 5000 = 4.8 kg, priced at 5 kg)', boxedQuote.serviceable === true && boxedQuote.chargeable === 5000 && boxedQuote.charge > delhiveryQuote.charge, JSON.stringify(boxedQuote));
    await call('admin', 'PUT', `/api/admin/orders/${byDelhivery.id}/shipment/packing`, { key: delhiveryParcel.key }, HILLS);
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/direct`, { key: delhiveryParcel.key, partner: 'dtdc' }, HILLS);
    check('only Delhivery and Shadowfax can be booked directly (DTDC was taken out)', r.status === 422 && /Choose Delhivery or Shadowfax/.test(r.json.error || ''), JSON.stringify(r.json));
    const badPlaces = await Promise.all([{ name: ' ' }, { name: 'x'.repeat(101) }, { name: 'Main\nPickup' }, { name: 'Main Pickup One', pincode: '6432' }]
      .map((location) => call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/direct`, { key: delhiveryParcel.key, partner: 'delhivery', location }, HILLS)));
    check('a pickup location chosen without a name, or with a wrong PIN code, is refused', badPlaces.every((x) => x.status === 422 && /pickup location/.test(x.json.error || '')), badPlaces.map((x) => `${x.status} ${x.json.error}`).join(' | '));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/direct`, { key: delhiveryParcel.key, partner: 'delhivery', location: { name: 'Main Pickup One' } }, HILLS);
    const delhiveryShipment = (r.json.shipments || [])[0] || {};
    check('booking Delhivery (in test) from the pickup location chosen gives a TEST tracking number and its price, and ships the order', r.status === 200 && delhiveryShipment.method === 'delhivery' && delhiveryShipment.courier === 'Delhivery'
      && delhiveryShipment.partner_location === 'Main Pickup One'
      && /^TEST/.test(delhiveryShipment.awb) && delhiveryShipment.charge === delhiveryQuote.charge && delhiveryShipment.partner === true && delhiveryShipment.tracking_url === '' && r.json.status === 'shipped', JSON.stringify(r.json).slice(0, 300));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/direct`, { key: delhiveryParcel.key, partner: 'delhivery' }, HILLS);
    check('…and is not booked twice', r.status === 422, JSON.stringify(r.json));
    // A booking made by mistake is cancelled, and the parcel booked again
    const toldShipped = async (want) => {
      for (let i = 0; i < 50; i++) {
        const seen = !!((await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}`, undefined, HILLS)).json.notified || {}).order_shipped;
        if (seen === want) return true;
        await new Promise((done) => setTimeout(done, 100));
      }
      return false;
    };
    check('the customer is told the order shipped', await toldShipped(true));
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}`, undefined, HILLS);
    check('…and its Delhivery booking can be cancelled from the order’s page', r.json.shipments[0].cancel === 'courier', JSON.stringify(r.json.shipments[0]).slice(0, 200));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/cancel`, { key: delhiveryParcel.key }, HILLS);
    const freed = (r.json.shipments || [])[0] || {};
    check('a Delhivery booking made by mistake is cancelled (in test it only pretends): the parcel is free to book again, the order back to ready for shipment', r.status === 200 && r.json.status === 'ready'
      && !freed.awb && !freed.method && freed.charge === null && !freed.cancel && (r.json.items || []).filter((line) => !line.seller_id && line.status !== 'cancelled').every((line) => line.status === 'ready'),
    JSON.stringify(r.json.shipments || r.json).slice(0, 300));
    check('…kept for the record, and the customer is to be told the new tracking number', (r.json.cancelled_bookings || []).length === 1 && r.json.cancelled_bookings[0].awb === delhiveryShipment.awb
      && r.json.cancelled_bookings[0].with_courier === true && !(r.json.notified || {}).order_shipped, JSON.stringify([r.json.cancelled_bookings, r.json.notified]));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/cancel`, { key: delhiveryParcel.key }, HILLS);
    check('…and is not cancelled twice', r.status === 422 && /no courier booking/.test(r.json.error || ''), JSON.stringify(r.json));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhivery.id}/shipment/direct`, { key: delhiveryParcel.key, partner: 'delhivery', location: { name: 'Main Pickup One' } }, HILLS);
    check('the parcel is booked again, and the order ships again', r.status === 200 && r.json.status === 'shipped' && r.json.shipments[0].awb === delhiveryShipment.awb, JSON.stringify(r.json.shipments || r.json).slice(0, 200));
    check('…the customer being told its tracking number again', await toldShipped(true));
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}/shipment/track?awb=${delhiveryShipment.awb}`, undefined, HILLS);
    check('its tracking is made up in test', r.status === 200 && /test/i.test(r.json.status) && r.json.events.length === 1 && /Delhivery/.test(r.json.events[0].text), JSON.stringify(r.json));
    check('a Delhivery test booking has no label to print', (await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}/shipment/label?awb=${delhiveryShipment.awb}`, undefined, HILLS)).status === 422);
    r = await call('hills', 'GET', `/api/orders/${byDelhivery.token}`);
    check('the customer sees the parcel with Delhivery', r.json.shipments.length === 1 && r.json.shipments[0].method === 'delhivery' && r.json.shipments[0].courier === 'Delhivery' && r.json.shipments[0].awb === delhiveryShipment.awb,
      JSON.stringify(r.json.shipments));
    r = await call('hills', 'GET', `/api/orders/${byDelhivery.token}/track?awb=${delhiveryShipment.awb}`);
    check('…and follows it from the order page, with Delhivery (made up in test), not Shiprocket', r.status === 200 && /Delhivery/.test((r.json.events || [])[0]?.text || ''), JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/shipping/partner/delhivery/status', undefined, HILLS);
    check('Delhivery’s connection check says the token is still to be added', r.status === 200 && r.json.test === true && /DELHIVERY_TOKEN/.test(r.json.message), JSON.stringify(r.json));
    // A parcel booked again in Delhivery's own panel is given its new tracking number, and the customer emailed it
    const shippedMails = { order_id: byDelhivery.id, event: 'order_shipped', channel: 'email' };
    const mailsBefore = (await waitForMessages(shippedMails)).length;
    r = await call('admin', 'PUT', `/api/admin/orders/${byDelhivery.id}/shipment/tracking`, { key: delhiveryParcel.key, awb: ' test0001 9999 ' }, HILLS);
    check('a parcel booked again in Delhivery’s own panel is given its new tracking number, the old one kept as cancelled', r.status === 200 && (r.json.shipments || [])[0].awb === 'TEST00019999' && r.json.shipments[0].method === 'delhivery'
      && r.json.status === 'shipped' && r.json.cancelled_bookings.at(-1).awb === delhiveryShipment.awb && r.json.cancelled_bookings.at(-1).replaced_by === 'TEST00019999', JSON.stringify([r.json.shipments && r.json.shipments[0], r.json.cancelled_bookings]).slice(0, 400));
    const mailsAfter = await waitForMessages(shippedMails, mailsBefore + 1);
    check('…and the customer is emailed it', mailsBefore > 0 && mailsAfter.length === mailsBefore + 1 && /New tracking number/.test(mailsAfter.at(-1).subject), JSON.stringify(mailsAfter.map((m) => m.subject)));
    const badTracking = await Promise.all([{ awb: '' }, { awb: 'x!' }, { awb: 'TEST00019999' }].map((body) => call('admin', 'PUT', `/api/admin/orders/${byDelhivery.id}/shipment/tracking`, { key: delhiveryParcel.key, ...body }, HILLS)));
    check('…a tracking number that cannot be right, or the same again, is refused', badTracking.every((x) => x.status === 422 && !!(x.json.errors || {}).awb), badTracking.map((x) => `${x.status} ${JSON.stringify(x.json)}`).join(' | '));
    r = await call(HOUSE, 'GET', `/api/seller/orders/${byDelhivery.id}`);
    check('the seller panel never offers booking a partner directly', r.status === 200 && Array.isArray(r.json.sending && r.json.sending.partners) && !r.json.sending.partners.length, JSON.stringify(r.json.sending || r.status));

    // Shadowfax booked directly too (asked for on 23 Dec 2026: "shadowfax360"), and the cheaper of
    // Delhivery and Shadowfax for each parcel. Made up in test without tokens: Shadowfax asks less
    // near by, Delhivery far away, and Shadowfax does not serve PIN codes starting with 98.
    r = await saveCouriers({ delivery_mode: 'shadowfax', delhivery_mode: 'surface' });
    check('Shadowfax rates can be switched on', r.status === 200, JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/settings', undefined, HILLS);
    check('…and Shadowfax says it has no token, and collects from the pickup point (no pickup locations to choose)', r.json.delivery_mode === 'shadowfax' && r.json.partners.shadowfax.login === false
      && r.json.partners.shadowfax.loginNames.join() === 'SHADOWFAX_TOKEN' && r.json.partners.shadowfax.ownLogin.join() === 'HILLS_SHADOWFAX_TOKEN' && r.json.partners.shadowfax.locations === false && r.json.partners.delhivery.locations === true,
    JSON.stringify(r.json.partners));
    r = await saveCouriers({ shipping_mode: 'live' });
    check('live delivery with Shadowfax needs its token', r.status === 422 && /SHADOWFAX_TOKEN/.test(r.json.errors.shipping_mode || ''), JSON.stringify(r.json));
    const bySfx = await quoteTo('600001');
    check('checkout charges Shadowfax’s price: Ooty to Chennai (made up in test)', bySfx.serviceable === true && bySfx.charge === 4000 && bySfx.parcels[0].courier === 'Shadowfax' && bySfx.days === 3, JSON.stringify(bySfx).slice(0, 240));
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhivery.id}`, undefined, HILLS);
    check("an order's page offers Shadowfax once the shop charges by it, without pickup locations to choose", r.json.sending.partners.map((p) => `${p.key}:${p.locations}`).join() === 'shadowfax:false' && r.json.sending.cheapest === false, JSON.stringify(r.json.sending));
    r = await saveCouriers({ delivery_mode: 'cheapest' });
    check('the cheaper of Delhivery and Shadowfax can be charged', r.status === 200 && (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.delivery_mode === 'cheapest', JSON.stringify(r.json));
    r = await saveCouriers({ shipping_mode: 'live' });
    check('…which, live, needs the token of at least one of them', r.status === 422 && /DELHIVERY_TOKEN or SHADOWFAX_TOKEN/.test(r.json.errors.shipping_mode || ''), JSON.stringify(r.json));
    const near = await quoteTo('600001');
    check('checkout charges the cheaper: Shadowfax to Chennai', near.serviceable === true && near.charge === 4000 && near.parcels[0].courier === 'Shadowfax' && near.parcels[0].partner === 'shadowfax'
      && near.parcels[0].options === 2 && near.parcels[0].compared.map((c) => `${c.partner}:${c.charge}`).join() === 'shadowfax:4000,delhivery:4500', JSON.stringify(near).slice(0, 400));
    const far = await quoteTo('110001');
    check('…and Delhivery to Delhi', far.charge === 7500 && far.parcels[0].courier === 'Delhivery' && far.parcels[0].partner === 'delhivery', JSON.stringify(far.parcels));
    const oneServes = await quoteTo('980001');
    check('…and the one that delivers where the other does not', oneServes.serviceable === true && oneServes.parcels[0].courier === 'Delhivery' && oneServes.parcels[0].options === 1, JSON.stringify(oneServes.parcels));
    check('a PIN code neither delivers to cannot be ordered to', (await quoteTo('990001')).serviceable === false);
    r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=600001&weight=400', undefined, HILLS);
    check("Settings' rate tester asks both and says which is cheaper", r.status === 200 && r.json.partner === 'cheapest' && r.json.chosen === 'shadowfax' && r.json.charge === 4000 && r.json.courier === 'Shadowfax'
      && r.json.compared.length === 2 && r.json.compared[1].name === 'Delhivery' && r.json.compared[1].charge === 4500, JSON.stringify(r.json));

    const byCheapest = await placeCourierOrder();
    check('an order pays the cheaper partner’s price (Ooty to Ooty: Shadowfax)', byCheapest.payment_status === 'paid' && byCheapest.shipping === 3000 && byCheapest.parcels[0].courier === 'Shadowfax' && byCheapest.parcels[0].partner === 'shadowfax',
      JSON.stringify(byCheapest.parcels).slice(0, 240));
    r = await call('admin', 'GET', `/api/admin/orders/${byCheapest.id}`, undefined, HILLS);
    check("its page offers both partners, the cheaper first by the shop's way", r.json.sending.cheapest === true && r.json.sending.partners.map((p) => p.key).join() === 'delhivery,shadowfax'
      && r.json.sending.partners[1].locations === false && r.json.sending.partners[1].usual === '', JSON.stringify(r.json.sending));
    r = await call('admin', 'GET', `/api/admin/orders/${byCheapest.id}/rates`, undefined, HILLS);
    const cheapParcel = r.json.parcels[0];
    check('the courier rates show what each partner asks for the parcel, and mark the cheaper', r.status === 200 && r.json.by_cheapest === true && cheapParcel.cheapest === 'shadowfax'
      && cheapParcel.direct.shadowfax.charge === 3000 && cheapParcel.direct.delhivery.charge === 3500 && r.json.partners.shadowfax.made_up === true, JSON.stringify(r.json).slice(0, 400));
    r = await call('admin', 'GET', '/api/admin/shipping/partner/shadowfax/locations', undefined, HILLS);
    check('Shadowfax has no pickup locations to list', r.status === 200 && r.json.listed === false && r.json.locations.length === 0 && r.json.login === false, JSON.stringify(r.json));
    r = await call('admin', 'POST', `/api/admin/orders/${byCheapest.id}/shipment/direct`, { key: cheapParcel.key, partner: 'cheapest', location: { name: 'Main Pickup One' } }, HILLS);
    const cheapShipment = (r.json.shipments || [])[0] || {};
    check('booking "the cheaper" (in test) books Shadowfax, from the pickup point, with a TEST tracking number and its price, and ships the order', r.status === 200 && cheapShipment.method === 'shadowfax'
      && cheapShipment.courier === 'Shadowfax' && cheapShipment.partner_location === '' && /^TEST/.test(cheapShipment.awb) && cheapShipment.charge === 3000 && cheapShipment.partner === true && r.json.status === 'shipped',
    JSON.stringify(r.json).slice(0, 300));
    r = await call('admin', 'POST', `/api/admin/orders/${byCheapest.id}/shipment/direct`, { key: cheapParcel.key, partner: 'cheapest' }, HILLS);
    check('…and is not booked twice', r.status === 422 && /already/.test(r.json.error || ''), JSON.stringify(r.json));
    r = await call('admin', 'GET', `/api/admin/orders/${byCheapest.id}/shipment/track?awb=${cheapShipment.awb}`, undefined, HILLS);
    check('its tracking is made up in test, with Shadowfax', r.status === 200 && /test/i.test(r.json.status) && /Shadowfax/.test(r.json.events[0].text), JSON.stringify(r.json));
    r = await call('hills', 'GET', `/api/orders/${byCheapest.token}/track?awb=${cheapShipment.awb}`);
    check('…and the customer follows it from the order page', r.status === 200 && /Shadowfax/.test((r.json.events || [])[0]?.text || ''), JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/shipping/partner/shadowfax/status', undefined, HILLS);
    check('Shadowfax’s connection check says the token is still to be added', r.status === 200 && r.json.test === true && /SHADOWFAX_TOKEN/.test(r.json.message), JSON.stringify(r.json));
    const byDelhiveryToo = await placeCourierOrder();
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhiveryToo.id}/shipment/direct`, { partner: 'delhivery' }, HILLS);
    check('the dearer partner can still be booked by choice', r.status === 200 && r.json.shipments[0].method === 'delhivery' && r.json.shipments[0].charge === 3500, JSON.stringify(r.json.shipments || r.json).slice(0, 200));

    // Each courier's own pickup point (asked for on 23 Dec 2026: "Pick Points need to choose for each
    // couriers"), and the courier chosen before approving, booked on approval with its pickup asked
    // for ("Approval before need to choose courier also after approve automatically booking need to
    // create and pickup also need to schedule"). Made up in test: Shadowfax collects nothing from PIN
    // codes starting with 68.
    r = await call('admin', 'POST', '/api/admin/pickups', { name: 'Kumily shed', address: 'Spice market road', pincode: '685509', city: 'Kumily', state: 'Kerala', location: 'Kumily shed' }, HILLS);
    const shed = r.json;
    let honeyPoint = null;
    await inDb(async () => {
      const { col } = require('../src/config/db');
      honeyPoint = (await col('products').findOne({ id: courierHoney.id })).pickup_id ?? null;
      await col('products').updateOne({ id: courierHoney.id }, { $set: { pickup_id: shed.id } });
    });
    const fromShed = await quoteTo('600001');
    check('a parcel from a pickup point Shadowfax does not collect from is charged at the other partner’s price', r.status === 201 && fromShed.serviceable === true && fromShed.parcels[0].courier === 'Delhivery'
      && fromShed.parcels[0].compared.find((c) => c.partner === 'shadowfax').serviceable === false, JSON.stringify(fromShed.parcels).slice(0, 400));
    r = await saveCouriers({ courier_points: { shadowfax: 99999 } });
    check('a courier’s pickup point is one of the shop’s', r.status === 422 && !!r.json.errors.courier_points, JSON.stringify(r.json));
    r = await saveCouriers({ courier_points: { shadowfax: point.id, delhivery: '' } });
    const pointsSaved = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.courier_points;
    check('Shadowfax can have a pickup point of its own', r.status === 200 && pointsSaved.shadowfax === point.id && !('delhivery' in pointsSaved), JSON.stringify([r.json, pointsSaved]));
    const viaOoty = await quoteTo('600001');
    const shadowfaxAsked = viaOoty.parcels[0].compared.find((c) => c.partner === 'shadowfax');
    check('…and checkout prices Shadowfax from there: cheaper than Delhivery from the parcel’s own point', viaOoty.parcels[0].courier === 'Shadowfax' && viaOoty.charge === 4000 && shadowfaxAsked.from === '643001'
      && viaOoty.parcels[0].compared.find((c) => c.partner === 'delhivery').charge === 5500, JSON.stringify(viaOoty.parcels).slice(0, 400));

    const placeUnapproved = async () => {
      const made = await call('hills', 'POST', '/api/checkout', { address_id: shopperAddress, items: [{ id: courierHoney.id, qty: 1 }] }, { Origin: URLS.hills });
      const paid = await call('hills', 'POST', `/api/pay/mock/${made.json.token}`);
      return { ...paid.json, token: made.json.token };
    };
    const toChoose = await placeUnapproved();
    r = await call('admin', 'GET', `/api/admin/orders/${toChoose.id}`, undefined, HILLS);
    const chooseKey = r.json.shipments[0].key;
    check('before approval, an order’s parcel is to be booked the shop’s way (the cheaper partner), and its page lists the pickup points to choose from', r.json.status === 'processing' && r.json.shipments[0].choice.method === 'cheapest'
      && r.json.shipments[0].choice.chosen === false && r.json.sending.points.map((p) => p.id).includes(shed.id) && r.json.sending.courier_points.shadowfax === point.id, JSON.stringify([r.json.shipments[0].choice, r.json.sending.points]));
    r = await call('admin', 'GET', `/api/admin/orders/${toChoose.id}/rates`, undefined, HILLS);
    check('its courier rates price each partner from where it collects', r.json.parcels[0].direct.shadowfax.from.pincode === '643001' && r.json.parcels[0].direct.shadowfax.from.elsewhere === true
      && r.json.parcels[0].direct.delhivery.from.pincode === '685509' && r.json.parcels[0].cheapest === 'shadowfax', JSON.stringify(r.json.parcels[0].direct));
    const badChoices = await Promise.all([{ key: chooseKey, method: 'dtdc' }, { key: chooseKey, method: 'shadowfax', pickup_id: 99999 }, { key: 'nowhere', method: 'shadowfax' }]
      .map((body) => call('admin', 'PUT', `/api/admin/orders/${toChoose.id}/shipment/choice`, body, HILLS)));
    check('a courier or pickup point that is not the shop’s cannot be chosen', badChoices.map((x) => x.status).join() === '422,422,404', badChoices.map((x) => `${x.status} ${x.json.error}`).join(' | '));
    r = await call('admin', 'PUT', `/api/admin/orders/${toChoose.id}/shipment/choice`, { key: chooseKey, method: 'shadowfax', pickup_id: shed.id }, HILLS);
    check('the courier and the pickup point it collects from are chosen before approving', r.status === 200 && r.json.status === 'processing' && r.json.shipments[0].choice.method === 'shadowfax'
      && r.json.shipments[0].choice.pickup_id === shed.id && r.json.shipments[0].choice.chosen === true, JSON.stringify(r.json.shipments && r.json.shipments[0]));
    r = await call('admin', 'PUT', `/api/admin/orders/${toChoose.id}/status`, { status: 'ready', book: true }, HILLS);
    check('approving books it: one that cannot be booked leaves the order approved, with why', r.status === 200 && r.json.status === 'ready' && r.json.booking.length === 1 && r.json.booking[0].booked === false
      && /Shadowfax does not deliver from 685509/.test(r.json.booking[0].error) && /685509/.test(r.json.shipments[0].choice.error), JSON.stringify([r.json.booking, r.json.shipments && r.json.shipments[0].choice]));
    r = await call('admin', 'PUT', `/api/admin/orders/${toChoose.id}/shipment/choice`, { key: chooseKey, method: 'shadowfax' }, HILLS);
    check('choosing again clears it', r.status === 200 && r.json.shipments[0].choice.error === '' && r.json.shipments[0].choice.pickup_id === null, JSON.stringify(r.json.shipments && r.json.shipments[0].choice));
    r = await call('admin', 'POST', `/api/admin/orders/${toChoose.id}/shipment/direct`, { key: chooseKey, partner: 'shadowfax' }, HILLS);
    check('booking Shadowfax then collects from its own pickup point', r.status === 200 && r.json.shipments[0].method === 'shadowfax' && r.json.shipments[0].collect_point === 'Main' && r.json.shipments[0].charge === 3000, JSON.stringify(r.json.shipments || r.json).slice(0, 300));
    check('a Shadowfax booking is cancelled in Shadowfax 360, then freed here', r.json.shipments[0].cancel === 'here', JSON.stringify(r.json.shipments[0]).slice(0, 200));
    r = await call('admin', 'POST', `/api/admin/orders/${toChoose.id}/shipment/cancel`, { key: chooseKey }, HILLS);
    check('…so it is not cancelled from here without saying it was cancelled there', r.status === 422 && /own panel/.test(r.json.error || ''), JSON.stringify(r.json));
    r = await call('admin', 'POST', `/api/admin/orders/${toChoose.id}/shipment/cancel`, { key: chooseKey, here_only: true }, HILLS);
    check('…and once it was, the parcel is freed here', r.status === 200 && !r.json.shipments[0].awb && r.json.shipments[0].method === null && r.json.cancelled_bookings.length === 1 && r.json.cancelled_bookings[0].with_courier === false,
      JSON.stringify([r.json.shipments && r.json.shipments[0], r.json.cancelled_bookings]).slice(0, 300));
    check('…a parcel no longer booked has nothing to cancel, nor has a parcel the order does not have', (await call('admin', 'POST', `/api/admin/orders/${toChoose.id}/shipment/cancel`, { key: chooseKey, here_only: true }, HILLS)).status === 422
      && (await call('admin', 'POST', `/api/admin/orders/${toChoose.id}/shipment/cancel`, { key: 'pickup-999999' }, HILLS)).status === 404);

    const approveBooks = await placeUnapproved();
    r = await call('admin', 'PUT', `/api/admin/orders/${approveBooks.id}/status`, { status: 'ready', book: true }, HILLS);
    const autoBooked = (r.json.shipments || [])[0] || {};
    check('approving books the shop’s way when nothing was chosen: the cheaper partner, Shadowfax from its pickup point, and the order is shipped', r.status === 200 && r.json.booking[0].booked === true
      && autoBooked.method === 'shadowfax' && autoBooked.collect_point === 'Main' && /^TEST/.test(autoBooked.awb) && autoBooked.charge === 3000 && r.json.status === 'shipped', JSON.stringify([r.json.booking, autoBooked]).slice(0, 400));
    const byChosenCourier = await placeUnapproved();
    r = await call('admin', 'GET', `/api/admin/orders/${byChosenCourier.id}`, undefined, HILLS);
    await call('admin', 'PUT', `/api/admin/orders/${byChosenCourier.id}/shipment/choice`, { key: r.json.shipments[0].key, method: 'shiprocket', courier_id: air.id, courier: air.name }, HILLS);
    r = await call('admin', 'PUT', `/api/admin/orders/${byChosenCourier.id}/status`, { status: 'ready', book: true }, HILLS);
    check('…or the Shiprocket courier chosen from the rates before approving', r.status === 200 && r.json.booking[0].booked === true && r.json.shipments[0].method === 'shiprocket' && r.json.shipments[0].courier_id === air.id && !!r.json.shipments[0].awb,
      JSON.stringify([r.json.booking, r.json.shipments && r.json.shipments[0]]).slice(0, 400));
    const approveOnly = await placeUnapproved();
    r = await call('admin', 'PUT', `/api/admin/orders/${approveOnly.id}/status`, { status: 'ready' }, HILLS);
    check('approving without booking (an order’s row in the list) books nothing', r.status === 200 && r.json.status === 'ready' && !r.json.booking && !r.json.shipments[0].awb, JSON.stringify(r.json.shipments && r.json.shipments[0]));
    await saveCouriers({ courier_points: { delhivery: shed.id } });
    await inDb(async () => {
      const { col } = require('../src/config/db');
      await col('products').updateOne({ id: courierHoney.id }, { $set: { pickup_id: honeyPoint } });
      await col('pickups').deleteOne({ id: shed.id });
    });
    r = await saveCouriers({ courier_points: { delhivery: shed.id }, default_weight: 500 });
    const afterGone = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.courier_points;
    check('a courier’s pickup point deleted since never stops the settings being saved: it is dropped', r.status === 200 && !('delhivery' in afterGone), JSON.stringify([r.json.errors || r.status, afterGone]));
    await saveCouriers({ courier_points: {} });
    await saveCouriers({ delivery_mode: 'delhivery', delhivery_mode: 'express' });

    // Shiprocket turned off for the shop (Agro's way: "disable shiprocket"): its parcels go with
    // Delhivery, or another way, and nothing is booked through Shiprocket
    r = await saveCouriers({ delivery_mode: 'shiprocket', shiprocket: false });
    check('Shiprocket cannot charge delivery once turned off', r.status === 422 && /turned off/.test(r.json.errors.delivery_mode || ''), JSON.stringify(r.json));
    r = await saveCouriers({ delivery_mode: 'delhivery', shiprocket: false });
    const offSettings = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
    check('Shiprocket is turned off for the shop', r.status === 200 && offSettings.shiprocket === false && offSettings.delivery_mode === 'delhivery', JSON.stringify(r.json));
    const byDelhiveryOnly = await placeCourierOrder();
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhiveryOnly.id}`, undefined, HILLS);
    check("the order's page offers Delhivery and not Shiprocket", r.json.sending.shiprocket === false && r.json.sending.partners.map((p) => p.key).join() === 'delhivery', JSON.stringify(r.json.sending));
    r = await call('admin', 'GET', `/api/admin/orders/${byDelhiveryOnly.id}/rates`, undefined, HILLS);
    const onlyParcel = r.json.parcels[0];
    check("the courier rates are Delhivery's alone, without asking Shiprocket", r.status === 200 && r.json.shiprocket === false && !onlyParcel.card && !onlyParcel.error && onlyParcel.direct.delhivery.serviceable === true, JSON.stringify(r.json).slice(0, 300));
    const refusedWays = await Promise.all([
      call('admin', 'POST', `/api/admin/orders/${byDelhiveryOnly.id}/shipment`, { key: onlyParcel.key }, HILLS),
      call('admin', 'POST', `/api/admin/orders/${byDelhiveryOnly.id}/shipment/awb`, { key: onlyParcel.key, courier_id: 1 }, HILLS),
      call(HOUSE, 'POST', `/api/seller/orders/${byDelhiveryOnly.id}/shipment/awb`, { key: onlyParcel.key }),
      call('admin', 'GET', '/api/admin/shipping/couriers', undefined, HILLS),
      call('admin', 'GET', '/api/admin/shipping/calculator?from=643001&to=600001&weight=0.5', undefined, HILLS),
      call('admin', 'GET', '/api/admin/shipping/pickups', undefined, HILLS),
    ]);
    check('nothing is booked through Shiprocket, nor its couriers, rate calculator or pickup addresses asked for', refusedWays.every((x) => x.status === 422 && /turned off/.test(x.json.error || '')), refusedWays.map((x) => `${x.status} ${x.json.error}`).join(' | '));
    r = await call('admin', 'GET', '/api/admin/shipping/status', undefined, HILLS);
    check("Shiprocket's connection check says it is turned off", r.status === 200 && r.json.off === true, JSON.stringify(r.json));
    r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=600001&weight=400', undefined, HILLS);
    check("Settings' rate tester asks Delhivery", r.status === 200 && r.json.partner === 'delhivery', JSON.stringify(r.json));
    r = await call('admin', 'POST', `/api/admin/orders/${byDelhiveryOnly.id}/shipment/direct`, { key: onlyParcel.key, partner: 'delhivery', location: { name: 'Delhi Shed', pincode: '110001' } }, HILLS);
    check('…and the parcel is booked with Delhivery, priced from the PIN code of the pickup location chosen', r.status === 200 && r.json.shipments[0].method === 'delhivery' && r.json.status === 'shipped'
      && r.json.shipments[0].partner_location === 'Delhi Shed' && r.json.shipments[0].charge > onlyParcel.direct.delhivery.charge, JSON.stringify(r.json.shipments).slice(0, 300));
    r = await saveCouriers({ delivery_mode: 'flat', shiprocket: false });
    r = await call('admin', 'GET', '/api/admin/shipping/rate?from=643001&to=600001&weight=400', undefined, HILLS);
    check('…which the rate tester asks even while a fixed fee is charged', r.status === 200 && r.json.partner === 'delhivery', JSON.stringify(r.json));
    await inDb(async () => {
      const { col } = require('../src/config/db');
      await col('settings').updateOne({ _id: 'hills:delivery_mode' }, { $set: { value: 'shiprocket' } });
    });
    r = await call('hills', 'GET', '/api/store');
    check('a shop charging by Shiprocket when it was turned off charges its fixed fee', r.json.settings.shiprocket === false && r.json.settings.delivery_mode === 'flat', JSON.stringify({ s: r.json.settings.shiprocket, d: r.json.settings.delivery_mode }));
    r = await saveCouriers({ shiprocket: true });
    check('Shiprocket is turned back on', r.status === 200 && (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.shiprocket === true, JSON.stringify(r.json));

    // As it was: Shiprocket's way, every courier, Delhivery's settings back to their defaults
    await saveCouriers({ delivery_mode: before.delivery_mode, shiprocket: true, couriers: [], courier_rule: 'cheapest', delhivery_mode: 'surface', delhivery_warehouse: '', free_shipping_over: (before.free_shipping_over / 100).toFixed(2) });
    await inDb(async () => {
      const { col } = require('../src/config/db');
      await col('settings').deleteMany({ _id: { $in: ['hills:delhivery_mode', 'hills:delhivery_warehouse'] } });
      await col('products').updateOne({ id: courierHoney.id }, { $set: { active: 0 } });
    });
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

  await checkSalesInbox();
  await checkLiveStart();
  await checkAgroRefresh();
  await checkHillsCleared();
  await checkFreshStart();
  await checkPasswordReset();
  await checkProductTexts();
  await checkMailServer();
  await checkShopChannels();
  await checkDelhiveryApi();
  await checkShadowfaxApi();
  checkSetEnv();
  checkModes();
  checkInvoiceSheets();
  await checkHouseGstin();
  await checkDeleteTestOrders(HILLS);
  // Last: it clears the orders the checks above made
  await checkClearOrders();
  await checkGoogleSignIn();
  await checkStockCleared();
}

// ---- A date filter on the lists, days of one's own on the dashboards, what was spent on each kind
// of expense, and the GST on sellers' commission in Settings (asked for on 31 Dec 2026) ----
async function checkPeriods(store) {
  const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const days = (from, to) => `from=${from}&to=${to}`;
  const LONG_AGO = days('2020-01-01', '2020-01-31');
  let r = await call('admin', 'POST', '/api/admin/expenses', { category: 'phone', payee: 'Phone company', amount: '250', gst: '45', method: 'upi', day: today }, store);
  const phoneBill = r.json;
  check('(an expense of today to count)', r.status === 201 && phoneBill.total === 29500, JSON.stringify(r.json));

  for (const [name, url] of [['orders', '/api/admin/orders?filter=all&page=0'], ['sales outside the website', '/api/admin/sales?page=0'], ['purchases', '/api/admin/purchases?page=0'],
    ['expenses', '/api/admin/expenses?page=0'], ['stock movements', '/api/admin/stock/moves?page=0']]) {
    const all = (await call('admin', 'GET', url, undefined, store)).json;
    const old = (await call('admin', 'GET', `${url}&${LONG_AGO}`, undefined, store)).json;
    // The day of a row there is (orders have no day of their own: today's)
    const day = (all.rows && all.rows[0] && all.rows[0].day) || today;
    const now = (await call('admin', 'GET', `${url}&${days(day, day)}`, undefined, store)).json;
    check(`the ${name} list shows only the days chosen`, all.total > 0 && old.total === 0 && old.rows.length === 0 && old.all === all.all && now.total > 0 && now.total <= all.total,
      JSON.stringify([all.total, all.all, old.total, old.all, now.total]));
  }

  r = await call('admin', 'GET', `/api/admin/dashboard/period?days=custom&${days(today, today)}`, undefined, store);
  check("the dashboard shows days of one's own, a point a day", r.status === 200 && r.json.days === 'custom' && r.json.from === today && r.json.to === today && r.json.series.length === 1
    && r.json.series[0].day === today && typeof r.json.orders === 'number', JSON.stringify({ ...r.json, series: (r.json.series || []).length }).slice(0, 300));
  r = await call('admin', 'GET', `/api/admin/dashboard/period?days=custom&from=2020-01-31&to=2020-01-01`, undefined, store);
  check('…the earlier day first, however they were chosen, with nothing sold then', r.status === 200 && r.json.from === '2020-01-01' && r.json.to === '2020-01-31' && r.json.series.length === 31 && r.json.orders === 0 && r.json.revenue === 0,
    JSON.stringify({ ...r.json, series: (r.json.series || []).length }).slice(0, 300));
  check('…both days asked for', (await call('admin', 'GET', `/api/admin/dashboard/period?days=custom&from=${today}`, undefined, store)).status === 422);
  r = await call('seller', 'GET', `/api/seller/dashboard/period?days=custom&${LONG_AGO}`);
  check("the seller's dashboard too", r.status === 200 && r.json.days === 'custom' && r.json.series.length === 31 && r.json.orders === 0, JSON.stringify({ ...r.json, series: (r.json.series || []).length }).slice(0, 300));
  check('…both days asked for', (await call('seller', 'GET', '/api/seller/dashboard/period?days=custom')).status === 422);

  r = await call('admin', 'GET', `/api/admin/expenses/categories?${days(today, today)}`, undefined, store);
  const phone = (r.json.categories || []).find((c) => c.category === 'phone');
  check('the Expenses page adds up what was spent on each kind on the days chosen, the most first', r.status === 200 && !!phone && phone.label === 'Phone and internet' && phone.count === 1 && phone.total === 29500
    && phone.amount === 25000 && phone.gst === 4500 && r.json.total === r.json.categories.reduce((total, c) => total + c.total, 0) && r.json.count === r.json.categories.reduce((total, c) => total + c.count, 0)
    && r.json.gst === r.json.categories.reduce((total, c) => total + c.gst, 0) && r.json.categories.every((c, n, list) => !n || list[n - 1].total >= c.total), JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/expenses/categories?${LONG_AGO}`, undefined, store);
  check('…nothing on days with none', r.status === 200 && r.json.categories.length === 0 && r.json.total === 0 && r.json.count === 0);
  await call('admin', 'DELETE', `/api/admin/expenses/${phoneBill.id}`, undefined, store);

  const settingsNow = (await call('admin', 'GET', '/api/admin/settings', undefined, store)).json;
  check('sellers pay 18% GST on the commission unless the shop sets another rate', settingsNow.commission_gst_rate === 18, JSON.stringify(settingsNow.commission_gst_rate));
  const resave = (change) => call('admin', 'PUT', '/api/admin/settings', { ...settingsNow, shipping_fee: (settingsNow.shipping_fee / 100).toFixed(2), free_shipping_over: (settingsNow.free_shipping_over / 100).toFixed(2), ...change }, store);
  r = await resave({ commission_gst_rate: '150' });
  check('…a rate between 0 and 100', r.status === 422 && !!r.json.errors && !!r.json.errors.commission_gst_rate, JSON.stringify(r.json));
  r = await resave({ commission_gst_rate: '12' });
  check('…which the admin changes in Settings', r.status === 200 && (await call('admin', 'GET', '/api/admin/settings', undefined, store)).json.commission_gst_rate === 12, `${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  await resave({ commission_gst_rate: '18' });
  r = await call('admin', 'GET', `/api/admin/accounts/report?${days('2026-01-01', today)}`, undefined, store);
  check("the accounts count the GST added on sellers' commission in the GST collected", r.status === 200 && typeof r.json.gst.commission === 'number' && r.json.gst.output >= r.json.gst.commission, JSON.stringify(r.json.gst));
}

// The Stock page's records made while trying it out go once, when the update starts (asked for on
// 31 Dec 2026), each product's stock staying as it is. Last: it empties the Stock page.
async function checkStockCleared() {
  let before; let cleared; let after; let again; let flag; let stockBefore; let stockAfter;
  await inDb(async () => {
    const { col } = require('../src/config/db');
    const Setting = require('../src/models/settingModel');
    const Stock = require('../src/models/stockModel');
    const counts = () => Promise.all(['stock_items', 'packings', 'stock_moves'].map((name) => col(name).countDocuments()));
    const productStock = async () => JSON.stringify(await col('products').find({}, { projection: { _id: 0, id: 1, stock: 1 } }).sort({ id: 1 }).toArray());
    await col('settings').deleteOne({ _id: 'stock_samples_cleared' });
    await col('stock_items').insertOne({ id: 990001, store: 'hills', name: 'Sample loose tea', unit: 'g', stock: 5000, cost: 1 });
    await col('packings').insertOne({ id: 990001, store: 'hills', item_id: 990001 });
    await col('stock_moves').insertOne({ id: 990001, store: 'hills', type: 'purchase', qty: 5000 });
    before = await counts();
    stockBefore = await productStock();
    cleared = await Stock.clearSamplesOnce();
    after = await counts();
    stockAfter = await productStock();
    flag = await Setting.get('stock_samples_cleared');
    await col('stock_moves').insertOne({ id: 990002, store: 'hills', type: 'purchase', qty: 1 });
    again = await Stock.clearSamplesOnce();
  });
  check("the Stock page's loose stock, packing materials, packings and movements go, each product's stock staying", before.every((n) => n > 0) && after.every((n) => n === 0)
    && cleared.items === before[0] && cleared.packings === before[1] && cleared.moves === before[2] && stockAfter === stockBefore && flag === '1', JSON.stringify({ before, cleared, after }));
  check('…once only: what is recorded after stays', again === null);
}

// "Continue with Google" (services/googleService.js, accountController): the browser goes to Google
// and comes back to the shop's callback with a code, which the server swaps for the Google account
// Reminders of a cart or wishlist left behind (services/reminderService.js), with the server looking
// for them every second (REMINDER_CHECK_SECONDS), with a new customer of the hills shop who has not
// ordered yet (a paid order after the cart last changed stops its reminder). `honey`: a product of that
// shop on sale.
async function checkReminders(honey) {
  const BUYER = 'hills.localhost';
  const email = 'keeper@example.test';
  const HILLS = { 'X-Store': 'hills' };
  const AGRO = { 'X-Store': 'agro' };
  const crypto = require('crypto');
  const ago = (hours) => new Date(Date.now() - hours * 3600000).toISOString().slice(0, 19).replace('T', ' ');
  const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
  const setCustomer = (id, values) => inDb(async () => { await require('../src/config/db').col('customers').updateOne({ id }, values); });
  const reminders = async (event, id) => (await messagesWhere({ event, customer_id: id })).length;
  // Turns the two reminders on or off in the hills shop, keeping its other choices as they are
  const switchReminders = async (cart, wishlist, timing = { cart_hours: 24, wishlist_days: 7 }) => {
    const notes = (await call('admin', 'GET', '/api/admin/notifications', undefined, HILLS)).json;
    const on = Object.fromEntries(notes.events.map((e) => [e.key, { ...e.on }]));
    on.cart_reminder = { email: cart };
    on.wishlist_reminder = { email: wishlist };
    return call('admin', 'PUT', '/api/admin/notifications', { on, alert: notes.alert, timing }, HILLS);
  };

  let r = await call(BUYER, 'POST', '/api/account/register', { name: 'Cart Keeper', email, password: 'keeper-password' });
  const me = r.json.customer || {};
  check('a customer gets reminders of their cart and wishlist until they stop them', r.status === 201 && me.reminders === true, JSON.stringify(r.json));
  // The honey twice, a product the shop does not have, and the honey in the wishlist
  r = await call(BUYER, 'PUT', '/api/account/saved', { cart: { [honey.id]: 2, '987654:1': 1 }, wishlist: [honey.id] });
  check('…who keeps a cart and a wishlist', r.status === 200, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/customers/${me.id}`, undefined, HILLS);
  const saved = r.json.saved || {};
  const honeyLine = saved.cart && saved.cart.lines.find((line) => line.product_id === honey.id);
  const gone = saved.cart && saved.cart.lines.find((line) => line.key === '987654:1');
  check("the customer's page in the admin shows their cart line by line, what is not for sale too, and their wishlist", r.status === 200 && saved.cart.lines.length === 2
    && honeyLine && honeyLine.available === true && honeyLine.wanted === 2 && gone && gone.available === false && gone.why === 'not_sold'
    && saved.cart.value === honeyLine.price * honeyLine.quantity && saved.cart.value > 0 && saved.wishlist.items.length === 1 && saved.wishlist.items[0].product_id === honey.id
    && saved.cart.reminded_at === null && saved.reminders === true && !!saved.cart.saved_at, JSON.stringify(saved));
  r = await call('admin', 'GET', '/api/admin/carts', undefined, HILLS);
  const row = (r.json || []).find((x) => x.id === me.id);
  check('admin › Carts & wishlists lists them, with what the cart comes to', r.status === 200 && row && row.cart.lines === 2 && row.cart.available === 1 && row.cart.items === 3
    && row.cart.value === saved.cart.value && row.wishlist.count === 1 && row.wishlist.available === 1 && row.reminders === true && row.changed_at === saved.cart.saved_at, JSON.stringify(row));
  check("…each shop's own customers only", r.status === 200 && !((await call('admin', 'GET', '/api/admin/carts', undefined, AGRO)).json || []).some((x) => x.id === me.id));

  // ---- Sent by themselves, once turned on ----
  await setCustomer(me.id, { $set: { cart_saved_at: ago(30) } });
  await pause(2500);
  let notes = (await call('admin', 'GET', '/api/admin/notifications', undefined, HILLS)).json;
  check('cart and wishlist reminders are off until the admin turns them on', (await reminders('cart_reminder', me.id)) === 0
    && notes.events.find((e) => e.key === 'cart_reminder').on.email === false && notes.events.find((e) => e.key === 'wishlist_reminder').on.email === false, JSON.stringify(notes.events.filter((e) => /reminder/.test(e.key))));
  check('…and go 24 hours after a cart last changed, 7 days after a wishlist did, unless the admin says otherwise', notes.timing.cart_hours === 24 && notes.timing.wishlist_days === 7
    && notes.timing_limits.cart_hours[1] === 168, JSON.stringify(notes.timing));
  r = await switchReminders(true, false, { cart_hours: 0, wishlist_days: 7.5 });
  check('…in whole hours and days within their limits', r.status === 422 && !!r.json.errors.cart_hours && !!r.json.errors.wishlist_days, JSON.stringify(r.json));
  r = await switchReminders(true, false);
  check('the admin turns cart reminders on, and the other messages stay as they were', r.status === 200 && r.json.events.find((e) => e.key === 'cart_reminder').on.email === true
    && r.json.events.find((e) => e.key === 'wishlist_reminder').on.email === false && r.json.alert === notes.alert
    && JSON.stringify(r.json.events.filter((e) => !/reminder/.test(e.key)).map((e) => e.on)) === JSON.stringify(notes.events.filter((e) => !/reminder/.test(e.key)).map((e) => e.on)), JSON.stringify(r.json.events.map((e) => [e.key, e.on])));
  const first = await waitForMessages({ event: 'cart_reminder', customer_id: me.id });
  check('a cart left 30 hours is reminded of by itself, from the registration and offers mailbox', first.length === 1 && first[0].to === email && first[0].sender === 'offers'
    && /^You left something in your cart at /.test(first[0].subject) && first[0].status === 'logged' && first[0].store === 'hills', JSON.stringify(first));
  await pause(2500);
  check('…once', (await reminders('cart_reminder', me.id)) === 1);
  await call(BUYER, 'PUT', '/api/account/saved', { cart: { [honey.id]: 1, '987654:1': 1 } });
  await pause(2000);
  check('a cart that changed is not reminded of again straight away', (await reminders('cart_reminder', me.id)) === 1);
  await setCustomer(me.id, { $set: { cart_saved_at: ago(25), cart_reminded_at: ago(26) } });
  check('…but again once it has waited the hours set', (await waitForMessages({ event: 'cart_reminder', customer_id: me.id }, 2)).length === 2);
  await setCustomer(me.id, { $set: { cart_saved_at: ago(24 * 8), cart_reminded_at: ago(24 * 9) } });
  await pause(2500);
  check('a cart that changed more than 7 days ago is not reminded of (turning reminders on does not write to everyone who ever left one)', (await reminders('cart_reminder', me.id)) === 2);
  await inDb(async () => { await require('../src/config/db').col('orders').insertOne({ id: 990001, store: 'hills', customer_id: me.id, payment_status: 'paid', status: 'processing', order_no: 'REMIND-TEST', created_at: ago(1), total: 0 }); });
  await setCustomer(me.id, { $set: { cart_saved_at: ago(25), cart_reminded_at: ago(26) } });
  await pause(2500);
  check('nor one the customer has ordered and paid since it changed', (await reminders('cart_reminder', me.id)) === 2);
  await setCustomer(me.id, { $set: { cart_saved_at: ago(40), cart_reminded_at: ago(30) } });
  await inDb(async () => { await require('../src/config/db').col('orders').deleteOne({ id: 990001 }); });

  r = await switchReminders(true, true);
  await setCustomer(me.id, { $set: { wishlist_saved_at: ago(24 * 8), cart_reminded_at: ago(2) } });
  await pause(2500);
  check('no wishlist reminder within a day of another reminder', r.status === 200 && (await reminders('wishlist_reminder', me.id)) === 0);
  await setCustomer(me.id, { $set: { cart_reminded_at: ago(30) } });
  const wished = await waitForMessages({ event: 'wishlist_reminder', customer_id: me.id });
  check('a wishlist left 8 days is reminded of by itself', wished.length === 1 && /^Still thinking about these\? Your wishlist at /.test(wished[0].subject) && wished[0].sender === 'offers', JSON.stringify(wished));
  await pause(2000);
  check('…once', (await reminders('wishlist_reminder', me.id)) === 1 && (await reminders('cart_reminder', me.id)) === 2);
  r = await switchReminders(false, false);
  check('the admin turns them off again', r.status === 200 && r.json.events.filter((e) => /reminder/.test(e.key)).every((e) => e.on.email === false));

  // ---- What a reminder says ----
  let message;
  await inDb(async () => {
    const before = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = 'test-only-secret';
    try {
      const notify = require('../src/services/notifyService');
      const shop = await notify.shopOf('hills');
      message = notify.reminderEmail('cart', { ...me, store: 'hills' }, [{ name: 'Wild Hill Honey', unit: '250 g', price: 45000, quantity: 2, image: 'honey jar.jpg' }], shop);
    } finally {
      process.env.SESSION_SECRET = before;
    }
  });
  const remindToken = crypto.createHmac('sha256', 'test-only-secret').update(`reminders:${me.id}`).digest('hex').slice(0, 32);
  const offersToken = crypto.createHmac('sha256', 'test-only-secret').update(`unsubscribe:${me.id}`).digest('hex').slice(0, 32);
  check('a cart reminder lists what is in the cart with its small photo, and its total', message.html.includes('Wild Hill Honey') && message.html.includes('/uploads/w/160/honey%20jar.jpg')
    && message.html.includes('₹900.00') && message.text.includes('Items total'), message.text);
  check('…its button goes through signing in, which brings back the cart kept with the account', message.html.includes('/login?next=%2Fcart'), message.text);
  check('…and it has a link of its own that stops reminders, also for the email program’s own button', message.html.includes(`c=${me.id}&amp;t=${remindToken}&amp;what=reminders`) && message.html.includes('Stop these reminders')
    && message.headers['List-Unsubscribe'].includes(`t=${remindToken}&what=reminders`) && message.headers['List-Unsubscribe-Post'] === 'List-Unsubscribe=One-Click' && message.sender === 'offers', message.headers['List-Unsubscribe']);

  // ---- Stopped by the customer ----
  r = await call(BUYER, 'POST', '/api/unsubscribe', { c: me.id, t: offersToken, what: 'reminders' });
  check('the unsubscribe link of an offer cannot stop reminders', r.status === 400 && (await call(BUYER, 'GET', '/api/account')).json.customer.reminders === true, r.status);
  const offersBefore = (await call(BUYER, 'GET', '/api/account')).json.customer.offers;
  r = await call(BUYER, 'POST', '/api/unsubscribe', { c: me.id, t: remindToken });
  check('…nor the reminders’ link offers', r.status === 400 && (await call(BUYER, 'GET', '/api/account')).json.customer.offers === offersBefore, r.status);
  r = await call(BUYER, 'POST', '/api/unsubscribe', { c: me.id, t: remindToken, what: 'reminders' });
  let account = (await call(BUYER, 'GET', '/api/account')).json.customer;
  check('the link in a reminder stops reminders, and leaves offers as they were', r.status === 200 && account.reminders === false && account.offers === offersBefore, JSON.stringify(account));
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'cart' }, HILLS);
  check('…so the admin cannot send them one either, and is told why', r.status === 409 && /asked not to get these reminders/.test(r.json.error)
    && ((await call('admin', 'GET', '/api/admin/carts', undefined, HILLS)).json || []).find((x) => x.id === me.id).reminders === false, JSON.stringify(r.json));
  r = await call(BUYER, 'PUT', '/api/account', { name: me.name, phone: me.phone || '', reminders: true });
  check('the customer turns them back on in their account', r.status === 200 && r.json.customer.reminders === true, JSON.stringify(r.json));
  r = await call(BUYER, 'POST', `/api/unsubscribe/one-click?c=${me.id}&t=${remindToken}&what=reminders`, undefined, { 'X-Requested-With': '' });
  check("…and the email program's own unsubscribe button stops them too", r.status === 200 && (await call(BUYER, 'GET', '/api/account')).json.customer.reminders === false, `${r.status} ${JSON.stringify(r.json)}`);
  await call(BUYER, 'PUT', '/api/account', { name: me.name, phone: me.phone || '', reminders: true });

  // ---- Sent by hand ----
  const before = await reminders('cart_reminder', me.id);
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'cart' }, HILLS);
  check('the admin sends a cart reminder by hand, whatever the switches say', r.status === 200 && r.json.ok === true && r.json.logged === true && /Logged only/.test(r.json.message)
    && !!r.json.saved.cart.reminded_at && (await waitForMessages({ event: 'cart_reminder', customer_id: me.id }, before + 1)).length === before + 1, JSON.stringify(r.json));
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'wishlist' }, HILLS);
  check('…and a wishlist reminder', r.status === 200 && (await waitForMessages({ event: 'wishlist_reminder', customer_id: me.id }, 2)).length === 2, JSON.stringify(r.json));
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'everything' }, HILLS);
  check('…naming which', r.status === 422, r.status);
  r = await call('admin', 'POST', '/api/admin/customers/999999/remind', { what: 'cart' }, HILLS);
  check('…to a customer who exists', r.status === 404, r.status);
  await call(BUYER, 'PUT', '/api/account/saved', { cart: { '987654:1': 1 }, wishlist: [] });
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'cart' }, HILLS);
  const r2 = await call('admin', 'POST', `/api/admin/customers/${me.id}/remind`, { what: 'wishlist' }, HILLS);
  check('…and only with something that is for sale now', r.status === 409 && /Nothing in their cart/.test(r.json.error) && r2.status === 409 && /Nothing in their wishlist/.test(r2.json.error), JSON.stringify([r.json, r2.json]));
  r = await call('admin', 'GET', '/api/admin/carts', undefined, HILLS);
  const after = (r.json || []).find((x) => x.id === me.id);
  check('a cart with nothing for sale is still listed, and an empty wishlist is not counted', after && after.cart.available === 0 && after.wishlist.count === 0 && after.cart.value === 0, JSON.stringify(after));

  // ---- Asked to rate what they bought, the days set after an order is delivered ----
  const orders = () => require('../src/config/db').col('orders');
  const deliveredOrder = (id, deliveredHoursAgo, extra = {}) => inDb(() => orders().insertOne({
    id, store: 'hills', customer_id: me.id, customer_name: me.name, email, phone: '', payment_status: 'paid', status: 'delivered', order_no: `REVIEW-${id}`, token: `review-${id}`,
    created_at: ago(deliveredHoursAgo + 48), total: honey.price, currency: 'INR',
    items: [{ product_id: honey.id, name: honey.name, quantity: 1, price: honey.price, status: 'delivered' }], notified: { order_delivered: ago(deliveredHoursAgo) }, ...extra,
  }));
  const asked = async (orderId) => (await messagesWhere({ event: 'review_request', order_id: orderId })).length;
  const switchReviews = async (on, timing) => {
    const now = (await call('admin', 'GET', '/api/admin/notifications', undefined, HILLS)).json;
    const choices = Object.fromEntries(now.events.map((e) => [e.key, { ...e.on }]));
    choices.review_request = { email: on, whatsapp: false };
    return call('admin', 'PUT', '/api/admin/notifications', { on: choices, alert: now.alert, ...(timing ? { timing } : {}) }, HILLS);
  };
  await deliveredOrder(990002, 30);
  await pause(2500);
  notes = (await call('admin', 'GET', '/api/admin/notifications', undefined, HILLS)).json;
  const reviewEvent = notes.events.find((e) => e.key === 'review_request');
  check('review requests are off until the admin turns them on, by email and WhatsApp, and go a day after delivery unless the admin says otherwise', (await asked(990002)) === 0
    && reviewEvent && reviewEvent.on.email === false && reviewEvent.on.whatsapp === false && reviewEvent.mailbox === 'orders' && notes.timing.review_days === 1
    && notes.timing_limits.review_days[1] === 30 && notes.templates.some((t) => t.name === 'review_request' && !/\{\{\d\}\}$/.test(t.body)), JSON.stringify([reviewEvent, notes.timing]));
  r = await switchReviews(true, { review_days: 31 });
  check('…in whole days up to 30', r.status === 422 && !!r.json.errors.review_days, JSON.stringify(r.json));
  r = await switchReviews(true, { review_days: 1 });
  check('the admin turns them on; the other reminders keep their timing when only this one is given', r.status === 200 && r.json.events.find((e) => e.key === 'review_request').on.email === true
    && r.json.timing.review_days === 1 && r.json.timing.cart_hours === 24 && r.json.timing.wishlist_days === 7, JSON.stringify([r.json.timing, r.json.events.find((e) => e.key === 'review_request')]));
  const request = await waitForMessages({ event: 'review_request', order_id: 990002 });
  check('an order delivered 30 hours ago gets its review request by itself, from the orders mailbox', request.length === 1 && request[0].to === email && request[0].sender === 'orders'
    && /^How was your order from .+\? Rate what you bought$/.test(request[0].subject) && request[0].status === 'logged' && request[0].customer_id === me.id, JSON.stringify(request));
  await pause(2500);
  check('…once', (await asked(990002)) === 1);
  await deliveredOrder(990003, 2);
  await deliveredOrder(990004, 24 * 20);
  await deliveredOrder(990005, 30, { status: 'shipped' });
  await pause(2500);
  check('not an order delivered only hours ago, nor one delivered weeks before (turning it on does not write to everyone who ever ordered), nor one not delivered',
    (await asked(990003)) === 0 && (await asked(990004)) === 0 && (await asked(990005)) === 0);
  await setCustomer(me.id, { $set: { reminders_off: true } });
  await inDb(() => orders().updateOne({ id: 990003 }, { $set: { 'notified.order_delivered': ago(30) } }));
  await pause(2500);
  check('nor a customer who stopped reminders', (await asked(990003)) === 0);
  await setCustomer(me.id, { $set: { reminders_off: false } });
  let toRate;
  let ratedAlready;
  await inDb(async () => {
    const { toReview } = require('../src/services/reminderService');
    const order = await orders().findOne({ id: 990003 });
    toRate = await toReview(order);
    await require('../src/config/db').col('reviews').insertOne({ id: 990001, product_id: honey.id, store: 'hills', customer_id: me.id, name: 'Cart K.', rating: 5, title: '', body: '', status: 'pending', created_at: ago(1) });
    ratedAlready = await toReview(order);
    await require('../src/config/db').col('reviews').deleteOne({ id: 990001 });
  });
  check('a request asks about what the customer has not reviewed yet: nothing, once they have', toRate.length === 1 && toRate[0].id === honey.id && ratedAlready.length === 0, JSON.stringify([toRate, ratedAlready]));
  let one;
  let two;
  await inDb(async () => {
    const before = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = 'test-only-secret';
    try {
      const notify = require('../src/services/notifyService');
      const shop = await notify.shopOf('hills');
      const order = { id: 1, store: 'hills', order_no: 'AR1PM001', customer_name: 'Cart Keeper', email };
      one = notify.reviewEmail(order, { ...me, store: 'hills' }, [{ name: 'Wild Hill Honey', slug: 'wild-hill-honey', image: 'honey jar.jpg' }], shop);
      two = notify.reviewEmail(order, { ...me, store: 'hills' }, [{ name: 'Wild Hill Honey', slug: 'wild-hill-honey', image: null }, { name: 'Green Tea', slug: 'green-tea', image: null }], shop);
    } finally {
      process.env.SESSION_SECRET = before;
    }
  });
  check('a review request links each product to its review page, with its small photo', one.html.includes('/review/wild-hill-honey') && one.html.includes('Rate it') && one.html.includes('/uploads/w/160/honey%20jar.jpg')
    && one.text.includes('/review/wild-hill-honey') && /AR1PM001/.test(one.text), one.text);
  check('…its button to the one product\'s review page, or for more than one to the reviews in their account', /href="[^"]*\/review\/wild-hill-honey"[^>]*>Write a review/.test(one.html)
    && two.html.includes('/account?tab=reviews') && two.html.includes('/review/green-tea'), two.text);
  check('…with the link that stops reminders, also for the email program\'s own button', one.html.includes(`c=${me.id}&amp;t=${remindToken}&amp;what=reminders`) && one.html.includes('Stop these reminders')
    && one.headers['List-Unsubscribe'].includes(`t=${remindToken}&what=reminders`), one.headers['List-Unsubscribe']);
  r = await switchReviews(false);
  check('the admin turns review requests off again', r.status === 200 && r.json.events.find((e) => e.key === 'review_request').on.email === false);
  await inDb(() => orders().deleteMany({ id: { $in: [990002, 990003, 990004, 990005] } }));
}

async function checkGoogleSignIn() {
  const G = 'agro.localhost'; // a browser of its own, on the Agro shop
  const me = async () => (await call(G, 'GET', '/api/account')).json.customer;
  const signOut = () => call(G, 'POST', '/api/account/logout');
  let r = await call('agro', 'GET', '/api/store');
  check('the Agro shop offers "Continue with Google", and Kurinji Roots (no Google client of its own, none shared) does not',
    r.json.googleSignIn === true && (await call('hills', 'GET', '/api/store')).json.googleSignIn === false, JSON.stringify(r.json.googleSignIn));
  r = await call('hills', 'GET', '/api/account/google?page=register&next=%2Fcheckout');
  check('…where the Google address goes back to the register page, saying it is not available', r.status === 302 && r.headers.location === '/register?google=off&next=%2Fcheckout', r.headers.location);

  // The button's address: where it sends the browser at Google
  const start = async (query) => {
    const res = await call(G, 'GET', `/api/account/google?${query}`);
    const to = new URL(res.headers.location || 'http://none/');
    return { res, to, params: to.searchParams };
  };
  // Google sends the browser back with a code for this person (`claims`: their ID token's)
  const back = (params, claims) => {
    const code = `code-${Math.random().toString(36).slice(2)}`;
    googleStand.codes.set(code, { claims, challenge: params.get('code_challenge'), redirectUri: params.get('redirect_uri') });
    return call(G, 'GET', `/api/account/google/callback?code=${code}&state=${encodeURIComponent(params.get('state'))}`);
  };

  let go = await start('page=login&next=%2Fcheckout');
  check('the button sends the browser to Google with the shop\'s own client, its callback address, a state and a PKCE challenge',
    go.res.status === 302 && go.to.origin + go.to.pathname === 'https://accounts.google.com/o/oauth2/v2/auth' && go.params.get('client_id') === GOOGLE_CLIENT.id
    && go.params.get('redirect_uri') === `http://${G}/api/account/google/callback` && go.params.get('response_type') === 'code' && go.params.get('scope') === 'openid email profile'
    && go.params.get('state').length >= 32 && go.params.get('code_challenge_method') === 'S256' && /^[\w-]{43}$/.test(go.params.get('code_challenge')), go.res.headers.location);
  r = await call(G, 'GET', '/api/account/google/callback?code=forged&state=not-the-one-given');
  check('a callback with a state other than the one given (a forged sign-in) signs no one in, and goes back to sign in', r.status === 302
    && r.headers.location === '/login?google=failed&next=%2Fcheckout' && (await me()) === null, r.headers.location);

  go = await start('page=login&next=%2Fcheckout');
  const state = go.params.get('state');
  r = await back(go.params, { sub: 'g-1001', email: 'Gardener@Example.test', email_verified: true, name: 'Green Gardener' });
  const gardener = await me();
  check('coming back with a new Google account makes an account with its name and email, confirmed and without a password, and goes on to the page asked for',
    r.status === 302 && r.headers.location === '/checkout' && gardener && gardener.email === 'gardener@example.test' && gardener.name === 'Green Gardener' && gardener.store === 'agro'
    && gardener.email_confirmed === true && gardener.google === true && gardener.has_password === false, JSON.stringify({ to: r.headers.location, gardener }));
  const swapped = googleStand.asked.at(-1);
  check('…the code was swapped with the client secret, the same callback address and the PKCE verifier', swapped.client_secret === GOOGLE_CLIENT.secret
    && swapped.redirect_uri === go.params.get('redirect_uri') && swapped.code_verifier.length >= 43, JSON.stringify(swapped));
  const welcome = await waitForMessages({ event: 'customer_welcome', store: 'agro', to: 'gardener@example.test', channel: 'email' });
  check('…they are welcomed by email, and not asked to confirm an address Google has', welcome.length === 1
    && (await messagesWhere({ event: { $regex: 'confirm' }, to: 'gardener@example.test' })).length === 0, JSON.stringify(welcome.map((m) => m.event)));
  const gardenerJoined = await messagesWhere({ event: 'store_new_customer', store: 'agro', customer_id: gardener.id });
  check('…and the shop hears of its new customer, at its sales email while no alert address is chosen', gardenerJoined.length === 1 && /@/.test(gardenerJoined[0].to)
    && gardenerJoined[0].to !== 'orders@example.test' && gardenerJoined[0].subject === 'New customer: Green Gardener', JSON.stringify(gardenerJoined));
  r = await call(G, 'GET', `/api/account/google/callback?code=again&state=${encodeURIComponent(state)}`);
  check('…and the same callback address cannot be used again', r.headers.location === '/login?google=failed', r.headers.location);

  await signOut();
  r = await call(G, 'POST', '/api/account/login', { email: 'gardener@example.test', password: 'any-password-at-all' });
  check('an account made with Google has no password to sign in with, and says to use Google', r.status === 401 && /Continue with Google/.test(r.json.error), JSON.stringify(r.json));
  go = await start('page=login');
  r = await back(go.params, { sub: 'g-1001', email: 'gardener@example.test', email_verified: true, name: 'Green Gardener' });
  check('the same Google account signs in to that account again, and to the account page when no page was asked for', r.headers.location === '/account' && (await me()).id === gardener.id, r.headers.location);
  r = await call(G, 'PUT', '/api/account/password', { next: 'garden-password' });
  check('…where they can set a password without giving a current one', r.status === 200 && (await me()).has_password === true, JSON.stringify(r.json));
  await signOut();
  r = await call(G, 'POST', '/api/account/login', { email: 'gardener@example.test', password: 'garden-password' });
  check('…and then sign in with their email too', r.status === 200 && r.json.customer.id === gardener.id && r.json.customer.google === true, JSON.stringify(r.json));
  r = await call(G, 'PUT', '/api/account/password', { next: 'another-password' });
  check('…after which changing it asks for the current one', r.status === 422 && !!r.json.errors.current, JSON.stringify(r.json));

  await signOut();
  r = await call(G, 'POST', '/api/account/register', { name: 'Paddy Grower', email: 'paddy@example.test', password: 'paddy-password' });
  const paddy = r.json.customer;
  await signOut();
  go = await start('page=login');
  await back(go.params, { sub: 'g-2002', email: 'paddy@example.test', email_verified: true, name: 'P. Grower' });
  let now = await me();
  check('a Google account with the email of an account made with a password signs in to it, keeping its name and password and confirming its email',
    now && now.id === paddy.id && now.name === 'Paddy Grower' && now.google === true && now.has_password === true && now.email_confirmed === true && paddy.email_confirmed === false, JSON.stringify(now));
  await signOut();
  go = await start('page=login');
  await back(go.params, { sub: 'g-2002', email: 'paddy.grower@example.test', email_verified: true, name: 'P. Grower' });
  now = await me();
  check('…and keeps signing in to it after the Google account\'s email changes', now && now.id === paddy.id && now.email === 'paddy@example.test', JSON.stringify(now));
  await signOut();
  go = await start('page=login');
  r = await back(go.params, { sub: 'g-3003', email: 'paddy@example.test', email_verified: true, name: 'Someone Else' });
  check('another Google account with that email cannot take the account over', r.headers.location === '/login?google=other-google' && (await me()) === null, r.headers.location);

  go = await start('page=register');
  r = await back(go.params, { sub: 'g-4004', email: 'unsure@example.test', email_verified: false, name: 'Not Sure' });
  check('an email address Google has not verified is not used', r.headers.location === '/register?google=unverified' && (await me()) === null, r.headers.location);
  go = await start('page=login&next=%2Fwishlist');
  r = await call(G, 'GET', `/api/account/google/callback?error=access_denied&state=${encodeURIComponent(go.params.get('state'))}`);
  check('cancelling on Google\'s page goes back to sign in, still on the way to the page asked for', r.headers.location === '/login?google=cancelled&next=%2Fwishlist', r.headers.location);
  go = await start('page=login');
  r = await call(G, 'GET', `/api/account/google/callback?code=unknown&state=${encodeURIComponent(go.params.get('state'))}`);
  check('a code Google does not accept signs no one in', r.headers.location === '/login?google=failed' && (await me()) === null, r.headers.location);
  go = await start('page=login');
  r = await back(go.params, { sub: 'g-5005', email: 'elsewhere@example.test', email_verified: true, name: 'Else Where', aud: 'another-app.apps.googleusercontent.com' });
  check('…nor an ID token made for another app', r.headers.location === '/login?google=failed' && (await me()) === null, r.headers.location);
  for (const away of ['//evil.example/', '/\\evil.example', 'https://evil.example/']) {
    go = await start(`page=login&next=${encodeURIComponent(away)}`);
    r = await back(go.params, { sub: 'g-1001', email: 'gardener@example.test', email_verified: true, name: 'Green Gardener' });
    check(`after signing in it only ever goes to a page of the shop (asked for: ${away})`, r.headers.location === '/account', r.headers.location);
    await signOut();
  }

  r = await call('admin', 'GET', '/api/admin/customers?page=0&q=gardener%40example.test', undefined, { 'X-Store': 'agro' });
  const listed = (r.json.rows || []).find((c) => c.email === 'gardener@example.test');
  check('the admin sees which customers sign in with Google', !!listed && listed.google === true, JSON.stringify(r.json).slice(0, 300));
}

// The shop's own products are added with its house account: what the shop's settings leave out of
// its invoices (the GSTIN here) comes from that account, also on an invoice issued without one
async function checkHouseGstin() {
  const HOUSE_GSTIN = '33HOUSE1234F1Z5';
  await inDb(async () => {
    const { col } = require('../src/config/db');
    const Setting = require('../src/models/settingModel');
    const { currentSuppliers, invoiceFor } = require('../src/services/invoiceService');
    const before = { gstin: await Setting.get('gstin', 'agro'), store_state: await Setting.get('store_state', 'agro'), pickup_state: await Setting.get('pickup_state', 'agro') };
    const houses = await col('sellers').find({ house: 1 }).toArray();
    for (const key of Object.keys(before)) await Setting.set(key, '', 'agro');
    await col('sellers').updateMany({ house: 1 }, { $set: { gstin: HOUSE_GSTIN, pickup_state: '' } });
    try {
      const [store] = await currentSuppliers({ store: 'agro' }, [{ seller_id: null }]);
      check("the shop's invoices take its house account's GSTIN when the shop's settings have none", houses.length > 0 && store.gstin === HOUSE_GSTIN && store.seller_id === null, store.gstin);
      check("…and with no state set anywhere, the state the GSTIN is registered in", store.state === 'Tamil Nadu', store.state);
      const order = { id: 0, store: 'agro', status: 'shipped', payment_status: 'paid', shipped_at: '2026-12-01 10:00:00', state: 'Tamil Nadu', tax_label: 'GST', shipping: 0,
        items: [{ seller_id: null }], invoice_suppliers: [{ seller_id: null, name: 'Agro', address: '', gstin: '', fssai: '', state: 'Tamil Nadu' }] };
      const invoice = await invoiceFor(order, [{ seller_id: null, name: 'Seeds', price: 1000, quantity: 1, discount: 0, tax: 0 }]);
      check('…also on an invoice issued without a GSTIN, the rest of it as issued', invoice.sheets[0].supplier.gstin === HOUSE_GSTIN && invoice.sheets[0].supplier.name === 'Agro', invoice.sheets[0].supplier.gstin);
      await Setting.set('gstin', '33ABCDE1234F1Z5', 'agro');
      const [own] = await currentSuppliers({ store: 'agro' }, [{ seller_id: null }]);
      check("…but the shop's own GSTIN, when set, comes first", own.gstin === '33ABCDE1234F1Z5', own.gstin);
    } finally {
      for (const [key, value] of Object.entries(before)) await Setting.set(key, value || '', 'agro');
      for (const house of houses) await col('sellers').updateOne({ id: house.id }, { $set: { gstin: house.gstin || '', pickup_state: house.pickup_state || '' } });
    }
  });
}

// The seller's own account in the seller panel: My profile, changing the password, and setting a
// forgotten one with a link sent by email. Leaves the test seller as it was, and signed in.
async function checkSellerAccount() {
  let r;
  const before = (await call('seller', 'GET', '/api/seller/me')).json;
  const mine = (values) => Object.fromEntries(['name', 'contact_name', 'phone', 'address', 'gstin', 'fssai'].map((key) => [key, values[key] || '']));

  // ---- My profile ----
  r = await call('seller', 'PUT', '/api/seller/me', { name: 'Test Seller Co', contact_name: 'Anita', phone: '98765 43210', address: '4 Hill Road, Ooty', gstin: '33abcde1234f1z5', fssai: '1234 5678 9012 34',
    email: 'someone-else@example.test', commission_rate: 0, stores: ['agro'], active: false, approval: 'pending', house: 1 });
  check('a seller changes their own business details in My profile', r.status === 200 && r.json.name === 'Test Seller Co' && r.json.contact_name === 'Anita' && r.json.gstin === '33ABCDE1234F1Z5'
    && r.json.fssai === '12345678901234' && r.json.address === '4 Hill Road, Ooty', JSON.stringify(r.json));
  check('…but not their email, shops, commission or being switched on, which the store decides', r.json.email === before.email && r.json.active === 1 && r.json.approval === 'approved' && !r.json.house
    && JSON.stringify(r.json.stores) === JSON.stringify(before.stores) && r.json.commission_rate === before.commission_rate, JSON.stringify(r.json));
  check('…and the admin sees the new details', (await call('admin', 'GET', `/api/admin/sellers/${before.id}`)).json.contact_name === 'Anita');
  r = await call('seller', 'PUT', '/api/seller/me', { name: 'X', gstin: '33ABC', fssai: '12', phone: '12' });
  check('a missing business name, or a wrong GSTIN, FSSAI number or phone, is refused field by field', r.status === 422 && r.json.errors.name && r.json.errors.gstin && r.json.errors.fssai && r.json.errors.phone
    && (await call('seller', 'GET', '/api/seller/me')).json.name === 'Test Seller Co', JSON.stringify(r.json));
  r = await call('seller', 'PUT', '/api/seller/me', mine(before));
  check('…and the seller can put them back', r.status === 200 && JSON.stringify(mine(r.json)) === JSON.stringify(mine(before)), JSON.stringify(r.json));

  // ---- Changing the password ----
  r = await call('seller', 'PUT', '/api/seller/password', { current: 'not-my-password', next: 'a-new-seller-password' });
  check('changing the password needs the current one', r.status === 422 && !!r.json.errors.current, JSON.stringify(r.json));
  r = await call('seller', 'PUT', '/api/seller/password', { current: SELLER.password, next: 'short' });
  check('…and a new one of at least 8 characters', r.status === 422 && !!r.json.errors.next, JSON.stringify(r.json));
  r = await call('seller', 'PUT', '/api/seller/password', { current: SELLER.password, next: 'a-new-seller-password' });
  check('a seller changes their password: the new one signs in, the old one no longer', r.status === 200
    && (await call('seller', 'POST', '/api/seller/login', { ...SELLER, password: 'a-new-seller-password' })).status === 200 && (await call('seller', 'POST', '/api/seller/login', SELLER)).status === 401, r.status);

  // ---- A forgotten password: a link by email ----
  await call('seller', 'POST', '/api/seller/logout');
  r = await call('seller', 'POST', '/api/seller/forgot-password', { email: 'not an email' });
  check('asking for a new password needs an email', r.status === 422 && !!r.json.errors.email, JSON.stringify(r.json));
  const nobody = await call('seller', 'POST', '/api/seller/forgot-password', { email: 'nobody-sells@example.test' });
  r = await call('seller', 'POST', '/api/seller/forgot-password', { email: ` ${SELLER.email.toUpperCase()} ` });
  const resetMail = await waitForMessages({ event: 'seller_password_reset', to: SELLER.email, channel: 'email' });
  check('a seller who forgot their password is emailed a link, from the orders mailbox', r.status === 200 && resetMail.length === 1 && /^Reset your seller password at /.test(resetMail[0].subject)
    && resetMail[0].sender === 'orders' && resetMail[0].seller_id === before.id, JSON.stringify(resetMail));
  check('…and an email with no seller account gets the same answer and no email', nobody.status === 200 && JSON.stringify(nobody.json) === JSON.stringify(r.json) && r.json.minutes === 30
    && (await messagesWhere({ event: 'seller_password_reset', to: 'nobody-sells@example.test' })).length === 0, JSON.stringify(nobody.json));
  r = await call('seller', 'POST', '/api/seller/forgot-password', { email: SELLER.email });
  await new Promise((done) => setTimeout(done, 300));
  check('…a new link waits a minute after the last', r.status === 200 && (await messagesWhere({ event: 'seller_password_reset', to: SELLER.email })).length === 1);

  // A link made here (the emailed one is only in the email); `minutesOld` makes it that old
  const linkFor = async (minutesOld = 0) => {
    let token;
    await inDb(async () => {
      token = await require('../src/models/sellerModel').newResetToken(before.id);
      if (minutesOld) await require('../src/config/db').col('sellers').updateOne({ id: before.id }, { $set: { reset_token_at: new Date(Date.now() - minutesOld * 60000).toISOString().slice(0, 19).replace('T', ' ') } });
    });
    return token;
  };
  const reset = (token, password) => call('seller', 'POST', '/api/seller/reset-password', { token, password });
  const works = async (token) => (await call('seller', 'POST', '/api/seller/reset-password/check', { token })).status === 200;
  const oldLink = await linkFor(31);
  check('a link older than 30 minutes does not work', !(await works(oldLink)) && (await reset(oldLink, 'reset-seller-password')).status === 410);
  check('nor does a made-up one', (await reset('f'.repeat(48), 'reset-seller-password')).status === 410 && (await reset('<x>', 'reset-seller-password')).status === 410 && !(await works('')));
  const link = await linkFor(29);
  r = await call('seller', 'POST', '/api/seller/reset-password/check', { token: link });
  check('a link that works says whose account it is for', r.status === 200 && r.json.email === SELLER.email, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/sellers/${before.id}`);
  const list = (await call('admin', 'GET', `/api/admin/sellers?page=0&q=${encodeURIComponent(SELLER.email)}`)).json.sellers;
  check('the admin never sees the link, in the seller or the list', r.status === 200 && !('reset_token' in r.json) && !('reset_token_at' in r.json) && !('password_hash' in r.json)
    && list.rows.length === 1 && !('reset_token' in list.rows[0]), JSON.stringify(list.rows[0]).slice(0, 200));
  r = await reset(link, 'short');
  check('the new password needs 8 characters, and the link still works after that', r.status === 422 && !!r.json.errors.password && await works(link), JSON.stringify(r.json));
  r = await reset(link, 'reset-seller-password');
  check('the link sets the new password and signs the seller in', r.status === 200 && r.json.seller.email === SELLER.email && !('reset_token' in r.json.seller)
    && (await call('seller', 'GET', '/api/seller/me')).json.id === before.id, JSON.stringify(r.json).slice(0, 200));
  check('…once', (await reset(link, 'another-reset-password')).status === 410 && !(await works(link)));
  check('the password before no longer works, the new one does', (await call('seller', 'POST', '/api/seller/login', { ...SELLER, password: 'a-new-seller-password' })).status === 401
    && (await call('seller', 'POST', '/api/seller/login', { ...SELLER, password: 'reset-seller-password' })).status === 200);
  const unused = await linkFor();
  r = await call('seller', 'PUT', '/api/seller/password', { current: 'reset-seller-password', next: SELLER.password });
  check('a password changed another way stops a link sent before it', r.status === 200 && !(await works(unused)));
  r = await call('seller', 'POST', '/api/seller/login', SELLER);
  check('the test seller signs in with its usual password again', r.status === 200, r.status);
}

// An order with goods from the store (in Tamil Nadu) and from a seller in Kerala, to a shopper in
// Tamil Nadu: two invoices, the store's with CGST + SGST and the delivery charge, the seller's with
// IGST. A discount lowers the taxable value. Together they come to the order's total.
function checkInvoiceSheets() {
  const { build, stateCode, isGstin } = require('../src/services/invoiceService');
  check('GST state codes are found from the state name', stateCode('Tamil Nadu ') === '33' && stateCode('kerala') === '32' && stateCode('Pondicherry') === '34' && stateCode('Nowhere') === '');
  check('a GSTIN is checked for its shape', isGstin('33ABCDE1234F1Z5') && !isGstin('33ABCDE1234F1Z') && !isGstin('33abcde1234f1z5'));
  const order = { state: 'Tamil Nadu', tax: 6000, tax_inclusive: 1, tax_label: 'GST', shipping: 6000, total: 107000 };
  const items = [
    { seller_id: 7, name: 'Cardamom', hsn: '0908', price: 20000, quantity: 1, discount: 0, tax_rate: 12, tax: 2143 },
    { seller_id: null, name: 'Honey', hsn: '0409', price: 45000, quantity: 2, discount: 9000, tax_rate: 5, tax: 3857 },
  ];
  const suppliers = [
    { seller_id: null, name: 'Store Ltd', gstin: '33ABCDE1234F1Z5', state: 'Tamil Nadu' },
    { seller_id: 7, name: 'Hill Spices', gstin: '', state: 'Kerala' },
  ];
  const [store, seller] = build(order, items, suppliers, { number: 'INV-2026-00001' });
  check('the store\'s invoice comes first, with CGST + SGST, the delivery charge and the discount taken off the taxable value', store.number === 'INV-2026-00001' && store.supplier.name === 'Store Ltd'
    && store.kind === 'tax_invoice' && store.split === 'cgst_sgst' && store.cgst === 1928 && store.sgst === 1929 && store.igst === 0
    && store.discount === 9000 && store.taxable === 77143 && store.delivery === 6000 && store.total === 87000, JSON.stringify({ ...store, lines: undefined, supplier: undefined }));
  check("the seller's invoice is numbered after it, with IGST from another state", seller.number === 'INV-2026-00001-2' && seller.supplier.name === 'Hill Spices' && seller.kind === 'invoice'
    && seller.split === 'igst' && seller.igst === 2143 && seller.cgst === 0 && seller.taxable === 17857 && seller.delivery === 0 && seller.total === 20000, JSON.stringify({ ...seller, lines: undefined, supplier: undefined }));
  check('the invoices together come to the order total', store.total + seller.total === order.total);
  const [untaxed] = build({ ...order, tax: 0, shipping: 0 }, [{ ...items[1], tax: 0 }], suppliers, { number: 'INV-2026-00002' });
  check('an order without tax from a registered store is a bill of supply', untaxed.kind === 'bill_of_supply' && untaxed.split === 'none' && untaxed.tax === 0 && untaxed.total === 81000, `${untaxed.kind} ${untaxed.split} ${untaxed.total}`);
  // A taxed order where only the seller's goods carry tax: the store's own sheet is still a bill of supply
  const [storeUntaxed, sellerTaxed] = build(order, [items[0], { ...items[1], tax: 0 }], suppliers, { number: 'INV-2026-00003' });
  check("each supplier's own goods decide between a tax invoice and a bill of supply", storeUntaxed.kind === 'bill_of_supply' && storeUntaxed.split === 'none' && sellerTaxed.split === 'igst', `${storeUntaxed.kind} ${storeUntaxed.split} ${sellerTaxed.split}`);

  // When an invoice is issued, and its date
  const { numberOf } = require('../src/services/invoiceService');
  const fresh = numberOf({ id: 8, status: 'ready', payment_status: 'paid', approved_at: '2026-12-31 20:00:00', invoice_prefix: 'INV' });
  check('an approved order not yet shipped has its invoice, dated the day it was approved', fresh?.number === 'INV-2026-00008' && fresh?.date === '2026-12-31 20:00:00', JSON.stringify(fresh));
  const kept = numberOf({ id: 8, status: 'shipped', payment_status: 'paid', approved_at: '2026-12-31 20:00:00', invoiced_at: '2026-12-31 20:00:00', shipped_at: '2027-01-02 09:00:00', invoice_suppliers: [{}], invoice_prefix: 'INV' });
  check('…and keeps that day once shipped', kept?.number === 'INV-2026-00008' && kept?.date === '2026-12-31 20:00:00', JSON.stringify(kept));
  const older = numberOf({ id: 7, status: 'delivered', payment_status: 'paid', approved_at: '2026-12-30 10:00:00', shipped_at: '2027-01-02 09:00:00', invoice_suppliers: [{}], invoice_prefix: 'INV' });
  check('an invoice issued when invoices came with the parcel keeps its shipping day and number', older?.number === 'INV-2027-00007' && older?.date === '2027-01-02 09:00:00', JSON.stringify(older));
  check('…none while an order waits for approval, is unpaid or cancelled', numberOf({ id: 9, status: 'processing', payment_status: 'paid' }) === null
    && numberOf({ id: 9, status: 'ready', payment_status: 'pending', approved_at: '2026-12-31 20:00:00' }) === null
    && numberOf({ id: 9, status: 'cancelled', payment_status: 'paid', approved_at: '2026-12-31 20:00:00' }) === null);
}

// The live Kurinji Roots shop, given the sample range when it opened. On the next start every product
// it had before the store asked for them all to go is deleted with its photos, except one that has
// been ordered, which is switched off instead. A product added since, and Agro's, stay. The banner
// design goes first. Starting again changes nothing.
async function checkHillsCleared() {
  const { connect, close, col, nextId, UPLOAD_DIR } = require('../src/config/db');
  const saved = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    await connect(mongo.getUri('hills-cleared'));
    const bootstrap = require('../src/config/bootstrap');
    for (const key of ['hills_seeded', 'hills_photos_added', 'hills_banners_ready', 'banners_ready', 'seeded', 'agro_sample_refreshed']) await col('settings').insertOne({ _id: key, value: '1' });
    await col('banners').insertOne({ id: await nextId('banners'), store: 'hills', sort: 0, active: 1, image: '', badge: 'From the hills', title: 'Kurinji Roots', text: '',
      points: 'Grown and made in the hills\nFresh from the farm to your door\nSecure payment and order tracking', button_text: 'Shop all products', button_link: '/shop', button2_text: '', button2_link: '' });
    const photo = 'e2e-hills-sample.jpg';
    fs.writeFileSync(path.join(UPLOAD_DIR, photo), 'not really a photo');
    const add = async (store, name, created_at, images = []) => {
      const id = await nextId('products');
      await col('products').insertOne({ id, store, name, slug: `${name.toLowerCase().replace(/\W+/g, '-')}-${id}`, price: 10000, stock: 5, active: 1, featured: 0, approval: 'approved',
        seller_id: null, images, image: images[0] || null, created_at });
      return id;
    };
    const sample = await add('hills', 'Nilgiri Tea Powder', '2026-11-30 10:00:00', [photo]);
    const ordered = await add('hills', 'Wild Hill Honey', '2026-12-01 17:02:08');
    const added = await add('hills', 'Kurinji Roots Green Tea', '2026-12-04 09:00:00');
    const agro = await add('agro', 'Carrot Seeds', '2026-11-30 10:00:00');
    await col('orders').insertOne({ id: await nextId('orders'), items: [{ product_id: ordered, name: 'Wild Hill Honey', price: 35000, quantity: 1 }], created_at: '2026-12-02 08:00:00' });
    await bootstrap();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const left = new Map((await col('products').find({}).toArray()).map((p) => [p.id, p]));
    check('the Kurinji Roots products from before are deleted with their photos', !left.has(sample) && !fs.existsSync(path.join(UPLOAD_DIR, photo)), [...left.keys()].join(','));
    check('...except one that has been ordered, which is switched off and kept', left.has(ordered) && left.get(ordered).active === 0);
    check('a product added since, and the Agro shop\'s, stay as they were', left.get(added)?.active === 1 && left.get(agro)?.active === 1);
    const slides = await col('banners').find({ store: 'hills' }).sort({ sort: 1 }).toArray();
    check('the banner design goes first and the starter slide is switched off', slides.length === 2 && !!slides[0].image && slides[0].active === 1 && slides[1].active === 0,
      JSON.stringify(slides.map((b) => [b.badge, b.active])));
    await col('products').updateOne({ id: ordered }, { $set: { active: 1 } });
    await bootstrap();
    check('starting again deletes nothing more and leaves the admin\'s choices alone', (await col('products').countDocuments({})) === 3
      && (await col('products').findOne({ id: ordered })).active === 1 && (await col('banners').countDocuments({ store: 'hills' })) === 2);
  } finally {
    process.env.NODE_ENV = saved;
    await close();
  }
}

// The fresh start before opening (freshStart.js), on a live store that was tried out: every product
// (with its photos), order, customer, review, support request, seller and admin goes from both shops,
// with Kurinji Roots' categories; settings, banners, discount codes and Agro's categories stay. One
// admin (admin@kurinjiroots.com) and the house seller login (sales@kurinjiroots.com) are made with
// the .env admin's password; the .env admin is not made again. Starting again changes nothing.
async function checkFreshStart() {
  const bcrypt = require('bcryptjs');
  const { connect, close, col, nextId, UPLOAD_DIR } = require('../src/config/db');
  const saved = { NODE_ENV: process.env.NODE_ENV, ADMIN_EMAIL: process.env.ADMIN_EMAIL, ADMIN_PASSWORD: process.env.ADMIN_PASSWORD };
  Object.assign(process.env, { NODE_ENV: 'production', ADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'owner-password-from-env' });
  try {
    await connect(mongo.getUri('fresh-start'));
    const bootstrap = require('../src/config/bootstrap');
    // A store that has been running: every other start-up step already done
    for (const key of ['hills_seeded', 'hills_photos_added', 'hills_banners_ready', 'banners_ready', 'seeded', 'agro_sample_refreshed', 'hills_products_cleared', 'hills_banner_design',
      'hills_named_kurinji', 'agro_named_kurinji']) await col('settings').insertOne({ _id: key, value: '1' });
    await col('settings').insertOne({ _id: 'hills:store_name', value: 'Kurinji Roots' });
    // The owner changed the admin password in the panel, so it is no longer the one in .env
    await col('admins').insertOne({ id: await nextId('admins'), email: 'owner@example.test', password_hash: bcrypt.hashSync('owner-current-password', 4), created_at: '2026-11-20 10:00:00' });
    await col('admins').insertOne({ id: await nextId('admins'), email: 'helper@example.test', password_hash: bcrypt.hashSync('helper-password', 4), created_at: '2026-11-21 10:00:00' });
    const photo = 'e2e-fresh-start.jpg';
    fs.writeFileSync(path.join(UPLOAD_DIR, photo), 'not really a photo');
    for (const [store, name, images] of [['hills', 'Old Tea', [photo]], ['agro', 'Old Seeds', []]]) {
      const id = await nextId('products');
      await col('products').insertOne({ id, store, name, slug: `old-${id}`, price: 10000, stock: 5, active: 1, approval: 'approved', seller_id: null, images, image: images[0] || null, created_at: '2026-11-30 10:00:00' });
    }
    for (let i = 0; i < 14; i++) await nextId('orders');
    await col('orders').insertOne({ id: 14, store: 'hills', items: [{ id: await nextId('order_items'), name: 'Old Tea', price: 10000, quantity: 1 }], created_at: '2026-12-01 08:00:00' });
    const customerId = await nextId('customers');
    await col('customers').insertOne({ id: customerId, email: 'shopper@example.test', name: 'Shopper' });
    await col('addresses').insertOne({ id: await nextId('addresses'), customer_id: customerId, name: 'Shopper' });
    await col('reviews').insertOne({ id: await nextId('reviews'), product_id: 1, customer_id: customerId, rating: 5 });
    await col('support_tickets').insertOne({ id: await nextId('support_tickets'), customer_id: customerId, subject: 'Hello' });
    await col('sellers').insertOne({ id: await nextId('sellers'), name: 'Kurinji Roots', email: 'owner@example.test', house: 1, approval: 'approved', active: 1 });
    await col('sellers').insertOne({ id: await nextId('sellers'), name: 'Test Seller', email: 'test.seller@example.com', house: 0, approval: 'approved', active: 1 });
    await col('seller_payouts').insertOne({ id: await nextId('seller_payouts'), seller_id: 2, amount: 100 });
    await col('coupons').insertOne({ id: await nextId('coupons'), code: 'WELCOME10', used: 3 });
    await col('categories').insertMany([{ id: await nextId('categories'), name: 'Honey', slug: 'honey', store: 'hills' }, { id: await nextId('categories'), name: 'Seeds', slug: 'seeds', store: 'agro' }]);
    await col('banners').insertOne({ id: await nextId('banners'), store: 'hills', sort: 0, active: 1, image: '', title: 'Kurinji Roots' });

    await bootstrap();
    await new Promise((resolve) => setTimeout(resolve, 150));
    const count = (name, filter = {}) => col(name).countDocuments(filter);
    const left = {};
    for (const name of ['products', 'orders', 'customers', 'addresses', 'reviews', 'support_tickets', 'seller_payouts']) left[name] = await count(name);
    check('the fresh start deletes every product, order, customer, address, review, support request and payout, in both shops', Object.values(left).every((n) => n === 0), JSON.stringify(left));
    check('...the products\' photos too', !fs.existsSync(path.join(UPLOAD_DIR, photo)));
    check('...and every category, in both shops, and every discount code, while the banners and the settings stay', (await count('categories')) === 0 && (await count('coupons')) === 0
      && (await count('banners')) === 1 && (await col('settings').findOne({ _id: 'hills:store_name' })).value === 'Kurinji Roots');
    const admins = await col('admins').find({}).toArray();
    check('one admin is left, admin@kurinjiroots.com, with the password the .env admin had', admins.length === 1 && admins[0].email === 'admin@kurinjiroots.com'
      && bcrypt.compareSync('owner-current-password', admins[0].password_hash) && admins[0].id > 2, JSON.stringify(admins.map((a) => [a.id, a.email])));
    const sellers = await col('sellers').find({}).toArray();
    check('one seller is left: the shop\'s own login to the seller panel, sales@kurinjiroots.com, with the same password', sellers.length === 1 && sellers[0].email === 'sales@kurinjiroots.com'
      && !!sellers[0].house && bcrypt.compareSync('owner-current-password', sellers[0].password_hash) && sellers[0].id > 2, JSON.stringify(sellers.map((s) => [s.id, s.email, s.house])));
    check('order numbers (and so invoice numbers) start again from 1; customer numbers carry on', (await nextId('orders')) === 1 && (await nextId('customers')) === customerId + 1);
    await col('products').insertOne({ id: await nextId('products'), store: 'hills', name: 'New Tea', slug: 'new-tea', price: 28000, stock: 50, active: 1, approval: 'approved', seller_id: null, images: [], created_at: '2026-12-05 10:00:00' });
    await bootstrap();
    check('starting again deletes nothing and does not bring the .env admin back', (await count('products')) === 1 && (await count('admins')) === 1 && (await count('sellers')) === 1);
    await close();

    // A computer the store is developed on (not production), already marked by the earlier live-only
    // plan (`fresh_start_done`) and whose .env already names admin@kurinjiroots.com, is cleared too
    process.env.NODE_ENV = 'development';
    process.env.ADMIN_EMAIL = 'admin@kurinjiroots.com';
    await connect(mongo.getUri('fresh-start-dev'));
    for (const key of ['hills_seeded', 'hills_photos_added', 'hills_banners_ready', 'banners_ready', 'seeded', 'agro_sample_refreshed', 'hills_products_cleared', 'hills_banner_design',
      'hills_named_kurinji', 'agro_named_kurinji', 'fresh_start_done']) await col('settings').insertOne({ _id: key, value: '1' });
    await col('admins').insertOne({ id: await nextId('admins'), email: 'admin@kurinjiroots.com', password_hash: bcrypt.hashSync('local-password', 4), created_at: '2026-12-03 10:00:00' });
    await col('products').insertOne({ id: await nextId('products'), store: 'agro', name: 'Local Seeds', slug: 'local-seeds', price: 5000, stock: 5, active: 1, approval: 'approved', seller_id: null, images: [], created_at: '2026-12-01 10:00:00' });
    await col('categories').insertOne({ id: await nextId('categories'), name: 'Seeds', slug: 'seeds', store: 'agro' });
    await col('coupons').insertOne({ id: await nextId('coupons'), code: 'LOCAL5', used: 0 });
    await col('banners').insertOne({ id: await nextId('banners'), store: 'agro', sort: 0, active: 1, image: '', title: 'Kurinji Roots Agro' });
    await bootstrap();
    const localAdmins = await col('admins').find({}).toArray();
    check('a development copy is cleared the same way, keeping its banner and its admin\'s password', (await count('products')) === 0 && (await count('categories')) === 0 && (await count('coupons')) === 0
      && (await count('banners')) === 1 && localAdmins.length === 1 && bcrypt.compareSync('local-password', localAdmins[0].password_hash)
      && (await col('sellers').findOne({ house: 1 }))?.email === 'sales@kurinjiroots.com' && !(await col('settings').findOne({ _id: 'admin_replaced' })));
  } finally {
    Object.assign(process.env, saved);
    for (const [key, value] of Object.entries(saved)) if (value === undefined) delete process.env[key];
    await close();
  }
}

// A lost password (scripts/set-password.js, run by the deploy with the ADMIN_RESET_PASSWORD
// secret), on the store the fresh start left above: both logins get the password typed in, once.
async function checkPasswordReset() {
  const bcrypt = require('bcryptjs');
  const { execFileSync } = require('child_process');
  const { connect, close, col } = require('../src/config/db');
  const env = { ...process.env, MONGODB_URI: mongo.getUri('fresh-start-dev'), MONGODB_DB: '' };
  const reset = (input) => {
    try {
      return { ok: true, out: execFileSync(process.execPath, ['scripts/set-password.js'], { cwd: path.join(__dirname, '..'), env, input, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }) };
    } catch (err) {
      return { ok: false, out: `${err.stdout || ''}${err.stderr || ''}` };
    }
  };
  const hashes = async () => {
    await connect(mongo.getUri('fresh-start-dev'));
    try {
      return { admin: (await col('admins').findOne({ email: 'admin@kurinjiroots.com' })).password_hash, seller: (await col('sellers').findOne({ email: 'sales@kurinjiroots.com' })).password_hash };
    } finally { await close(); }
  };

  const short = reset('short\n');
  check('a password reset refuses a password under 8 characters', !short.ok && /at least 8/.test(short.out));
  const first = reset('Reset-Pass-1\r\n');
  let now = await hashes();
  check('the reset gives admin@kurinjiroots.com and sales@kurinjiroots.com the password typed in (a pasted line ending ignored), and never prints it',
    first.ok && bcrypt.compareSync('Reset-Pass-1', now.admin) && bcrypt.compareSync('Reset-Pass-1', now.seller) && !first.out.includes('Reset-Pass-1'), first.out.trim().split('\n').join(' / '));
  // The admin then changes it in the panel; the next deploy, with the secret still set, leaves it
  await connect(mongo.getUri('fresh-start-dev'));
  await col('admins').updateOne({ email: 'admin@kurinjiroots.com' }, { $set: { password_hash: bcrypt.hashSync('changed-in-the-panel', 4) } });
  await close();
  const again = reset('Reset-Pass-1\n');
  now = await hashes();
  check('the same password is not applied twice, so a password changed later in the panel stays', again.ok && /already/.test(again.out) && bcrypt.compareSync('changed-in-the-panel', now.admin));
  const other = reset('Reset-Pass-2\n');
  now = await hashes();
  check('a different password resets again', other.ok && bcrypt.compareSync('Reset-Pass-2', now.admin) && bcrypt.compareSync('Reset-Pass-2', now.seller));
}

// Changing many products' words at once on the server (scripts/product-texts.js): it shows the
// changes first, saves them only with --apply, and keeps the words as they were to put them back
async function checkProductTexts() {
  const { execFileSync } = require('child_process');
  const { connect, close, col } = require('../src/config/db');
  const { otherNames } = require('../src/controllers/admin/productController');
  const uri = mongo.getUri('product-texts');
  const env = { ...process.env, MONGODB_URI: uri, MONGODB_DB: '' };
  const run = (...args) => {
    try {
      return { ok: true, out: execFileSync(process.execPath, ['scripts/product-texts.js', ...args], { cwd: path.join(__dirname, '..'), env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] }) };
    } catch (err) {
      return { ok: false, out: `${err.stdout || ''}${err.stderr || ''}` };
    }
  };
  const before = { id: 1, store: 'hills', slug: 'test-pepper', name: 'Pepper', description: 'Old words', other_names: '', seo_title: '', seo_description: '', approval: 'approved', active: 1, updated_at: '2026-01-01 00:00:00' };
  const product = async () => {
    await connect(uri);
    try { return await col('products').findOne({ id: 1 }, { projection: { _id: 0 } }); } finally { await close(); }
  };
  await connect(uri);
  await col('products').insertOne({ ...before });
  await close();
  const file = path.join(DATA_DIR, 'product-texts-test.json');
  fs.writeFileSync(file, JSON.stringify([
    { store: 'hills', slug: 'test-pepper', name: 'Nilgiris Black Pepper (Milagu)', description: 'New words', other_names: ' மிளகு ;  Milagu, milagu ', seo_title: 'Nilgiris Black Pepper  Online' },
    { store: 'hills', slug: 'no-such-product', name: 'Nothing' },
  ]));

  let r = run(file);
  check('the product words script first shows what would change, saving nothing', r.ok && /would change/.test(r.out) && r.out.includes('Nilgiris Black Pepper (Milagu)')
    && /Not found, left out: hills\/no-such-product/.test(r.out) && JSON.stringify(await product()) === JSON.stringify(before), r.out.trim().split('\n').slice(-3).join(' / '));
  r = run(file, '--apply');
  const after = await product();
  const undo = (r.out.match(/To undo: node scripts\/product-texts\.js (.+) --apply/) || [])[1];
  check('…with --apply it saves them, cleaned as the product form does, and leaves approval as it was', r.ok && after.name === 'Nilgiris Black Pepper (Milagu)' && after.description === 'New words'
    && after.other_names === 'மிளகு, Milagu' && after.seo_title === 'Nilgiris Black Pepper Online' && after.seo_description === '' && after.approval === 'approved' && after.updated_at !== before.updated_at,
    JSON.stringify(after));
  const restored = undo && fs.existsSync(undo) && run(undo, '--apply').ok ? await product() : {};
  check('…keeping the words as they were in a file, which puts them back', restored.name === 'Pepper' && restored.description === 'Old words' && restored.other_names === '' && restored.seo_title === '', undo || r.out);
  const again = undo ? run(undo, '--apply') : { out: '' };
  check('…and run again with nothing new, it changes nothing', /Nothing to change/.test(again.out), again.out.trim().split('\n').join(' / '));
  check('a file that is not a list of products is refused', !run(path.join(__dirname, '..', 'package.json')).ok);

  // The words written for the live Kurinji Roots products (scripts/texts): as the form takes them
  const dir = path.join(__dirname, '..', 'scripts', 'texts');
  const rows = fs.existsSync(dir) ? fs.readdirSync(dir).filter((name) => name.endsWith('.json')).flatMap((name) => JSON.parse(fs.readFileSync(path.join(dir, name), 'utf8'))) : [];
  const wrong = rows.filter((row) => !['hills', 'agro'].includes(row.store) || !row.slug || (row.name !== undefined && (row.name.length < 2 || row.name.length > 150))
    || (row.seo_title || '').length > 60 || (row.seo_description || '').length > 160 || (row.other_names !== undefined && otherNames(row.other_names) !== row.other_names)
    || (row.description || '').length > 5000 || /^#|\n#/.test(row.description || ''));
  check('the product words kept for the shops fit what Google shows and the product form allows', wrong.length === 0, wrong.map((row) => row.slug).join(', '));
}

// A first start on the live server (NODE_ENV=production), on a second empty database: both shops
// start with no products, Kurinji Roots with its banner design, and starting again adds nothing twice.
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
    // Invoice details from when both shops shared them
    await col('settings').insertOne({ _id: 'gstin', value: '33ABCDE1234F1Z5' });
    await bootstrap();
    const houseAccount = await col('sellers').findOne({ house: 1 });
    check('the live server gets the house seller account, signing in with the admin email and password', !!houseAccount && houseAccount.email === 'live-admin@example.test'
      && require('bcryptjs').compareSync('live-admin-password', houseAccount.password_hash) && houseAccount.approval === 'approved' && houseAccount.active === 1 && houseAccount.name === 'Kurinji Roots',
      JSON.stringify(houseAccount && { email: houseAccount.email, name: houseAccount.name }));
    const agroName = (await col('settings').findOne({ _id: 'store_name' })).value;
    const bannerTitle = (await col('banners').findOne({ id: 9001 })).title;
    // Contact details set in .env are used in both shops, whatever is saved
    const Setting = require('../src/models/settingModel');
    await Setting.set('contact_email', 'old@example.test', 'hills');
    Object.assign(process.env, { CONTACT_EMAIL: 'info@example.test', SALES_EMAIL: 'sales@example.test' });
    const [hillsSet, agroSet] = await Promise.all([Setting.all('hills'), Setting.all('agro')]);
    check('contact details in .env are used in both shops and marked as such', hillsSet.contact_email === 'info@example.test' && agroSet.sales_email === 'sales@example.test'
      && hillsSet.contact_from_env.includes('contact_email') && !hillsSet.contact_from_env.includes('contact_phone'), JSON.stringify(hillsSet.contact_from_env));
    Object.assign(process.env, { AGRO_CONTACT_PHONE: '9000000001' });
    const [hillsOwn, agroOwn] = await Promise.all([Setting.all('hills'), Setting.all('agro')]);
    check('a shop\'s own contact details in .env are used in that shop only', agroOwn.contact_phone === '9000000001' && hillsOwn.contact_phone !== '9000000001'
      && agroOwn.contact_from_env.includes('contact_phone') && !hillsOwn.contact_from_env.includes('contact_phone') && agroOwn.contact_email === 'info@example.test', JSON.stringify([agroOwn.contact_phone, hillsOwn.contact_phone]));
    Object.assign(process.env, { CONTACT_EMAIL: '', SALES_EMAIL: '', AGRO_CONTACT_PHONE: '' });
    check('settings both shops shared before carry on in each', hillsOwn.gstin === '33ABCDE1234F1Z5' && agroOwn.gstin === '33ABCDE1234F1Z5', JSON.stringify([hillsOwn.gstin, agroOwn.gstin]));
    await Setting.set('gstin', '29ABCDE1234F1Z5', 'agro');
    check('…and are then each shop\'s own', (await Setting.all('hills')).gstin === '33ABCDE1234F1Z5' && (await Setting.all('agro')).gstin === '29ABCDE1234F1Z5');
    check('the old name Agrinanban becomes Kurinji Roots Agro', agroName === 'Kurinji Roots Agro' && bannerTitle === 'Kurinji Roots Agro', `${agroName} / ${bannerTitle}`);
    const [hills, agro] = await counts();
    check('the live server starts both shops with no products (they are added in the seller panel)', hills === 0 && agro === 0, `hills ${hills}, agro ${agro}`);
    const slidesOf = () => col('banners').find({ store: 'hills' }).sort({ sort: 1 }).toArray();
    const slides = await slidesOf();
    check('Kurinji Roots starts with its banner design first, the starter slide switched off', slides.length === 2 && !!slides[0].image && slides[0].active === 1 && slides[0].text_place === 'below'
      && slides[0].button_text === 'Shop all products' && slides[0].button_link === '/shop' && slides[1].badge === 'From the hills' && slides[1].active === 0, JSON.stringify(slides.map((b) => [b.title, b.active, !!b.image])));
    await bootstrap();
    const again = await counts();
    check('starting again adds no products or banners', again[0] === 0 && again[1] === 0 && (await slidesOf()).length === 2, `hills ${again[0]}, agro ${again[1]}`);
    check('nor a second house account', (await col('sellers').countDocuments({ house: 1 })) === 1);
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
    check('a product without an HSN code is given its kind\'s when the server starts; a typed one is kept', shears.hsn === '820150' && neemCake.hsn === '2306', `${shears.hsn} ${neemCake.hsn}`);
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

// Sending email for real (services/mailService.js): to a stand-in mail server on this computer
// that answers as Titan's does, signs the mailbox in, and keeps what it is given
// Admin › Sales inbox: the sales mailbox read over IMAP from the stand-in, answered through the
// stand-in mail server
async function checkSalesInbox() {
  const HILLS = { 'X-Store': 'hills' };
  await call('admin', 'POST', '/api/admin/login', ADMIN);
  const box = salesImap.folders;
  let r = await call('admin', 'GET', '/api/admin/inbox');
  const items = (r.json && r.json.items) || [];
  check('the sales inbox lists the mailbox, newest first, with the folders it has', r.status === 200 && r.json.ready && r.json.address === SALES.user
    && items.map((item) => item.uid).join() === '3,2,1' && r.json.folders.map((folder) => folder.id).join() === 'inbox,sent,spam,trash', JSON.stringify(r.json).slice(0, 300));
  check('…who each is from, in any language, which are unread and which have attachments', items[1] && items[1].from.name === 'ரவி குமார்' && items[1].from.address === 'ravi@example.com'
    && items[1].subject === 'Bulk order — pepper' && !items[1].seen && items[2].seen && items[1].attachment && !items[2].attachment, JSON.stringify(items[1]));
  r = await call('admin', 'GET', '/api/admin/inbox/unread');
  check('the admin menu counts the unread emails', r.json.unread === 2, JSON.stringify(r.json));
  r = await call('admin', 'GET', `/api/admin/inbox?q=${encodeURIComponent('pepper')}`);
  const tamil = await call('admin', 'GET', `/api/admin/inbox?q=${encodeURIComponent('மிளகு')}`);
  check('searching finds emails by their words, in English or Tamil', r.json.items.map((item) => item.uid).join() === '2' && tamil.json.items.map((item) => item.uid).join() === '3',
    `${JSON.stringify(r.json.items.map((item) => item.uid))} ${JSON.stringify(tamil.json.items.map((item) => item.uid))}`);

  r = await call('admin', 'GET', '/api/admin/inbox/message?folder=inbox&uid=2');
  check('an email opens with its text, everyone it went to and its attachments', r.status === 200 && r.json.text.includes('black pepper (மிளகு) every month.') && r.json.cc[0].address === 'priya@example.com'
    && r.json.attachments.length === 1 && r.json.attachments[0].name === 'list.pdf', JSON.stringify(r.json).slice(0, 300));
  check('…and is marked read in the mailbox', box.INBOX.messages[1].flags.has('\\Seen') && (await call('admin', 'GET', '/api/admin/inbox/unread')).json.unread === 1);
  r = await call('admin', 'GET', '/api/admin/inbox/attachment?folder=inbox&uid=2&n=0');
  check('an attachment downloads as a file, never shown in the admin panel itself', r.status === 200 && r.text === '%PDF-1.4 our list' && r.headers['content-type'] === 'application/octet-stream'
    && /^attachment; filename="list\.pdf"/.test(r.headers['content-disposition']) && r.headers['x-content-type-options'] === 'nosniff', JSON.stringify(r.headers));
  r = await call('admin', 'GET', '/api/admin/inbox/message?folder=inbox&uid=3');
  check("an email's own pictures show in place, not as attachments; pictures from the web stay as they are", r.json.html.includes('src="data:image/png;base64,')
    && r.json.html.includes('src="https://example.com/banner.png"') && r.json.attachments.length === 0, r.json.html && r.json.html.slice(0, 160));
  r = await call('admin', 'PUT', '/api/admin/inbox/message/seen', { folder: 'inbox', uid: 3, seen: false });
  check('an email can be marked unread again', r.status === 200 && !box.INBOX.messages[2].flags.has('\\Seen'));
  const odd = await Promise.all([
    call('admin', 'GET', '/api/admin/inbox/message?folder=inbox&uid=2%20(BODY[])'),
    call('admin', 'GET', '/api/admin/inbox/message?folder=..%2F..%2Fetc&uid=2'),
    call('admin', 'GET', '/api/admin/inbox/message?folder=inbox&uid=99'),
  ]);
  check('only whole email numbers and known folders reach the mail server', odd[0].status === 400 && odd[1].status === 200 && odd[1].json.uid === 2 && odd[2].status === 404,
    odd.map((answer) => answer.status).join());
  const shopPolicy = (await call('hills', 'GET', '/api/store')).headers['content-security-policy'] || '';
  const adminPolicy = (await call('admin', 'GET', '/api/admin/me')).headers['content-security-policy'] || '';
  check("pictures from the web are allowed in the admin panel (for emails), not in the shops", /img-src [^;]*https:(?=[ ;]|$)/.test(adminPolicy) && !/img-src [^;]*https:(?=[ ;]|$)/.test(shopPolicy), `${adminPolicy} | ${shopPolicy}`);

  // Answering
  r = await call('admin', 'POST', '/api/admin/inbox/send', { to: 'ravi@example.com', subject: 'Re: x', text: 'Hi' }, { 'X-Requested-With': '' });
  check('sending needs the header other sites cannot send', r.status === 403, r.status);
  r = await call('admin', 'POST', '/api/admin/inbox/send', { to: 'ravi@example, priya@example.com', subject: '', text: '' });
  check('a wrong address or an empty subject is pointed out', r.status === 400 && /ravi@example/.test(r.json.errors.to) && r.json.errors.subject && r.json.errors.text, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/inbox/send', { to: 'Ravi <ravi@example.com>', cc: 'priya@example.com', subject: 'Re: Bulk order — pepper', text: 'Dear Ravi,\nIt is ₹620 a kg.', reply: { folder: 'inbox', uid: 2 } }, HILLS);
  const sent = salesSmtp.received[salesSmtp.received.length - 1] || { to: [], data: '' };
  const head = sent.data.split('\r\n\r\n')[0];
  const plain = Buffer.from((sent.data.split(/--kr_[0-9a-f]+/)[1] || '').split('\r\n\r\n')[1].replace(/\s+/g, ''), 'base64').toString('utf8');
  check('a reply goes out from the sales mailbox, signed in as it, to everyone on it', r.status === 200 && r.json.sent && salesSmtp.logins.includes(SALES.user) && sent.from === SALES.user
    && sent.to.join() === 'ravi@example.com,priya@example.com' && /^From: ".+" <sales@example\.test>$/m.test(head) && /^Cc: <priya@example\.com>$/m.test(head), `${r.status} ${JSON.stringify(r.json)} ${JSON.stringify(head.slice(0, 300))}`);
  check('…threaded under the email it answers, which it quotes', /^In-Reply-To: <r2@example\.com>$/m.test(head) && /^References: <older@example\.com> <r2@example\.com>$/m.test(head)
    && plain.startsWith('Dear Ravi,\r\nIt is ₹620 a kg.') && plain.includes('> We need 50 kg of black pepper'), JSON.stringify(plain.slice(0, 200)));
  check('…with a copy in Sent, and the email marked answered', r.json.saved && box.Sent.messages.length === 1 && box.Sent.messages[0].flags.has('\\Seen')
    && box.Sent.messages[0].raw.toString().includes('In-Reply-To: <r2@example.com>') && box.INBOX.messages[1].flags.has('\\Answered'));
  r = await call('admin', 'GET', '/api/admin/inbox?folder=sent');
  check('the Sent folder lists it', r.json.items.length === 1 && r.json.items[0].subject === 'Re: Bulk order — pepper' && r.json.items[0].to[0].address === 'ravi@example.com', JSON.stringify(r.json.items));
  r = await call('admin', 'POST', '/api/admin/inbox/send', { to: 'a@example.com; b@example.com', subject: 'Price list', text: 'Attached soon.' });
  check('a new email (not a reply) goes to each address', r.status === 200 && salesSmtp.received[salesSmtp.received.length - 1].to.join() === 'a@example.com,b@example.com'
    && !/In-Reply-To/.test(salesSmtp.received[salesSmtp.received.length - 1].data), JSON.stringify(r.json));

  // Without the settings, or with a wrong password (this process's own copy of the service)
  const keys = ['SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'IMAP_HOST', 'IMAP_PORT'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    const inbox = require('../src/services/inboxService');
    Object.assign(process.env, { SALES_MAIL_USER: '', SALES_MAIL_PASSWORD: '' });
    check('without the mailbox settings the inbox says which are missing', !inbox.status().ready && /SALES_MAIL_USER and SALES_MAIL_PASSWORD are not set/.test(inbox.status().error), inbox.status().error);
    Object.assign(process.env, { SALES_MAIL_USER: SALES.user, SALES_MAIL_PASSWORD: 'wrong', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(salesImap.port) });
    let refused = '';
    try { await inbox.list('agro', {}); } catch (err) { refused = err.message; }
    check("a wrong password says so, with the mail server's reason", /refused the mailbox login \(check SALES_MAIL_USER and SALES_MAIL_PASSWORD\): NO \[AUTHENTICATIONFAILED\]/.test(refused), refused);
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }

  // The email reader on its own: the forms mail apps send
  const parser = require('../src/services/mailParser');
  const latin = parser.parseMessage(Buffer.concat([Buffer.from('From: x@example.com\r\nSubject: =?iso-8859-1?q?caf=E9?=\r\nContent-Type: text/plain; charset=iso-8859-1\r\n\r\n'), Buffer.from([0x63, 0x61, 0x66, 0xe9])]));
  const named = parser.parseParams("attachment; filename*0*=UTF-8''%E0%AE%B5%E0%AE%BF; filename*1=\"lai.pdf\"");
  check('emails in other character sets and long attachment names are read right', latin.subject === 'café' && latin.text === 'café' && named.params.filename === 'விlai.pdf',
    `${latin.subject} ${latin.text} ${named.params.filename}`);
}

async function checkMailServer() {
  const net = require('net');
  const received = [];
  const logins = [];
  const stand = net.createServer((socket) => {
    let buffer = '';
    let inData = false;
    socket.write('220 stand-in ESMTP\r\n');
    socket.on('data', (chunk) => {
      buffer += chunk.toString();
      for (;;) {
        if (inData) {
          const end = buffer.indexOf('\r\n.\r\n');
          if (end < 0) return;
          received.push(buffer.slice(0, end));
          buffer = buffer.slice(end + 5);
          inData = false;
          socket.write('250 2.0.0 queued\r\n');
          continue;
        }
        const at = buffer.indexOf('\r\n');
        if (at < 0) return;
        const line = buffer.slice(0, at);
        buffer = buffer.slice(at + 2);
        if (/^EHLO/i.test(line)) socket.write('250-stand-in\r\n250-AUTH PLAIN LOGIN\r\n250 8BITMIME\r\n');
        else if (/^AUTH PLAIN /i.test(line)) {
          const login = Buffer.from(line.slice(11), 'base64').toString();
          const known = ['\0orders@example.test\0mail-password', '\0hello@example.test\0hello-password', '\0hills-orders@example.test\0hills-password'].includes(login);
          if (known) logins.push(login.split('\0')[1]);
          socket.write(known ? '235 2.7.0 ok\r\n' : '535 5.7.8 bad login\r\n');
        }
        else if (/^(MAIL FROM|RCPT TO):/i.test(line)) socket.write(/nobody@/.test(line) ? '550 5.1.1 no such mailbox\r\n' : '250 ok\r\n');
        else if (/^DATA/i.test(line)) { inData = true; socket.write('354 go on\r\n'); }
        else if (/^QUIT/i.test(line)) { socket.write('221 bye\r\n'); socket.end(); return; }
        else socket.write('502 not here\r\n');
      }
    });
  });
  await new Promise((resolve) => { stand.listen(0, '127.0.0.1', resolve); });
  const keys = ['MAIL_MODE', 'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'MAIL_OFFERS_FROM', 'HILLS_SMTP_USER', 'HILLS_SMTP_PASSWORD'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { MAIL_MODE: '', SMTP_HOST: '127.0.0.1', SMTP_PORT: String(stand.address().port), SMTP_USER: 'orders@example.test', SMTP_PASSWORD: 'mail-password', MAIL_FROM: '',
    SMTP_OFFERS_USER: '', SMTP_OFFERS_PASSWORD: '', MAIL_OFFERS_FROM: '' });
  try {
    const mail = require('../src/services/mailService');
    const L = require('../src/services/emailLayout');
    const { html, text } = L.render({ store: 'hills', shop: 'Kurinji Roots', parts: [L.heading('Your order is confirmed'), L.para('.A line that starts with a dot')] });
    const result = await mail.send({ to: 'Buyer@Example.test', subject: 'Order AR1 confirmed — நன்றி', html, text, fromName: 'Kurinji Roots', replyTo: 'info@example.test', headers: { 'List-Unsubscribe': '<https://kurinjiroots.com/u>' } });
    const message = received[0] || '';
    const head = message.split('\r\n\r\n')[0];
    const plain = Buffer.from((message.split(/--kr_[0-9a-f]+/)[1] || '').split('\r\n\r\n')[1].replace(/\s+/g, ''), 'base64').toString('utf8');
    check('an email is signed in and sent through the mail server, from the mailbox', !!result.messageId && /^From: "Kurinji Roots" <orders@example\.test>$/m.test(head) && /^To: <buyer@example\.test>$/m.test(head)
      && /^Reply-To: <info@example\.test>$/m.test(head) && /^List-Unsubscribe: <https:\/\/kurinjiroots\.com\/u>$/m.test(head), JSON.stringify(head.slice(0, 300)));
    check('…its subject in any language, with a plain text and an HTML version', /^Subject: =\?UTF-8\?B\?/m.test(head) && /multipart\/alternative/.test(head)
      && plain.startsWith('Your order is confirmed') && plain.includes('.A line that starts with a dot') && /text\/html/.test(message), JSON.stringify(plain.slice(0, 80)));
    const photoRows = L.rows([{ image: 'https://kurinjiroots.com/uploads/a1.jpg', left: 'Wild Hill Honey', right: '₹350.00' }, { image: null, left: 'Farm Green Cardamom', right: '₹480.00' }]).html;
    const plainRows = L.rows([{ left: 'Items', right: '₹830.00' }, { left: 'Total', right: '₹950.00', strong: true }]).html;
    check("the items of an order in its emails start with each product's photo, an empty tile for one without; totals have none",
      photoRows.includes('<img src="https://kurinjiroots.com/uploads/a1.jpg" width="64" alt="Wild Hill Honey"') && (photoRows.match(/<img /g) || []).length === 1
      && (photoRows.match(/<td width="76"/g) || []).length === 2 && !plainRows.includes('<img') && !plainRows.includes('width="76"'), photoRows.slice(0, 300));
    const agroHtml = L.render({ store: 'agro', shop: 'Kurinji Roots Agro', parts: [] }).html;
    const logoOf = (page) => (page.match(/<img src="([^"]+\/email-logo\.png)"[^>]*alt="([^"]*)"/) || []).slice(1).join(' ');
    check("each shop's emails open with its full logo from its own site, its name in its place while pictures are off",
      logoOf(html) === `${URLS.hills}/email-logo.png Kurinji Roots`
      && logoOf(agroHtml) === `${URLS.agro}/email-logo.png Kurinji Roots Agro`
      && ['hills', 'agro'].every((shop) => fs.existsSync(path.join(__dirname, '..', '..', 'frontend', 'public', shop, 'email-logo.png'))), `${logoOf(html)} | ${logoOf(agroHtml)}`);
    let refused = '';
    try { await mail.send({ to: 'nobody@example.test', subject: 'x', html: 'x', text: 'x' }); } catch (err) { refused = err.message; }
    check("an address the mail server refuses is reported with the server's reason", /refused the address nobody@example\.test: 550/.test(refused), refused);

    // Registration welcomes and offers: from the orders mailbox until they have their own
    const fromLine = () => (received[received.length - 1].match(/^From: .*$/m) || [''])[0];
    await mail.send({ to: 'buyer@example.test', subject: 'Welcome', html: 'x', text: 'x', fromName: 'Kurinji Roots', sender: 'offers' });
    check('without a mailbox of their own, welcomes and offers come from the orders mailbox', logins[logins.length - 1] === 'orders@example.test' && fromLine().includes('<orders@example.test>'), fromLine());
    Object.assign(process.env, { SMTP_OFFERS_USER: 'hello@example.test', SMTP_OFFERS_PASSWORD: 'hello-password' });
    const offerSent = await mail.send({ to: 'buyer@example.test', subject: 'Monsoon sale', html: 'x', text: 'x', fromName: 'Kurinji Roots', sender: 'offers' });
    check('with their own, they sign in to it and come from it', logins[logins.length - 1] === 'hello@example.test' && fromLine().includes('<hello@example.test>') && offerSent.from === 'hello@example.test', `${logins.join(', ')} ${fromLine()}`);
    await mail.send({ to: 'buyer@example.test', subject: 'Order confirmed', html: 'x', text: 'x', fromName: 'Kurinji Roots' });
    check('…while order emails still come from the orders mailbox', logins[logins.length - 1] === 'orders@example.test' && fromLine().includes('<orders@example.test>'), fromLine());
    process.env.SMTP_OFFERS_PASSWORD = 'wrong';
    refused = '';
    try { await mail.send({ to: 'buyer@example.test', subject: 'x', html: 'x', text: 'x', sender: 'offers' }); } catch (err) { refused = err.message; }
    check("a wrong password for the offers mailbox names that mailbox's settings", /check SMTP_OFFERS_USER and SMTP_OFFERS_PASSWORD\): 535/.test(refused), refused);

    process.env.SMTP_PASSWORD = 'wrong';
    refused = '';
    try { await mail.send({ to: 'buyer@example.test', subject: 'x', html: 'x', text: 'x' }); } catch (err) { refused = err.message; }
    check('a wrong mailbox password says to check it', /mailbox login \(check SMTP_USER and SMTP_PASSWORD\): 535/.test(refused), refused);

    // A shop with mailboxes of its own sends from them; the other keeps the shared ones
    Object.assign(process.env, { SMTP_PASSWORD: 'mail-password', SMTP_OFFERS_PASSWORD: 'hello-password', HILLS_SMTP_USER: 'hills-orders@example.test', HILLS_SMTP_PASSWORD: 'hills-password' });
    const hillsSent = await mail.send({ to: 'buyer@example.test', subject: 'Order confirmed', html: 'x', text: 'x', fromName: 'Kurinji Roots', store: 'hills' });
    const hillsFrom = fromLine();
    await mail.send({ to: 'buyer@example.test', subject: 'Welcome', html: 'x', text: 'x', fromName: 'Kurinji Roots', sender: 'offers', store: 'hills' });
    check("a shop with a mailbox of its own signs in to it and sends from it (welcomes and offers too, until it has an offers one)", hillsSent.from === 'hills-orders@example.test'
      && hillsFrom.includes('<hills-orders@example.test>') && logins.slice(-2).join() === 'hills-orders@example.test,hills-orders@example.test' && fromLine().includes('<hills-orders@example.test>'), `${logins.slice(-2).join()} ${hillsFrom}`);
    await mail.send({ to: 'buyer@example.test', subject: 'Order confirmed', html: 'x', text: 'x', fromName: 'Kurinji Roots Agro', store: 'agro' });
    check('…while the other shop keeps sending from the shared mailboxes', logins[logins.length - 1] === 'orders@example.test' && fromLine().includes('<orders@example.test>'), fromLine());
    check('the admin panel is told whose mailboxes each shop sends from', mail.status('hills').shopOwn && mail.status('hills').from === 'hills-orders@example.test'
      && !mail.status('agro').shopOwn && mail.status('agro').ownNames.includes('AGRO_SMTP_USER'), JSON.stringify(mail.status('agro')));
    process.env.HILLS_SMTP_PASSWORD = '';
    check("a shop with only part of its own mailbox settings names its own that are missing, never using the shared ones", /HILLS_SMTP_USER and HILLS_SMTP_PASSWORD are not set/.test(mail.configError('orders', 'hills') || ''),
      mail.configError('orders', 'hills'));
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    stand.close();
  }
}

// Each shop's own WhatsApp number and sales mailbox (this process's own copy of the services)
async function checkShopChannels() {
  const keys = ['WHATSAPP_MODE', 'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'AGRO_WHATSAPP_TOKEN', 'AGRO_WHATSAPP_PHONE_NUMBER_ID', 'HILLS_WHATSAPP_TOKEN', 'HILLS_WHATSAPP_PHONE_NUMBER_ID',
    'SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'HILLS_SALES_MAIL_USER', 'HILLS_SALES_MAIL_PASSWORD', 'IMAP_HOST', 'IMAP_PORT'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  try {
    const whatsapp = require('../src/services/whatsappService');
    Object.assign(process.env, { WHATSAPP_MODE: '', WHATSAPP_TOKEN: 'shared-token', WHATSAPP_PHONE_NUMBER_ID: '1001', AGRO_WHATSAPP_TOKEN: 'agro-token', AGRO_WHATSAPP_PHONE_NUMBER_ID: '', HILLS_WHATSAPP_TOKEN: '', HILLS_WHATSAPP_PHONE_NUMBER_ID: '' });
    check("a shop with its own WhatsApp settings uses only its own, and names its own that are missing", /AGRO_WHATSAPP_TOKEN and AGRO_WHATSAPP_PHONE_NUMBER_ID are not set/.test(whatsapp.configError('agro') || '')
      && whatsapp.status('agro').shopOwn && whatsapp.configError('hills') === null && !whatsapp.status('hills').shopOwn, whatsapp.configError('agro'));

    const inbox = require('../src/services/inboxService');
    Object.assign(process.env, { SALES_MAIL_USER: SALES.user, SALES_MAIL_PASSWORD: SALES.password, HILLS_SALES_MAIL_USER: SALES.user, HILLS_SALES_MAIL_PASSWORD: 'wrong', IMAP_HOST: '127.0.0.1', IMAP_PORT: String(salesImap.port) });
    let refused = '';
    try { await inbox.list('hills', {}); } catch (err) { refused = err.message; }
    const shared = await inbox.list('agro', {});
    check("a shop with a sales mailbox of its own reads that one (its wrong password named by the shop's own settings), the other shop the shared one",
      /check HILLS_SALES_MAIL_USER and HILLS_SALES_MAIL_PASSWORD/.test(refused) && shared.items.length > 0 && inbox.status('hills').shopOwn && !inbox.status('agro').shopOwn, refused);
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
  }
}

// Who can order (orderingService), and which Razorpay keys each mode uses (paymentService)
function checkModes() {
  const { openToEveryone } = require(path.join(BACKEND, 'src', 'services', 'orderingService'));
  check('everyone can order only while orders are on and payments are live', openToEveryone({ ordersOpen: true, paymentMode: 'live', provider: 'razorpay' })
    && !openToEveryone({ ordersOpen: true, paymentMode: 'test', provider: 'razorpay' }) && !openToEveryone({ ordersOpen: false, paymentMode: 'live', provider: 'razorpay' })
    && openToEveryone({ ordersOpen: true, paymentMode: 'test', provider: 'mock' }) && !openToEveryone({ ordersOpen: false, paymentMode: 'test', provider: 'mock' }));
  const { spawnSync } = require('child_process');
  const keys = { RAZORPAY_KEY_ID: '', RAZORPAY_KEY_SECRET: '', RAZOR_PAY_KEY_ID: '', RAZOR_PAY_KEY: '', RAZOR_PAY_KEY_SECRET: '', RAZOR_PAY_SECRET: '',
    RAZORPAY_TEST_KEY_ID: '', RAZORPAY_TEST_KEY_SECRET: '', RAZORPAY_LIVE_KEY_ID: '', RAZORPAY_LIVE_KEY_SECRET: '', SHIPROCKET_EMAIL: '', SHIPROCKET_PASSWORD: '',
    ...Object.fromEntries(['AGRO', 'HILLS'].flatMap((shop) => ['RAZORPAY_TEST_KEY_ID', 'RAZORPAY_TEST_KEY_SECRET', 'RAZORPAY_LIVE_KEY_ID', 'RAZORPAY_LIVE_KEY_SECRET', 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD'].map((name) => [`${shop}_${name}`, '']))) };
  const ask = (env) => {
    const script = `const p = require(${JSON.stringify(path.join(BACKEND, 'src', 'services', 'paymentService'))});
      const s = require(${JSON.stringify(path.join(BACKEND, 'src', 'services', 'shiprocketService'))});
      (async () => console.log(JSON.stringify({ test: await p.configError(undefined, 'test'), live: await p.configError(undefined, 'live'), older: p.modeOf({}), kept: p.modeOf({ payment_mode: 'test' }),
        agro: p.accountOf('agro'), hills: p.accountOf('hills'), agroTest: await p.configError('agro', 'test'), agroLive: await p.configError('agro', 'live'), hillsLive: await p.configError('hills', 'live'),
        ship: { agro: s.of('agro').account, hills: s.of('hills').account, agroLogin: s.of('agro').login, hillsLogin: s.of('hills').login, entered: s.of('agro', 'shared').account, agroHas: s.of('agro').hasLogin(), hillsHas: s.of('hills').hasLogin() } })))();`;
    const result = spawnSync(process.execPath, ['-e', script], { env: { ...process.env, ...keys, PAYMENT_PROVIDER: 'razorpay', ...env }, encoding: 'utf8' });
    try { return JSON.parse(result.stdout); } catch { return { failed: result.stderr }; }
  };
  let got = ask({ RAZORPAY_TEST_KEY_ID: 'rzp_test_abc123', RAZORPAY_TEST_KEY_SECRET: 'secret-one', RAZORPAY_LIVE_KEY_ID: 'rzp_live_xyz789', RAZORPAY_LIVE_KEY_SECRET: 'secret-two' });
  check('Razorpay keeps test keys and live keys side by side', got.test === null && got.live === null && got.kept === 'test', JSON.stringify(got));
  got = ask({ RAZORPAY_TEST_KEY_ID: 'rzp_test_abc123', RAZORPAY_TEST_KEY_SECRET: 'secret-one' });
  check('…and says when the live keys are missing', got.test === null && /RAZORPAY_LIVE_KEY_ID/.test(got.live || ''), JSON.stringify(got));
  got = ask({ RAZORPAY_LIVE_KEY_ID: 'rzp_test_abc123', RAZORPAY_LIVE_KEY_SECRET: 'secret-one' });
  check('…or when test keys were put in as the live ones', /is not one of Razorpay's live keys/.test(got.live || ''), JSON.stringify(got));
  got = ask({ RAZORPAY_KEY_ID: 'rzp_live_old999', RAZORPAY_KEY_SECRET: 'secret-old' });
  check('a pair under the older names counts as live or test by its key id', got.live === null && /RAZORPAY_TEST_KEY_ID/.test(got.test || '') && got.older === 'live', JSON.stringify(got));

  // A shop with a Razorpay account and a Shiprocket account of its own (AGRO_…), beside the shared ones
  const shared = { RAZORPAY_TEST_KEY_ID: 'rzp_test_abc123', RAZORPAY_TEST_KEY_SECRET: 'secret-one', RAZORPAY_LIVE_KEY_ID: 'rzp_live_xyz789', RAZORPAY_LIVE_KEY_SECRET: 'secret-two',
    SHIPROCKET_EMAIL: 'api@shared.test', SHIPROCKET_PASSWORD: 'shared-pass' };
  got = ask(shared);
  check('without keys of their own, both shops use the shared Razorpay keys and Shiprocket login', got.agro === 'shared' && got.hills === 'shared' && got.agroLive === null
    && got.ship.agro === 'shared' && got.ship.hills === 'shared' && got.ship.agroHas === true, JSON.stringify(got));
  got = ask({ ...shared, AGRO_RAZORPAY_TEST_KEY_ID: 'rzp_test_agro111', AGRO_RAZORPAY_TEST_KEY_SECRET: 'agro-secret', AGRO_SHIPROCKET_EMAIL: 'api@agro.test' });
  check('a shop with keys of its own uses only its own', got.agro === 'agro' && got.agroTest === null && got.hills === 'shared' && got.hillsLive === null, JSON.stringify(got));
  check('…never the shared live keys, when its own live keys are missing', /AGRO_RAZORPAY_LIVE_KEY_ID/.test(got.agroLive || ''), JSON.stringify(got));
  check('a shop with a Shiprocket login of its own uses that account, and says when half of it is missing', got.ship.agro === 'agro' && got.ship.agroHas === false
    && JSON.stringify(got.ship.agroLogin) === '["AGRO_SHIPROCKET_EMAIL","AGRO_SHIPROCKET_PASSWORD"]' && got.ship.hills === 'shared' && got.ship.hillsHas === true, JSON.stringify(got.ship));
  check('a parcel entered in the shared account is still booked and tracked with it', got.ship.entered === 'shared', JSON.stringify(got.ship));
}

// Free delivery ("For free delivery i can set for all customers and particular customers also"):
// given to one customer on their page, or to every order in Settings › Shipping; the cart, the
// product page's PIN code check and the product feed charge nothing, and say why.
// Orders taken by phone or WhatsApp and sent by courier (admin › Offline sales › New sale › By courier;
// asked for on 30 Dec 2026): for one of the shop's customers, chosen or added by the shop, to an
// address the admin adds to their book, paid outside the website, and from then on an order like any
// other. Taken away again at the end, so the checks after these find the shop as it was.
// The store's own change in the admin panel: a product's price, stock and photos, and which photos the
// website shows (productController.storeChange)
async function checkStoreChange(honey, sized, HILLS, HOUSE) {
  const { UPLOAD_DIR } = require('../src/config/db');
  const products = () => require('../src/config/db').col('products');
  const moves = () => require('../src/config/db').col('stock_moves');
  const KEEP = { _id: 0, price: 1, mrp: 1, stock: 1, unit: 1, weight: 1, variants: 1, image: 1, images: 1, hidden_images: 1, approval: 1, share_image: 1, share_of: 1 };
  let saved;
  let savedSized;
  await inDb(async () => {
    saved = await products().findOne({ id: honey.id }, { projection: KEEP });
    savedSized = await products().findOne({ id: sized.id }, { projection: KEEP });
    await products().updateOne({ id: honey.id }, { $set: { images: ['e2e-a.webp', 'e2e-b.webp', 'e2e-c.webp'], image: 'e2e-a.webp' }, $unset: { share_image: '', share_of: '', hidden_images: '' } });
  });
  const change = (id, body, headers = HILLS) => call('admin', 'PUT', `/api/admin/products/${id}/store-change`, body, headers);
  const stockNow = async () => (await call('admin', 'GET', `/api/admin/products/${honey.id}`, undefined, HILLS)).json.stock;
  const was = String(await stockNow());
  const photos = (order, hidden = []) => ({ order: JSON.stringify(order), hidden: JSON.stringify(hidden) });
  let r = await change(honey.id, { price: '345.00', mrp: '400', stock: was, stock_was: was, ...photos(['e2e-b.webp', 'e2e-a.webp', 'e2e-c.webp'], ['e2e-b.webp']) });
  check('the admin changes a product\'s price and photos, keeping one photo off the website', r.status === 200 && r.json.price === 34500 && r.json.mrp === 40000
    && r.json.images.join() === 'e2e-b.webp,e2e-a.webp,e2e-c.webp' && r.json.hidden_images.join() === 'e2e-b.webp' && r.json.image === 'e2e-a.webp', JSON.stringify(r.json).slice(0, 300));
  check('…and the product stays approved: the store\'s own change needs no approval', r.json.approval === saved.approval && saved.approval === 'approved', r.json.approval);
  check('…its stock left as it was, as it was not changed', r.json.stock === Number(was), `${r.json.stock} vs ${was}`);
  r = await call('hills', 'GET', `/api/products/${honey.slug}`);
  check('shoppers see only the photos shown, the first of them the main one', r.json.images.join() === 'e2e-a.webp,e2e-c.webp' && r.json.image === 'e2e-a.webp'
    && r.json.hidden_images === undefined && r.json.price === 34500, JSON.stringify([r.json.images, r.json.image, r.json.hidden_images]));
  r = await call('hills', 'GET', `/product/${honey.slug}`);
  check('…the product page too, link previews and Google included', r.text.includes('e2e-a.webp') && r.text.includes('e2e-c.webp') && !r.text.includes('e2e-b.webp'));
  r = await call('hills', 'GET', '/sitemap.xml');
  check('…and the sitemap', r.text.includes('e2e-c.webp') && !r.text.includes('e2e-b.webp'));
  r = await call('hills', 'GET', '/product-feed.xml');
  check('…and the product feed', r.text.includes('e2e-a.webp') && !r.text.includes('e2e-b.webp'));
  r = await call('hills', 'GET', `/api/products?q=${encodeURIComponent(honey.name)}`);
  check('…and the shop\'s lists show the main photo shown', r.json.some((p) => p.id === honey.id && p.image === 'e2e-a.webp' && !(p.images || []).includes('e2e-b.webp')));

  // A seller's save keeps the store's choice
  const p = (await call(HOUSE, 'GET', `/api/seller/products/${honey.id}`)).json;
  check('the seller panel is told which photos the shop keeps off the website', (p.hidden_images || []).join() === 'e2e-b.webp');
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honey.id}`, { store: p.store, name: p.name, category_id: p.category_id || '', unit: p.unit || '', price: (p.price / 100).toFixed(2), stock: String(p.stock), description: p.description || '',
    tax_rate: String(p.tax_rate), hsn: p.hsn || '', brand: p.brand || '', mrp: p.mrp ? (p.mrp / 100).toFixed(2) : '', weight: p.weight ? String(p.weight) : '', sku: p.sku || '', barcode: p.barcode || '' });
  check('…and saving it there keeps them off', r.status === 200 && r.json.hidden_images.join() === 'e2e-b.webp' && r.json.image === 'e2e-a.webp', JSON.stringify(r.json).slice(0, 200));
  r = await call(HOUSE, 'PUT', `/api/seller/products/${honey.id}`, { store: p.store, name: p.name, category_id: p.category_id || '', unit: p.unit || '', price: (p.price / 100).toFixed(2), stock: String(p.stock), description: p.description || '',
    tax_rate: String(p.tax_rate), hsn: p.hsn || '', brand: p.brand || '', mrp: p.mrp ? (p.mrp / 100).toFixed(2) : '', weight: p.weight ? String(p.weight) : '', sku: p.sku || '', barcode: p.barcode || '', order: JSON.stringify(['e2e-a.webp', 'e2e-b.webp']) });
  check('…a photo removed there is no longer kept off', r.status === 200 && r.json.images.join() === 'e2e-a.webp,e2e-b.webp' && r.json.hidden_images.join() === 'e2e-b.webp', JSON.stringify([r.json.images, r.json.hidden_images]));
  await call('admin', 'PUT', `/api/admin/products/${honey.id}/approval`, { approval: 'approved' }, HILLS);

  // Stock: changed, it is recorded; left as the form found it, goods sold meanwhile are not put back
  const before = await stockNow();
  r = await change(honey.id, { price: '345', mrp: '', stock: String(before + 5), stock_was: String(before), ...photos(['e2e-a.webp', 'e2e-b.webp'], ['e2e-b.webp']) });
  let moved = [];
  await inDb(async () => { moved = await moves().find({ note: 'Stock changed in the admin panel' }).toArray(); });
  check('a stock change is saved, and recorded with the stock\'s movements as the admin\'s', r.status === 200 && r.json.stock === before + 5 && r.json.mrp === null
    && moved.length === 1 && moved[0].qty === 5 && moved[0].item.id === honey.id && !!moved[0].by, JSON.stringify([r.json.stock, moved]));
  await inDb(async () => { await products().updateOne({ id: honey.id }, { $inc: { stock: -2 } }); });
  r = await change(honey.id, { price: '345', mrp: '', stock: String(before + 5), stock_was: String(before + 5), ...photos(['e2e-a.webp', 'e2e-b.webp'], ['e2e-b.webp']) });
  check('…while stock left as the form found it keeps what was sold meanwhile', r.status === 200 && r.json.stock === before + 3, String(r.json.stock));

  // What is refused
  const bad = await Promise.all([{ price: '' }, { price: '0' }, { price: '345', mrp: '300' }, { price: '345', stock: '2.5' }, { price: '345', mrp: 'abc' }]
    .map((typed) => change(honey.id, { mrp: '', stock: String(before + 3), stock_was: String(before + 3), ...typed })));
  check('a missing or wrong price, an MRP below it, or stock that is not a whole number is refused', bad.every((x) => x.status === 422) && !!bad[0].json.errors.price
    && !!bad[2].json.errors.mrp && !!bad[3].json.errors.stock, bad.map((x) => `${x.status} ${JSON.stringify(x.json.errors)}`).join(' | '));
  check('…and nothing is changed by it', (await call('admin', 'GET', `/api/admin/products/${honey.id}`, undefined, HILLS)).json.price === 34500);
  check('a product that does not exist is not found', (await change(999999, { price: '1', mrp: '', stock: '1', stock_was: '1' })).status === 404);
  check('shoppers cannot change a product', (await call('hills', 'PUT', `/api/admin/products/${honey.id}/store-change`, { price: '1', stock: '1' })).status !== 200);

  // A new photo, and one removed
  const filesBefore = fs.readdirSync(UPLOAD_DIR).length;
  r = await sendForm('admin', 'PUT', `/api/admin/products/${honey.id}/store-change`, { price: '345', mrp: '', stock: String(before + 3), stock_was: String(before + 3), order: JSON.stringify(['new:0', 'e2e-a.webp']), hidden: JSON.stringify(['e2e-a.webp']) },
    { field: 'images', name: 'jar.png', type: 'image/png', data: PIXEL }, HILLS);
  const fresh = r.json.images && r.json.images[0];
  check('a new photo is added, made the main one, while another is kept off the website', r.status === 200 && /\.png$/.test(fresh) && fs.existsSync(path.join(UPLOAD_DIR, fresh))
    && r.json.image === fresh && r.json.images.length === 2 && r.json.hidden_images.join() === 'e2e-a.webp', JSON.stringify(r.json).slice(0, 300));
  r = await change(honey.id, { price: '345', mrp: '', stock: String(before + 3), stock_was: String(before + 3), ...photos(['e2e-a.webp'], ['e2e-a.webp']) });
  check('a photo removed is deleted; with every photo kept off, the website shows none', r.status === 200 && r.json.image === null && r.json.images.join() === 'e2e-a.webp'
    && !fs.existsSync(path.join(UPLOAD_DIR, fresh)) && fs.readdirSync(UPLOAD_DIR).length === filesBefore, JSON.stringify([r.json.image, r.json.images]));
  check('…and shoppers get no photo', (await call('hills', 'GET', `/api/products/${honey.slug}`)).json.images.length === 0);

  // A product in sizes: each size's price, MRP and stock
  const [s1, s2] = savedSized.variants;
  r = await change(sized.id, { variants: JSON.stringify([{ id: s1.id, price: '150', mrp: '', stock: String(s1.stock + 1), stock_was: String(s1.stock) }, { id: s2.id, price: '99', mrp: '120', stock: String(s2.stock), stock_was: String(s2.stock) }]), ...photos([]) });
  const after = r.json.variants || [];
  check('in a product sold in sizes, each size\'s price, MRP and stock is changed; the product lists from the cheapest', r.status === 200
    && after[0].price === 15000 && after[0].mrp === null && after[0].stock === s1.stock + 1 && after[1].price === 9900 && after[1].mrp === 12000
    && r.json.price === 9900 && r.json.unit === s2.label && r.json.stock === s1.stock + 1 + s2.stock && after[0].sku === s1.sku, JSON.stringify(r.json).slice(0, 400));
  r = await change(sized.id, { variants: JSON.stringify([{ id: s1.id, price: '-4', mrp: '', stock: '1', stock_was: '1' }]), ...photos([]) });
  check('…a wrong one is refused, naming the size', r.status === 422 && String(r.json.errors.variants).startsWith(s1.label), JSON.stringify(r.json));

  await inDb(async () => {
    // Back as they were, the fields they did not have taken away again
    const back = (was) => {
      const missing = Object.keys(KEEP).filter((key) => key !== '_id' && !(key in was));
      return { $set: was, ...(missing.length ? { $unset: Object.fromEntries(missing.map((key) => [key, ''])) } : {}) };
    };
    await products().updateOne({ id: honey.id }, back(saved));
    await products().updateOne({ id: sized.id }, back(savedSized));
    await moves().deleteMany({ note: 'Stock changed in the admin panel' });
  });
}

async function checkOfflineOrders(honey, HILLS) {
  const me = (await call('hills', 'GET', '/api/account')).json.customer;
  const ADDRESS = { name: 'Lakshmi R', phone: '98765 43210', pincode: '643001', address: '12 Lake View', address2: 'Fern Hill Road', city: 'Ooty', state: 'Tamil Nadu' };
  let r = await call('admin', 'POST', `/api/admin/customers/${me.id}/addresses`, { ...ADDRESS, pincode: '64' }, HILLS);
  check('the admin adds an address to a customer’s book, checked as the customer’s own are', r.status === 422 && !!r.json.errors.pincode, JSON.stringify(r.json));
  r = await call('admin', 'POST', `/api/admin/customers/${me.id}/addresses`, ADDRESS, HILLS);
  const address = r.json;
  check('…and it is in their book', r.status === 201 && address.customer_id === me.id && address.city === 'Ooty'
    && (await call('hills', 'GET', '/api/account/addresses')).json.some((a) => a.id === address.id), JSON.stringify(r.json).slice(0, 200));
  check('…for a customer that exists only', (await call('admin', 'POST', '/api/admin/customers/999999/addresses', ADDRESS, HILLS)).status === 404);

  // Customers added by the shop, with or without an email
  r = await call('admin', 'POST', '/api/admin/customers', { name: 'Ravi', phone: '12', email: 'not-an-email' }, HILLS);
  check('a customer added by the shop needs a 10-digit phone, and a real email if any', r.status === 422 && !!r.json.errors.phone && !!r.json.errors.email, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/customers', { name: 'Someone', phone: '9876500000', email: me.email.toUpperCase() }, HILLS);
  check('…and an email that is already a customer’s is refused, naming them', r.status === 422 && r.json.customer_id === me.id && r.json.errors.email.includes(me.name), JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/customers', { name: 'Ravi Kumar', phone: '98400 11111' }, HILLS);
  const ravi = r.json;
  check('a customer with no email is added by the shop', r.status === 201 && ravi.email === '' && ravi.store === 'hills' && ravi.addresses.length === 0, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/customers', { name: 'Lakshmi', phone: '98400 33333' }, HILLS);
  const lakshmi = r.json;
  check('…and another with no email in the same shop (only real emails must be unique)', r.status === 201 && lakshmi.email === '' && lakshmi.id !== ravi.id, `${r.status} ${JSON.stringify(r.json).slice(0, 200)}`);
  await inDb(async () => { await require('../src/config/db').col('customers').deleteOne({ id: lakshmi.id }); });
  // A database from before, its email index unique for every value ('' too), has it made again at start-up
  let emailIndex;
  await inDb(async () => {
    const customers = require('../src/config/db').col('customers');
    await customers.dropIndex('store_1_email_1');
    await customers.createIndex({ store: 1, email: 1 }, { unique: true });
  });
  await inDb(async () => { emailIndex = (await require('../src/config/db').col('customers').indexes()).find((index) => index.name === 'store_1_email_1'); });
  check('…and a database from before has its email index made again, for real emails only', !!emailIndex && emailIndex.unique === true
    && JSON.stringify(emailIndex.partialFilterExpression) === JSON.stringify({ email: { $gt: '' } }), JSON.stringify(emailIndex));
  r = await call('admin', 'POST', '/api/admin/customers', { name: 'Meena', phone: '9840022222', email: 'Meena@Example.test' }, HILLS);
  const meena = r.json;
  check('…and one with an email', r.status === 201 && meena.email === 'meena@example.test', JSON.stringify(r.json));
  // (asked of the sign-in itself: trying it through the shop would count against its limit of attempts)
  let said = {};
  await inDb(async () => {
    const answer = { status(code) { said.status = code; return answer; }, json(sent) { said.json = sent; return answer; } };
    await require('../src/controllers/accountController').login({ body: { email: 'meena@example.test', password: 'anything' }, store: 'hills', session: {} }, answer);
  });
  check('…who is told to use "Forgot password" when they first try to sign in', said.status === 401 && /Forgot password/.test(said.json.error), JSON.stringify(said));
  // The shop sets a password for a customer who cannot sign in, and emails it to them (1 Jan 2027)
  r = await call('admin', 'PUT', `/api/admin/customers/${meena.id}/password`, { password: 'short', email: true }, HILLS);
  check('a password the shop sets needs 8 characters', r.status === 422 && !!r.json.errors.password, JSON.stringify(r.json));
  const SHOP_SET = 'Shop-set-9xK2';
  r = await call('admin', 'PUT', `/api/admin/customers/${meena.id}/password`, { password: SHOP_SET, email: true }, HILLS);
  check('the shop sets a new password for a customer and emails it to them', r.status === 200 && r.json.emailed === true && r.json.email_error === '', JSON.stringify(r.json));
  said = {};
  await inDb(async () => {
    const answer = { status(code) { said.status = code; return answer; }, json(sent) { said.json = sent; return answer; } };
    await require('../src/controllers/accountController').login({ body: { email: 'meena@example.test', password: SHOP_SET }, store: 'hills', session: {} }, answer);
  });
  check('…who then signs in with it', !said.status && said.json?.customer?.id === meena.id, JSON.stringify(said).slice(0, 200));
  check('…and the admin sees that they have a password now', (await call('admin', 'GET', `/api/admin/customers/${meena.id}`, undefined, HILLS)).json.has_password === true);
  let setLog = [];
  await inDb(async () => { setLog = await require('../src/config/db').col('notifications').find({ event: 'password_set' }).toArray(); });
  check('…the email is in the notifications log, without the password', setLog.length === 1 && setLog[0].to === 'meena@example.test' && !JSON.stringify(setLog).includes(SHOP_SET), JSON.stringify(setLog).slice(0, 300));
  r = await call('admin', 'PUT', `/api/admin/customers/${ravi.id}/password`, { password: 'Phone-told-77', email: true }, HILLS);
  check('…and one with no email gets the password from the shop itself, no email tried', r.status === 200 && r.json.emailed === false && r.json.email_error === '', JSON.stringify(r.json));
  check('…for a customer that exists only', (await call('admin', 'PUT', '/api/admin/customers/999999/password', { password: SHOP_SET }, HILLS)).status === 404);
  check('…and neither is a customer of the other shop', (await call('admin', 'GET', `/api/admin/customers?q=${encodeURIComponent('Ravi Kumar')}`, undefined, { 'X-Store': 'agro' })).json.length === 0);

  // The order: priced as it is filled in, then placed
  const product = async () => (await call('admin', 'GET', `/api/admin/products/${honey.id}`, undefined, HILLS)).json;
  const { stock: before, price: listed } = await product();
  const body = { customer_id: me.id, address_id: address.id, items: [{ id: honey.id, qty: 2, price: '400' }] };
  r = await call('admin', 'POST', '/api/admin/orders/offline/quote', body, HILLS);
  const quote = r.json;
  check('the order is priced as it is filled in: at the price typed, delivery as the website would charge it', r.status === 200 && quote.lines.length === 1 && quote.lines[0].price === 40000
    && quote.lines[0].total === 80000 && quote.subtotal === 80000 && quote.worked !== null && quote.shipping === quote.worked && quote.total === 80000 + quote.shipping + (quote.tax_inclusive ? 0 : quote.tax)
    && Object.keys(quote.errors).length === 0, JSON.stringify(quote));
  r = await call('admin', 'POST', '/api/admin/orders/offline/quote', { ...body, items: [{ id: honey.id, qty: before + 5 }, { id: honey.id, qty: 1 }] }, HILLS);
  check('…saying when there is not that much in stock, or a product is on it twice', r.status === 200 && r.json.errors['items.0'] === `Only ${before} in stock` && /Already/.test(r.json.errors['items.1']), JSON.stringify(r.json.errors));
  const refusedFor = await Promise.all([{ ...body, customer_id: 999999 }, { ...body, address_id: 999999 }, { ...body, customer_id: ravi.id }, { ...body, items: [] }]
    .map((wrong) => call('admin', 'POST', '/api/admin/orders/offline/quote', wrong, HILLS)));
  const otherShop = await call('admin', 'POST', '/api/admin/orders/offline/quote', body, { 'X-Store': 'agro' });
  check('…for one of the shop’s customers, to an address in their own book, with something on it', refusedFor.every((x) => x.status === 422) && otherShop.status === 422
    && !!refusedFor[0].json.errors.customer_id && !!refusedFor[2].json.errors.address_id && !!refusedFor[3].json.errors.items, JSON.stringify(refusedFor.map((x) => x.json)));
  r = await call('admin', 'POST', '/api/admin/orders/offline', body, HILLS);
  check('it says how it was paid', r.status === 422 && !!r.json.errors.method, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/orders/offline', { ...body, shipping: '50', method: 'upi', payment_ref: 'UPI-4455', notes: 'Asked on WhatsApp' }, HILLS);
  const placed = r.json;
  check('the order is placed, paid, for the customer and to the address, at the delivery charge typed', r.status === 201 && placed.payment_status === 'paid' && placed.status === 'processing'
    && placed.channel === 'offline' && placed.paid_with === 'upi' && placed.payment_ref === 'UPI-4455' && placed.payment_provider === 'offline' && placed.payment_mode === null
    && placed.customer_id === me.id && placed.city === 'Ooty' && placed.pincode === '643001' && placed.notes === 'Asked on WhatsApp' && !!placed.placed_by
    && placed.shipping === 5000 && placed.subtotal === 80000 && placed.total === 80000 + 5000 + (placed.tax_inclusive ? 0 : placed.tax), JSON.stringify(r.json).slice(0, 600));
  check('…its goods out of stock', (await product()).stock === before - 2);
  r = await call('admin', 'GET', `/api/admin/orders/${placed.id}`, undefined, HILLS);
  check('…an order like any other in Orders, its parcel waiting to be booked with a courier', r.status === 200 && r.json.items[0].price === 40000 && r.json.items[0].quantity === 2
    && r.json.shipments.length === 1 && !r.json.shipments[0].awb && !!r.json.sending, JSON.stringify({ items: r.json.items, shipments: r.json.shipments }).slice(0, 400));
  r = await call('admin', 'GET', `/api/admin/stock/moves?page=0&q=${placed.order_no}`, undefined, HILLS);
  check('…its goods recorded as taken out by an offline order', r.json.rows.length === 1 && r.json.rows[0].by === 'Offline order' && r.json.rows[0].qty === -2, JSON.stringify(r.json.rows));
  const told = await waitForMessages({ order_id: placed.id, event: 'order_confirmed', channel: 'email' });
  check('…the customer sent its confirmation', told.length === 1 && told[0].to === me.email, JSON.stringify(told));
  r = await call('hills', 'GET', `/api/orders/${placed.token}`);
  check('…and their order page saying it was paid by UPI', r.status === 200 && r.json.paid_with === 'upi' && r.json.payment_status === 'paid', JSON.stringify(r.json).slice(0, 300));
  check('an order paid on the website says nothing of that', (await call('hills', 'GET', '/api/account/orders')).json.filter((o) => o.id !== placed.id).every((o) => !o.paid_with));

  // A customer without an email: told on WhatsApp only
  r = await call('admin', 'POST', `/api/admin/customers/${ravi.id}/addresses`, { ...ADDRESS, name: 'Ravi Kumar', phone: '9840011111' }, HILLS);
  r = await call('admin', 'POST', '/api/admin/orders/offline', { customer_id: ravi.id, address_id: r.json.id, items: [{ id: honey.id, qty: 1 }], method: 'cash' }, HILLS);
  const cash = r.json;
  check('a customer without an email has an order placed for them too, at the product’s own price', r.status === 201 && cash.email === '' && cash.subtotal === listed && cash.paid_with === 'cash', JSON.stringify(r.json).slice(0, 300));
  const whatsapp = await waitForMessages({ order_id: cash.id, event: 'order_confirmed', channel: 'whatsapp' });
  check('…told on WhatsApp, no email tried', whatsapp.length === 1 && (await messagesWhere({ order_id: cash.id, channel: 'email', event: 'order_confirmed' })).length === 0, JSON.stringify(whatsapp));

  // Taken away again
  await inDb(async () => {
    const { col } = require('../src/config/db');
    const OrderModel = require('../src/models/orderModel');
    for (const order of [placed, cash]) await OrderModel.adjustStock(order.id, 1);
    await col('orders').deleteMany({ id: { $in: [placed.id, cash.id] } });
    await col('stock_moves').deleteMany({ ref_type: 'order', ref_id: { $in: [placed.id, cash.id] } });
    await col('notifications').deleteMany({ order_id: { $in: [placed.id, cash.id] } });
    await col('addresses').deleteMany({ $or: [{ id: address.id }, { customer_id: ravi.id }] });
    await col('customers').deleteMany({ id: { $in: [ravi.id, meena.id] } });
  });
  check('…and all of it taken away again, the stock back', (await product()).stock === before);
}

async function checkFreeDelivery(honey, HILLS) {
  const resave = async (change) => {
    const now = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json;
    return call('admin', 'PUT', '/api/admin/settings', { ...now, shipping_fee: (now.shipping_fee / 100).toFixed(2), free_shipping_over: (now.free_shipping_over / 100).toFixed(2), ...change }, HILLS);
  };
  const cart = () => call('hills', 'POST', '/api/cart', { items: [{ id: honey.id, qty: 1 }], pincode: '643004' });
  const me = (await call('hills', 'GET', '/api/account')).json.customer;
  let r = await cart();
  const charged = r.json.shipping;
  check('free delivery is off at first: one jar pays for its delivery', r.status === 200 && charged > 0 && !r.json.delivery.free_for && me.free_delivery === false, JSON.stringify({ shipping: charged, me: me.free_delivery }));
  r = await call('admin', 'PUT', `/api/admin/customers/${me.id}/free-delivery`, { on: true }, HILLS);
  check('the admin gives one customer free delivery', r.status === 200 && r.json.free_delivery === true && (await call('hills', 'GET', '/api/account')).json.customer.free_delivery === true
    && (await call('admin', 'GET', `/api/admin/customers/${me.id}`, undefined, HILLS)).json.free_delivery === true, JSON.stringify(r.json));
  r = await cart();
  check('…whose cart then pays nothing for delivery, saying why', r.json.shipping === 0 && r.json.delivery.free_for === 'customer' && r.json.delivery.free === true && r.json.total === r.json.subtotal - (r.json.discount || 0),
    JSON.stringify({ shipping: r.json.shipping, free_for: r.json.delivery.free_for }));
  r = await call('hills', 'GET', `/api/shipping/check?pincode=643004&product=${honey.id}&qty=1`);
  check('…nor on the product page\'s PIN code check', r.json.free_for === 'customer' && r.json.free_left === 0 && (r.json.charge === 0 || r.json.charge === null), JSON.stringify({ status: r.status, charge: r.json.charge, free_for: r.json.free_for, left: r.json.free_left }));
  const listed = (await call('admin', 'GET', '/api/admin/settings', undefined, HILLS)).json.free_delivery_customers || [];
  check('…and Settings › Shipping lists them', listed.length === 1 && listed[0].id === me.id && listed[0].email === me.email && !('password_hash' in listed[0]), JSON.stringify(listed));
  check('…while the other shop lists nobody', ((await call('admin', 'GET', '/api/admin/settings', undefined, { 'X-Store': 'agro' })).json.free_delivery_customers || []).length === 0);
  const wrong = await call('admin', 'PUT', `/api/admin/customers/${me.id}/free-delivery`, { on: 'yes' }, HILLS);
  const unknown = await call('admin', 'PUT', '/api/admin/customers/999999/free-delivery', { on: true }, HILLS);
  check('…and only on or off, for a customer that exists', wrong.status === 422 && unknown.status === 404, JSON.stringify([wrong.status, unknown.status]));
  await call('admin', 'PUT', `/api/admin/customers/${me.id}/free-delivery`, { on: false }, HILLS);
  r = await cart();
  check('taken away, delivery is charged again', r.json.shipping === charged && !r.json.delivery.free_for, String(r.json.shipping));
  r = await resave({ free_delivery_all: true });
  const store = (await call('hills', 'GET', '/api/store')).json.settings;
  check('the admin turns on free delivery on every order', r.status === 200 && store.free_delivery_all === true && (await call('agro', 'GET', '/api/store')).json.settings.free_delivery_all === false, JSON.stringify(r.json).slice(0, 300));
  r = await cart();
  check('…and every cart pays nothing for delivery', r.json.shipping === 0 && r.json.delivery.free_for === 'everyone', JSON.stringify({ shipping: r.json.shipping, free_for: r.json.delivery.free_for }));
  const feed = (await call('hills', 'GET', '/product-feed.xml')).text;
  const item = feed.split('<item>').find((part) => part.includes(`<g:title>${honey.name}`)) || '';
  check('…which the product feed tells Google', /<g:shipping>\s*<g:country>IN<\/g:country>\s*<g:price>0\.00 INR<\/g:price>/.test(item) && !feed.includes('free_shipping_threshold'), item.slice(0, 600));
  r = await resave({ free_delivery_all: false });
  check('…until it is turned off again', r.status === 200 && (await cart()).json.shipping === charged);
}

// Test orders deleted from the admin panel ("I want to remove test orders", "It need to come only for
// test orders"): only orders paid with the gateway's test keys, listed first with any parcel booked
// for real, each saved before it goes; an order with real money is refused, and so is one from
// before orders said which keys they were paid with, and another shop's.
async function checkDeleteTestOrders(HILLS) {
  const AGRO = { 'X-Store': 'agro' };
  const made = {};
  const left = async () => {
    let ids = [];
    await inDb(async () => { ids = (await require('../src/config/db').col('orders').find({ id: { $in: Object.values(made) } }, { projection: { id: 1 } }).toArray()).map((o) => o.id); });
    return Object.keys(made).filter((key) => ids.includes(made[key])).join();
  };
  await inDb(async () => {
    const { col, nextId } = require('../src/config/db');
    const add = async (key, fields) => {
      made[key] = await nextId('orders');
      await col('orders').insertOne({ id: made[key], order_no: `DEL-${key.toUpperCase()}`, token: `delete-test-${key}`, store: 'hills', items: [], customer_name: 'Tester', total: 1000, currency: 'INR',
        status: 'processing', payment_status: 'paid', created_at: '2026-12-26 09:00:00', ...fields });
    };
    await add('one', { payment_mode: 'test' });
    await add('booked', { payment_mode: 'test', awb: '90012345678', shipments: [{ key: 'a', awb: '90012345678' }, { key: 'b', awb: 'TEST123' }] });
    await add('real', { payment_mode: 'live' });
    await add('older', {});
    await add('agro', { payment_mode: 'test', store: 'agro' });
  });
  let r = await call('admin', 'GET', '/api/admin/orders/tests', undefined, HILLS);
  const listed = (r.json || []).filter((o) => String(o.order_no).startsWith('DEL-'));
  check('the admin lists the shop\'s test orders only, with the parcels booked for real', r.status === 200 && listed.map((o) => o.order_no).join() === 'DEL-BOOKED,DEL-ONE'
    && JSON.stringify(listed[0].parcels) === '["90012345678"]' && listed[1].parcels.length === 0, JSON.stringify(listed));
  const counts = (await call('admin', 'GET', '/api/admin/orders/counts', undefined, HILLS)).json;
  check('…and the orders page counts them', counts.test === r.json.length && counts.test >= 2, JSON.stringify({ counts: counts.test, listed: r.json.length }));
  r = await call('admin', 'DELETE', `/api/admin/orders/${made.real}`, undefined, HILLS);
  const older = await call('admin', 'DELETE', `/api/admin/orders/${made.older}`, undefined, HILLS);
  check('an order with real money cannot be deleted, nor one that does not say which keys paid it', r.status === 422 && /Only test orders/.test(r.json.error) && older.status === 422
    && (await left()) === 'one,booked,real,older,agro', JSON.stringify([r.status, older.status]));
  check('…nor one that does not exist', (await call('admin', 'DELETE', '/api/admin/orders/999999', undefined, HILLS)).status === 404);
  r = await call('admin', 'DELETE', `/api/admin/orders/${made.one}`, undefined, HILLS);
  const saved = fs.readdirSync(path.join(DATA_DIR, 'order-backups')).filter((name) => name.startsWith('test-orders-hills-'));
  const backup = saved.length ? JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'order-backups', saved[0]), 'utf8')) : { orders: [] };
  check('a test order is deleted from its page, saved first', r.status === 200 && JSON.stringify(r.json.removed) === '["DEL-ONE"]' && (await left()) === 'booked,real,older,agro'
    && backup.orders.length === 1 && backup.orders[0].order_no === 'DEL-ONE' && backup.from === 'admin panel', JSON.stringify({ r: r.json, saved, backup: backup.orders.map((o) => o.order_no) }));
  r = await call('admin', 'POST', '/api/admin/orders/tests/delete', { ids: [made.booked, made.real, made.older, made.agro] }, HILLS);
  check('deleting the listed test orders leaves every other order, and the other shop\'s', r.status === 200 && JSON.stringify(r.json.removed) === '["DEL-BOOKED"]' && (await left()) === 'real,older,agro'
    && fs.readdirSync(path.join(DATA_DIR, 'order-backups')).filter((name) => name.startsWith('test-orders-hills-')).length === 2, JSON.stringify(r.json));
  r = await call('admin', 'POST', '/api/admin/orders/tests/delete', { ids: [made.real] }, HILLS);
  const none = await call('admin', 'POST', '/api/admin/orders/tests/delete', { ids: [] }, HILLS);
  check('…and says so when none of them is a test order, or none was chosen', r.status === 404 && none.status === 422 && (await left()) === 'real,older,agro', JSON.stringify([r.status, none.status]));
  r = await call('admin', 'POST', '/api/admin/orders/tests/delete', { ids: [made.agro] }, AGRO);
  check('…while the other shop deletes its own', r.status === 200 && JSON.stringify(r.json.removed) === '["DEL-AGRO"]' && (await left()) === 'real,older', JSON.stringify(r.json));
  await inDb(async () => { await require('../src/config/db').col('orders').deleteMany({ id: { $in: Object.values(made) } }); });
}

// Clearing a shop's orders on the server (scripts/clear-orders.js, "Clear all orders in both
// panels"): shown first and changed only once DELETE is typed, saved before they go, paid goods back
// in stock and discount uses undone; real-money orders kept with --test-only; the other shop's stay.
async function checkClearOrders() {
  const { spawnSync } = require('child_process');
  const script = (args, input = '', shop = 'hills') => spawnSync(process.execPath, [path.join(BACKEND, 'scripts', 'clear-orders.js'), ...args], {
    input, encoding: 'utf8', env: { ...process.env, MONGODB_URI: mongo.getUri(), MONGODB_DB: '', SHOP: shop, DATA_DIR },
  });
  const state = {};
  const look = async () => inDb(async () => {
    const { col } = require('../src/config/db');
    state.hills = await col('orders').find({ store: 'hills' }, { projection: { _id: 0, id: 1 } }).toArray();
    state.agro = await col('orders').countDocuments({ store: { $ne: 'hills' } });
    state.stock = state.product ? (await col('products').findOne({ id: state.product })).stock : null;
    state.used = (await col('coupons').findOne({ code: 'CLEARTEST' }) || {}).used;
    state.ticket = await col('support_tickets').findOne({ subject: 'About my order (clear test)' });
    state.moves = state.cleared ? await col('stock_moves').countDocuments({ ref_type: 'order', ref_id: { $in: state.cleared } }) : null;
    state.notes = state.cleared ? await col('notifications').countDocuments({ order_id: { $in: state.cleared } }) : null;
    state.counter = await col('counters').findOne({ _id: 'orders' });
  });
  await inDb(async () => {
    const { col, nextId } = require('../src/config/db');
    const hills = await col('orders').find({ store: 'hills' }).sort({ id: 1 }).toArray();
    const paid = hills.filter((o) => o.payment_status === 'paid' && o.status !== 'cancelled');
    // One real customer's order, paid with real money
    state.real = paid[0].id;
    await col('orders').updateOne({ id: state.real }, { $set: { payment_mode: 'live' } });
    state.cleared = hills.filter((o) => o.id !== state.real).map((o) => o.id);
    // A product of the shop's own whose stock comes back from the paid orders cleared
    const line = paid.slice(1).flatMap((o) => o.items).find((i) => i.product_id && !i.seller_id && (i.variant_id ?? null) === null);
    state.product = line.product_id;
    state.back = paid.slice(1).flatMap((o) => o.items).filter((i) => i.product_id === line.product_id && !i.seller_id && (i.variant_id ?? null) === null).reduce((sum, i) => sum + i.quantity, 0);
    const counted = paid.find((o) => o.id !== state.real && !o.coupon_code);
    await col('coupons').insertOne({ id: await nextId('coupons'), store: 'hills', code: 'CLEARTEST', used: 3 });
    await col('orders').updateOne({ id: counted.id }, { $set: { coupon_code: 'CLEARTEST' } });
    await col('support_tickets').insertOne({ id: await nextId('support_tickets'), store: 'hills', order_id: counted.id, subject: 'About my order (clear test)' });
    // An order of the other shop, which clearing this one leaves
    await col('orders').insertOne({ id: await nextId('orders'), store: 'agro', order_no: 'AGRO-KEPT', items: [], payment_status: 'pending', status: 'pending', total: 0, created_at: '2026-12-12 10:00:00' });
  });
  await look();
  const start = { ...state };
  let out = script([]);
  await look();
  check('clearing the orders first shows what would go, with the real-money ones, and changes nothing', out.status === 0 && out.stdout.includes(`${start.hills.length} orders to clear`)
    && /real money: 1, of which paid: 1/.test(out.stdout) && /--test-only to keep them/.test(out.stdout) && /Nothing was changed/.test(out.stdout) && state.hills.length === start.hills.length, out.stdout + out.stderr);
  out = script(['--delete'], 'delete\n');
  await look();
  check('…and clears nothing unless DELETE is typed', out.status === 0 && /Not cleared/.test(out.stdout) && state.hills.length === start.hills.length, out.stdout + out.stderr);
  check('…nor with an option it does not know', script(['--everything']).status === 1);
  out = script(['--delete', '--test-only'], 'DELETE\n');
  await look();
  const saved = fs.readdirSync(path.join(DATA_DIR, 'order-backups')).filter((name) => name.startsWith('orders-hills-'));
  const backup = saved.length ? JSON.parse(fs.readFileSync(path.join(DATA_DIR, 'order-backups', saved[0]), 'utf8')) : { orders: [] };
  check('with --test-only, the test orders go and the real one stays, saved first', out.status === 0 && out.stdout.includes(`Cleared ${start.cleared.length} orders.`) && !/start again/.test(out.stdout)
    && state.hills.map((o) => o.id).join() === String(start.real) && state.agro === start.agro && backup.test_only === true && backup.orders.length === start.cleared.length && !backup.orders.some((o) => o.id === start.real),
  out.stdout + out.stderr);
  check('…their goods go back in stock and their discount use is undone', state.stock === start.stock + start.back && state.used === 2, JSON.stringify({ before: start.stock, after: state.stock, back: start.back, used: state.used }));
  check('…their stock moves and notifications go, and a support request about one stays without it', state.moves === 0 && state.notes === 0 && state.ticket && state.ticket.order_id === null, JSON.stringify({ moves: state.moves, notes: state.notes, ticket: state.ticket }));
  out = script(['--delete'], 'DELETE\n');
  await look();
  check("…then every order of the shop goes, the other shop's stay, and numbering carries on while any order is left", out.status === 0 && /Cleared 1 order\./.test(out.stdout) && state.hills.length === 0 && state.agro === start.agro && state.agro > 0 && !!state.counter,
    out.stdout + out.stderr);
  out = script(['--delete'], 'DELETE\n', '');
  await look();
  check('once no order is left, order numbers start again from 1', out.status === 0 && /start again from 1/.test(out.stdout) && state.agro === 0 && !state.counter, out.stdout + out.stderr);
  check('…and with none left there is nothing to clear', /No orders to clear/.test(script([]).stdout));
}

function checkSetEnv() {
  const { spawnSync } = require('child_process');
  const file = path.join(DATA_DIR, 'set-env-test.env');
  fs.writeFileSync(file, 'PORT=3000\n# the mailbox\nSMTP_USER=old@example.test\nexport SHIPROCKET_MODE=test\n\n');
  const lines = (pairs) => pairs.map(([key, value]) => `${key} ${Buffer.from(value).toString('base64')}`).join('\n');
  const run = (pairs) => spawnSync(process.execPath, [path.join(BACKEND, 'scripts', 'set-env.js')], { input: lines(pairs), env: { ...process.env, ENV_FILE: file }, encoding: 'utf8' });
  let result = run([['SMTP_USER', 'orders@example.test'], ['SMTP_PASSWORD', "pa#ss'word\n"], ['SHIPROCKET_MODE', 'live']]);
  const written = require('dotenv').parse(fs.readFileSync(file));
  check('the deploy writes secrets into .env, replacing their lines and keeping the rest', result.status === 0 && written.PORT === '3000' && written.SMTP_USER === 'orders@example.test'
    && written.SMTP_PASSWORD === "pa#ss'word" && written.SHIPROCKET_MODE === 'live' && fs.readFileSync(file, 'utf8').split('SMTP_USER=').length === 2 && fs.readFileSync(file, 'utf8').includes('# the mailbox'),
  JSON.stringify(written));
  check('…and names them without their values', /Set in backend\/\.env: SMTP_USER, SMTP_PASSWORD, SHIPROCKET_MODE/.test(result.stdout) && !result.stdout.includes('pa#ss'), result.stdout.trim());
  check('…the same again changes nothing', /already has/.test(run([['SMTP_USER', 'orders@example.test'], ['SMTP_PASSWORD', "pa#ss'word"], ['SHIPROCKET_MODE', 'live']]).stdout));
  result = run([['SESSION_SECRET', 'x']]);
  check('…and writes only the settings it is meant for', result.status === 1 && require('dotenv').parse(fs.readFileSync(file)).SESSION_SECRET === undefined, result.stderr.trim());
}

run()
  .catch((err) => { console.error(err); failures++; })
  .finally(async () => {
    if (server && server.exitCode === null) {
      await new Promise((resolve) => { server.on('exit', resolve); server.kill(); });
    }
    if (mongo) await mongo.stop();
    if (salesImap) await salesImap.close();
    if (salesSmtp) salesSmtp.close();
    if (googleStand) googleStand.close();
    fs.rmSync(DATA_DIR, { recursive: true, force: true });
    console.log(failures ? `\n${failures} check(s) failed` : '\nAll checks passed');
    process.exit(failures ? 1 : 0);
  });

// Orders the courier delivered marked delivered here too (trackingService: "If delivery and
// shadowfox deliverd marked by them it need to reflect my site and that order also need to mark as
// delivered in our system"), against the Delhivery stand-in: only orders every parcel of which went
// with a partner and was delivered to the customer, each once, and never one the admin moved back.
async function checkDeliveredByPartners() {
  const { col, nextId, now } = require('../src/config/db');
  const tracking = require('../src/services/trackingService');
  const keys = ['MAIL_MODE', 'WHATSAPP_MODE'];
  const kept = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { MAIL_MODE: 'log', WHATSAPP_MODE: 'log' });
  const made = {};
  const add = async (key, shipments, extra = {}) => {
    made[key] = await nextId('orders');
    await col('orders').insertOne({ id: made[key], order_no: `TRK-${key}`, token: `tracking-${key}`, store: 'hills', customer_id: null, customer_name: 'Tracked', email: '', phone: '',
      status: 'shipped', payment_status: 'paid', total: 1000, currency: 'INR', created_at: now(), paid_at: now(), shipped_at: now(), approved_at: now(),
      items: [{ product_id: null, name: 'Parcel goods', quantity: 1, price: 1000, status: 'shipped' }, ...(extra.seller ? [{ product_id: null, name: 'Seller goods', quantity: 1, price: 500, status: 'shipped', seller_id: 1 }] : [])],
      shipments: shipments.map((s, i) => ({ key: `p${i}`, partner_account: '', courier: 'Delhivery', ...s })), ...(extra.set || {}) });
  };
  try {
    await add('done', [{ method: 'delhivery', awb: '3132110000099' }]);
    await add('rto', [{ method: 'delhivery', awb: '3132110000098' }]);
    await add('mixed', [{ method: 'delhivery', awb: '3132110000099' }, { method: 'other', awb: 'XYZ1', courier: 'Local courier' }]);
    await add('seller', [{ method: 'delhivery', awb: '3132110000099' }], { seller: true });
    await add('test', [{ method: 'delhivery', awb: `TEST${Date.now()}` }]);
    await add('undone', [{ method: 'delhivery', awb: '3132110000099' }], { set: { auto_delivered_at: '2026-12-20 10:00:00' } });
    const look = async () => Object.fromEntries(await Promise.all(Object.entries(made).map(async ([key, id]) => [key, await col('orders').findOne({ id })])));
    let result = await tracking.checkStore('hills', { gap: 0 });
    let got = await look();
    check('an order Delhivery delivered is marked delivered, its lines too, saying by whom, and the parcel keeps when', JSON.stringify(result.delivered) === '["TRK-done"]'
      && got.done.status === 'delivered' && got.done.items.every((i) => i.status === 'delivered') && got.done.delivered_by === 'Delhivery' && !!got.done.auto_delivered_at
      && got.done.shipments[0].delivered_at === '2026-12-26 15:42' && got.done.shipments[0].courier_status === 'Delivered' && !!got.done.shipments[0].tracked_at, JSON.stringify({ result, done: got.done.shipments }));
    check('…but not one returned to the shop', got.rto.status === 'shipped' && !got.rto.shipments[0].delivered_at && got.rto.shipments[0].courier_status === 'RTO', JSON.stringify(got.rto.shipments));
    check('…nor one with a parcel sent another way, or lines a seller sends, though the parcel says it was delivered', got.mixed.status === 'shipped' && got.mixed.shipments[0].delivered_at === '2026-12-26 15:42'
      && !got.mixed.shipments[1].delivered_at && got.seller.status === 'shipped' && got.seller.shipments[0].delivered_at === '2026-12-26 15:42', JSON.stringify([got.mixed.status, got.seller.status]));
    check('…nor one booked while delivery was in test, or moved back from delivered by the admin, which are not asked about', got.test.status === 'shipped' && !got.test.shipments[0].tracked_at
      && got.undone.status === 'shipped' && !got.undone.shipments[0].tracked_at && result.asked === 4, JSON.stringify({ asked: result.asked }));
    result = await tracking.checkStore('hills', { gap: 0 });
    got = await look();
    check('…and the next round asks only about parcels not yet delivered, marking nothing twice', result.asked === 1 && result.delivered.length === 0 && got.done.status === 'delivered', JSON.stringify(result));
    const told = await col('notifications').find({ order_id: made.done }).toArray();
    check('…the delivery is told as when marked by hand (to a customer with no email or phone, nothing goes)', told.every((m) => m.event === 'order_delivered' || /delivered/.test(m.event)), JSON.stringify(told.map((m) => [m.event, m.channel, m.status])));

    // Parcels booked through Shiprocket, asked about Shiprocket's tracking (a stand-in answering as it does)
    const http = require('http');
    const asked = [];
    const stand = http.createServer((req, res) => {
      let raw = '';
      req.on('data', (chunk) => { raw += chunk; });
      req.on('end', () => {
        const json = (status, body) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(body)); };
        if (req.url === '/auth/login') return json(200, { token: 'stand-in-token' });
        const awb = (req.url.match(/^\/courier\/track\/awb\/(\w+)$/) || [])[1];
        if (!awb) return json(404, { message: 'Not found' });
        asked.push({ awb, authorization: req.headers.authorization });
        const track = (status, code, extra = {}) => json(200, { tracking_data: { track_status: 1, shipment_status: code, track_url: `https://shiprocket.co/tracking/${awb}`,
          shipment_track: [{ awb_code: awb, courier_name: 'Delhivery Air', current_status: status, ...extra }],
          shipment_track_activities: [{ date: '2026-12-27 17:53:04', status: 'DL', activity: `${status} - Code Verified delivery`, location: 'Tirupur_Vijayapuram_D (Tamil Nadu)', 'sr-status': String(code) },
            { date: '2026-12-27 17:51:38', status: 'OFD', activity: 'Dispatched - Call placed to consignee', location: 'Tirupur_Vijayapuram_D (Tamil Nadu)', 'sr-status': '17' }] } });
        if (awb === '1091414011775') return track('Delivered', 7, { delivered_date: '2026-12-27 17:53:04' });
        if (awb === '1091414011776') return track('RTO Delivered', 10);
        return track('In Transit', 18);
      });
    });
    await new Promise((resolve) => { stand.listen(0, '127.0.0.1', resolve); });
    const srKeys = ['SHIPROCKET_API_URL', 'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD'];
    const srKept = Object.fromEntries(srKeys.map((key) => [key, process.env[key]]));
    Object.assign(process.env, { SHIPROCKET_API_URL: `http://127.0.0.1:${stand.address().port}`, SHIPROCKET_EMAIL: 'api@example.test', SHIPROCKET_PASSWORD: 'stand-in' });
    try {
      const viaShiprocket = (awb) => [{ method: 'shiprocket', shiprocket_account: '', awb, courier: 'Delhivery Air' }];
      await add('sr-done', viaShiprocket('1091414011775'));
      await add('sr-rto', viaShiprocket('1091414011776'));
      await add('sr-way', viaShiprocket('1091414011777'));
      await add('sr-test', viaShiprocket(`TEST${Date.now()}`));
      result = await tracking.checkStore('hills', { gap: 0 });
      got = await look();
      check('an order sent through Shiprocket that the courier delivered is marked delivered too, saying by whom, and the parcel keeps when', result.delivered.includes('TRK-sr-done')
        && got['sr-done'].status === 'delivered' && got['sr-done'].delivered_by === 'Delhivery Air via Shiprocket' && got['sr-done'].shipments[0].delivered_at === '2026-12-27 17:53'
        && got['sr-done'].shipments[0].courier_status === 'Delivered' && asked.every((a) => a.authorization === 'Bearer stand-in-token'), JSON.stringify({ result, done: got['sr-done'].shipments, asked }));
      check('…but not one Shiprocket says went back to the shop, or one still on its way, and one booked in test is not asked about', got['sr-rto'].status === 'shipped' && !got['sr-rto'].shipments[0].delivered_at
        && got['sr-rto'].shipments[0].courier_status === 'RTO Delivered' && got['sr-way'].status === 'shipped' && got['sr-way'].shipments[0].courier_status === 'In Transit'
        && got['sr-test'].status === 'shipped' && !got['sr-test'].shipments[0].tracked_at && !asked.some((a) => a.awb.startsWith('TEST')), JSON.stringify(asked.map((a) => a.awb)));
    } finally {
      await new Promise((resolve) => { stand.close(resolve); });
      for (const [key, value] of Object.entries(srKept)) {
        if (value === undefined) delete process.env[key];
        else process.env[key] = value;
      }
    }
  } finally {
    await col('orders').deleteMany({ id: { $in: Object.values(made) } });
    await col('notifications').deleteMany({ order_id: { $in: Object.values(made) } });
    await new Promise((resolve) => { setTimeout(resolve, 300); });
    for (const [key, value] of Object.entries(kept)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
  }
}

// Delhivery's API as the service calls it once the shop has its token, against a stand-in for
// Delhivery that answers as its developer portal documents
async function checkDelhiveryApi() {
  const http = require('http');
  const seen = [];
  let base = '';
  const stand = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://stand-in');
      let body = null;
      if (/x-www-form-urlencoded/.test(req.headers['content-type'] || '')) body = Object.fromEntries(new URLSearchParams(raw));
      else { try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; } }
      seen.push({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body });
      const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      const plain = (status, text, type = 'text/html') => { res.writeHead(status, { 'Content-Type': type }); res.end(text); };
      if (url.pathname === '/s3/label.pdf') return plain(200, '%PDF-1.4 stand-in label', 'application/pdf');
      const signedIn = req.headers.authorization === 'Token dl-token';
      if (url.pathname === '/c/api/pin-codes/json/') {
        if (!signedIn) return plain(401, 'Login or API Key Required');
        const pin = url.searchParams.get('filter_codes');
        if (pin === '999999') return json(200, { delivery_codes: [] });
        return json(200, { delivery_codes: [{ postal_code: { pin: Number(pin), city: pin === '643001' ? 'Ooty' : 'Chennai', district: '', state_code: 'TN', pre_paid: 'Y', cod: 'Y', pickup: 'N', repl: 'Y', is_oda: 'N', remarks: pin === '790001' ? 'Embargo' : '' } }] });
      }
      if (url.pathname === '/api/kinko/v1/invoice/charges/.json') {
        if (!signedIn) return json(401, { detail: 'Invalid token' });
        if (url.searchParams.get('o_pin') === '110002') return plain(403, '<html>403 Forbidden</html>');
        const slabs = Number(url.searchParams.get('cgm')) / 500;
        return json(200, [{ zone: 'C', charged_weight: 0, gross_amount: 40 * slabs, total_amount: 47.2 * slabs, tax_data: { CGST: 3.6 * slabs, SGST: 3.6 * slabs } }]);
      }
      if (url.pathname === '/api/backend/clientwarehouse/json/') {
        if (!signedIn) return json(401, { detail: 'Invalid token' });
        return json(200, { data: [{ name: 'KR Main', pin: '643001', city: 'Ooty', active: true }, { name: 'Main Pickup One', pin: 643212, city: 'Gudalur', active: true }, { warehouse_name: 'Old Shed', pin_code: '643002', active: false }, { pin: '600001' }] });
      }
      if (url.pathname === '/api/cmu/create.json') {
        if (!signedIn) return json(401, { detail: 'No such user' });
        const data = JSON.parse(body.data || '{}');
        if (data.pickup_location.name === 'Nowhere') return json(200, { success: false, error: true, rmk: 'ClientWarehouse matching query does not exist.', packages: [], package_count: 0 });
        if (data.shipments[0].pin === '560001') return json(200, { success: true, package_count: 1, packages: [{ status: 'Fail', waybill: '', refnum: data.shipments[0].order, remarks: ['Duplicate order id'] }] });
        return json(200, { success: true, package_count: 1, upload_wbn: 'UPL1', packages: [{ status: 'Success', waybill: '3132110000070', refnum: data.shipments[0].order, client: 'KRSURFACE', payment: 'Pre-paid', serviceable: true, remarks: [''] }] });
      }
      if (url.pathname === '/fm/request/new/') {
        if (!signedIn) return json(401, { detail: 'Invalid token' });
        if (body.pickup_location === 'Busy Point') return json(400, { pickup_location: 'Wrong/Inactive center for this warehouse' });
        return json(201, { pickup_id: 4323300, client_name: 'KRSURFACE', pickup_location_name: body.pickup_location, pickup_time: body.pickup_time, pickup_date: body.pickup_date, expected_package_count: 1 });
      }
      if (url.pathname === '/api/p/packing_slip') {
        if (!signedIn) return json(401, { detail: 'Invalid token' });
        if (url.searchParams.get('wbns') !== '3132110000070') return json(200, { packages: [], packages_found: 0 });
        return json(200, { packages: [{ wbn: '3132110000070', pdf_download_link: `${base}/s3/label.pdf` }], packages_found: 1 });
      }
      if (url.pathname === '/api/v1/packages/json/') {
        if (!signedIn) return plain(401, 'Login or API Key Required');
        // Delivered to the customer, and one returned to the shop (RTO), for the delivery check
        const done = { 3132110000099: ['Delivered', 'DL'], 3132110000098: ['RTO', 'DL'] }[url.searchParams.get('waybill')];
        if (done) {
          return json(200, { ShipmentData: [{ Shipment: { AWB: url.searchParams.get('waybill'), Status: { Status: done[0], StatusType: done[1], StatusDateTime: '2026-12-26T15:42:10.000' }, Scans: [
            { ScanDetail: { Scan: done[0], ScanType: done[1], ScanDateTime: '2026-12-26T15:42:10.000', ScannedLocation: 'Chennai_Hub', Instructions: done[0] === 'RTO' ? 'Returned to shipper' : 'Delivered to consignee' } },
          ] } }] });
        }
        return json(200, { ShipmentData: [{ Shipment: { AWB: url.searchParams.get('waybill'), Status: { Status: 'In Transit', StatusType: 'UD', StatusDateTime: '2026-12-12T18:30:00' }, Scans: [
          { ScanDetail: { Scan: 'Manifested', ScanType: 'UD', ScanDateTime: '2026-12-12T10:01:22.123', ScannedLocation: 'Ooty_Central (Tamil Nadu)', Instructions: 'Shipment details manifested' } },
          { ScanDetail: { Scan: 'In Transit', ScanType: 'UD', ScanDateTime: '2026-12-12 18:30:00', ScannedLocation: 'Coimbatore_Hub', Instructions: 'Shipment picked up' } },
        ] } }] });
      }
      return plain(404, 'Not found');
    });
  });
  await new Promise((resolve) => { stand.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${stand.address().port}`;
  const keys = ['DELHIVERY_TOKEN', 'DELHIVERY_API_URL'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { DELHIVERY_TOKEN: 'dl-token', DELHIVERY_API_URL: base });
  const kinko = () => seen.filter((x) => x.path === '/api/kinko/v1/invoice/charges/.json');
  try {
    await inDb(async () => {
      const Setting = require('../src/models/settingModel');
      const delhivery = require('../src/services/delhiveryService');
      const before = { mode: await Setting.get('shipping_mode', 'hills'), how: await Setting.get('delhivery_mode', 'hills'), at: await Setting.get('delhivery_warehouse', 'hills'), places: await Setting.get('delhivery_locations', 'hills') };
      await Setting.setMany({ shipping_mode: 'live', delhivery_mode: 'surface', delhivery_warehouse: 'KR Main' }, 'hills');
      try {
        const service = delhivery.of('hills');
        const rate = await service.serviceability('643001', '600001', 400);
        const asked = kinko()[0];
        check("with a Delhivery token, Delhivery's own price is charged, by road, with tax, and its zone gives the days", rate.serviceable === true && rate.courier === 'Delhivery' && rate.charge === 4720 && rate.days === 4
          && rate.city === 'Chennai' && asked && asked.query.get('md') === 'S' && asked.query.get('cgm') === '500' && asked.query.get('pt') === 'Pre-paid' && asked.query.get('ss') === 'Delivered'
          && asked.query.get('o_pin') === '643001' && asked.query.get('d_pin') === '600001' && asked.headers.authorization === 'Token dl-token' && /json/.test(asked.headers.accept), JSON.stringify(rate));
        await service.serviceability('643001', '600001', 450);
        check('a parcel in the same 500 g slab is not asked again (Delhivery allows 50 asks in 5 minutes)', kinko().length === 1, kinko().length);
        const heavier = await service.serviceability('643001', '600001', 800);
        check('…and a heavier one is priced at its 500 g slabs', heavier.charge === 9440 && kinko().at(-1).query.get('cgm') === '1000', JSON.stringify(heavier));
        check('a PIN code Delhivery does not list is not served', (await service.serviceability('643001', '999999', 400)).serviceable === false);
        const embargo = await service.quote({ from: '643001', to: '790001', grams: 400 });
        check('…nor one under an embargo, for now', embargo.serviceable === false && /for now/.test(embargo.message), JSON.stringify(embargo));
        let busy = '';
        try { await service.serviceability('110002', '600001', 400); } catch (err) { busy = err.message; }
        check("Delhivery's firewall turning away too many asks is said as such, not as a wrong token", /too many requests/.test(busy) && !/token/.test(busy), busy);
        await Setting.set('delhivery_mode', 'express', 'hills');
        const express = await service.quote({ from: '643001', to: '600001', grams: 400 });
        check('Express asks for Delhivery’s air price and comes sooner', express.service === 'Express' && express.days === 2 && kinko().at(-1).query.get('md') === 'E' && express.zone_name === 'Zone C', JSON.stringify(express));

        const order = { id: 78, order_no: 'AR78', customer_name: 'Asha & Co', phone: '+91 98765 43210', address: '4 Lake Road;\nNear #2 Temple', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001', created_at: '2026-12-12 09:15:00' };
        const items = [{ name: 'Wild Hill Honey', price: 30000, quantity: 2, discount: 1000, hsn: '0409' }];
        const from = { name: 'Ooty factory', contact: 'Kurinji Roots', phone: '86829 95445', address: '12 Charing Cross', pincode: '643001', city: 'Ooty', state: 'Tamil Nadu' };
        const booked = await service.book(order, items, { ref: '-2', weightGrams: 800, from });
        const sent = seen.find((x) => x.path === '/api/cmu/create.json');
        const data = JSON.parse((sent && sent.body.data) || '{}');
        const p = (data.shipments || [])[0] || {};
        check("a parcel is booked as Delhivery's form asks, from the shop's registered pickup location, and Delhivery's tracking number is kept", booked.awb === '3132110000070' && booked.courier === 'Delhivery'
          && sent.body.format === 'json' && /x-www-form-urlencoded/.test(sent.headers['content-type']) && data.pickup_location.name === 'KR Main' && p.order === 'AR78-2' && p.payment_mode === 'Prepaid'
          && p.weight === 800 && p.total_amount === 590 && p.cod_amount === 0 && p.shipping_mode === 'Express' && p.phone === '9876543210' && p.hsn_code === '0409' && p.order_date === '2026-12-12 09:15:00',
        JSON.stringify(p).slice(0, 400));
        check('…without the characters Delhivery refuses', !/[;#&\n]/.test(p.add) && p.name === 'Asha Co', JSON.stringify([p.name, p.add]));
        const pickup = seen.find((x) => x.path === '/fm/request/new/');
        check('…and a pickup is asked for at that location (Delhivery collects only when asked), and when it is kept', booked.pickup_note === '' && /^\d{4}-\d{2}-\d{2} (14|11):00$/.test(booked.pickup_at) && pickup && pickup.body.pickup_location === 'KR Main' && pickup.body.expected_package_count === 1
          && /^\d{4}-\d{2}-\d{2}$/.test(pickup.body.pickup_date) && /^\d{2}:00:00$/.test(pickup.body.pickup_time) && /json/.test(pickup.headers['content-type']), JSON.stringify(pickup && pickup.body));
        let refused = '';
        await Setting.set('delhivery_warehouse', 'Nowhere', 'hills');
        try { await service.book(order, items, { weightGrams: 500, from }); } catch (err) { refused = err.message; }
        check('a pickup location Delhivery does not have is named, with where to add it', /no pickup location named "Nowhere"/.test(refused), refused);
        await Setting.set('delhivery_warehouse', '', 'hills');
        refused = '';
        try { await service.book({ ...order, pincode: '560001' }, items, { weightGrams: 500, from }); } catch (err) { refused = err.message; }
        check("a parcel Delhivery fails is reported with its reason, though the answer is 200", /Duplicate order id/.test(refused), refused);
        const busyPickup = await service.book(order, items, { weightGrams: 500, from: { ...from, name: 'Busy Point' } });
        check("a booking Delhivery takes but whose pickup it does not is kept, with a note to ask for the pickup (no location name set: the pickup point's)", busyPickup.awb === '3132110000070'
          && /pickup request/.test(busyPickup.pickup_note) && /Wrong\/Inactive center/.test(busyPickup.pickup_note), JSON.stringify(busyPickup));
        const listed = await service.locations();
        check("the pickup locations in the shop's Delhivery account are listed to choose from, with the ones booked from before", listed.listed === true
          && listed.locations.map((l) => `${l.name}|${l.pincode}|${l.city}|${l.active}|${l.saved}`).join() === 'KR Main|643001|Ooty|true|false,Main Pickup One|643212|Gudalur|true|false,Old Shed|643002||false|false,Busy Point|||true|true'
          && seen.at(-1).path === '/api/backend/clientwarehouse/json/' && seen.at(-1).headers.authorization === 'Token dl-token', JSON.stringify(listed));
        const chosenAt = seen.length;
        const fromChosen = await service.book(order, items, { weightGrams: 500, from, location: 'Main Pickup One', locationPincode: '643212' });
        const chosenSent = seen.slice(chosenAt).find((x) => x.path === '/api/cmu/create.json');
        const chosenPickup = seen.slice(chosenAt).find((x) => x.path === '/fm/request/new/');
        check('a parcel is booked from the pickup location chosen on the order page, and its pickup asked for there', fromChosen.location === 'Main Pickup One'
          && JSON.parse(chosenSent.body.data).pickup_location.name === 'Main Pickup One' && chosenPickup.body.pickup_location === 'Main Pickup One', JSON.stringify(fromChosen));
        check('…and the locations booked from are remembered, with the PIN code chosen', (await Setting.all('hills')).delhivery_locations.map((l) => `${l.name}|${l.pincode}`).join() === 'KR Main|,Busy Point|,Main Pickup One|643212',
          JSON.stringify((await Setting.all('hills')).delhivery_locations));
        refused = '';
        try { await service.book(order, items, { weightGrams: 500, from, location: 'Nowhere' }); } catch (err) { refused = err.message; }
        check('…and a chosen one Delhivery does not have says to choose another', /no pickup location named "Nowhere"/.test(refused) && /choose one from the list/.test(refused), refused);
        const label = await service.label('3132110000070');
        const fetched = seen.find((x) => x.path === '/s3/label.pdf');
        check("the label is Delhivery's 4x6 PDF, fetched from the link it gives, without the token", label.type === 'application/pdf' && label.data.toString().startsWith('%PDF') && fetched && !fetched.headers.authorization
          && seen.find((x) => x.path === '/api/p/packing_slip').query.get('pdf_size') === '4R', label.type);
        let none = '';
        try { await service.label('NOPE'); } catch (err) { none = err.message; }
        check('…and a tracking number Delhivery does not have has none', /no parcel with that tracking number/.test(none), none);
        const tracked = await service.track('3132110000070');
        check("tracking lists Delhivery's scans, newest first, with its page", tracked.status === 'In Transit' && tracked.events.length === 2 && tracked.events[0].text === 'Shipment picked up'
          && tracked.events[0].date === '2026-12-12 18:30' && tracked.events[0].place === 'Coimbatore_Hub' && tracked.events[1].date === '2026-12-12 10:01'
          && tracked.url === 'https://www.delhivery.com/track-v2/package/3132110000070', JSON.stringify(tracked));
        await checkDeliveredByPartners();
        let ok = true;
        try { await service.check(); } catch { ok = false; }
        process.env.DELHIVERY_TOKEN = 'wrong';
        let wrong = '';
        try { await service.check(); } catch (err) { wrong = err.message; }
        check('the connection check passes with the right token, and says when Delhivery does not accept it', ok && /accept the API token/.test(wrong), wrong);
        const unlisted = await service.locations();
        check('when Delhivery does not give its list, the names booked from before are listed', unlisted.listed === false && unlisted.locations.every((l) => l.saved)
          && unlisted.locations.map((l) => l.name).join() === 'KR Main,Busy Point,Main Pickup One', JSON.stringify(unlisted));
      } finally {
        await Setting.setMany({ shipping_mode: before.mode || 'test', delhivery_mode: before.how || 'surface', delhivery_warehouse: before.at || '', delhivery_locations: before.places || '[]' }, 'hills');
      }
    });
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    stand.close();
  }
}

// The Conversions API against a stand-in for Meta's Graph API: the connection test (it asks for the
// pixel's name, else sends it an empty list of events, so nothing is recorded) and the purchase of a paid order (`order`: one placed from a browser that came
// from a Meta ad, paid with test keys), sent once, with the customer's details hashed
async function checkMetaApi(order, pixel) {
  const crypto = require('crypto');
  const sha = (value) => crypto.createHash('sha256').update(value).digest('hex');
  const seen = [];
  let refuse = false;
  const stand = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://stand-in');
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
      seen.push({ method: req.method, path: url.pathname, token: url.searchParams.get('access_token'), body });
      const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      const token = url.searchParams.get('access_token');
      // 'events-only': a token made in Events Manager, which may send the pixel events but not read it;
      // 'other-pixel': one made for another pixel
      if (!['meta-token', 'events-only', 'other-pixel'].includes(token)) return json(400, { error: { message: 'Invalid OAuth access token - Cannot parse access token', type: 'OAuthException', code: 190 } });
      if (req.method === 'GET' && url.pathname === `/v26.0/${pixel}`) {
        if (token !== 'meta-token') return json(400, { error: { message: '(#100) Missing Permission', type: 'OAuthException', code: 100 } });
        return json(200, { id: pixel, name: 'Kurinji Roots Test pixel' });
      }
      if (req.method === 'POST' && url.pathname === `/v26.0/${pixel}/events`) {
        if (token === 'other-pixel') return json(400, { error: { message: `Unsupported post request. Object with ID '${pixel}' does not exist, cannot be loaded due to missing permissions, or does not support this operation.`, type: 'GraphMethodException', code: 100, error_subcode: 33 } });
        if (!body || !Array.isArray(body.data) || !body.data.length) return json(400, { error: { message: '(#100) The parameter data is required', type: 'OAuthException', code: 100 } });
        if (refuse) return json(400, { error: { message: 'Invalid parameter', error_user_msg: 'The event time is too far in the past', code: 100 } });
        return json(200, { events_received: body.data.length, fbtrace_id: 'stand-in' });
      }
      return json(404, { error: { message: 'Unknown path' } });
    });
  });
  await new Promise((resolve) => { stand.listen(0, '127.0.0.1', resolve); });
  const keys = ['META_CAPI_TOKEN', 'HILLS_META_CAPI_TOKEN', 'META_API_URL', 'META_API_VERSION'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { META_CAPI_TOKEN: 'meta-token', HILLS_META_CAPI_TOKEN: '', META_API_URL: `http://127.0.0.1:${stand.address().port}`, META_API_VERSION: '' });
  try {
    await inDb(async () => {
      const meta = require('../src/services/metaService');
      const { col } = require('../src/config/db');
      // The events sent (an empty list sent by the connection test records nothing)
      const posts = () => seen.filter((x) => x.method === 'POST' && x.body && Array.isArray(x.body.data) && x.body.data.length);
      let answer = await meta.check('hills');
      check('with a token, testing the connection asks Meta for the pixel only, and says it is connected', answer.ok === true && answer.capi === true && /Kurinji Roots Test pixel/.test(answer.message)
        && seen.length === 1 && seen[0].method === 'GET' && !posts().length, JSON.stringify([answer, seen]));
      process.env.META_CAPI_TOKEN = 'wrong-token';
      answer = await meta.check('hills');
      check('…and a token Meta refuses is named, with Meta’s reason', answer.ok === false && /META_CAPI_TOKEN/.test(answer.message) && /Invalid OAuth access token/.test(answer.message), JSON.stringify(answer));
      check('…without sending the pixel anything', seen.filter((x) => x.method === 'POST').length === 0, JSON.stringify(seen.slice(1)));
      seen.length = 0;
      process.env.META_CAPI_TOKEN = 'events-only';
      answer = await meta.check('hills');
      const probe = seen.find((x) => x.method === 'POST');
      check('a token made in Events Manager, which may send events but not read the pixel, is found connected: the pixel is sent an empty list, so nothing is recorded', answer.ok === true && answer.capi === true
        && /Connected to pixel/.test(answer.message) && seen.length === 2 && seen[0].method === 'GET' && probe && probe.path === `/v26.0/${pixel}/events` && Array.isArray(probe.body.data) && probe.body.data.length === 0
        && !('test_event_code' in probe.body), JSON.stringify([answer, seen]));
      process.env.META_CAPI_TOKEN = 'other-pixel';
      answer = await meta.check('hills');
      check('…and one made for another pixel is refused, with Meta’s reason', answer.ok === false && /META_CAPI_TOKEN/.test(answer.message) && /missing permissions/.test(answer.message), JSON.stringify(answer));
      seen.length = 0;
      process.env.META_CAPI_TOKEN = 'meta-token';

      answer = await meta.sendPurchase(order.id);
      check('an order paid with test keys is never sent to Meta', answer.sent === false && answer.reason === 'a test order' && !posts().length, JSON.stringify(answer));
      // The same order as if paid with live keys
      await col('orders').updateOne({ id: order.id }, { $set: { payment_mode: 'live' } });
      answer = await meta.sendPurchase(order.id);
      const sent = posts()[0];
      const event = sent && sent.body && sent.body.data && sent.body.data[0];
      const items = await col('order_items').find({ order_id: order.id }).toArray().catch(() => []);
      const lines = items.length ? items : (order.items || []);
      const digits = String(order.phone).replace(/\D/g, '');
      check('a paid order is sent to the shop’s pixel as a Purchase, with the same event id as the shop’s page gives it', answer.sent === true && posts().length === 1 && sent.token === 'meta-token'
        && event && event.event_name === 'Purchase' && event.event_id === `purchase-${order.order_no}` && event.action_source === 'website' && event.event_source_url === order.meta_browser.url
        && !('test_event_code' in sent.body), JSON.stringify([answer, sent && sent.path, event && { ...event, user_data: undefined }]));
      check('…with the customer’s details hashed as Meta asks, and Meta’s cookies and the browser as they were', event && event.user_data.em[0] === sha(order.email.trim().toLowerCase())
        && event.user_data.ph[0] === sha(digits.length === 10 ? `91${digits}` : digits) && event.user_data.zp[0] === sha(order.pincode) && event.user_data.country[0] === sha('in')
        && event.user_data.fbp === 'fb.1.1766500000000.1234567890' && event.user_data.fbc === 'fb.1.1766500000000.IwAR-test-click' && event.user_data.client_user_agent === 'Mozilla/5.0 (meta test)'
        && !JSON.stringify(event.user_data).includes(order.email), JSON.stringify(event && event.user_data));
      check('…and the order’s value and products by their ids in the product feed', event && event.custom_data.value === order.total / 100 && event.custom_data.currency === 'INR'
        && event.custom_data.order_id === order.order_no && event.custom_data.content_type === 'product' && event.custom_data.num_items === 2
        && event.custom_data.content_ids.length === 1 && event.custom_data.content_ids[0] === (lines[0] && (lines[0].sku || String(lines[0].product_id))), JSON.stringify(event && event.custom_data));
      answer = await meta.sendPurchase(order.id);
      check('…once only', answer.sent === false && answer.reason === 'already sent' && posts().length === 1, JSON.stringify(answer));
      // Meta refuses it: it is tried again the next time
      await col('orders').updateOne({ id: order.id }, { $unset: { meta_sent: '' } });
      refuse = true;
      answer = await meta.sendPurchase(order.id);
      const after = await col('orders').findOne({ id: order.id });
      check('a purchase Meta refuses says why, and can be sent again', answer.sent === false && /too far in the past/.test(answer.reason) && !after.meta_sent, JSON.stringify(answer));
      refuse = false;
      answer = await meta.sendPurchase(order.id);
      check('…and goes the next time', answer.sent === true && posts().length === 3, JSON.stringify(answer));
      // Placed before the shop had its pixel: nothing of the browser was kept
      await col('orders').updateOne({ id: order.id }, { $unset: { meta_sent: '', meta_browser: '' } });
      answer = await meta.sendPurchase(order.id);
      check('an order placed before the shop had its pixel is not sent', answer.sent === false && answer.reason === 'placed without the pixel' && posts().length === 3, JSON.stringify(answer));
      await col('orders').updateOne({ id: order.id }, { $set: { payment_mode: 'test' } });
    });
  } finally {
    for (const key of keys) {
      if (saved[key] === undefined) delete process.env[key];
      else process.env[key] = saved[key];
    }
    await new Promise((resolve) => { stand.close(resolve); });
  }
}

// Shadowfax's API, against a stand-in for it: what is asked, in Shadowfax's shapes, and what is
// made of its answers (shadowfaxService)
async function checkShadowfaxApi() {
  const seen = [];
  let base = '';
  const stand = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => { raw += chunk; });
    req.on('end', () => {
      const url = new URL(req.url, 'http://stand-in');
      let body = null;
      try { body = raw ? JSON.parse(raw) : null; } catch { body = raw; }
      seen.push({ method: req.method, path: url.pathname, query: url.searchParams, headers: req.headers, body });
      const json = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };
      const plain = (status, text, type = 'text/html') => { res.writeHead(status, { 'Content-Type': type }); res.end(text); };
      if (url.pathname === '/s3/sfx-label.pdf') return plain(200, '%PDF-1.4 stand-in Shadowfax label', 'application/pdf');
      if (req.headers.authorization !== 'Token sf-token') return json(401, { detail: 'Invalid token.' });
      if (url.pathname === '/v1/clients/serviceability/') {
        const pin = url.searchParams.get('pincodes');
        if (url.searchParams.get('service') === 'seller_pickup') return json(200, pin === '624103' ? [] : [{ code: Number(pin), services: ['Marketplace'] }]);
        if (pin === '999999') return json(200, []);
        return json(200, [{ code: Number(pin), services: ['Regular', 'Surface'] }]);
      }
      if (url.pathname === '/v1/clients/rate_calculator/') {
        if (body.origin_pincode === 110002) return plain(429, 'Too many requests');
        if (body.destination_pincode === 700001) return json(200, { message: 'Rate not available for the given pincodes', zone: null, shipping_rate: null, gst: null });
        return json(200, { message: 'Success', zone: 'C', shipping_rate: body.weight > 0.5 ? '138.00' : '69.00', gst: body.weight > 0.5 ? '24.84' : '12.42' });
      }
      if (url.pathname === '/v3/clients/orders/') {
        if (body.customer_details.pincode === 560001) return json(200, { message: 'Failure', errors: { customer_details: { pincode: ['Pincode not serviceable'] } } });
        if (body.customer_details.pincode === 560002) return json(400, 'Insufficient balance in wallet');
        if (body.pickup_details.pincode === 643002) return json(200, { message: 'Failure', errors: 'Invalid Pickup Pincode. Pickup pincode 643002 is not serviceable' });
        return json(200, { message: 'Success', data: { awb_number: 'SF1234567890', client_order_id: body.order_details.client_order_id } });
      }
      if (url.pathname === '/client/generate_label/') {
        if (body.awb_number !== 'SF1234567890') return json(400, { message: 'Failure', errors: 'AWB not found' });
        return json(200, { message: 'Success', data: { label_url: `${base}/s3/sfx-label.pdf` } });
      }
      // Delivered to the customer, and one returned to the shop ("rts_d"), for the delivery check
      if (url.pathname === '/v4/clients/orders/SF2000000001/track/' || url.pathname === '/v4/clients/orders/SF2000000002/track/') {
        const back = url.pathname.includes('SF2000000002');
        return json(200, { order_details: { status: back ? 'rts_d' : 'delivered', status_display: back ? 'RTS Delivered' : 'Delivered' }, tracking_details: [
          { created: '2026-12-25T04:30:00Z', location: 'Chennai Hub', status: 'Out For Delivery', remarks: '' },
          { created: '2026-12-25T09:12:00Z', location: 'Chennai', status: back ? 'RTS Delivered' : 'Delivered', remarks: back ? 'Returned to seller' : 'Delivered to customer' },
        ] });
      }
      if (url.pathname === '/v4/clients/orders/SF1234567890/track/') {
        return json(200, { order_details: { status: 'in_transit', status_display: 'In Transit' }, tracking_details: [
          { created: '2026-12-23T04:30:00Z', location: 'Ooty', status: 'Picked up', remarks: '' },
          { created: '2026-12-23T12:15:00Z', location: 'Coimbatore Hub', status: 'In Transit', remarks: 'Reached the hub' },
        ] });
      }
      return json(404, { detail: 'Not found.' });
    });
  });
  await new Promise((resolve) => { stand.listen(0, '127.0.0.1', resolve); });
  base = `http://127.0.0.1:${stand.address().port}`;
  const keys = ['SHADOWFAX_TOKEN', 'SHADOWFAX_API_URL'];
  const saved = Object.fromEntries(keys.map((key) => [key, process.env[key]]));
  Object.assign(process.env, { SHADOWFAX_TOKEN: 'sf-token', SHADOWFAX_API_URL: base });
  const rates = () => seen.filter((x) => x.path === '/v1/clients/rate_calculator/');
  try {
    await inDb(async () => {
      const Setting = require('../src/models/settingModel');
      const shadowfax = require('../src/services/shadowfaxService');
      const before = await Setting.get('shipping_mode', 'hills');
      await Setting.set('shipping_mode', 'live', 'hills');
      try {
        const service = shadowfax.of('hills');
        const rate = await service.serviceability('643001', '600001', 400);
        const asked = rates()[0];
        const pin = seen.find((x) => x.path === '/v1/clients/serviceability/' && x.query.get('service') === 'customer_delivery');
        const pickupPin = seen.find((x) => x.path === '/v1/clients/serviceability/' && x.query.get('service') === 'seller_pickup');
        check('Shadowfax is asked whether it collects from the pickup point’s PIN code (seller pickup), as well as whether it delivers', pickupPin && pickupPin.query.get('pincodes') === '643001' && pickupPin.headers.authorization === 'Token sf-token', JSON.stringify(seen.map((x) => `${x.path}?${x.query}`)));
        check("with a Shadowfax token, Shadowfax's own price is charged with its GST, for the 500 g slab, and its zone gives the days", rate.serviceable === true && rate.courier === 'Shadowfax' && rate.charge === 8142 && rate.days === 4
          && pin && pin.query.get('service') === 'customer_delivery' && pin.query.get('pincodes') === '600001' && pin.headers.authorization === 'Token sf-token'
          && asked && asked.method === 'POST' && asked.body.origin_pincode === 643001 && asked.body.destination_pincode === 600001 && asked.body.service === 'forward' && asked.body.weight === 0.5
          && /json/.test(asked.headers['content-type']), JSON.stringify([rate, asked && asked.body]));
        await service.serviceability('643001', '600001', 450);
        check('a parcel in the same 500 g slab is not priced again', rates().length === 1, rates().length);
        const heavier = await service.quote({ from: '643001', to: '600001', grams: 800 });
        check('…and a heavier one is priced at its 500 g slabs, with its zone', heavier.serviceable && heavier.charge === 16284 && rates().at(-1).body.weight === 1 && heavier.zone_name === 'Zone C' && heavier.chargeable === 1000, JSON.stringify(heavier));
        check('a PIN code Shadowfax does not list is not served', (await service.serviceability('643001', '999999', 400)).serviceable === false);
        const noRate = await service.quote({ from: '643001', to: '700001', grams: 400 });
        check('…nor a route Shadowfax has no rate for', noRate.serviceable === false && /no rate/.test(noRate.message), JSON.stringify(noRate));
        const noPickup = await service.quote({ from: '624103', to: '600001', grams: 400 });
        check('a pickup PIN code Shadowfax does not collect from is not served, though its rate calculator prices it', noPickup.serviceable === false && /does not collect from 624103/.test(noPickup.message), JSON.stringify(noPickup));
        let busy = '';
        try { await service.serviceability('110002', '600001', 400); } catch (err) { busy = err.message; }
        check('too many asks is said as such, not as a wrong token', /too many requests/.test(busy) && !/token/.test(busy), busy);

        const order = { id: 79, order_no: 'AR79', customer_name: 'Asha & Co', phone: '+91 98765 43210', address: '4 Lake Road\nNear the Temple', city: 'Chennai', state: 'Tamil Nadu', pincode: '600001' };
        const items = [{ name: 'Wild Hill Honey', product_id: 12, price: 30000, quantity: 2, discount: 1000, hsn: '0409' }];
        const from = { name: 'Ooty factory', contact: 'Kurinji Roots', phone: '86829 95445', address: '12 Charing Cross', pincode: '643001', city: 'Ooty', state: 'Tamil Nadu' };
        const booked = await service.book(order, items, { ref: '-2', weightGrams: 800, from });
        const sent = seen.find((x) => x.path === '/v3/clients/orders/');
        const b = (sent && sent.body) || {};
        check("a parcel is booked as Shadowfax's order form asks, prepaid, collected from the pickup point's address and sent back there, and its tracking number is kept", booked.awb === 'SF1234567890' && booked.courier === 'Shadowfax'
          && b.order_details.client_order_id === 'AR79-2' && b.order_details.payment_mode === 'prepaid' && b.order_details.cod_amount === 0 && b.order_details.product_value === 590 && b.order_details.total_amount === 590
          && b.order_details.actual_weight === 0.8 && b.customer_details.contact === '9876543210' && b.customer_details.pincode === 600001 && b.customer_details.address_line_1 === '4 Lake Road, Near the Temple'
          && b.pickup_details.pickup_type === 'seller' && b.pickup_details.contact === '8682995445' && b.pickup_details.pincode === 643001 && b.pickup_details.address_line_1 === '12 Charing Cross' && b.pickup_details.city === 'Ooty'
          && b.return_details.return_type === 'seller' && b.return_details.pincode === 643001 && b.product_details[0].sku_name === 'Wild Hill Honey' && b.product_details[0].hsn_code === '0409' && b.product_details[0].price === 300,
        JSON.stringify(b).slice(0, 500));
        let refused = '';
        try { await service.book({ ...order, pincode: '560001' }, items, { weightGrams: 500, from }); } catch (err) { refused = err.message; }
        check("a booking Shadowfax fails is reported with its reason, though the answer is 200", /Pincode not serviceable/.test(refused), refused);
        refused = '';
        try { await service.book({ ...order, pincode: '560002' }, items, { weightGrams: 500, from }); } catch (err) { refused = err.message; }
        check('…and so is a wallet without the money for it', /Insufficient balance in wallet/.test(refused), refused);
        refused = '';
        try { await service.book(order, [{ ...items[0], price: 2600000 }], { weightGrams: 500, from }); } catch (err) { refused = err.message; }
        check('goods worth ₹50,000 or more are not booked (they need an e-way bill)', /e-way bill/.test(refused) && seen.filter((x) => x.path === '/v3/clients/orders/').length === 3, refused);
        refused = '';
        try { await service.book(order, items, { weightGrams: 500, from: { ...from, phone: '' } }); } catch (err) { refused = err.message; }
        check('…nor without a phone number for the pickup', /contact phone/.test(refused), refused);
        check('a pickup PIN code is offered until Shadowfax refuses to collect from it…', (await service.quote({ from: '643002', to: '600001', grams: 400 })).serviceable === true);
        refused = '';
        try { await service.book(order, items, { weightGrams: 500, from: { ...from, pincode: '643002' } }); } catch (err) { refused = err.message; }
        const afterRefusal = await service.quote({ from: '643002', to: '600001', grams: 400 });
        check('…and once it has, it is not offered from there again', /Invalid Pickup Pincode/.test(refused) && afterRefusal.serviceable === false && /does not collect from 643002/.test(afterRefusal.message), JSON.stringify([refused, afterRefusal]));
        const label = await service.label('SF1234567890');
        check("the label is Shadowfax's PDF, fetched from the link it gives", label.type === 'application/pdf' && label.data.toString().startsWith('%PDF') && seen.find((x) => x.path === '/client/generate_label/').body.file_type === 'pdf', label.type);
        let none = '';
        try { await service.label('NOPE'); } catch (err) { none = err.message; }
        check('…and an unknown tracking number has none, with its reason', /AWB not found/.test(none), none);
        const tracked = await service.track('SF1234567890');
        check("tracking lists Shadowfax's updates, newest first, in India's time", tracked.status === 'In Transit' && tracked.events.length === 2 && tracked.events[0].text === 'In Transit: Reached the hub'
          && tracked.events[0].date === '2026-12-23 17:45' && tracked.events[0].place === 'Coimbatore Hub' && tracked.events[1].date === '2026-12-23 10:00' && tracked.url === '', JSON.stringify(tracked));
        const done = await service.track('SF2000000001');
        const back = await service.track('SF2000000002');
        check('Shadowfax saying it delivered the parcel is understood, with when (for marking the order delivered), but not a parcel returned to the shop',
          tracked.delivered === false && done.delivered === true && done.delivered_at === '2026-12-25 14:42' && back.delivered === false && !back.delivered_at, JSON.stringify([done, back]));
        let ok = true;
        try { await service.check(); } catch { ok = false; }
        process.env.SHADOWFAX_TOKEN = 'wrong';
        let wrong = '';
        try { await service.check(); } catch (err) { wrong = err.message; }
        check('the connection check passes with the right token, and says when Shadowfax does not accept it', ok && /did not accept the API token/.test(wrong) && /SHADOWFAX_TOKEN/.test(wrong), wrong);
      } finally {
        await Setting.set('shipping_mode', before || 'test', 'hills');
      }
    });
  } finally {
    for (const [key, value] of Object.entries(saved)) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    stand.close();
  }
}
