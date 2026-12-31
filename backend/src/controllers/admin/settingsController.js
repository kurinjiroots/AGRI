const { col } = require('../../config/db');
const Setting = require('../../models/settingModel');
const Pickup = require('../../models/pickupModel');
const Customer = require('../../models/customerModel');
const { toMinor, text, EMAIL } = require('../../utils/helpers');
const shiprocket = require('../../services/shiprocketService');
const delhivery = require('../../services/delhiveryService');
const partners = require('../../services/partnerService');
const shipping = require('../../services/shippingService');
const { isGstin, isFssai } = require('../../services/invoiceService');
const payments = require('../../services/paymentService');
const seo = require('../../seo');
const meta = require('../../services/metaService');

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

// The settings of the shop being managed (req.store): every setting is each shop's own. `search` is the home page's title and description
// in Google, with those made for it when the admin has written none (Settings › Google search).
// `payment` is how the shop's payment gateway is set up and `shipping` how its Shiprocket account
// is (each shop can have its own: `own`, and `login` the names of the two settings its login is in,
// `ownLogin` those a login of the shop's own goes in), shown beside the online orders switch and the
// test or live choices; `meta` how purchases are sent to Meta from the server (metaService.state); `partners` how its account with each delivery partner it can book directly
// is (partnerService: { delhivery, shadowfax }, with `tracking`: whether its tracking works too,
// `locations`: whether it has pickup locations to choose, and Delhivery's `modes`); `shiprocket` (from the settings) whether the shop uses Shiprocket at all; `test_customers` one email per line.
exports.show = async (req, res) => {
  const settings = await Setting.all(req.store);
  const payment = await payments.status(req.store);
  const ship = shiprocket.of(req.store);
  const shipping = { mode: settings.shipping_mode, login: ship.hasLogin(), own: ship.own, names: ship.login, ownLogin: shiprocket.loginNames(req.store) };
  const partnerState = {};
  for (const key of partners.KEYS) {
    const service = partners.of(key, req.store);
    partnerState[key] = { name: service.name, login: service.hasLogin(), locations: partners.hasLocations(key), tracking: service.canTrack(), own: service.own, names: Object.values(service.names), ownNames: Object.values(partners.PARTNERS[key].namesOf(req.store)), loginNames: service.login, ownLogin: partners.PARTNERS[key].loginNames(req.store) };
  }
  Object.assign(partnerState.delhivery, { modes: delhivery.MODES });
  const testCustomers = (await Setting.testCustomers(req.store)).join('\n');
  // `free_delivery_customers`: those given free delivery on their page ([{ id, name, email }])
  res.json({ ...settings, store: req.store, perStore: Setting.PER_STORE, search: await seo.home(req.store, settings), payment, shipping, partners: partnerState, meta: meta.state(req.store), test_customers: testCustomers,
    free_delivery_customers: await Customer.withFreeDelivery(req.store) });
};

// "Test connection" under Settings › Meta ads: whether the server can send the shop's pixel its purchases
exports.metaStatus = async (req, res) => res.json(await meta.check(req.store));

// Test or live, from the form: 'test', 'live', or undefined when not sent
const readMode = (value) => (value === undefined ? undefined : value === 'live' ? 'live' : 'test');

