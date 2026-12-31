// Store settings, one record per setting: { _id: key, value } (values are text, as entered).
// Every setting below is each shop's own (PER_STORE).
const { col } = require('../config/db');
const { SHOP, SHOPS } = require('../config/sites');

// Money settings (shipping_fee, free_shipping_over) are stored in minor units, like prices.
const DEFAULTS = {
  store_name: 'Kurinji Roots Agro',
  tagline: 'Quality seeds, fertilizers and farm supplies delivered to your door.',
  currency: 'INR',
  shipping_fee: '2500',
  free_shipping_over: '50000',
  // Free delivery on every order ('1' or '0', Settings › Shipping), whatever it comes to and however
  // delivery is charged; products always charged still are (asked for on 26 Dec 2026: "For free
  // delivery i can set for all customers and particular customers also"). One customer can be given
  // it on their page instead (customerModel.setFreeDelivery).
  free_delivery_all: '0',
  contact_email: '',
  contact_phone: '',
  // The number shoppers chat with on WhatsApp (the chat button); empty uses contact_phone
  whatsapp: '',
  // Where businesses write for bulk and trade orders (shown beside the contact email)
  sales_email: '',
  // Printed on invoices: the registered business name (empty uses the shop's name), its address,
  // GSTIN and FSSAI licence number (for food), as the supplier of the store's own products
  legal_name: '',
  store_address: '',
  gstin: '',
  fssai: '',
  // What the shop's invoice numbers start with (INV-2026-00042), so each shop's invoices are a
  // series of their own. An invoice keeps the prefix it was issued with (invoiceService).
  invoice_prefix: 'INV',
  // Tax: whether it is charged, what it is called, the usual rate in percent, whether listed
  // prices already include it, and the state the store sells from (decides CGST+SGST or IGST)
  tax_enabled: '0',
  tax_label: 'GST',
  tax_rate: '0',
  // The rates a product can be given, as JSON: [{ name, rate }]. tax_rate above is the one
  // used by products that have none of their own.
  tax_rates: JSON.stringify([0, 5, 12, 18, 28].map((rate) => ({ name: `GST ${rate}%`, rate }))),
  tax_inclusive: '1',
  store_state: '',
  // Whether the shop uses Shiprocket at all ('1' or '0', Settings › Shipping): off, its parcels are
  // not booked through Shiprocket, nor delivery charged by its rates. Off for Agro, which sends
  // with Delhivery (asked for on 12 Dec 2026: "disable shiprocket"); on for Kurinji Roots
  // (STORE_DEFAULTS).
  shiprocket: '0',
  // Delivery (each shop its own): 'flat' charges shipping_fee everywhere; 'shiprocket' asks Shiprocket for the rate to
  // the customer's pincode and refuses pincodes no courier serves (only while the shop uses
  // Shiprocket); 'delhivery' the same with Delhivery, booked directly (partnerService), 'shadowfax'
  // with Shadowfax, 'cheapest' with whichever of the two asks less for each parcel. The shop's parcels leave from
  // pickup_pincode (in pickup_city, pickup_state, shown to shoppers as where it ships from), from
  // the pickup address Shiprocket knows as pickup_location; sellers' parcels from their own
  // pickup address. A product without a weight of its own counts as default_weight grams.
  delivery_mode: 'flat',
  pickup_pincode: '',
  pickup_location: 'Primary',
  pickup_city: '',
  pickup_state: '',
  default_weight: '500',
  // Which Shiprocket couriers the shop sends with (Settings › Shipping › Couriers), as JSON
  // [{ id, name }]: Shiprocket's courier_company_id and name. None listed is every courier.
  // courier_rule picks among them, for the live delivery charge at checkout and for the courier a
  // parcel is booked with: 'cheapest', 'fastest', or 'preferred' (the first of `couriers`, in
  // their order, that serves the route). Asked for on 12 Dec 2026: "we can choose which delivery
  // partner need from admin".
  couriers: '[]',
  courier_rule: 'cheapest',
  // Delhivery booked directly, with the shop's own Delhivery account (delhiveryService): delivery_mode
  // 'delhivery' charges what Delhivery asks, sent as delhivery_mode ('surface' or 'express'), from
  // the pickup location registered in Delhivery as delhivery_warehouse (empty: the pickup point's name)
  delhivery_mode: 'surface',
  delhivery_warehouse: '',
  // The Delhivery pickup locations the shop has booked from, remembered for the order page's list
  // when Delhivery does not give its own (delhiveryService.locations), as JSON [{ name, pincode }]
  delhivery_locations: '[]',
  // The pickup point each courier collects the shop's own parcels from, when the shop chooses one for
  // it (Settings › Shipping): JSON { shiprocket, delhivery, shadowfax: a pickup point's id }. A courier
  // left out collects each parcel from its products' own pickup point (asked for on 23 Dec 2026:
  // "Pick Points need to choose for each couriers": Shadowfax does not collect from every PIN code).
  courier_points: '{}',
  // The store's share of what a seller sells, in percent, unless the seller has their own rate
  commission_rate: '10',
  // The GST the store adds on its commission, which the seller pays too (asked for on 31 Dec 2026)
  commission_gst_rate: '18',
  // Google search (Settings › Google search): the home page's own title and description in search
  // results (empty: made from the tagline and the categories, src/seo.js), and the code Google
  // Search Console gives to show the shop is ours (its "HTML tag" way of verifying)
  seo_title: '',
  seo_description: '',
  google_verification: '',
  // Meta (Facebook and Instagram) ads (Settings › Meta ads): the shop's Meta Pixel ID, which its
  // pages load to record visits, products viewed, carts and purchases (services/metaService.js)
  meta_pixel_id: '',
  // Whether shoppers can place orders on the website (Settings › Online orders), each shop on its
  // own, as each can have its own payment gateway account. Off until it takes real payments:
  // meanwhile shoppers can browse and fill their carts, but checkout is closed and no order can be
  // placed or paid for.
  orders_open: '0',
  // Test or live (Settings › Online orders), each shop on its own. payment_mode picks the payment
  // gateway's test keys (no real money) or its live keys (the shop's own keys where it has them:
  // paymentService); shipping_mode whether couriers are really booked with Shiprocket (the shop's
  // own account where it has one: shiprocketService). Both start in test: going live is the
  // admin's own step.
  payment_mode: 'test',
  shipping_mode: 'test',
  // Emails of the customers who can always order in the shop, even while online orders are off or
  // payments are in test: for trying the checkout on the real site. Never sent to shoppers.
  test_customers: '',
};

