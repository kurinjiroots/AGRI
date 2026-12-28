// Shadowfax, booked directly with the shop's own Shadowfax account (asked for on 23 Dec 2026:
// "shadowfax360"), next to Delhivery (partnerService). Shadowfax gives its API token in the
// Shadowfax 360 portal (shadowfax360.in › Resources: a production token and a staging one). In
// backend/.env:
//   SHADOWFAX_TOKEN=…
// A shop's own account: the same name with the shop in front (AGRO_SHADOWFAX_TOKEN), as with
// Delhivery; a shop without one uses the name above. SHADOWFAX_API_URL can point somewhere else
// (Shadowfax's test server is https://dale.staging.shadowfax.in/api, with the staging token).
//
// Shadowfax prices a parcel itself, by the shop's own account: its rate calculator is asked for each
// route and weight (only a prepaid account, paid from its Shadowfax wallet, has one). It answers the
// rate before GST and the GST, which together are the charge. A parcel is collected from the pickup
// point's own address, given with each booking (Shadowfax has no pickup locations to register, and
// collects every parcel booked without being asked).
//
// Shadowfax's API, as its developer platform (developer.shadowfax.in) gives it: PIN codes
// /v1/clients/serviceability/, rates /v1/clients/rate_calculator/ (weights in kg), booking
// /v3/clients/orders/, labels /client/generate_label/, tracking /v4/clients/orders/<awb>/track/.
// Its answers say whether they worked in `message` ("Success" or "Failure"), whatever the HTTP
// status; a wrong token answers 401, too many asks 429.
//
// Test or live delivery is the shop's own choice (Settings › Online orders, shipping_mode), as for
// Delhivery. In test nothing is booked: booking only pretends, with tracking numbers that start
// with TEST, and without a token the PIN code checks and charges are made up too (priced unlike
// Delhivery's made-up ones, so the cheaper of the two can be tried: PIN codes starting with 98 or 99
// are not delivered to, and nothing is collected from PIN codes starting with 68).
//
// Shadowfax collects only from the PIN codes it lists for picking up from sellers (its serviceability
// for seller_pickup), whatever its rate calculator prices (asked for on 23 Dec 2026, after Shadowfax
// refused to collect from Kodaikanal: "Invalid Pickup Pincode"). A PIN code it refuses a booking
// from is not offered again for 6 hours either.
const Setting = require('../models/settingModel');
const { isStore } = require('../config/sites');
const { zoneOf } = require('./delhiveryService');

const KEY = 'shadowfax';
const NAME = 'Shadowfax';
// A parcel is collected from the pickup point's address: there are no pickup locations to choose
const LOCATIONS = false;

const env = (name) => String(process.env[name] || '').trim();
const API = () => (env('SHADOWFAX_API_URL') || 'https://dale.shadowfax.in/api').replace(/\/+$/, '');
// Shadowfax gives no page to follow one parcel on: customers follow it on their order's page
const trackingPage = () => '';

// ---- The account ----

const SHARED = 'shared';
const namesOf = (account = SHARED) => ({ TOKEN: account === SHARED ? 'SHADOWFAX_TOKEN' : `${account.toUpperCase()}_SHADOWFAX_TOKEN` });
const accountOf = (store) => (isStore(store) && env(namesOf(store).TOKEN) ? store : SHARED);
const tokenOf = (account) => env(namesOf(account).TOKEN);
const loginNames = (account) => [namesOf(account).TOKEN];

const hasLogin = (ctx) => !!tokenOf(ctx.account);
const noLogin = (ctx) => `${namesOf(ctx.account).TOKEN} is not set in backend/.env`;
const isTest = async (ctx) => (await Setting.shippingMode(ctx.store)) === 'test';
const madeUp = async (ctx) => !hasLogin(ctx) && (await isTest(ctx));
const configError = async (ctx) => (hasLogin(ctx) || (await isTest(ctx)) ? null : noLogin(ctx));
const isTestAwb = (awb) => String(awb || '').startsWith('TEST');

