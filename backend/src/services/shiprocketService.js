// Shiprocket: which pincodes can be delivered to, what it costs, and booking the shipment.
// Needs an API user from the Shiprocket panel (Settings → API → Configure) in .env:
//   SHIPROCKET_EMAIL=…   SHIPROCKET_PASSWORD=…
// SHIPROCKET_API_URL can point somewhere else for testing.
//
// Test or live delivery is the admin's choice (Settings › Online orders, shipping_mode):
//   live  everything goes to the Shiprocket account: booking a courier books it, and Shiprocket
//         charges for it
//   test  nothing is booked. Entering an order and booking a courier only pretend, with order
//         ids and tracking numbers that start with TEST (and made-up tracking for them). Rates,
//         PIN code checks and the pickup addresses still come from the Shiprocket account when
//         its login is set, so delivery charges are the real ones; without a login they are
//         made up too, so the whole flow can be tried without an account.
// Made-up rates: PIN codes starting with 99 count as "no courier delivers here", and prices follow
// the distance the way real ones do: the same district (first three digits of the PIN code) is
// cheapest and quickest, the same postal region (first digit) next, then the rest.
const Setting = require('../models/settingModel');

const BASE = (process.env.SHIPROCKET_API_URL || 'https://apiv2.shiprocket.in/v1/external').replace(/\/+$/, '');

const hasLogin = () => !!(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
const NO_LOGIN = 'SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are not set in backend/.env';
// Nothing is really booked while delivery is in test
const isTest = async () => (await Setting.shippingMode()) === 'test';
// Rates, PIN code checks and pickup addresses are made up: in test, with no Shiprocket login
const madeUp = async () => !hasLogin() && (await isTest());
const configError = async () => (hasLogin() || (await isTest()) ? null : NO_LOGIN);
// A tracking number from test mode
const isTestAwb = (awb) => String(awb || '').startsWith('TEST');

// ---- Test mode: made-up answers in the shapes the real calls give ----

const TEST_COURIER = 'Test Courier';
// The made-up couriers' names by id (testCouriers), for booking one of them
const TEST_COURIERS = { 1: 'Test Surface', 2: 'Test Air Express', 3: 'Test Economy Surface' };
// "Oct 14, 2026", four days from now
const testEtd = (days = 4) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
function testRate(pickup, delivery, weightGrams) {
  if (String(delivery).startsWith('99')) return { serviceable: false };
  const near = String(pickup).slice(0, 3) === String(delivery).slice(0, 3);
  const region = String(pickup)[0] === String(delivery)[0];
  const [base, perKg, days] = near ? [35, 15, 2] : region ? [45, 20, 4] : [60, 30, 6];
  // Couriers charge by the half kilogram, with half a kilogram the least
  const kg = Math.max(0.5, Math.ceil(Math.max(weightGrams, 50) / 500) / 2);
  return { serviceable: true, charge: Math.round((base + perKg * kg) * 100), courier: TEST_COURIER, etd: testEtd(days), days, options: 1, city: '', state: '' };
}
const testMode = {
  serviceability: testRate,
  pickupLocations: () => [{ name: 'Primary', pincode: '643001', city: 'Ooty', state: 'Tamil Nadu', address: 'Test pickup address (test mode)' }],
  createOrder: (order, parcel = {}) => ({ orderId: `TEST-O${order.id}${parcel.ref || ''}`, shipmentId: `TEST-S${order.id}${parcel.ref || ''}` }),
  // A courier chosen from real rates keeps its own name (the booking saves the one quoted)
  assignAwb: (shipmentId, courierId) => ({ awb: `TEST${String(shipmentId).replace(/\D/g, '').padStart(8, '0')}`, courier: TEST_COURIERS[courierId] || (courierId ? '' : TEST_COURIER) }),
  track: () => ({
    status: 'In Transit (test)', url: '',
    events: [
      { date: new Date().toISOString().slice(0, 16).replace('T', ' '), text: 'In transit to the destination hub (made-up test tracking)', place: 'Test hub' },
      { date: new Date(Date.now() - 6 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' '), text: 'Picked up from the seller', place: 'Pickup point' },
    ],
  }),
};

// The sign-in token lasts ten days; it is fetched again a day early, or when Shiprocket refuses it
let session = null; // { token, until }

async function signIn() {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: process.env.SHIPROCKET_EMAIL, password: process.env.SHIPROCKET_PASSWORD }),
    signal: AbortSignal.timeout(10000),
  });
  const body = await res.json().catch(() => ({}));
  if (!res.ok || !body.token) throw new Error(`Shiprocket did not accept the API login${body.message ? `: ${body.message}` : ''}`);
  session = { token: body.token, until: Date.now() + 9 * 24 * 60 * 60 * 1000 };
  return session.token;
}