// The code from Google Search Console's "HTML tag" way of verifying a site: typed alone, or the
// whole tag it shows (<meta name="google-site-verification" content="…" />). Answers the code,
// '' for nothing, or null for something else.
function verificationCode(value) {
  const typed = String(value ?? '').trim();
  if (!typed) return '';
  if (/</.test(typed) && !/google-site-verification/i.test(typed)) return null;
  const code = (typed.match(/content\s*=\s*["']([^"']*)["']/i) || [null, typed])[1].trim();
  return /^[\w-]{20,100}$/.test(code) ? code : null;
}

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
    legal_name: text(body.legal_name, 120),
    store_address: text(body.store_address, 300),
    gstin: text(body.gstin, 20).toUpperCase().replace(/\s+/g, ''),
    fssai: String(body.fssai ?? '').replace(/\D/g, '').slice(0, 14),
    tax_enabled: body.tax_enabled === true || body.tax_enabled === '1' ? '1' : '0',
    tax_label: text(body.tax_label, 20) || 'GST',
    tax_inclusive: body.tax_inclusive === false || body.tax_inclusive === '0' ? '0' : '1',
    store_state: text(body.store_state, 80),
  };
  if (values.gstin && !isGstin(values.gstin)) errors.gstin = 'A GSTIN has 15 characters, like 33ABCDE1234F1Z5';
  if (values.fssai && !isFssai(values.fssai)) errors.fssai = 'An FSSAI licence number has 14 digits';
  // What the shop's invoice numbers start with, when the form sends it
  if (body.invoice_prefix !== undefined) {
    values.invoice_prefix = String(body.invoice_prefix ?? '').trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9-]{0,9}$/.test(values.invoice_prefix)) errors.invoice_prefix = 'Letters and digits, up to 10, e.g. INV or KRA';
  }
  // Left out of the request (an older form): the saved business name and FSSAI number stay
  if (body.legal_name === undefined) delete values.legal_name;
  if (body.fssai === undefined) delete values.fssai;
  // How delivery is charged (flat, Shiprocket's rates or a delivery partner's), when the form sends it
  if (body.delivery_mode !== undefined) {
    values.delivery_mode = body.delivery_mode === 'shiprocket' || partners.isMode(body.delivery_mode) ? body.delivery_mode : 'flat';
    const usingShiprocket = body.shiprocket !== undefined ? body.shiprocket === true || body.shiprocket === '1' : await Setting.shiprocketOn(req.store);
    if (values.delivery_mode === 'shiprocket' && !usingShiprocket) errors.delivery_mode = 'Shiprocket is turned off: choose another way to charge delivery';
    const weight = Number(String(body.default_weight ?? '').trim() || '500');
    if (!(weight >= 1 && weight <= 100000)) errors.default_weight = 'Enter a weight in grams';
    else values.default_weight = Math.round(weight);
    // Where parcels are picked up from is the shop's pickup points (pickupModel, their own form).
    // A single pickup address from an older form becomes the main point when the shop has none.
    const shop = Pickup.shopOf(req.store);
    if (body.pickup_pincode !== undefined && !(await Pickup.mainOf(shop))) {
      await Pickup.setMainFromFields(shop, { pickup_pincode: text(body.pickup_pincode, 10).replace(/\s+/g, ''), pickup_city: text(body.pickup_city, 80), pickup_state: text(body.pickup_state, 80), pickup_location: text(body.pickup_location, 60) });
    }
    if (values.delivery_mode !== 'flat' && !(await Pickup.mainOf(shop))) errors.pickup = 'Add a pickup point first: live courier rates are worked out from it';
  }
  // Whether the shop uses Shiprocket at all, when the form sends it
  if (body.shiprocket !== undefined) values.shiprocket = body.shiprocket === true || body.shiprocket === '1' ? '1' : '0';
  // Delhivery: by road or by air, and the name of the pickup location registered in its panel
  if (body.delhivery_mode !== undefined) {
    if (!delhivery.MODES.includes(body.delhivery_mode)) errors.delhivery_mode = 'Choose Surface or Express';
    else values.delhivery_mode = body.delhivery_mode;
  }
  if (body.delhivery_warehouse !== undefined) values.delhivery_warehouse = text(body.delhivery_warehouse, 60);
  // The pickup point each courier collects the shop's parcels from ({ <courier>: a pickup point's id,
  // or empty for each product's own point), when the form sends it
  if (body.courier_points !== undefined) {
    const sent = body.courier_points;
    if (!sent || typeof sent !== 'object' || Array.isArray(sent)) errors.courier_points = 'Choose a pickup point for each courier';
    else {
      const points = await Pickup.list(Pickup.shopOf(req.store));
      // One saved before whose pickup point has since been deleted is dropped (each product's own
      // again), so it never stops the other settings being saved
      const before = (await Setting.all(req.store)).courier_points || {};
      const chosen = {};
      for (const key of Setting.COURIER_KEYS) {
        const value = sent[key];
        if (value === undefined || value === null || value === '') continue;
        const point = points.find((p) => p.id === Number(value));
        if (!point && Number(value) === before[key]) continue;
        if (!point) errors.courier_points = 'Choose one of the shop\'s pickup points';
        else if (!/^\d{6}$/.test(point.pincode || '')) errors.courier_points = `The pickup point ${point.name} has no PIN code`;
        else chosen[key] = point.id;
      }
      if (!errors.courier_points) values.courier_points = JSON.stringify(chosen);
    }
  }
  // The shop's Shiprocket couriers and how one is picked among them, when the form sends them
  if (body.couriers !== undefined) {
    if (!Array.isArray(body.couriers) || body.couriers.length > 60) errors.couriers = 'Choose from the list of couriers';
    else {
      const list = body.couriers.map((c) => ({ id: Number(c && c.id), name: text(c && c.name, 80) }));
      if (list.some((c) => !(Number.isInteger(c.id) && c.id > 0) || !c.name)) errors.couriers = 'Choose from the list of couriers';
      else values.couriers = JSON.stringify(Setting.readCouriers(JSON.stringify(list)));
    }
  }
  if (body.courier_rule !== undefined) {
    if (!Setting.COURIER_RULES.includes(body.courier_rule)) errors.courier_rule = 'Choose how the courier is picked';
    else values.courier_rule = body.courier_rule;
    const listed = values.couriers !== undefined ? JSON.parse(values.couriers) : (await Setting.all(req.store)).couriers;
    if (values.courier_rule === 'preferred' && !listed.length) errors.courier_rule = 'Tick your couriers first, in the order you prefer them';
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
  // The GST added on the commission, when the form sends it
  if (body.commission_gst_rate !== undefined) {
    values.commission_gst_rate = readRate(body.commission_gst_rate);
    if (values.commission_gst_rate === null) errors.commission_gst_rate = 'Enter a rate between 0 and 100';
  }
  // The sales email, when the form sends it
  if (body.sales_email !== undefined) {
    values.sales_email = text(body.sales_email, 160);
    if (values.sales_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.sales_email)) errors.sales_email = 'Enter a valid email address';
  }
  // Online orders on or off (this shop), when the form sends it
  if (body.orders_open !== undefined) values.orders_open = body.orders_open === true || body.orders_open === '1' ? '1' : '0';
  // Test or live payments (this shop). Live needs the live keys the shop uses on the server.
  const paymentMode = readMode(body.payment_mode);
  if (paymentMode) {
    values.payment_mode = paymentMode;
    if (paymentMode === 'live' && payments.PROVIDER === 'mock') errors.payment_mode = 'Payments on this server are only pretend (PAYMENT_PROVIDER=mock), so they cannot be live';
    else if (paymentMode === 'live') {
      const missing = await payments.configError(req.store, 'live');
      if (missing) errors.payment_mode = `Live payments need the live keys: ${missing}`;
    }
  }
  // Test or live delivery (this shop). Live needs the login of the delivery partner the shop
  // charges by on the server: Delhivery's when it charges by Delhivery (Shadowfax's by Shadowfax),
  // at least one of theirs by the cheaper of them, else Shiprocket's (while the shop uses Shiprocket)
  const shippingMode = readMode(body.shipping_mode);
  if (shippingMode) {
    values.shipping_mode = shippingMode;
    const chargedBy = values.delivery_mode ?? (await Setting.get('delivery_mode', req.store));
    if (shippingMode === 'live' && chargedBy === partners.CHEAPEST) {
      const services = partners.KEYS.map((key) => partners.of(key, req.store));
      if (!services.some((service) => service.hasLogin())) errors.shipping_mode = `Live delivery with the cheaper of ${partners.allNames()} needs the API login of at least one of them: ${services.map((service) => service.login.join(' and ')).join(' or ')}`;
    } else if (shippingMode === 'live' && partners.isPartner(chargedBy)) {
      const direct = partners.of(chargedBy, req.store);
      if (!direct.hasLogin()) errors.shipping_mode = `Live delivery with ${direct.name} needs the ${direct.name} API login: ${direct.login.join(' and ')}`;
    } else if (shippingMode === 'live' && (values.shiprocket !== undefined ? values.shiprocket === '1' : await Setting.shiprocketOn(req.store))) {
      const ship = shiprocket.of(req.store);
      if (!ship.hasLogin()) errors.shipping_mode = `Live delivery needs the Shiprocket API login: ${ship.login.join(' and ')}`;
    }
  }
  // Free delivery on every order (Settings › Shipping)
  if (body.free_delivery_all !== undefined) values.free_delivery_all = body.free_delivery_all === true || body.free_delivery_all === '1' ? '1' : '0';
  // The shop's test customers' emails, kept one per line
  if (body.test_customers !== undefined) {
    const emails = Setting.emailsIn(body.test_customers);
    const wrong = emails.filter((email) => !EMAIL.test(email) || email.length > 160);
    if (wrong.length) errors.test_customers = `Not an email address: ${wrong.slice(0, 3).join(', ')}`;
    else if (emails.length > 20) errors.test_customers = 'At most 20 test customers';
    else values.test_customers = emails.join('\n');
  }
  // Google search, when the form sends it: empty title and description are made automatically (seo.js)
  if (body.seo_title !== undefined) values.seo_title = text(body.seo_title, 120).replace(/\s+/g, ' ');
  if (body.seo_description !== undefined) values.seo_description = text(body.seo_description, 320).replace(/\s+/g, ' ');
  if (body.google_verification !== undefined) {
    values.google_verification = verificationCode(body.google_verification);
    if (values.google_verification === null) errors.google_verification = 'Paste the tag from Google Search Console\'s "HTML tag" option, or the code inside it';
  }
  // The Meta Pixel ID, or Meta's base code with it
  if (body.meta_pixel_id !== undefined) {
    values.meta_pixel_id = meta.pixelId(body.meta_pixel_id);
    if (values.meta_pixel_id === null) errors.meta_pixel_id = 'Enter the Pixel ID: the number under the pixel’s name in Meta Events Manager (or paste its base code)';
  }
  // Contact details set in .env for this shop are not changed from here (they win anyway)
  for (const key of Setting.fromEnv(req.store)) {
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

// Is the shop's Shiprocket account set up, and does its API login work? For the "Test connection"
// button. In test mode the login in .env (if any) is still tried, so it is known to work before
// going live.
exports.shippingStatus = async (req, res) => {
  if (!(await Setting.shiprocketOn(req.store))) return res.json({ ok: true, off: true, message: `Shiprocket is turned off for this shop: parcels are booked with ${partners.allNames().replace(' and ', ' or ')}, or sent another way.` });
  const ship = shiprocket.of(req.store);
  const whose = ship.own ? 'This shop has its own Shiprocket account. ' : '';
  if (await ship.isTest()) {
    const intro = `${whose}Delivery is in test (Settings › Online orders): no courier is really booked, and tracking numbers start with TEST.`;
    if (!ship.hasLogin()) {
      return res.json({ ok: true, test: true, message: `${intro} No Shiprocket API login is set yet, so rates are made up too: add ${ship.login.join(' and ')} to the server's settings.` });
    }
    try {
      await ship.check();
      return res.json({ ok: true, test: true, message: `${intro} Your Shiprocket API login works, so rates and PIN code checks are the real ones. Switch delivery to live when you are ready to book couriers.` });
    } catch (err) {
      return res.json({ ok: false, test: true, message: `${intro} Your Shiprocket API login did not work: ${err.message}` });
    }
  }
  const missing = await ship.configError();
  if (missing) return res.json({ ok: false, message: missing });
  try {
    await ship.check();
    res.json({ ok: true, message: `${whose}Connected to Shiprocket. Delivery is live: booking a courier books it for real, and Shiprocket charges for it.` });
  } catch (err) {
    res.json({ ok: false, message: err.message });
  }
};

// GET /api/admin/shipping/partner/:partner/status: is the shop's account with a delivery partner
// (delhivery, shadowfax) set up, and does its login work? For the partner's "Test connection" button
exports.partnerStatus = async (req, res) => {
  const key = req.params.partner;
  if (!partners.isPartner(key)) return res.status(404).json({ error: 'No such delivery partner' });
  const direct = partners.of(key, req.store);
  const { name } = direct;
  const whose = direct.own ? `This shop has its own ${name} account. ` : '';
  const test = await direct.isTest();
  if (!direct.hasLogin()) {
    return res.json({ ok: test, test, message: test ? `Delivery is in test: booking ${name} only pretends, and tracking numbers start with TEST. No ${name} login is set yet: add ${direct.login.join(' and ')} (from ${name}) to the server's settings.` : `No ${name} login: add ${direct.login.join(' and ')} to the server's settings.` });
  }
  try {
    await direct.check();
    const more = Object.values(direct.names).filter((setting) => !direct.login.includes(setting));
    const tracking = direct.canTrack() || !more.length ? '' : ` To show ${name}'s tracking here, add ${more.join(' and ')} too; until then customers get ${name}'s tracking page.`;
    res.json({ ok: true, test, message: `${whose}Connected to ${name}. ${test ? `Delivery is in test (Settings › Online orders): booking ${name} only pretends.` : `Delivery is live: booking ${name} books it for real, on your ${name} account.`}${tracking}` });
  } catch (err) {
    res.json({ ok: false, test, message: `${whose}${err.message}` });
  }
};

// GET /api/admin/shipping/partner/:partner/locations: the pickup locations of the shop's account with
// a delivery partner (delhiveryService.locations), to choose one when booking from an order's page
exports.partnerLocations = async (req, res) => {
  if (!partners.isPartner(req.params.partner)) return res.status(404).json({ error: 'No such delivery partner' });
  const service = partners.of(req.params.partner, req.store);
  res.json({ ...(await service.locations()), login: service.hasLogin() });
};

// The pickup addresses saved in the shop's Shiprocket account, so the admin can pick the shop's one
// instead of typing its name (which must match Shiprocket's exactly)
exports.pickupLocations = async (req, res) => {
  if (!(await Setting.shiprocketOn(req.store))) return res.status(422).json({ error: 'Shiprocket is turned off for this shop (Settings › Shipping)' });
  const ship = shiprocket.of(req.store);
  const missing = await ship.configError();
  if (missing) return res.status(422).json({ error: missing });
  try {
    res.json(await ship.pickupLocations());
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};

// GET /api/admin/shipping/rate?from=643001&to=600001&weight=500: what the courier the shop charges
// by would charge for one parcel, for trying routes from Settings › Shipping
exports.rate = async (req, res) => {
  const from = text(req.query.from, 10).replace(/\s+/g, '');
  const to = text(req.query.to, 10).replace(/\s+/g, '');
  const weight = Math.round(Number(req.query.weight) || 0);
  const errors = {};
  if (!/^\d{6}$/.test(from)) errors.from = 'Enter a 6-digit PIN code';
  if (!/^\d{6}$/.test(to)) errors.to = 'Enter a 6-digit PIN code';
  if (!(weight >= 1 && weight <= 100000)) errors.weight = 'Enter a weight in grams';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the route', errors });
  // With the delivery partner the shop charges by (Delhivery, Shadowfax, or the cheaper of them:
  // `compared` then says what each asked), else Shiprocket while the shop uses it, else Delhivery
  const settings = await Setting.all(req.store);
  const partner = partners.isMode(settings.delivery_mode) ? settings.delivery_mode : settings.shiprocket ? 'shiprocket' : partners.KEYS[0];
  const ship = partner === 'shiprocket' ? shiprocket.of(req.store) : partner === partners.CHEAPEST ? partners.cheapest(req.store) : partners.of(partner, req.store);
  const missing = await ship.configError();
  if (missing) return res.status(422).json({ error: missing });
  try {
    // By the cheaper of the partners: `chosen` the one that asks least, and `compared` what each asked
    const { partner: chosen, ...rate } = await shipping.carrierOf({ ...settings, delivery_mode: partner }).serviceability(from, to, weight);
    res.json({ from, to, weight, partner, ...rate, ...(chosen ? { chosen } : {}) });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};

// GET /api/admin/shipping/couriers: the couriers of the shop's Shiprocket account that collect from
// its main pickup point, for choosing the shop's couriers (Settings › Shipping › Couriers), with
// any already chosen that the list no longer has. { from, test, couriers: [{ id, name, mode }] }
exports.couriers = async (req, res) => {
  if (!(await Setting.shiprocketOn(req.store))) return res.status(422).json({ error: 'Shiprocket is turned off for this shop (Settings › Shipping)' });
  const ship = shiprocket.of(req.store);
  const missing = await ship.configError();
  if (missing) return res.status(422).json({ error: missing });
  const main = await Pickup.mainOf(Pickup.shopOf(req.store));
  if (!main || !/^\d{6}$/.test(main.pincode || '')) return res.status(422).json({ error: 'Add a pickup point first: the couriers are the ones that collect from it' });
  try {
    const list = await ship.courierList(main.pincode);
    for (const saved of (await Setting.all(req.store)).couriers) if (!list.some((c) => c.id === saved.id)) list.push({ id: saved.id, name: saved.name, mode: '', missing: true });
    res.json({ from: main.pincode, test: await ship.madeUp(), couriers: list });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};

// The town and state of a PIN code, from the places the store already knows: each shop's pickup
// address, the sellers' pickup addresses and the pickup addresses saved in the shop's Shiprocket account
async function knownPlaces(ship) {
  const places = new Map();
  const add = (pincode, city, state) => { if (/^\d{6}$/.test(pincode || '') && city && !places.has(pincode)) places.set(pincode, { city, state: state || '' }); };
  for (const store of ['hills', 'agro']) {
    const s = await Setting.all(store);
    add(s.pickup_pincode, s.pickup_city, s.pickup_state);
  }
  for (const seller of await col('sellers').find({}, { projection: { _id: 0, pickup_pincode: 1, pickup_city: 1, pickup_state: 1 } }).toArray()) {
    add(seller.pickup_pincode, seller.pickup_city, seller.pickup_state);
  }
  try {
    for (const p of await ship.pickupLocations()) add(p.pincode, p.city, p.state);
  } catch { /* Shiprocket not reachable: the places above are enough */ }
  return places;
}

const readCm = (value) => {
  const typed = String(value ?? '').trim();
  return typed === '' ? null : Number(typed);
};

// GET /api/admin/shipping/calculator?from&to&weight (kg)&length&breadth&height (cm, optional)&cod=1&value (₹):
// every courier Shiprocket offers for the parcel, as its own rate calculator shows them, with the
// chargeable weight worked out from the actual and the volumetric weight (Settings › Rate calculator)
exports.calculate = async (req, res) => {
  const q = req.query;
  const from = text(q.from, 10).replace(/\s+/g, '');
  const to = text(q.to, 10).replace(/\s+/g, '');
  const kg = Number(String(q.weight ?? '').trim());
  const sides = { length: readCm(q.length), breadth: readCm(q.breadth), height: readCm(q.height) };
  const cod = q.cod === '1' || q.cod === 'true';
  const value = String(q.value ?? '').trim() === '' ? 0 : toMinor(q.value);
  const errors = {};
  if (!/^\d{6}$/.test(from)) errors.from = 'Enter the 6-digit pickup PIN code';
  if (!/^\d{6}$/.test(to)) errors.to = 'Enter the 6-digit delivery PIN code';
  if (!(kg > 0 && kg <= 500)) errors.weight = 'Enter the weight in kg, e.g. 0.5';
  const given = Object.values(sides).filter((side) => side !== null);
  if (given.length && given.length < 3) errors.dimensions = 'Enter all three sides, or none';
  else if (given.some((side) => !(side >= 0.5 && side <= 500))) errors.dimensions = 'Each side is 0.5 to 500 cm';
  if (value === null || value < 0) errors.value = 'Enter the value in rupees';
  else if (cod && !value) errors.value = 'Cash on delivery needs the shipment value';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the details', errors });
  if (!(await Setting.shiprocketOn(req.store))) return res.status(422).json({ error: 'Shiprocket is turned off for this shop (Settings › Shipping)' });
  const ship = shiprocket.of(req.store);
  const missing = await ship.configError();
  if (missing) return res.status(422).json({ error: missing });
  try {
    const dims = given.length === 3 ? sides : null;
    const card = await ship.rateCard({ from, to, grams: Math.round(kg * 1000), dims, cod, value });
    const places = await knownPlaces(ship);
    const placeOf = (pincode, city, state) => (city ? { pincode, city, state } : { pincode, ...(places.get(pincode) || { city: '', state: '' }) });
    const { city, state, ...rest } = card;
    res.json({ test: await ship.madeUp(), from: placeOf(from), to: placeOf(to, city, state), dims, cod, value, ...rest });
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};
