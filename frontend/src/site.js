/* global __SITE__, __SITE_URLS__ */
// Which site this build is, set by vite.config.mjs from the mode it was built or run in:
//   'agro'   the Agro shop       (agrinanbanagro.in)
//   'hills'  the Kurinji Roots shop (kurinjiroots.com), hill products
//   'admin'  the admin panel     (admin.agrinanban.in), manages both shops
//   'seller' the seller panel    (seller.agrinanban.in)
export const SITE = __SITE__;

// The shops, each with its own catalogue, banners, orders and settings
export const STORES = [
  { id: 'agro', name: 'Agro', description: 'Agricultural shopping' },
  { id: 'hills', name: 'Kurinji Roots', description: 'Hill products shopping' },
];
export const storeLabel = (id) => (STORES.find((store) => store.id === id) || STORES[0]).name;

export const isShop = SITE === 'agro' || SITE === 'hills';

// Wording that depends on what a shop sells. The panels use Agro's.
const COPY = {
  agro: {
    search: 'Search seeds, fertilizers, tools…',
    quality: 'Certified seeds and farm supplies',
    browse: 'Everything the season needs, sorted for you',
    featured: 'Popular with growers this season',
    aboutTitle: 'Farm supplies you can rely on, delivered to your door',
    about: 'is an online store for farmers, growers and home gardeners. We bring together seeds, fertilizers, crop protection, irrigation supplies, tools and animal feed in one place, so you can order what the season needs without travelling from shop to shop.',
    noReturns: 'Opened seeds, fertilizers, crop protection products and feed cannot be returned unless faulty.',
  },
  hills: {
    search: 'Search hill produce, spices, honey…',
    quality: 'Genuine produce from the hills',
    browse: 'Fresh from the hills, sorted for you',
    featured: 'Loved by our customers this season',
    aboutTitle: 'Produce from the hills, delivered to your door',
    about: 'brings you produce and goods grown and made in the hills: fresh and dried produce, spices, honey, tea and more, sourced from the growers and makers who know them best, so you can enjoy them wherever you live.',
    noReturns: 'Food items that have been opened cannot be returned unless faulty.',
  },
};
export const shopCopy = COPY[isShop ? SITE : 'agro'];

// The business behind both shops, for the panels that are not one shop's
export const BUSINESS_NAME = 'Agrinanban';

// The address of a site, with `path` added: siteUrl('seller', '/register')
export const siteUrl = (site, path = '') => `${__SITE_URLS__[site]}${path}`;

// ---- The shop the admin panel is working on, chosen at the top of the panel ----

const ADMIN_STORE_KEY = 'adminStore';

function savedAdminStore() {
  try {
    const saved = localStorage.getItem(ADMIN_STORE_KEY);
    return STORES.some((store) => store.id === saved) ? saved : 'agro';
  } catch {
    return 'agro';
  }
}

// The shop that API calls are about: a shop is always itself; the admin panel works on the
// shop chosen at the top; the seller panel names a shop per product and is otherwise Agro.
export const currentStore = () => (isShop ? SITE : SITE === 'admin' ? savedAdminStore() : 'agro');

// Switches the admin panel to another shop. Everything on screen belongs to the shop it was
// loaded for, so the panel starts again at `path` with the other shop's data.
export function switchAdminStore(id, path = '/') {
  try { localStorage.setItem(ADMIN_STORE_KEY, id); } catch { /* ignore */ }
  window.location.assign(path);
}
