const Setting = require('../../models/settingModel');
const { toMinor, text } = require('../../utils/helpers');
const shiprocket = require('../../services/shiprocketService');

// A tax rate in percent, "" counting as 0. Returns null for anything that is not 0 to 100.
function readRate(value) {
  const rate = Number(String(value ?? '').trim() || '0');
  return Number.isFinite(rate) && rate >= 0 && rate <= 100 ? rate : null;
}

// The list of tax rates from the form: [{ name, rate }], sorted, one entry per rate.
// Returns null when an entry is not a rate from 0 to 100.
function readRates(list, label) {
  if (!Array.isArray(list)) return [];
  const rates = new Map();
  for (const entry of list.slice(0, 20)) {
    const typed = String((entry && entry.rate) ?? '').trim();
    if (typed === '' && !text(entry && entry.name, 40)) continue; // an empty row
    const rate = typed === '' ? null : readRate(typed);
    if (rate === null) return null;
    if (!rates.has(rate)) rates.set(rate, { name: text(entry.name, 40) || `${label} ${rate}%`, rate });
  }
  return [...rates.values()].sort((a, b) => a.rate - b.rate);
}

// The settings of the shop being managed (req.store): its own name, contacts and delivery
// charges, and the settings both shops share
exports.show = async (req, res) => res.json({ ...await Setting.all(req.store), store: req.store, perStore: Setting.PER_STORE });

exports.update = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const values = {
    store_name: text(body.store_name, 80),
    tagline: text(body.tagline, 200),
    currency: text(body.currency, 3).toUpperCase(),
    shipping_fee: toMinor(body.shipping_fee),
    free_shipping_over: toMinor(body.free_shipping_over || '0'),
    contact_email: text(body.contact_email, 160),
    contact_phone: text(body.contact_phone, 40),
    store_address: text(body.store_address, 300),
    gstin: text(body.gstin, 20).toUpperCase(),
    tax_enabled: body.tax_enabled === true || body.tax_enabled === '1' ? '1' : '0',
    tax_label: text(body.tax_label, 20) || 'GST',
    tax_inclusive: body.tax_inclusive === false || body.tax_inclusive === '0' ? '0' : '1',
    store_state: text(body.store_state, 80),
  };
  // Delivery by Shiprocket, when the form sends it
  if (body.delivery_mode !== undefined) {
    values.delivery_mode = body.delivery_mode === 'shiprocket' ? 'shiprocket' : 'flat';
    values.pickup_pincode = text(body.pickup_pincode, 10).replace(/\s+/g, '');
    values.pickup_location = text(body.pickup_location, 60) || 'Primary';
    const weight = Number(String(body.default_weight ?? '').trim() || '500');
    if (!(weight >= 1 && weight <= 100000)) errors.default_weight = 'Enter a weight in grams';
    else values.default_weight = Math.round(weight);
    if (values.delivery_mode === 'shiprocket' && !/^\d{6}$/.test(values.pickup_pincode)) errors.pickup_pincode = 'Enter the 6-digit PIN code your parcels are picked up from';
  }
  // The WhatsApp chat number, when the form sends it: digits only, with the country code or without
  if (body.whatsapp !== undefined) {
    values.whatsapp = String(body.whatsapp || '').replace(/\D/g, '').slice(0, 15);
    if (values.whatsapp && !/^(91)?\d{10}$/.test(values.whatsapp)) errors.whatsapp = 'Enter a 10-digit mobile number';
  }
  // Left out of the request (an older form): the saved commission stays
  if (body.commission_rate !== undefined) {
    values.commission_rate = readRate(body.commission_rate);
    if (values.commission_rate === null) errors.commission_rate = 'Enter a rate between 0 and 100';
  }
  // The sales email, when the form sends it
  if (body.sales_email !== undefined) {
    values.sales_email = text(body.sales_email, 160);
    if (values.sales_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.sales_email)) errors.sales_email = 'Enter a valid email address';
  }
  // Contact details set in .env are not changed from here (they win anyway)
  for (const key of Setting.fromEnv()) {
    delete values[key];
    delete errors[key];
  }
  if (values.store_name.length < 2) errors.store_name = 'Enter a store name';
  if (!/^[A-Z]{3}$/.test(values.currency)) errors.currency = 'Use a 3-letter currency code, e.g. INR';
  if (values.shipping_fee === null) errors.shipping_fee = 'Enter a valid amount';
  if (values.free_shipping_over === null) errors.free_shipping_over = 'Enter a valid amount';
  // The rate for products that have none of their own (saved before every product needed one).
  // The panel no longer shows it; it is only changed when sent.
  if (body.tax_rate !== undefined && body.tax_rate !== null && String(body.tax_rate).trim() !== '') {
    values.tax_rate = readRate(body.tax_rate);
    if (values.tax_rate === null) errors.tax_rate = 'Enter a rate between 0 and 100';
  }
  // Left out of the request (an older form): the saved list stays as it is
  if (body.tax_rates !== undefined) {
    const rates = readRates(body.tax_rates, values.tax_label);
    if (rates === null) errors.tax_rates = 'Every rate must be a number between 0 and 100';
    else values.tax_rates = JSON.stringify(rates);
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  await Setting.setMany(values, req.store);
  res.json({ ok: true });
};

// Is Shiprocket set up, and does its API login work? For the "Test connection" button.
// In test mode the login in .env (if any) is still tried, so it is known to work before going live.
exports.shippingStatus = async (req, res) => {
  if (shiprocket.TEST) {
    const intro = 'Shiprocket test mode is on (SHIPROCKET_MODE=test in backend/.env): rates, tracking numbers and tracking are made up and nothing is sent to Shiprocket.';
    if (!shiprocket.hasLogin()) {
      return res.json({ ok: true, test: true, message: `${intro} No Shiprocket API login is set yet: add SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD, then remove SHIPROCKET_MODE=test and restart the server.` });
    }
    try {
      await shiprocket.check();
      return res.json({ ok: true, test: true, message: `${intro} Your Shiprocket API login works: remove SHIPROCKET_MODE=test and restart the server to use your real account.` });
    } catch (err) {
      return res.json({ ok: false, test: true, message: `${intro} Your Shiprocket API login did not work: ${err.message}` });
    }
  }
  const missing = shiprocket.configError();
  if (missing) return res.json({ ok: false, message: missing });
  try {
    await shiprocket.check();
    res.json({ ok: true, message: 'Connected to Shiprocket' });
  } catch (err) {
    res.json({ ok: false, message: err.message });
  }
};