const failure = (what, detail) => new Error(`Shadowfax could not ${what}${detail ? `: ${detail}` : ''}`);

async function call(ctx, path, { method = 'GET', json, wait = 15000 } = {}) {
  const headers = { Authorization: `Token ${tokenOf(ctx.account)}`, Accept: 'application/json' };
  let body;
  if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }
  const res = await fetch(`${API()}${path}`, { method, headers, body, signal: AbortSignal.timeout(wait) });
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  return { status: res.status, body: parsed, text };
}

// A wrong or missing token answers 401; too many asks 429
function mustBeLetIn(ctx, answer, what) {
  if (answer.status === 401) throw new Error(`Shadowfax did not accept the API token (answer 401): check ${namesOf(ctx.account).TOKEN}, the production token from Shadowfax 360 › Resources`);
  if (answer.status === 429) throw failure(what, 'too many requests just now: try again in a minute');
}

const worked = (answer) => !!answer.body && /^success$/i.test(String(answer.body.message || ''));

// Why Shadowfax said no, in its own words: `errors` (a sentence, a list, or the fields' errors),
// else its message, else its plain answer
function reasonOf(answer) {
  const body = answer.body;
  if (typeof body === 'string' && body.trim()) return body.trim().slice(0, 300);
  if (!body || typeof body !== 'object') return answer.text ? answer.text.replace(/\s+/g, ' ').trim().slice(0, 200) : `answer ${answer.status}`;
  const flat = (value) => (typeof value === 'string' ? [value] : Array.isArray(value) ? value.flatMap(flat)
    : value && typeof value === 'object' ? Object.entries(value).flatMap(([field, inner]) => flat(inner).map((text) => (/^\d+$/.test(field) ? text : `${field}: ${text}`))) : []);
  const text = flat(body.errors ?? body.error ?? body.detail ?? body.responseMsg).join('; ');
  if (text) return text.slice(0, 300);
  return body.message && !/^(success|failure)$/i.test(String(body.message)) ? String(body.message) : `answer ${answer.status}`;
}

// ---- Made-up answers (test mode without a token), priced like a contract's zones ----

// [first 500 g, each 500 g more, days]: cheaper than Delhivery's made-up prices near by, dearer far away
const MADE_UP = { local: [3000, 2500, 2], state: [4000, 3500, 3], zone: [6000, 5000, 4], metro: [5500, 4500, 3], national: [8000, 7000, 5], special: [12000, 10000, 7] };
function madeUpRate(from, to, grams) {
  if (/^68/.test(String(from))) return { serviceable: false, why: `Shadowfax does not collect from ${from}` };
  if (/^9[89]/.test(String(to))) return { serviceable: false, why: `Shadowfax does not deliver to ${to}` };
  const zone = zoneOf(String(from), String(to));
  const [first, extra, days] = MADE_UP[zone];
  const slabs = Math.max(1, Math.ceil(Math.max(grams, 1) / 500));
  return { serviceable: true, charge: first + (slabs - 1) * extra, days, zone, city: '', state: '' };
}

// ---- Which PIN codes Shadowfax serves, and what it charges ----

// PIN codes and rates are kept for 6 hours, so checkout does not ask again for every cart
const CACHE_MS = 6 * 60 * 60 * 1000;
const kept = new Map(); // "account|what|…" -> { at, answer }
async function cached(key, work) {
  const hit = kept.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.answer;
  const answer = await work();
  if (kept.size > 2000) kept.clear();
  kept.set(key, { at: Date.now(), answer });
  return answer;
}

