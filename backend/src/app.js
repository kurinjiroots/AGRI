const path = require('path');
const express = require('express');
const helmet = require('helmet');
const compression = require('compression');
const cookieSession = require('cookie-session');
const { UPLOAD_DIR } = require('./config/db');
const { isStore, siteForHost, SHOP } = require('./config/sites');
const orders = require('./controllers/orderController');
const seo = require('./seo');
const { site } = require('./middleware/site');
const { errorHandler } = require('./middleware/errorHandler');

const isProd = process.env.NODE_ENV === 'production';

// The built React apps, one folder per site ("npm run build" in the project folder):
// frontend/dist/agro, frontend/dist/hills, frontend/dist/admin and frontend/dist/seller.
// Which one a request gets depends on the domain it came to (see config/sites.js).
const DIST_DIR = path.join(__dirname, '..', '..', 'frontend', 'dist');
const APPS = ['agro', 'hills', 'admin', 'seller'];
// The app shown at an address that is none of the sites' (the server's IP address, plain
// localhost). DEFAULT_SITE in .env changes it. An app that runs one shop (SHOP) shows its own.
const DEFAULT_APP = SHOP || (APPS.includes(process.env.DEFAULT_SITE) ? process.env.DEFAULT_SITE : 'hills');

const app = express();

// Behind a reverse proxy in production, so secure cookies, req.protocol and req.hostname work
if (isProd) app.set('trust proxy', 1);

// One address per page for search engines: www.kurinjiroots.com/... goes to kurinjiroots.com/...
app.use((req, res, next) => {
  const host = req.get('host') || '';
  if (!/^www\./i.test(host)) return next();
  // The live sites are only on https, whatever the proxy in front says
  res.redirect(301, `${isProd ? 'https' : req.protocol}://${host.slice(4)}${req.originalUrl}`);
});

const shield = (images, more = {}) => helmet({
  contentSecurityPolicy: {
    directives: { 'img-src': ["'self'", 'data:', 'blob:', ...images], 'upgrade-insecure-requests': null, ...more },
  },
});
// The shops' pages load the Meta Pixel when the shop has one (Settings › Meta ads,
// frontend/src/utils/metaPixel.js): Meta's script, and the address it sends what it records to
const META_PIXEL = {
  'script-src': ["'self'", 'https://connect.facebook.net'],
  'connect-src': ["'self'", 'https://www.facebook.com', 'https://connect.facebook.net'],
  'frame-src': ["'self'", 'https://www.facebook.com'],
  'form-action': ["'self'", 'https://www.facebook.com'],
};
const shopShield = shield(['https://www.facebook.com'], META_PIXEL);
// The admin panel's sales inbox shows emails' pictures from the web, once asked to (admin/Inbox.jsx)
const adminShield = shield(['https:']);
app.use((req, res, next) => (siteForHost(req.hostname) === 'admin' ? adminShield : shopShield)(req, res, next));
// The shop's logo at the top of its emails (services/emailLayout.js; emails sent before it, the
// shop's icon) and the product photos in them (/uploads holds only product and banner photos):
// mail apps show them from another site, which the policy above would forbid
app.use(['/email-logo.png', '/apple-touch-icon.png', '/uploads'], (req, res, next) => {
  res.set('Cross-Origin-Resource-Policy', 'cross-origin');
  next();
});
// Pages and scripts are sent compressed (the app's script shrinks to about a third)
app.use(compression());
// Sets req.site (which domain) and req.store (which shop's catalogue)
app.use(site);
// The admin and seller panels and the API are kept out of search engines
app.use((req, res, next) => {
  if (['admin', 'seller', 'api'].includes(req.site)) res.set('X-Robots-Tag', 'noindex, nofollow');
  next();
});
// Smaller WebP copies of the photos, for pages (services/photoSizes.js)
app.get('/uploads/w/:width/:file', require('./services/photoSizes').sized);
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

// The shop on this domain (also at an address that is none of the sites', e.g. the server's
// IP), or null on the panels and the API
const shopHere = (req) => (isStore(req.site) ? req.site : req.site === null && isStore(DEFAULT_APP) ? DEFAULT_APP : null);

// For search engines (seo.js): what they may visit, and every page of the shop
app.get('/robots.txt', (req, res) => res.type('text/plain').set('Cache-Control', 'public, max-age=3600').send(seo.robots(req, shopHere(req))));
app.get('/sitemap.xml', async (req, res) => {
  const store = shopHere(req);
  if (!store) return res.status(404).type('text/plain').send('Not found');
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await seo.sitemap(req, store));
});
// Every product on sale with its photo and price, for Google Merchant Center (Google Shopping),
// Meta Commerce Manager (Facebook, Instagram), Microsoft Merchant Center (Bing) and Pinterest
app.get('/product-feed.xml', async (req, res) => {
  const store = shopHere(req);
  if (!store) return res.status(404).type('text/plain').send('Not found');
  res.type('application/xml').set('Cache-Control', 'public, max-age=3600').send(await seo.productFeed(req, store));
});
// The title and <head> tags of a shop page, for the app when a visitor moves to another page
app.get('/api/meta', async (req, res) => {
  const store = shopHere(req);
  const url = String(req.query.path || '');
  if (!store || !url.startsWith('/') || url.startsWith('//') || url.length > 500) return res.status(404).json({ error: 'Not found' });
  res.set('Cache-Control', 'no-cache').json(await seo.describe(req, store, url));
});

app.use('/api', require('./routes'));

// The API's own domain has no pages, only this sign of life
app.get('/', (req, res, next) => (req.site === 'api' ? res.json({ ok: true, service: 'Kurinji Roots API' }) : next()));

// Every other address on a site is handled by that site's React app and its own router
const serve = Object.fromEntries(APPS.map((name) => {
  const dir = path.join(DIST_DIR, name);
  const files = express.static(dir, {
    index: false,
    maxAge: isProd ? '1d' : 0,
    // Built scripts and styles have their content in their name, so they never change: kept a year
    setHeaders: (res, file) => {
      if (isProd && /[\\/]assets[\\/]/.test(file)) res.set('Cache-Control', 'public, max-age=31536000, immutable');
    },
  });
  const page = async (req, res, next) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') return next();
    // A shop page is sent with its own title and tags for search engines and link previews (seo.js)
    if (isStore(name)) {
      try {
        const shell = seo.shell(name);
        // Not built yet: falls through to "not found"
        if (!shell) return next();
        const described = await seo.describe(req, name, req.originalUrl, { content: true });
        return res.status(described.status).set('Cache-Control', 'no-cache').type('html').send(seo.inject(shell, described));
      } catch (err) {
        return next(err);
      }
    }
    // Not built yet: falls through to "not found"
    res.set('Cache-Control', 'no-cache').sendFile(path.join(dir, 'index.html'), (err) => err && next());
  };
  return [name, (req, res, next) => files(req, res, (err) => (err ? next(err) : page(req, res, next)))];
}));
app.use((req, res, next) => (req.site === 'api' ? next() : serve[req.site || DEFAULT_APP](req, res, next)));

app.use(errorHandler);

module.exports = { app, DIST_DIR, APPS };
