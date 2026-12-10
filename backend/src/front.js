// The front of the server when each shop runs as an app of its own (SEPARATE_SHOPS=1 in .env, as on
// the live server; asked for on 10 Dec 2026). server.js starts this in place of the shops' app:
//
//   1. the first time, each shop's database is made from the shared one (config/separate.js)
//   2. each shop's app is started: server.js again, told its shop (SHOP), on a port of its own on
//      127.0.0.1 that only this server can reach. One that stops is started again.
//   3. every visit to PORT (where nginx sends all six addresses) is passed on to its shop's app:
//        agro.kurinjiroots.com               Agro's
//        kurinjiroots.com (and www.)         Kurinji Roots'
//        admin. and seller.kurinjiroots.com  the app the browser signed in to. A sign-in is tried in
//                                            both shops' apps; the browser keeps the shop that took
//                                            it in the `panel_shop` cookie, and in `panel_shops`
//                                            every shop that did (a seller of both shops is signed
//                                            in to both, and switches between them in the panel).
//                                            Signing out signs out of both.
//        api.kurinjiroots.com, any other     payment notifications to both shops' apps (each looks
//                                            only for its own orders); the rest to the shop the
//                                            X-Store header names, else Kurinji Roots'
//
// Each app's own cookies keep their meaning: the panels' sign-ins are signed per shop (app.js), so
// a sign-in to one shop never counts in the other's.
//
// If making the databases fails before the shops have ever run apart, the server runs as before
// (one app, the shared database) and says why, so the shops stay open; the next start tries again.
// Once they have run apart (DATA_DIR/shops-apart.json, or a database marked as made), never again:
// the shared database no longer has the latest orders.
const fs = require('fs');
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { DATA_DIR } = require('./config/db');
const { STORES, siteForHost, isStore } = require('./config/sites');
const { copyShops, anyMade, unauthorized } = require('./config/separate');

const APART_FILE = path.join(DATA_DIR, 'shops-apart.json');

// Where a visit no shop claims goes
const MAIN = 'hills';
const PANELS = ['admin', 'seller'];
// The router's own cookies (read by the panels too: site.js), kept a year
const SHOP_COOKIE = 'panel_shop';
const SHOPS_COOKIE = 'panel_shops';
const YEAR = 365 * 24 * 60 * 60;
// Headers that belong to one connection, not passed on
const HOP = new Set(['connection', 'keep-alive', 'proxy-connection', 'transfer-encoding', 'upgrade', 'te', 'trailer']);

const apps = Object.fromEntries(STORES.map((shop) => [shop, { port: null, child: null, failures: 0 }]));
const agent = new http.Agent({ keepAlive: true });
let stopping = false;

const log = (text) => console.log(`[front] ${text}`);

// ---- The shops' apps ----

// Each line the app writes, with its shop in front
function relay(stream, out, shop) {
  let rest = '';
  stream.setEncoding('utf8');
  stream.on('data', (chunk) => {
    const lines = (rest + chunk).split('\n');
    rest = lines.pop();
    for (const line of lines) out.write(`[${shop}] ${line}\n`);
  });
  stream.on('end', () => { if (rest) out.write(`[${shop}] ${rest}\n`); });
}

function startApp(shop) {
  const app = apps[shop];
  const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, SHOP: shop },
    stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
  });
  app.child = child;
  relay(child.stdout, process.stdout, shop);
  relay(child.stderr, process.stderr, shop);
  child.on('message', (message) => {
    if (!message || !Number.isInteger(message.ready)) return;
    app.port = message.ready;
    app.failures = 0;
    log(`the ${shop} shop's app is ready (127.0.0.1:${app.port})`);
  });
  child.on('exit', (code, signal) => {
    app.port = null;
    app.child = null;
    if (stopping) return;
    // Again at once, then waiting longer each time it fails, up to half a minute
    const wait = Math.min(30, 2 ** app.failures) * 1000;
    app.failures += 1;
    console.error(`[front] The ${shop} shop's app stopped (${signal || `exit ${code}`}); starting it again in ${wait / 1000}s`);
    setTimeout(() => { if (!stopping) startApp(shop); }, wait);
  });
}

function stopAll(server) {
  if (stopping) return;
  stopping = true;
  const running = Object.values(apps).map((app) => app.child).filter(Boolean);
  for (const child of running) child.kill('SIGTERM');
  if (server) server.close();
  let left = running.length;
  const done = () => process.exit(0);
  if (!left) return done();
  for (const child of running) child.on('exit', () => { left -= 1; if (!left) done(); });
  // PM2 waits 1.6 s before it forces a stop
  setTimeout(done, 1200).unref();
}