// Does Shadowfax give `service` at this PIN code? It lists the PIN code with what it gives there
// (Regular, Surface, Marketplace…), or not at all. `service`: customer_delivery (delivering to
// customers) or seller_pickup (collecting from sellers).
async function listed(ctx, service, pin) {
  return cached(`${ctx.account}|${service}|${pin}`, async () => {
    const answer = await call(ctx, `/v1/clients/serviceability/?${new URLSearchParams({ service, pincodes: pin })}`);
    mustBeLetIn(ctx, answer, 'check the PIN code');
    const body = answer.body;
    const list = Array.isArray(body) ? body : body && typeof body === 'object' ? [body.data, body.results].find(Array.isArray) : null;
    if (answer.status >= 400 || !list) throw failure('check the PIN code', reasonOf(answer));
    const found = list.find((entry) => entry && String(entry.code) === String(pin));
    return !!(found && Array.isArray(found.services) && found.services.length);
  });
}
const delivers = (ctx, pin) => listed(ctx, 'customer_delivery', pin);
const collects = (ctx, pin) => listed(ctx, 'seller_pickup', pin);
// Shadowfax refused a booking from this pickup PIN code: not offered from it again for a while
const refusedFrom = (ctx, pin) => kept.set(`${ctx.account}|seller_pickup|${pin}`, { at: Date.now(), answer: false });

// The weight a parcel is priced at: each started 500 g, as couriers charge
const slabGrams = (grams) => Math.max(1, Math.ceil(Math.max(grams, 1) / 500)) * 500;

// What Shadowfax charges for a prepaid parcel of `grams` from one PIN code to another, with GST:
// { charge (minor units), zone }, or { charge: null } when it has no rate for the route
async function charges(ctx, from, to, grams) {
  const kg = slabGrams(grams) / 1000;
  return cached(`${ctx.account}|rate|${from}|${to}|${kg}`, async () => {
    const answer = await call(ctx, '/v1/clients/rate_calculator/', { method: 'POST', json: { origin_pincode: Number(from), destination_pincode: Number(to), service: 'forward', weight: kg }, wait: 20000 });
    mustBeLetIn(ctx, answer, 'work out the charge');
    if (answer.status === 503) throw failure('work out the charge', 'it could not give rates just now: try again');
    if (answer.status >= 400) throw failure('work out the charge', reasonOf(answer));
    const body = answer.body && typeof answer.body === 'object' ? answer.body : {};
    // No rate for the route: "Rate not available…", with no price
    if (body.shipping_rate === null || body.shipping_rate === undefined || body.shipping_rate === '') return { charge: null, zone: '' };
    const charge = Math.round((Number(body.shipping_rate) + Number(body.gst || 0)) * 100);
    if (!(charge > 0)) throw failure('work out the charge', 'it gave no price for this route');
    return { charge, zone: String(body.zone || '') };
  });
}

// Days to deliver by Shadowfax's zones (A nearest, E farthest): it gives no date of its own
const ZONE_DAYS = { A: 2, B: 3, C: 4, D: 5, E: 6 };
const etdIn = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

// Can a parcel go, and what does it cost? { serviceable, charge, days, zone, city, state }
async function rate(ctx, from, to, grams) {
  if (await madeUp(ctx)) return madeUpRate(from, to, grams);
  if (!(await collects(ctx, from))) return { serviceable: false, why: `Shadowfax does not collect from ${from}` };
  if (!(await delivers(ctx, to))) return { serviceable: false, why: `Shadowfax does not deliver to ${to}` };
  const price = await charges(ctx, from, to, grams);
  if (price.charge === null) return { serviceable: false, why: `Shadowfax has no rate from ${from} to ${to}` };
  return { serviceable: true, charge: price.charge, days: ZONE_DAYS[price.zone.toUpperCase()] || 5, zone: price.zone, city: '', state: '' };
}

// The delivery charge, as Shiprocket's serviceability answers
async function serviceability(ctx, from, to, grams) {
  const found = await rate(ctx, String(from), String(to), grams);
  if (!found.serviceable) return { serviceable: false };
  return { serviceable: true, charge: found.charge, courier: NAME, courier_id: null, etd: etdIn(found.days), days: found.days, options: 1, city: found.city, state: found.state };
}

// The same for a parcel on an order's page: { serviceable, charge, days, etd, zone_name, chargeable }
async function quote(ctx, { from, to, grams }) {
  const found = await rate(ctx, String(from), String(to), grams);
  if (!found.serviceable) return { serviceable: false, message: found.why || '' };
  return {
    serviceable: true, charge: found.charge, days: found.days, etd: etdIn(found.days), service: '',
    zone_name: found.zone ? `Zone ${String(found.zone).toUpperCase()}` : '', chargeable: slabGrams(grams),
  };
}