// The business's own contact details. Set in .env (CONTACT_PHONE, CONTACT_EMAIL, SALES_EMAIL,
// WHATSAPP_NUMBER), they are used everywhere, in both shops, whatever the admin panel says; the
// admin panel shows them as set in .env. A shop's own in .env, the same names with the shop in
// front (AGRO_CONTACT_PHONE, HILLS_SALES_EMAIL, …), are used in that shop instead. Without .env,
// the admin panel's values are used, and where those are empty, these (the details of Kurinji Roots).
const CONTACT = {
  contact_phone: { env: 'CONTACT_PHONE', fallback: '8682995445' },
  contact_email: { env: 'CONTACT_EMAIL', fallback: 'info@kurinjiroots.com' },
  sales_email: { env: 'SALES_EMAIL', fallback: 'sales@kurinjiroots.com' },
  whatsapp: { env: 'WHATSAPP_NUMBER', fallback: '' },
};
// A contact detail from .env for the shop: its own (AGRO_CONTACT_PHONE), else the shared one, else ''
const envContact = (key, store) => {
  const name = CONTACT[key].env;
  const own = store ? String(process.env[`${store.toUpperCase()}_${name}`] || '').trim() : '';
  return own || String(process.env[name] || '').trim();
};
// The shop's contact settings .env decides (the admin panel cannot change them)
const fromEnv = (store = SHOP || 'agro') => Object.keys(CONTACT).filter((key) => envContact(key, store));

