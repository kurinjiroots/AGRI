// The sites this server answers for, told apart by the domain a request comes to.
//
// Kurinji Roots and Agro are separate businesses, each a project of its own (asked for on
// 10 Dec 2026): this one is Kurinji Roots' (HOME below), and the Agro shop is the agrokurinji
// project, at kurinjiagro.com. On the live server this project's app runs only its own shop
// (SHOP=hills in .env), on a database of its own:
//
//   hills   kurinjiroots.com          the Kurinji Roots shop (hill products)
//   admin   admin.kurinjiroots.com    its admin panel
//   seller  seller.kurinjiroots.com   its seller panel
//   api     api.kurinjiroots.com      its API on its own (payment webhooks)
//
// The Agro shop's old address, agro.kurinjiroots.com (MOVED below), then sends its visitors on
// to kurinjiagro.com, the same page.
//
// The code still knows both shops: without SHOP (a computer the store is developed on, the
// tests, and the live server until the Agro project runs) one app runs both, the Agro shop also
// at its old address.
// The addresses can be changed in .env (AGRO_URL, HILLS_URL, ...).
//
// On your own computer each site has the same address with .localhost in place of .com, which
// browsers send to this computer without any setup:
//   http://kurinjiroots.localhost:3000         http://admin.kurinjiroots.localhost:3000
//   http://seller.kurinjiroots.localhost:3000  http://api.kurinjiroots.localhost:3000
//   http://kurinjiagro.localhost:3000          (the other shop, without SHOP)
// (The older short forms, e.g. http://hills.localhost:3000, still work.)

const STORES = ['agro', 'hills'];
const SITES = [...STORES, 'admin', 'seller', 'api'];

// The shop this project is, and each shop's own domain. The panels and the API are at this
// project's shop's: admin.<domain>, seller.<domain>, api.<domain>.
const HOME = 'hills';
const DOMAINS = { hills: 'kurinjiroots.com', agro: 'kurinjiagro.com' };

// The one shop this app runs (SHOP in .env: the live server's is HOME), else null; and the shops
// this app runs: that one, or both
const SHOP = STORES.includes(String(process.env.SHOP || '').trim()) ? String(process.env.SHOP).trim() : null;
const SHOPS = SHOP ? [SHOP] : [...STORES];

const DEFAULT_URLS = {
  agro: `https://${DOMAINS.agro}`,
  hills: `https://${DOMAINS.hills}`,
  admin: `https://admin.${DOMAINS[HOME]}`,
  seller: `https://seller.${DOMAINS[HOME]}`,
  api: `https://api.${DOMAINS[HOME]}`,
};

// Old addresses of a site, which send their visitors on to its address now, the same page
const MOVED = { 'agro.kurinjiroots.com': 'agro' };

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
// admin.kurinjiroots.com -> admin.kurinjiroots.localhost
const localHost = (host) => host.replace(/\.[^.]+$/, '.localhost');

const BY_HOST = new Map();
const known = (host, site) => {
  if (!host || BY_HOST.has(host)) return;
  BY_HOST.set(host, site);
  if (!host.startsWith('www.')) BY_HOST.set(`www.${host}`, site);
  BY_HOST.set(localHost(host), site);
};
for (const site of SITES) known(hostOf(URLS[site]), site);
for (const [host, site] of Object.entries(MOVED)) known(host, site);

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

// Where a visit to an old address goes now (with its path), or null: agro.kurinjiroots.com/x ->
// https://kurinjiagro.com/x, once this app no longer runs that site's shop (SHOP is another). On
// this computer, from agro.kurinjiroots.localhost to kurinjiagro.localhost. `host`: the Host
// header (with its port).
function movedTo(host, path = '', protocol = 'http') {
  const [name, port] = String(host || '').toLowerCase().replace(/^www\./, '').split(':');
  const old = Object.keys(MOVED).find((one) => one === name || localHost(one) === name);
  if (!old || SHOPS.includes(MOVED[old])) return null;
  const to = URLS[MOVED[old]];
  // Never to itself (when .env gives the site its old address back)
  if (!to || hostOf(to) === old) return null;
  if (name === old) return `${to}${path}`;
  return `${protocol}://${localHost(hostOf(to))}${port ? `:${port}` : ''}${path}`;
}

const isStore = (value) => STORES.includes(value);

// The address customers are sent back to after paying for an order of this shop. Set in .env
// for production; otherwise the address the customer's browser used (fine while developing).
function storeUrl(store, req) {
  const fromEnv = configured(store) || (store === 'agro' && trim(process.env.BASE_URL));
  if (fromEnv) return fromEnv;
  return trim(req.get('origin')) || `${req.protocol}://${req.get('host')}`;
}

module.exports = { STORES, HOME, SHOP, SHOPS, SITES, URLS, localUrls, siteForHost, movedTo, isStore, storeUrl };