// ---- Booking ----

const digits = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const line = (value, max = 250) => String(value || '').replace(/\n/g, ', ').replace(/\s+/g, ' ').trim().slice(0, max);
const rupees = (minor) => Number((minor / 100).toFixed(2));

// Books one parcel with Shadowfax (paid from the shop's Shadowfax wallet), to be collected from the
// pickup point, and answers { awb, courier, pickup_note, location }. `parcel` is { ref (after the
// order number), weightGrams (as packed; its box is not sent, as the fields Shadowfax's API has for one
// could not be confirmed: Shadowfax weighs and measures it when it collects it), from: the pickup point { name, address, pincode, city, state, phone,
// contact } }. Shadowfax collects it without being asked, and sends it back there if it cannot be delivered.
async function book(ctx, order, items, parcel) {
  if (await isTest(ctx)) return { awb: `TEST${String(order.id).padStart(5, '0')}${String(parcel.ref || '').replace(/\D/g, '').padStart(3, '0')}`, courier: NAME };
  const value = items.reduce((sum, item) => sum + item.price * item.quantity - (item.discount || 0), 0);
  // Goods worth ₹50,000 or more travel with an e-way bill, which this does not make
  if (value >= 5000000) throw failure('book the parcel', 'goods worth ₹50,000 or more need an e-way bill: book this one in Shadowfax 360');
  const from = parcel.from;
  const pickupPhone = digits(from.phone);
  if (pickupPhone.length !== 10) throw failure('book the parcel', 'the shop has no 10-digit contact phone (Settings › Store): Shadowfax calls it to collect the parcel');
  const customerPhone = digits(order.phone);
  if (customerPhone.length !== 10) throw failure('book the parcel', 'the order\'s phone number is not a 10-digit mobile number');
  const place = { name: line(from.contact || from.name, 100), contact: pickupPhone, address_line_1: line(from.address), city: line(from.city, 50), pincode: Number(from.pincode) };
  const body = {
    order_details: {
      client_order_id: `${order.order_no}${parcel.ref || ''}`.slice(0, 100), product_value: rupees(value), total_amount: rupees(value),
      payment_mode: 'prepaid', cod_amount: 0, actual_weight: Number((Math.max(parcel.weightGrams, 50) / 1000).toFixed(3)),
    },
    customer_details: { name: line(order.customer_name, 100), contact: customerPhone, address_line_1: line(order.address), city: line(order.city, 50), state: line(order.state, 40), pincode: Number(order.pincode) },
    pickup_details: { pickup_type: 'seller', ...place },
    return_details: { return_type: 'seller', ...place },
    product_details: items.map((item) => ({
      sku_name: line(item.name, 200), sku_id: String(item.product_id || item.id || item.name).slice(0, 100), price: rupees(item.price),
      ...(item.hsn ? { hsn_code: String(item.hsn).slice(0, 100) } : {}), additional_details: { quantity: item.quantity },
    })),
  };
  const answer = await call(ctx, '/v3/clients/orders/', { method: 'POST', json: body, wait: 30000 });
  mustBeLetIn(ctx, answer, 'book the parcel');
  const data = answer.body && answer.body.data;
  if (worked(answer) && data && data.awb_number) return { awb: String(data.awb_number), courier: NAME, pickup_note: '', location: '' };
  const why = reasonOf(answer);
  if (/pickup pin ?code|return pin ?code/i.test(why)) refusedFrom(ctx, String(from.pincode));
  throw failure('book the parcel', why);
}