// ---- Passing visits on ----

// A cookie's value ('' when missing or not readable)
function cookieOf(req, name) {
  const found = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(req.headers.cookie || '');
  try {
    return found ? decodeURIComponent(found[1]) : '';
  } catch {
    return '';
  }
}
const chosenShop = (req) => (isStore(cookieOf(req, SHOP_COOKIE)) ? cookieOf(req, SHOP_COOKIE) : MAIN);
const secure = (req) => String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim() === 'https';
const routerCookie = (req, name, value, maxAge = YEAR) => `${name}=${value}; Path=/; Max-Age=${maxAge}; SameSite=Lax${secure(req) ? '; Secure' : ''}`;

// The request's headers for an app: the same, less the connection's own (Host and the proxy's
// X-Forwarded-* stay, so the app sees the visit as nginx sent it)
function headersFor(req, body) {
  const headers = {};
  for (const [name, value] of Object.entries(req.headers)) if (!HOP.has(name)) headers[name] = value;
  if (body) headers['content-length'] = String(body.length);
  return headers;
}

// An answer's headers for the browser, less the connection's own and, when `withoutCookies`, the
// cookies (set separately). As a flat list, so repeated headers stay as they were.
function answerHeaders(raw, withoutCookies = false) {
  const out = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i].toLowerCase();
    if (HOP.has(name) || (withoutCookies && name === 'set-cookie')) continue;
    out.push(raw[i], raw[i + 1]);
  }
  return out;
}

function unavailable(res) {
  if (res.headersSent) return res.destroy();
  res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8', 'Retry-After': '5', 'Cache-Control': 'no-store' });
  res.end('The shop is starting. Please try again in a moment.');
}

// Streams the visit to the shop's app and its answer back (with `cookies` of the front's own)
function pass(req, res, shop, cookies = []) {
  const { port } = apps[shop];
  if (!port) return unavailable(res);
  const out = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: headersFor(req), agent }, (answer) => {
    const headers = answerHeaders(answer.rawHeaders);
    for (const cookie of cookies) headers.push('Set-Cookie', cookie);
    res.writeHead(answer.statusCode, answer.statusMessage, headers);
    answer.pipe(res);
  });
  out.on('error', () => unavailable(res));
  res.on('close', () => { if (!res.writableFinished) out.destroy(); });
  req.pipe(out);
}

