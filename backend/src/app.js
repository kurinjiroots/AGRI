const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieSession = require('cookie-session');
const { UPLOAD_DIR } = require('./config/db');
const orders = require('./controllers/orderController');
const { site } = require('./middleware/site');
const { errorHandler } = require('./middleware/errorHandler');

const isProd = process.env.NODE_ENV === 'production';

// The built React apps, one folder per site ("npm run build" in the project folder):
// frontend/dist/agro, frontend/dist/hills, frontend/dist/admin and frontend/dist/seller.
// Which one a request gets depends on the domain it came to (see config/sites.js).
const DIST_DIR = path.join(__dirname, '..', '..', 'frontend', 'dist');
const APPS = ['agro', 'hills', 'admin', 'seller'];
// The app shown at an address that is none of the sites' (the server's IP address, plain
// localhost). DEFAULT_SITE in .env changes it.
const DEFAULT_APP = APPS.includes(process.env.DEFAULT_SITE) ? process.env.DEFAULT_SITE : 'hills';

const app = express();

// Behind a reverse proxy in production, so secure cookies, req.protocol and req.hostname work
if (isProd) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'upgrade-insecure-requests': null },
  },
}));
// Sets req.site (which domain) and req.store (which shop's catalogue)
app.use(site);
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', fallthrough: false }));
app.use(express.json({ limit: '100kb' }));
// The cookie belongs to the one domain that set it, so signing in to a shop, the admin panel
// or the seller panel is separate on each.
app.use(cookieSession({
  name: 'session',
  keys: [process.env.SESSION_SECRET],
  httpOnly: true,
  sameSite: 'lax',
  secure: isProd,
  maxAge: 7 * 24 * 60 * 60 * 1000,
}));

// Outside /api because payment providers cannot send the header the API requires
app.post('/webhooks/payment', orders.webhook);

app.use('/api', require('./routes'));

// The API's own domain has no pages, only this sign of life
app.get('/', (req, res, next) => (req.site === 'api' ? res.json({ ok: true, service: 'Kurinji Roots API' }) : next()));

// Every other address on a site is handled by that site's React app and its own router
const serve = Object.fromEntries(APPS.map((name) => {
  const dir = path.join(DIST_DIR, name);
  const files = express.static(dir, { index: false, maxAge: isProd ? '1d' : 0 });
  const page = (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // Not built yet: falls through to "not found"
    res.set('Cache-Control', 'no-cache').sendFile(path.join(dir, 'index.html'), (err) => err && next());
  };
  return [name, (req, res, next) => files(req, res, (err) => (err ? next(err) : page(req, res, next)))];
}));
app.use((req, res, next) => (req.site === 'api' ? next() : serve[req.site || DEFAULT_APP](req, res, next)));

app.use(errorHandler);

module.exports = { app, DIST_DIR, APPS };