// Each shop has every setting of its own: name, contact details, currency, tax, invoice details,
// delivery, commission, online orders and test customers, so the two can be run as entirely
// separate businesses (asked for on 10 Dec 2026: "need to maintain separate payment gateway and
// shipping for agro", then "entirely separate needed"). Until then some were shared: each shop
// starts from what they were (ensureDefaults).
// Agro's own values stay under the plain key, as before there were two shops; another shop's
// are kept under "<shop>:<key>", e.g. "hills:store_name". In an app that runs one shop (SHOP,
// config/sites.js) a setting asked for without a shop is that shop's.
const PER_STORE = Object.keys(DEFAULTS);
// What a shop other than Agro starts with, where it should not simply copy Agro
const STORE_DEFAULTS = {
  hills: {
    store_name: 'Kurinji Roots',
    tagline: 'Fresh produce and goods from the hills, delivered to your door.',
    // Each shop is its own site to Google
    seo_title: '',
    seo_description: '',
    google_verification: '',
    // Each shop has a pixel of its own
    meta_pixel_id: '',
    // Kurinji Roots charges delivery by Shiprocket's rates
    shiprocket: '1',
  },
};

// Delhivery pickup locations as saved (delhivery_locations above): [{ name, pincode }], one per name
function readLocations(value) {
  let list;
  try { list = JSON.parse(value || '[]'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map((l) => ({ name: String((l && l.name) || '').trim().slice(0, 100), pincode: /^\d{6}$/.test(String((l && l.pincode) || '')) ? String(l.pincode) : '' }))
    .filter((l) => l.name && !seen.has(l.name) && seen.add(l.name)).slice(0, 30);
}

// The couriers a pickup point can be chosen for (courier_points above)
const COURIER_KEYS = ['shiprocket', 'delhivery', 'shadowfax'];
// The pickup point chosen for each courier, as saved: { <courier>: id }
function readCourierPoints(value) {
  let map;
  try { map = JSON.parse(value || '{}'); } catch { return {}; }
  if (!map || typeof map !== 'object' || Array.isArray(map)) return {};
  return Object.fromEntries(COURIER_KEYS.map((key) => [key, Number(map[key])]).filter(([, id]) => Number.isInteger(id) && id > 0));
}

// How the courier is picked among the shop's couriers (courier_rule above)
const COURIER_RULES = ['cheapest', 'fastest', 'preferred'];
// The shop's couriers as saved (couriers above): [{ id, name }], in the shop's order
function readCouriers(value) {
  let list;
  try { list = JSON.parse(value || '[]'); } catch { return []; }
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  return list.map((c) => ({ id: Number(c && c.id), name: String((c && c.name) || '') }))
    .filter((c) => Number.isInteger(c.id) && c.id > 0 && !seen.has(c.id) && seen.add(c.id));
}
// A shop's courier choice, for the courier services: { ids (in the shop's order; none: every
// courier), rule }
async function courierChoice(store) {
  const rule = await get('courier_rule', store);
  return { ids: readCouriers(await get('couriers', store)).map((c) => c.id), rule: COURIER_RULES.includes(rule) ? rule : 'cheapest' };
}

const keyFor = (key, store) => {
  const shop = store || SHOP;
  return shop && shop !== 'agro' && PER_STORE.includes(key) ? `${shop}:${key}` : key;
};

async function ensureDefaults() {
  const S = col('settings');
  for (const [key, value] of Object.entries(DEFAULTS)) await S.updateOne({ _id: key }, { $setOnInsert: { value } }, { upsert: true });
  // A shop without a value of its own yet starts from its default, or else from Agro's (so the
  // settings shared until 10 Dec 2026 carry on as they were in both shops)
  for (const [store, defaults] of Object.entries(STORE_DEFAULTS).filter(([shop]) => SHOPS.includes(shop))) {
    for (const key of PER_STORE) {
      const value = defaults[key] ?? (await get(key, 'agro')) ?? DEFAULTS[key];
      await S.updateOne({ _id: keyFor(key, store) }, { $setOnInsert: { value } }, { upsert: true });
    }
  }
}

// `store` picks that shop's own value of a setting each shop has its own of
async function get(key, store) {
  const row = await col('settings').findOne({ _id: keyFor(key, store) });
  return row ? row.value : undefined;
}

// The settings of one shop (this app's, or Agro, unless another is named): its own values where it has them,
// and the shared ones. Shown to its shoppers and edited by the admin.
async function all(store = SHOP || 'agro') {
  // `store`: which shop these are, for the services that work per shop (Shiprocket's account, …)
  const out = { store };
  const saved = new Map((await col('settings').find().toArray()).map((row) => [row._id, row.value]));
  for (const key of Object.keys(DEFAULTS)) {
    const value = saved.get(keyFor(key, store)) ?? saved.get(key);
    if (value !== undefined) out[key] = value;
  }
  out.shipping_fee = Number(out.shipping_fee) || 0;
  out.free_shipping_over = Number(out.free_shipping_over) || 0;
  out.free_delivery_all = out.free_delivery_all === '1';
  out.tax_enabled = out.tax_enabled === '1';
  out.orders_open = out.orders_open === '1';
  out.payment_mode = out.payment_mode === 'live' ? 'live' : 'test';
  out.shipping_mode = out.shipping_mode === 'live' ? 'live' : 'test';
  // Only the admin sees who the test customers are (testCustomers below)
  delete out.test_customers;
  out.tax_inclusive = out.tax_inclusive !== '0';
  out.tax_rate = Number(out.tax_rate) || 0;
  out.commission_rate = Number(out.commission_rate) || 0;
  out.commission_gst_rate = Number(out.commission_gst_rate) || 0;
  out.default_weight = Number(out.default_weight) || 500;
  out.couriers = readCouriers(out.couriers);
  out.courier_rule = COURIER_RULES.includes(out.courier_rule) ? out.courier_rule : 'cheapest';
  // Shiprocket off: delivery is not charged by its rates (a fixed fee until another way is chosen)
  out.shiprocket = out.shiprocket === '1';
  if (!out.shiprocket && out.delivery_mode === 'shiprocket') out.delivery_mode = 'flat';
  out.delhivery_mode = out.delhivery_mode === 'express' ? 'express' : 'surface';
  out.delhivery_warehouse = String(out.delhivery_warehouse || '');
  out.delhivery_locations = readLocations(out.delhivery_locations);
  out.courier_points = readCourierPoints(out.courier_points);
  // The contact details: from .env (the shop's own there, else the shared ones), else as saved,
  // else the business's own
  for (const [key, { fallback }] of Object.entries(CONTACT)) {
    out[key] = envContact(key, store) || String(out[key] || '').trim() || fallback;
  }
  out.contact_from_env = fromEnv(store);
  try {
    out.tax_rates = JSON.parse(out.tax_rates).filter((entry) => entry && typeof entry.name === 'string' && Number.isFinite(entry.rate));
  } catch {
    out.tax_rates = [];
  }
  return out;
}

// Can shoppers place orders in the shop and pay for them now? (orders_open above)
const ordersOpen = async (store) => (await get('orders_open', store)) === '1';

// Does the shop use Shiprocket? (shiprocket above)
const shiprocketOn = async (store) => (await get('shiprocket', store)) === '1';

// A shop's test or live payments, and test or live delivery (payment_mode, shipping_mode above)
const paymentMode = async (store) => ((await get('payment_mode', store)) === 'live' ? 'live' : 'test');
const shippingMode = async (store) => ((await get('shipping_mode', store)) === 'live' ? 'live' : 'test');

// A shop's test customers' emails, as a list (test_customers is kept as typed: one per line)
const emailsIn = (value) => [...new Set(String(value || '').toLowerCase().split(/[\s,;]+/).filter(Boolean))];
const testCustomers = async (store) => emailsIn(await get('test_customers', store));
const isTestCustomer = async (email, store) => !!email && (await testCustomers(store)).includes(String(email).trim().toLowerCase());

async function set(key, value, store) {
  await col('settings').updateOne({ _id: keyFor(key, store) }, { $set: { value: String(value) } }, { upsert: true });
}

// Saves `values`. Those each shop has its own of are saved for `store` (Agro if none is named).
async function setMany(values, store) {
  const entries = Object.entries(values);
  if (!entries.length) return;
  await col('settings').bulkWrite(entries.map(([key, value]) => ({
    updateOne: { filter: { _id: keyFor(key, store) }, update: { $set: { value: String(value) } }, upsert: true },
  })));
}

module.exports = { PER_STORE, CONTACT, COURIER_RULES, fromEnv, ensureDefaults, get, all, set, setMany, ordersOpen, paymentMode, shippingMode, shiprocketOn, courierChoice, readCouriers, readLocations, COURIER_KEYS, readCourierPoints, emailsIn, testCustomers, isTestCustomer };