// The whole of a small request's body (a sign-in, a payment notification)
function readBody(req, limit = 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (chunk) => {
      size += chunk.length;
      if (size > limit) { reject(new Error('too large')); req.destroy(); return; }
      chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

// Sends the same request to one shop's app and reads the answer whole: { shop, status, raw, cookies,
// body }, or null when the app is not running
function ask(shop, req, body) {
  const { port } = apps[shop];
  if (!port) return Promise.resolve(null);
  return new Promise((resolve) => {
    const out = http.request({ host: '127.0.0.1', port, method: req.method, path: req.url, headers: headersFor(req, body), agent }, (answer) => {
      const chunks = [];
      answer.on('data', (chunk) => chunks.push(chunk));
      answer.on('end', () => resolve({
        shop, status: answer.statusCode, message: answer.statusMessage, raw: answer.rawHeaders, cookies: [].concat(answer.headers['set-cookie'] || []), body: Buffer.concat(chunks),
      }));
      answer.on('error', () => resolve(null));
    });
    out.on('error', () => resolve(null));
    out.end(body);
  });
}

function reply(res, answer, cookies) {
  const headers = answerHeaders(answer.raw, true);
  for (const cookie of cookies) headers.push('Set-Cookie', cookie);
  res.writeHead(answer.status, answer.message, headers);
  res.end(answer.body);
}

const ok = (answer) => answer && answer.status >= 200 && answer.status < 300;

// The same request to both shops' apps, the shop the browser is on first
async function askBoth(req, first = MAIN) {
  const body = await readBody(req);
  const order = [first, ...STORES.filter((shop) => shop !== first)];
  return (await Promise.all(order.map((shop) => ask(shop, req, body)))).filter(Boolean);
}

// Signing in to a panel: in every shop whose app takes the email and password. The browser is then
// on the shop it was on, if that took it, else the first that did.
async function signIn(req, res) {
  const answers = await askBoth(req, chosenShop(req));
  if (!answers.length) return unavailable(res);
  const taken = answers.filter(ok);
  if (!taken.length) {
    // "Too many attempts", then "switched off" (the password was right there), say more than
    // "wrong password"
    const refused = answers.find((a) => a.status === 429) || answers.find((a) => a.status !== 401) || answers[0];
    return reply(res, refused, refused.cookies);
  }
  const shops = taken.map((a) => a.shop);
  reply(res, taken[0], [...taken.flatMap((a) => a.cookies), routerCookie(req, SHOP_COOKIE, taken[0].shop), routerCookie(req, SHOPS_COOKIE, shops.join('.'))]);
}

// Signing out: of every shop
async function signOut(req, res) {
  const answers = await askBoth(req, chosenShop(req));
  if (!answers.length) return unavailable(res);
  reply(res, answers[0], [...answers.flatMap((a) => a.cookies), routerCookie(req, SHOPS_COOKIE, '', 0)]);
}

// A payment notification: to both shops' apps (each looks only for its own orders)
async function notifyBoth(req, res) {
  const answers = await askBoth(req);
  if (!answers.length) return unavailable(res);
  reply(res, answers.find(ok) || answers[0], []);
}

function route(req, res) {
  const site = siteForHost(req.headers.host);
  const where = req.url.split('?')[0];
  // For the deploy's check (from the server itself, not through nginx): how the shops' apps are
  if (where === '/__shops' && !req.headers['x-forwarded-for']) {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
    return res.end(JSON.stringify({ separate: true, apps: Object.fromEntries(STORES.map((shop) => [shop, apps[shop].port ? 'ready' : 'starting'])) }));
  }
  if (isStore(site)) return pass(req, res, site);
  const fail = () => { if (!res.headersSent) { res.writeHead(400); res.end(); } };
  if (PANELS.includes(site)) {
    if (req.method === 'POST' && where === `/api/${site}/login`) return signIn(req, res).catch(fail);
    if (req.method === 'POST' && where === `/api/${site}/logout`) return signOut(req, res).catch(fail);
    // A link that names the shop (?shop=agro, in the store's order emails) opens the panel on it,
    // when this browser is signed in there
    const asked = new URLSearchParams(req.url.split('?')[1] || '').get('shop');
    if (req.method === 'GET' && isStore(asked) && asked !== chosenShop(req) && cookieOf(req, SHOPS_COOKIE).split('.').includes(asked)) {
      return pass(req, res, asked, [routerCookie(req, SHOP_COOKIE, asked)]);
    }
    return pass(req, res, chosenShop(req));
  }
  if (req.method === 'POST' && where === '/webhooks/payment') return notifyBoth(req, res).catch(fail);
  const asked = req.headers['x-store'];
  return pass(req, res, isStore(asked) ? asked : MAIN);
}

// ---- Starting ----

// `fallback` starts the server as one app on the shared database (server.js)
async function start({ fallback }) {
  try {
    const { made, already, notes } = await copyShops();
    for (const [shop, counts] of Object.entries(made)) {
      log(`The ${shop} shop's own database made from the shared one: ${Object.entries(counts).filter(([, n]) => n).map(([name, n]) => `${n} ${name}`).join(', ') || 'nothing to copy'}`);
    }
    if (Object.keys(made).length) {
      for (const note of notes) log(note);
      log('The shared database is left as it was, as a backup');
    }
    if (already.length === STORES.length) log('Each shop runs on its own database');
  } catch (err) {
    let ranApart = fs.existsSync(APART_FILE);
    if (!ranApart) {
      try { ranApart = await anyMade(); } catch { ranApart = true; /* cannot tell: never back to the shared one */ }
    }
    if (!ranApart) {
      const why = unauthorized(err)
        ? 'the database user in MONGODB_URI may not use them: give it access with the MONGODB_ADMIN_URI secret (DEPLOY.md)'
        : err.message;
      console.error(`[front] The shops' own databases could not be made: ${why}. Running both shops as one app on the shared database, as before; the next start tries again.`);
      return fallback();
    }
    console.error(`[front] Could not start the shops apart: ${err.message}`);
    process.exit(1);
  }
  // From now on the shops' own databases have the latest: never back to the shared one
  if (!fs.existsSync(APART_FILE)) fs.writeFileSync(APART_FILE, `${JSON.stringify({ since: new Date().toISOString() })}\n`);
  for (const shop of STORES) startApp(shop);
  // A visit the front cannot make sense of is refused, never the end of the front
  const server = http.createServer((req, res) => {
    try {
      route(req, res);
    } catch (err) {
      console.error(`[front] ${err.message}`);
      if (!res.headersSent) { res.writeHead(400); res.end(); }
    }
  });
  const port = Number(process.env.PORT) || 3000;
  server.listen(port, () => log(`Running each shop apart on port ${port}: ${STORES.join(', ')}`));
  for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => stopAll(server));
}

module.exports = { start, SHOP_COOKIE, SHOPS_COOKIE };
