// The sites this one server answers for, told apart by the domain a request comes to.
//
//   hills   kurinjiroots.com          the Kurinji Roots shop (hill products), the main site
//   agro    agro.kurinjiroots.com     the Agro shop (agricultural products)
//   admin   admin.kurinjiroots.com    the admin panel (manages both shops)
//   seller  seller.kurinjiroots.com   the seller panel
//   api     api.kurinjiroots.com      the shared API on its own (payment webhooks)
//
// Each shop has its own catalogue, banners, orders and support requests. On the live server each
// shop runs as an app of its own, with a database of its own (SEPARATE_SHOPS, src/front.js), told
// its shop in SHOP. Without it (a computer the store is developed on, the tests), one app runs
// both shops in one database.
// The addresses can be changed in .env (AGRO_URL, HILLS_URL, ...).
//
// On your own computer each site has the same address with .localhost in place of .com, which
// browsers send to this computer without any setup:
//   http://kurinjiroots.localhost:3000         http://agro.kurinjiroots.localhost:3000
//   http://admin.kurinjiroots.localhost:3000   http://seller.kurinjiroots.localhost:3000
//   http://api.kurinjiroots.localhost:3000
// (The older short forms, e.g. http://hills.localhost:3000, still work.)

const STORES = ['agro', 'hills'];
const SITES = [...STORES, 'admin', 'seller', 'api'];

// The one shop this app runs when each shop runs as an app of its own (SHOP, set by src/front.js),
// else null; and the shops this app runs: that one, or both
const SHOP = STORES.includes(String(process.env.SHOP || '').trim()) ? String(process.env.SHOP).trim() : null;
const SHOPS = SHOP ? [SHOP] : [...STORES];

const DEFAULT_URLS = {
  agro: 'https://agro.kurinjiroots.com',
  hills: 'https://kurinjiroots.com',
  admin: 'https://admin.kurinjiroots.com',
  seller: 'https://seller.kurinjiroots.com',
  api: 'https://api.kurinjiroots.com',
};

const trim = (url) => String(url || '').trim().replace(/\/+$/, '');
const configured = (site) => trim(process.env[`${site.toUpperCase()}_URL`]);

// The public address of each site, from .env or the defaults above
const URLS = Object.fromEntries(SITES.map((site) => [site, configured(site) || DEFAULT_URLS[site]]));

function hostOf(url) {
  try {
    return new URL(url).hostname.toLowerCase();
  } catch {
    return '';
  }
}

// A site's address on your own computer: kurinjiroots.com -> kurinjiroots.localhost,
// agro.kurinjiroots.com -> agro.kurinjiroots.localhost
const localHost = (host) => host.replace(/\.[^.]+$/, '.localhost');

const BY_HOST = new Map();
for (const site of SITES) {
  const host = hostOf(URLS[site]);
  if (!host) continue;
  BY_HOST.set(host, site);
  if (!host.startsWith('www.')) BY_HOST.set(`www.${host}`, site);
  BY_HOST.set(localHost(host), site);
}

// Each site's address on your own computer, for the start-up message
const localUrls = (port) => Object.fromEntries(SITES.map((site) => [site, `http://${localHost(hostOf(URLS[site]))}:${port}`]));

// 'agro', 'hills', 'admin', 'seller' or 'api' for a known domain; null for anything else
// (an IP address, plain localhost, ...)
function siteForHost(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/:\d+$/, '');
  if (BY_HOST.has(host)) return BY_HOST.get(host);
  const local = /^([a-z]+)\.localhost$/.exec(host);
  return local && SITES.includes(local[1]) ? local[1] : null;
}

const isStore = (value) => STORES.includes(value);

// The address customers are sent back to after paying for an order of this shop. Set in .env
// for production; otherwise the address the customer's browser used (fine while developing).
function storeUrl(store, req) {
  const fromEnv = configured(store) || (store === 'agro' && trim(process.env.BASE_URL));
  if (fromEnv) return fromEnv;
  return trim(req.get('origin')) || `${req.protocol}://${req.get('host')}`;
}

module.exports = { STORES, SHOP, SHOPS, SITES, URLS, localUrls, siteForHost, isStore, storeUrl };
