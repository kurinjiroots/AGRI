const { db } = require('../config/db');

// Money settings (shipping_fee, free_shipping_over) are stored in minor units, like prices.
const DEFAULTS = {
  store_name: 'Green Harvest',
  tagline: 'Quality seeds, fertilizers and farm supplies delivered to your door.',
  currency: 'INR',
  shipping_fee: '2500',
  free_shipping_over: '50000',
  contact_email: '',
  contact_phone: '',
  // Printed on invoices
  store_address: '',
  gstin: '',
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
  // Delivery: 'flat' charges shipping_fee everywhere; 'shiprocket' asks Shiprocket for the rate to
  // the customer's pincode and refuses pincodes no courier serves. Parcels leave from pickup_pincode,
  // from the pickup address Shiprocket knows as pickup_location. A product without a weight of its
  // own counts as default_weight grams.
  delivery_mode: 'flat',
  pickup_pincode: '',
  pickup_location: 'Primary',
  default_weight: '500',
  // The store's share of what a seller sells, in percent, unless the seller has their own rate
  commission_rate: '10',
};

// Each shop has its own name, tagline, contact details, delivery charges and pickup address.
// The rest (currency, tax, invoice details, delivery mode, commission) is shared by both.
// Agro's own values stay under the plain key, as before there were two shops; another shop's
// are kept under "<shop>:<key>", e.g. "hills:store_name".
const PER_STORE = ['store_name', 'tagline', 'contact_email', 'contact_phone', 'shipping_fee', 'free_shipping_over', 'pickup_pincode', 'pickup_location'];
// What a shop other than Agro starts with, where it should not simply copy Agro
const STORE_DEFAULTS = {
  hills: {
    store_name: 'Kurinji Roots',
    tagline: 'Fresh produce and goods from the hills, delivered to your door.',
  },
};

const keyFor = (key, store) => (store && store !== 'agro' && PER_STORE.includes(key) ? `${store}:${key}` : key);

function ensureDefaults() {
  const insert = db.prepare('INSERT OR IGNORE INTO settings (key, value) VALUES (?, ?)');
  for (const [key, value] of Object.entries(DEFAULTS)) insert.run(key, value);
  // A shop without a value of its own yet starts from its default, or else from Agro's
  for (const [store, defaults] of Object.entries(STORE_DEFAULTS)) {
    for (const key of PER_STORE) insert.run(keyFor(key, store), defaults[key] ?? get(key) ?? DEFAULTS[key]);
  }
}

// `store` picks that shop's own value of a setting each shop has its own of
function get(key, store) {
  const row = db.prepare('SELECT value FROM settings WHERE key = ?').get(keyFor(key, store));
  return row && row.value;
}

// The settings of one shop (Agro unless another is named): its own values where it has them,
// and the shared ones. Shown to its shoppers and edited by the admin.
function all(store = 'agro') {
  const out = {};
  const saved = new Map(db.prepare('SELECT key, value FROM settings').all().map((row) => [row.key, row.value]));
  for (const key of Object.keys(DEFAULTS)) {
    const value = saved.get(keyFor(key, store)) ?? saved.get(key);
    if (value !== undefined) out[key] = value;
  }
  out.shipping_fee = Number(out.shipping_fee) || 0;
  out.free_shipping_over = Number(out.free_shipping_over) || 0;
  out.tax_enabled = out.tax_enabled === '1';
  out.tax_inclusive = out.tax_inclusive !== '0';
  out.tax_rate = Number(out.tax_rate) || 0;
  out.commission_rate = Number(out.commission_rate) || 0;
  out.default_weight = Number(out.default_weight) || 500;
  try {
    out.tax_rates = JSON.parse(out.tax_rates).filter((entry) => entry && typeof entry.name === 'string' && Number.isFinite(entry.rate));
  } catch {
    out.tax_rates = [];
  }
  return out;
}

function set(key, value, store) {
  db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run(keyFor(key, store), String(value));
}

// Saves `values`. Those each shop has its own of are saved for `store` (Agro if none is named).
const setMany = db.transaction((values, store) => {
  for (const [key, value] of Object.entries(values)) set(key, value, store);
});

module.exports = { PER_STORE, ensureDefaults, get, all, set, setMany };