// Calls Shiprocket and answers { status, body }. A refused token is renewed once.
async function api(path, { method = 'GET', body } = {}, retried = false) {
  if (!hasLogin()) throw new Error(NO_LOGIN);
  const token = session && session.until > Date.now() ? session.token : await signIn();
  const res = await fetch(BASE + path, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(12000),
  });
  if (res.status === 401 && !retried) {
    session = null;
    return api(path, { method, body }, true);
  }
  return { status: res.status, body: await res.json().catch(() => ({})) };
}

const failure = (answer, what) => new Error(`Shiprocket could not ${what}: ${answer.body.message || answer.body.error || `answer ${answer.status}`}`);

// Answers are kept for a while: the product page, the cart and checkout ask about the same route
// again and again, and Shiprocket's rates do not change from minute to minute
const RATE_CACHE_MS = 15 * 60 * 1000;
const rates = new Map(); // "from|to|grams" -> { at, answer }

// Can a parcel of `weightGrams` go from one pincode to the other, and what does it cost?
// Answers { serviceable: false } or { serviceable: true, charge (minor units), courier, etd, days,
// options (how many couriers serve the route), city, state (where it is delivered, when known) }.
// The cheapest courier that serves the route is the one quoted.
async function serviceability(pickupPincode, deliveryPincode, weightGrams) {
  const fake = await madeUp();
  const key = `${fake ? 'made-up' : 'real'}|${pickupPincode}|${deliveryPincode}|${Math.round(weightGrams)}`;
  const kept = rates.get(key);
  if (kept && Date.now() - kept.at < RATE_CACHE_MS) return kept.answer;
  const answer = fake ? testMode.serviceability(pickupPincode, deliveryPincode, weightGrams) : await liveRate(pickupPincode, deliveryPincode, weightGrams);
  if (rates.size > 2000) rates.clear();
  rates.set(key, { at: Date.now(), answer });
  return answer;
}

async function liveRate(pickupPincode, deliveryPincode, weightGrams) {
  const query = new URLSearchParams({
    pickup_postcode: pickupPincode, delivery_postcode: deliveryPincode, cod: '0',
    weight: (Math.max(weightGrams, 50) / 1000).toFixed(2),
  });
  const answer = await api(`/courier/serviceability/?${query}`);
  const couriers = (answer.body.data && answer.body.data.available_courier_companies) || [];
  // "No courier serves this route" comes back as an empty list, or as a 404 with a message
  if (!couriers.length) {
    if (answer.status >= 500 || answer.status === 401 || answer.status === 403) throw failure(answer, 'check the pincode');
    return { serviceable: false };
  }
  const best = couriers.reduce((a, b) => (Number(b.rate) < Number(a.rate) ? b : a));
  return {
    serviceable: true,
    charge: Math.round(Number(best.rate) * 100),
    courier: String(best.courier_name || ''),
    etd: String(best.etd || ''),
    days: Number(best.estimated_delivery_days) || null,
    options: couriers.length,
    city: typeof best.city === 'string' ? best.city : '',
    state: typeof best.state === 'string' ? best.state : '',
  };
}

// ---- The rate calculator (admin panel), as in Shiprocket's own "Shipping Rate Calculator" ----

// Couriers charge for the heavier of the parcel's actual weight and its volumetric weight
// (length × breadth × height in cm, divided by 5000: Shiprocket's figure for parcels within India),
// rounded up to the next half kilogram, with half a kilogram the least. All in grams.
const VOLUMETRIC_DIVISOR = 5000;
function chargeableWeight(grams, dims) {
  const volumetric = dims ? Math.round(((dims.length * dims.breadth * dims.height) / VOLUMETRIC_DIVISOR) * 1000) : 0;
  const applicable = Math.max(500, Math.ceil(Math.max(grams, volumetric) / 500) * 500);
  return { actual: grams, volumetric, applicable };
}

const minor = (rupees) => Math.round((Number(rupees) || 0) * 100);
// Air or surface. Shiprocket marks surface couriers with is_surface; older answers name the mode.
function modeOf(courier) {
  if (courier.is_surface !== undefined && courier.is_surface !== null) return courier.is_surface === true || Number(courier.is_surface) === 1 ? 'surface' : 'air';
  return /air|express/i.test(`${courier.mode || ''} ${courier.courier_name || ''}`) ? 'air' : 'surface';
}

