// The sites this one server answers for, told apart by the domain a request comes to.
//
//   agro    agrinanbanagro.in      the Agro shop
//   hills   kurinjiroots.com       the Kurinji Roots shop (hill products)
//   admin   admin.agrinanban.in    the admin panel (manages both shops)
//   seller  seller.agrinanban.in   the seller panel
//   api     api.agrinanban.in      the shared API on its own (mobile app, payment webhooks)
//
// Each shop has its own catalogue, banners, orders and support requests in the one database.
// The addresses can be changed in .env (AGRO_URL, HILLS_URL, ...). While developing, every
// site is also reachable as <site>.localhost, e.g. http://hills.localhost:3000.

const STORES = ['agro', 'hills'];
const SITES = [...STORES, 'admin', 'seller', 'api'];

const DEFAULT_URLS = {
  agro: 'https://agrinanbanagro.in',
  hills: 'https://kurinjiroots.com',
  admin: 'https://admin.agrinanban.in',
  seller: 'https://seller.agrinanban.in',
  api: 'https://api.agrinanban.in',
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

const BY_HOST = new Map();
for (const site of SITES) {
  const host = hostOf(URLS[site]);
  if (!host) continue;
  BY_HOST.set(host, site);
  if (!host.startsWith('www.')) BY_HOST.set(`www.${host}`, site);
}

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

module.exports = { STORES, SITES, URLS, siteForHost, isStore, storeUrl };