// The parcel's shipping label: { type, data (a PDF) }. Shadowfax answers with a link to the PDF,
// and gives one only until the parcel is collected.
async function label(ctx, awb) {
  const answer = await call(ctx, '/client/generate_label/', { method: 'POST', json: { awb_number: awb, file_type: 'pdf' } });
  mustBeLetIn(ctx, answer, 'give the label');
  const link = answer.status < 400 && answer.body && answer.body.data && answer.body.data.label_url;
  if (!link) throw failure('give the label', answer.status === 400 ? `${reasonOf(answer)} (a label is given only until the parcel is collected)` : reasonOf(answer));
  let res = await fetch(link, { signal: AbortSignal.timeout(15000) });
  if (res.status === 401 || res.status === 403) res = await fetch(link, { headers: { Authorization: `Token ${tokenOf(ctx.account)}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw failure('give the label', `answer ${res.status}`);
  return { type: 'application/pdf', data: Buffer.from(await res.arrayBuffer()) };
}

// "2026-12-23T10:30:00Z" as Shadowfax gives it (UTC): India's time, "2026-12-23 16:00"
function indiaTime(value) {
  const at = Date.parse(value);
  if (Number.isNaN(at)) return String(value || '').replace('T', ' ').slice(0, 16);
  return new Date(at + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

// Where the parcel is now: { status, url, events: [{ date, text, place }] (the latest first),
// delivered, delivered_at }. `delivered`: Shadowfax delivered it to the customer (its status
// "delivered"; one returned to the shop is "rts_d"), `delivered_at` when, in India's time.
async function track(ctx, awb) {
  if (isTestAwb(awb)) {
    return { status: 'Booked (test)', url: '', events: [{ date: new Date().toISOString().slice(0, 16).replace('T', ' '), text: 'Booked with Shadowfax (made-up test tracking)', place: 'Pickup point' }] };
  }
  const answer = await call(ctx, `/v4/clients/orders/${encodeURIComponent(awb)}/track/`);
  mustBeLetIn(ctx, answer, 'track the parcel');
  const body = answer.body && typeof answer.body === 'object' ? answer.body : null;
  if (answer.status >= 400 || !body || !(body.order_details || body.tracking_details)) throw failure('track the parcel', reasonOf(answer));
  const details = body.order_details || {};
  const events = [].concat(body.tracking_details || []).filter((event) => event && typeof event === 'object').reverse().slice(0, 20);
  const code = String(details.status || '').trim().toLowerCase();
  const delivered = code ? code === 'delivered' : /^delivered$/i.test(String(details.status_display || '').trim());
  const when = events.find((event) => /^delivered$/i.test(String(event.status || '').trim())) || events[0];
  return {
    status: String(details.status_display || details.status || (events[0] && events[0].status) || 'Booked'), url: '',
    events: events.map((event) => ({ date: indiaTime(event.created), text: [event.status, event.remarks].filter(Boolean).join(': '), place: String(event.location || '') })),
    delivered, ...(delivered ? { delivered_at: when ? indiaTime(when.created) : '' } : {}),
  };
}

// Confirms the token works, for the admin's "Test connection", without booking anything
async function check(ctx) {
  if (!hasLogin(ctx)) throw new Error(noLogin(ctx));
  kept.clear();
  await delivers(ctx, '110001');
}

function of(store, account) {
  const ctx = { store, account: account === undefined || account === null || account === '' ? accountOf(store) : isStore(account) ? account : SHARED };
  return {
    key: KEY, name: NAME, store, account: ctx.account, own: ctx.account !== SHARED, login: loginNames(ctx.account), names: namesOf(ctx.account),
    isTest: () => isTest(ctx),
    madeUp: () => madeUp(ctx),
    hasLogin: () => hasLogin(ctx),
    canTrack: () => hasLogin(ctx),
    configError: () => configError(ctx),
    serviceability: (...args) => serviceability(ctx, ...args),
    quote: (parcel) => quote(ctx, parcel),
    book: (...args) => book(ctx, ...args),
    // No pickup locations to choose: Shadowfax collects from the pickup point's address
    locations: async () => ({ locations: [], listed: false }),
    label: (awb) => label(ctx, awb),
    track: (awb) => track(ctx, awb),
    check: () => check(ctx),
  };
}

module.exports = { KEY, NAME, SHARED, LOCATIONS, of, accountOf, namesOf, loginNames, isTestAwb, trackingPage };