// Made-up couriers (test mode without a Shiprocket login): a standard surface one priced like testRate, a quicker and dearer
// air one, and a slower, cheaper surface one. Cash on delivery adds 2% of the value, ₹35 at least.
function testCouriers({ from, to, weight, cod, value }) {
  const base = testRate(from, to, weight.applicable);
  if (!base.serviceable) return { serviceable: false, couriers: [] };
  const codCharges = cod ? Math.max(3500, Math.round(value * 0.02)) : 0;
  const make = (id, name, mode, factor, days, rating) => {
    const freight = Math.round((base.charge * factor) / 100) * 100;
    return { id, name, mode, freight, cod_charges: codCharges, charge: freight + codCharges, days, etd: testEtd(days), rating, chargeable: weight.applicable };
  };
  return {
    serviceable: true, city: '', state: '', recommended: 1,
    couriers: [
      make(1, TEST_COURIERS[1], 'surface', 1, base.days, 4.2),
      make(2, TEST_COURIERS[2], 'air', 1.8, Math.max(1, Math.ceil(base.days / 2)), 4.5),
      make(3, TEST_COURIERS[3], 'surface', 0.85, base.days + 2, 3.8),
    ],
  };
}

async function liveCouriers({ from, to, weight, dims, cod, value }) {
  const query = new URLSearchParams({
    pickup_postcode: from, delivery_postcode: to, cod: cod ? '1' : '0',
    weight: (weight.applicable / 1000).toFixed(2), declared_value: String(Math.round(value / 100)),
  });
  if (dims) for (const side of ['length', 'breadth', 'height']) query.set(side, String(dims[side]));
  const answer = await api(`/courier/serviceability/?${query}`);
  const data = answer.body.data || {};
  const list = data.available_courier_companies || [];
  if (!list.length) {
    if (answer.status >= 500 || answer.status === 401 || answer.status === 403) throw failure(answer, 'check the route');
    return { serviceable: false, couriers: [], message: String(answer.body.message || '') };
  }
  const first = list.find((c) => typeof c.city === 'string' && c.city) || {};
  return {
    serviceable: true,
    city: first.city || '', state: typeof first.state === 'string' ? first.state : '',
    recommended: Number(data.shiprocket_recommended_courier_id || data.recommended_courier_company_id) || null,
    couriers: list.map((c) => ({
      id: Number(c.courier_company_id) || null,
      name: String(c.courier_name || ''),
      mode: modeOf(c),
      charge: minor(c.rate),
      freight: minor(c.freight_charge ?? c.rate),
      cod_charges: minor(c.cod_charges),
      etd: String(c.etd || ''),
      days: Number(c.estimated_delivery_days) || null,
      rating: Number(c.rating) || null,
      chargeable: c.charge_weight ? Math.round(Number(c.charge_weight) * 1000) : weight.applicable,
    })),
  };
}

// Every courier that serves the route for this parcel. `grams` is its actual weight; `dims`
// { length, breadth, height } in cm, or null; `cod` true for cash on delivery; `value` what is in
// it, in minor units. Answers { weight: { actual, volumetric, applicable }, serviceable, couriers:
// [{ id, name, mode: air|surface, charge, freight, cod_charges, etd, days, rating, chargeable }]
// cheapest first, cheapest, fastest and recommended (courier ids), city and state delivered to }.
async function rateCard({ from, to, grams, dims = null, cod = false, value = 0 }) {
  const weight = chargeableWeight(grams, dims);
  const found = (await madeUp()) ? testCouriers({ from, to, weight, cod, value }) : await liveCouriers({ from, to, weight, dims, cod, value });
  const couriers = [...found.couriers].sort((a, b) => a.charge - b.charge || (a.days || 99) - (b.days || 99));
  const quickest = couriers.reduce((best, c) => (c.days && (!best || c.days < best.days || (c.days === best.days && c.charge < best.charge)) ? c : best), null);
  return {
    weight, ...found, couriers,
    cheapest: couriers[0] ? couriers[0].id : null,
    fastest: quickest ? quickest.id : null,
  };
}

// The pickup addresses saved in the Shiprocket account (Settings › Pickup Addresses there):
// [{ name, pincode, city, state, address }]. `name` is what an order's pickup_location
// must say, exactly.
async function pickupLocations() {
  if (await madeUp()) return testMode.pickupLocations();
  const answer = await api('/settings/company/pickup');
  const list = (answer.body.data && answer.body.data.shipping_address) || [];
  if (answer.status >= 400) throw failure(answer, 'list the pickup addresses');
  return list.map((p) => ({
    name: String(p.pickup_location || ''), pincode: String(p.pin_code || ''), city: String(p.city || ''), state: String(p.state || ''),
    address: [p.address, p.address_2].filter(Boolean).join(', '),
  }));
}

