/* global __SITE__, __SITE_URLS__ */
// Which site this build is, set by vite.config.mjs from the mode it was built or run in:
//   'hills'  the Kurinji Roots shop (kurinjiroots.com), hill products: the main site
//   'agro'   the Agro shop       (agro.kurinjiroots.com)
//   'admin'  the admin panel     (admin.kurinjiroots.com), manages both shops
//   'seller' the seller panel    (seller.kurinjiroots.com)
export const SITE = __SITE__;

// The shops, each with its own catalogue, banners, orders and settings
export const STORES = [
  { id: 'hills', name: 'Kurinji Roots', description: 'Hill products shopping' },
  { id: 'agro', name: 'Agro', description: 'Agricultural shopping' },
];
export const storeLabel = (id) => (STORES.find((store) => store.id === id) || STORES[0]).name;

export const isShop = SITE === 'agro' || SITE === 'hills';

// Wording that depends on what a shop sells. The panels use Agro's. `brands`: the shop shows its
// products' brands (the "Brands" menu and filter); Kurinji Roots sells its own, so it does not.
const COPY = {
  agro: {
    brands: true,
    search: 'Search seeds, fertilizers, tools…',
    quality: 'Certified seeds and farm supplies',
    browse: 'Everything the season needs, sorted for you',
    featured: 'Popular with growers this season',
    aboutTitle: 'Farm supplies you can rely on, delivered to your door',
    about: 'is an online store for farmers, growers and home gardeners. We bring together seeds, fertilizers, crop protection, irrigation supplies, tools and animal feed in one place, so you can order what the season needs without travelling from shop to shop.',
    noReturns: 'Opened seeds, fertilizers, crop protection products and feed cannot be returned unless faulty.',
  },
  hills: {
    brands: false,
    search: 'Search hill produce, spices, honey…',
    quality: 'Genuine produce from the hills',
    browse: 'Fresh from the hills, sorted for you',
    featured: 'Loved by our customers this season',
    // The shop's story in its own words, on the About page and on the home page. {name} is the
    // shop's name (Settings › Store details).
    story: {
      title: '{name} – From the Hills',
      intro: 'Discover the flavours of the hills with {name}.',
      body: [
        'We bring together a carefully selected collection of tea, coffee, chocolates, premium spices and hill products. Explore cardamom, black pepper, nutmeg, mace, hill garlic and many more products.',
        'From everyday favourites to premium ingredients, discover products selected with care and delivered to your doorstep across India.',
      ],
      closing: '{name} – Bringing the goodness of the hills closer to you.',
    },
    noReturns: 'Food items that have been opened cannot be returned unless faulty.',
  },
};
export const shopCopy = COPY[isShop ? SITE : 'agro'];

// The business behind both shops (its main shop's name), for the panels that are not one shop's
export const BUSINESS_NAME = 'Kurinji Roots';

// Opened on this computer as <name>.localhost (see backend/src/config/sites.js)? Then links to the
// other sites stay on this computer too: agro.kurinjiroots.com -> agro.kurinjiroots.localhost:3000
const onThisComputer = typeof window !== 'undefined' && window.location.hostname.endsWith('.localhost');

// The address of a site, with `path` added: siteUrl('seller', '/register')
export function siteUrl(site, path = '') {
  const url = __SITE_URLS__[site];
  if (!onThisComputer) return `${url}${path}`;
  const { protocol, port } = window.location;
  const host = new URL(url).hostname.replace(/\.[^.]+$/, '.localhost');
  return `${protocol}//${host}${port ? `:${port}` : ''}${path}`;
}

// ---- The shop the admin panel is working on, chosen at the top of the panel ----

const ADMIN_STORE_KEY = 'adminStore';

function savedAdminStore() {
  try {
    // A link that names the shop (?shop=hills, in the store's new order emails) opens the panel on it
    const asked = new URLSearchParams(window.location.search).get('shop');
    if (STORES.some((store) => store.id === asked)) localStorage.setItem(ADMIN_STORE_KEY, asked);
    const saved = localStorage.getItem(ADMIN_STORE_KEY);
    return STORES.some((store) => store.id === saved) ? saved : 'hills';
  } catch {
    return 'hills';
  }
}

// The shop that API calls are about: a shop is always itself; the admin panel works on the
// shop chosen at the top; the seller panel names a shop per product and is otherwise Agro.
export const currentStore = () => (isShop ? SITE : SITE === 'admin' ? savedAdminStore() : 'agro');

// ---- When each shop runs as an app of its own (the live server: backend/src/front.js) ----
// The panels are signed in per shop then. The server's front keeps the shop this browser's panel
// is on in the panel_shop cookie, and every shop it is signed in to in panel_shops ("hills.agro").

function cookie(name) {
  try {
    const found = new RegExp(`(?:^|;\\s*)${name}=([^;]*)`).exec(document.cookie);
    return found ? decodeURIComponent(found[1]) : '';
  } catch {
    return '';
  }
}

// The shops this browser is signed in to on this panel when the shops run apart (else none)
export const panelShops = () => cookie('panel_shops').split('.').filter((id) => STORES.some((store) => store.id === id));

// Sends this panel's next visits to the shop's app (when the shops run apart; else it changes nothing)
function choosePanelShop(id) {
  const secure = window.location.protocol === 'https:' ? '; secure' : '';
  document.cookie = `panel_shop=${id}; path=/; max-age=31536000; samesite=lax${secure}`;
}

// The seller panel of a seller signed in to both shops' apps: starts again on the other shop's
export function switchPanelShop(id, path = '/') {
  choosePanelShop(id);
  window.location.assign(path);
}

// Switches the admin panel to another shop. Everything on screen belongs to the shop it was
// loaded for, so the panel starts again at `path` with the other shop's data.
export function switchAdminStore(id, path = '/') {
  try { localStorage.setItem(ADMIN_STORE_KEY, id); } catch { /* ignore */ }
  choosePanelShop(id);
  window.location.assign(path);
}