// Confirms the API login works; used by the admin's "Test connection". In test mode too, so the
// login can be tried before delivery goes live.
const check = async () => {
  if (!hasLogin()) throw new Error(NO_LOGIN);
  session = null;
  await signIn();
};

// "2026-10-09 14:05" from the server's UTC "YYYY-MM-DD HH:MM:SS", in Indian time as Shiprocket expects
function orderDate(utc) {
  const date = new Date(`${utc.replace(' ', 'T')}Z`);
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

// Enters the order's `items` in Shiprocket as one shipment (nothing is charged yet). Answers
// { orderId, shipmentId }. `parcel` is { weightGrams, pickupLocation, ref }: `ref` follows the
// order number when an order is sent as several shipments (one per pickup point), e.g. "-2".
async function createOrder(order, items, parcel) {
  if (await isTest()) return testMode.createOrder(order, parcel);
  // What these items cost after their share of any discount code
  const discount = items.reduce((sum, item) => sum + (item.discount || 0), 0);
  const goods = items.reduce((sum, item) => sum + item.price * item.quantity, 0) - discount;
  const answer = await api('/orders/create/adhoc', {
    method: 'POST',
    body: {
      order_id: `${order.order_no}${parcel.ref || ''}`,
      order_date: orderDate(order.created_at),
      pickup_location: parcel.pickupLocation,
      billing_customer_name: order.customer_name,
      billing_last_name: '',
      billing_address: order.address.replace(/\n/g, ', '),
      billing_city: order.city,
      billing_pincode: order.pincode,
      billing_state: order.state,
      billing_country: 'India',
      billing_email: order.email,
      billing_phone: order.phone.replace(/\D/g, '').slice(-10),
      shipping_is_billing: true,
      order_items: items.map((item) => ({
        name: item.name, sku: item.sku || `P${item.product_id || item.id}${item.variant_id ? `-${item.variant_id}` : ''}`, units: item.quantity, selling_price: (item.price / 100).toFixed(2), hsn: item.hsn || '',
      })),
      payment_method: 'Prepaid',
      sub_total: (goods / 100).toFixed(2),
      total_discount: (discount / 100).toFixed(2),
      // Shiprocket wants a box size; a small carton stands in until real sizes are kept per product
      length: 20, breadth: 15, height: 10,
      weight: (Math.max(parcel.weightGrams, 50) / 1000).toFixed(2),
    },
  });
  if (answer.status >= 400 || !answer.body.shipment_id) throw failure(answer, 'create the order');
  return { orderId: String(answer.body.order_id), shipmentId: String(answer.body.shipment_id) };
}

// Books a courier for the shipment and asks for the pickup. This is the step Shiprocket charges for.
// `courierId` (a courier_company_id from rateCard) books that courier; without it Shiprocket chooses
// by the account's courier priority. Answers { awb, courier }.
async function assignAwb(shipmentId, courierId = null) {
  if (await isTest()) return testMode.assignAwb(shipmentId, courierId);
  const body = { shipment_id: shipmentId, ...(courierId ? { courier_id: Number(courierId) } : {}) };
  const answer = await api('/courier/assign/awb', { method: 'POST', body });
  const data = (answer.body.response && answer.body.response.data) || {};
  if (answer.status >= 400 || !data.awb_code) throw failure({ status: answer.status, body: { message: data.awb_assign_error || answer.body.message } }, 'book a courier');
  // The pickup request can fail on its own (for example outside pickup hours); the AWB still stands
  await api('/courier/generate/pickup', { method: 'POST', body: { shipment_id: [shipmentId] } }).catch(() => {});
  return { awb: String(data.awb_code), courier: String(data.courier_name || '') };
}

// Where the parcel is now. Answers { status, url, events: [{ date, text, place }] }. A parcel booked
// in test mode has made-up tracking, and a real one is tracked for real, whatever the mode is now.
async function track(awb) {
  if (isTestAwb(awb)) return testMode.track(awb);
  const answer = await api(`/courier/track/awb/${encodeURIComponent(awb)}`);
  const data = answer.body.tracking_data;
  if (answer.status >= 400 || !data) throw failure(answer, 'track the parcel');
  const latest = (data.shipment_track && data.shipment_track[0]) || {};
  return {
    status: String(latest.current_status || 'Booked'),
    url: String(data.track_url || ''),
    events: (data.shipment_track_activities || []).slice(0, 20).map((event) => ({ date: String(event.date || ''), text: String(event.activity || ''), place: String(event.location || '') })),
  };
}

module.exports = { isTest, madeUp, isTestAwb, hasLogin, configError, serviceability, rateCard, chargeableWeight, pickupLocations, check, createOrder, assignAwb, track };
