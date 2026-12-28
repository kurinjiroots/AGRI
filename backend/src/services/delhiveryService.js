// Delhivery, booked directly with the shop's own Delhivery business account (asked for on 12 Dec
// 2026: "Delivery courior also add"), next to Shiprocket (partnerService). Delhivery gives
// a business customer an API token (Delhivery One › Settings › API setup). In backend/.env:
//   DELHIVERY_TOKEN=…
// A shop's own account: the same name with the shop in front (AGRO_DELHIVERY_TOKEN), as with
// Shiprocket; a shop without one uses the name above. DELHIVERY_API_URL can point somewhere else
// (Delhivery's test server is https://staging-express.delhivery.com, with a test token).
//
// Delhivery prices a parcel itself, by the shop's own contract: its charges are asked for each
// route and weight, as Surface or Express (Settings › Shipping › Delhivery, delhivery_mode). A
// parcel is collected from a pickup location the shop has registered in Delhivery's panel, under
// the name given in delhivery_warehouse (else the pickup point's own name), exactly as registered.
// Delhivery collects only once asked to: each booking asks for a pickup there (one a day is enough
// for every parcel ready at that location; an account on daily auto-pickup needs none).
//
// Delhivery's API, as its developer portal (one.delhivery.com/developer-portal) gives it: PIN codes
// /c/api/pin-codes/json, charges /api/kinko/v1/invoice/charges/.json (at most 50 asks in 5 minutes,
// so they are kept for hours), booking /api/cmu/create.json, pickups /fm/request/new/, labels
// /api/p/packing_slip, tracking /api/v1/packages/json. A wrong token answers 401; too many asks 403.
//
// Test or live delivery is the shop's own choice (Settings › Online orders, shipping_mode), as for
// Shiprocket. In test nothing is booked: booking only pretends, with tracking numbers that start
// with TEST, and without a token the PIN code checks and charges are made up too (PIN codes
// starting with 99 are not served).
const Setting = require('../models/settingModel');
const { isStore } = require('../config/sites');

const KEY = 'delhivery';
const NAME = 'Delhivery';

const env = (name) => String(process.env[name] || '').trim();
const API = () => (env('DELHIVERY_API_URL') || 'https://track.delhivery.com').replace(/\/+$/, '');
// Where a customer follows a Delhivery parcel
const trackingPage = (awb) => `https://www.delhivery.com/track-v2/package/${encodeURIComponent(awb)}`;

// How parcels go: by road (cheaper) or by air (quicker)
const MODES = ['surface', 'express'];

// ---- The account ----

const SHARED = 'shared';
const namesOf = (account = SHARED) => ({ TOKEN: account === SHARED ? 'DELHIVERY_TOKEN' : `${account.toUpperCase()}_DELHIVERY_TOKEN` });
const accountOf = (store) => (isStore(store) && env(namesOf(store).TOKEN) ? store : SHARED);
const tokenOf = (account) => env(namesOf(account).TOKEN);
const loginNames = (account) => [namesOf(account).TOKEN];

const hasLogin = (ctx) => !!tokenOf(ctx.account);
const noLogin = (ctx) => `${namesOf(ctx.account).TOKEN} is not set in backend/.env`;
const isTest = async (ctx) => (await Setting.shippingMode(ctx.store)) === 'test';
const madeUp = async (ctx) => !hasLogin(ctx) && (await isTest(ctx));
const configError = async (ctx) => (hasLogin(ctx) || (await isTest(ctx)) ? null : noLogin(ctx));
const isTestAwb = (awb) => String(awb || '').startsWith('TEST');

const failure = (what, detail) => new Error(`Delhivery could not ${what}${detail ? `: ${detail}` : ''}`);

async function call(ctx, path, { method = 'GET', form, json, raw = false, wait = 15000 } = {}) {
  const headers = { Authorization: `Token ${tokenOf(ctx.account)}`, Accept: 'application/json' };
  let body;
  if (form !== undefined) {
    headers['Content-Type'] = 'application/x-www-form-urlencoded';
    body = new URLSearchParams(form).toString();
  } else if (json !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(json);
  }
  const res = await fetch(`${API()}${path}`, { method, headers, body, signal: AbortSignal.timeout(wait) });
  if (raw) return res;
  const text = await res.text();
  let parsed = null;
  try { parsed = JSON.parse(text); } catch { parsed = null; }
  return { status: res.status, body: parsed, text };
}

// A wrong or missing token answers 401; too many asks in a few minutes answer 403 (Delhivery's firewall)
function mustBeLetIn(answer, what) {
  if (answer.status === 401) throw failure('accept the API token', `answer ${answer.status}`);
  if (answer.status === 403) throw failure(what, 'too many requests just now: try again in a minute');
}

// ---- Made-up answers (test mode without a token), priced like a contract's zones ----

// The zone of a route from the PIN codes' digits, as couriers price them: the same town (first
// three digits), the same state (postal circle), the same part of India, metro to metro, the rest,
// and the North East and Jammu & Kashmir
const CIRCLES = [
  [/^11/, 'DL'], [/^1[23]/, 'HR'], [/^1[456]/, 'PB'], [/^17/, 'HP'], [/^1[89]/, 'JK'], [/^2/, 'UP'],
  [/^3[0-4]/, 'RJ'], [/^3[6-9]/, 'GJ'], [/^403/, 'GA'], [/^4[0-4]/, 'MH'], [/^4[5-8]/, 'MP'], [/^49/, 'CG'],
  [/^50/, 'TG'], [/^5[1-3]/, 'AP'], [/^5[6-9]/, 'KA'], [/^6[0-4]/, 'TN'], [/^6[7-9]/, 'KL'],
  [/^737/, 'SK'], [/^744/, 'AN'], [/^7[0-4]/, 'WB'], [/^7[5-7]/, 'OD'], [/^78/, 'AS'], [/^79/, 'NE'],
  [/^8[1-3]/, 'JH'], [/^8/, 'BR'],
];
const circleOf = (pincode) => (CIRCLES.find(([pattern]) => pattern.test(pincode)) || [null, ''])[1];
const regionOf = (pincode) => ({ 1: 'N', 2: 'N', 3: 'W', 4: 'W', 5: 'S', 6: 'S', 7: 'E', 8: 'E' })[String(pincode)[0]] || '';
const isMetro = (pincode) => [/^11/, /^40[01]/, /^70[01]/, /^60[01]/, /^56[01]/, /^50[01]/].some((pattern) => pattern.test(pincode));
function zoneOf(from, to) {
  if (/^(1[89]|7[89]|737|744|6825)/.test(to)) return 'special';
  if (from.slice(0, 3) === to.slice(0, 3)) return 'local';
  if (circleOf(from) && circleOf(from) === circleOf(to)) return 'state';
  if (regionOf(from) && regionOf(from) === regionOf(to)) return 'zone';
  if (isMetro(from) && isMetro(to)) return 'metro';
  return 'national';
}
const MADE_UP = { local: [3500, 3000, 2], state: [4500, 4000, 3], zone: [5500, 4500, 4], metro: [6000, 5000, 4], national: [7500, 6500, 5], special: [11000, 9000, 7] };
function madeUpRate(from, to, grams, mode) {
  if (String(to).startsWith('99')) return { serviceable: false };
  const zone = zoneOf(String(from), String(to));
  const [first, extra, days] = MADE_UP[zone];
  const slabs = Math.max(1, Math.ceil(Math.max(grams, 1) / 500));
  const air = mode === 'express';
  return { serviceable: true, charge: Math.round((first + (slabs - 1) * extra) * (air ? 1.6 : 1)), days: air ? Math.max(1, days - 2) : days, zone, city: '', state: '' };
}

// ---- Which PIN codes Delhivery serves, and what it charges ----

// PIN codes and charges are kept for 6 hours: Delhivery allows only 50 charge asks in 5 minutes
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

// A PIN code as Delhivery serves it: { known (Delhivery serves it), prepaid (delivers prepaid
// parcels there now), city, state, embargo }. A PIN code it does not serve is not listed; one with
// remarks ("Embargo") is not served for now. (Its `pickup` flag is for return pickups, not ours.)
async function pincode(ctx, pin) {
  return cached(`${ctx.account}|pin|${pin}`, async () => {
    const answer = await call(ctx, `/c/api/pin-codes/json/?${new URLSearchParams({ filter_codes: pin })}`);
    mustBeLetIn(answer, 'check the PIN code');
    if (answer.status >= 400 || !answer.body) throw failure('check the PIN code', `answer ${answer.status}`);
    const code = [].concat(answer.body.delivery_codes || []).map((entry) => (entry && entry.postal_code) || {}).find((entry) => String(entry.pin) === String(pin));
    if (!code) return { known: false, prepaid: false, city: '', state: '', embargo: false };
    const embargo = String(code.remarks || '').trim() !== '';
    return { known: !embargo, prepaid: String(code.pre_paid || '').toUpperCase() === 'Y' && !embargo, city: String(code.city || code.district || ''), state: String(code.state_code || ''), embargo };
  });
}

// The weight a parcel is priced at: each started 500 g, as couriers charge (so one price serves
// every parcel in the same slab, and Delhivery is asked less often)
const slabGrams = (grams) => Math.max(1, Math.ceil(Math.max(grams, 1) / 500)) * 500;

// What Delhivery charges for a prepaid parcel of `grams` from one PIN code to another, by the
// shop's way of sending (surface or express), with tax: { charge (minor units), zone }. Delhivery
// works it out for the shop's own account; a test (staging) account has no prices and answers 0.
async function charges(ctx, from, to, grams, mode) {
  const query = new URLSearchParams({ md: mode === 'express' ? 'E' : 'S', ss: 'Delivered', d_pin: to, o_pin: from, cgm: String(slabGrams(grams)), pt: 'Pre-paid' });
  return cached(`${ctx.account}|rate|${query}`, async () => {
    const answer = await call(ctx, `/api/kinko/v1/invoice/charges/.json?${query}`, { wait: 25000 });
    mustBeLetIn(answer, 'work out the charge');
    const first = Array.isArray(answer.body) ? answer.body[0] : null;
    if (answer.status >= 400 || !first || first.total_amount === undefined) throw failure('work out the charge', (answer.body && !Array.isArray(answer.body) && (answer.body.error || answer.body.detail)) || `answer ${answer.status}`);
    const charge = Math.round(Number(first.total_amount) * 100);
    if (!(charge > 0)) throw failure('work out the charge', 'it gave no price for this route (a test account has none)');
    return { charge, zone: String(first.zone || '') };
  });
}

// Days to deliver by Delhivery's zones (A nearest, E farthest), when it gives no date of its own
const ZONE_DAYS = { surface: { A: 2, B: 3, C: 4, D: 5, E: 7 }, express: { A: 1, B: 2, C: 2, D: 3, E: 4 } };
const etdIn = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

// Can a parcel go, and what does it cost? { serviceable, charge, days, zone, city, state }
async function rate(ctx, from, to, grams) {
  const mode = (await Setting.all(ctx.store)).delhivery_mode;
  if (await madeUp(ctx)) return { ...madeUpRate(from, to, grams, mode), mode };
  const [origin, destination] = await Promise.all([pincode(ctx, from), pincode(ctx, to)]);
  if (!origin.known || !destination.prepaid) return { serviceable: false, mode, why: !origin.known ? `Delhivery does not collect from ${from}` : `Delhivery does not deliver to ${to}${destination.embargo ? ' for now' : ''}` };
  const price = await charges(ctx, from, to, grams, mode);
  const days = (ZONE_DAYS[mode] || ZONE_DAYS.surface)[price.zone.toUpperCase()] || (mode === 'express' ? 3 : 5);
  return { serviceable: true, charge: price.charge, days, zone: price.zone, mode, city: destination.city, state: destination.state };
}

// The delivery charge, as Shiprocket's serviceability answers
async function serviceability(ctx, from, to, grams) {
  const found = await rate(ctx, String(from), String(to), grams);
  if (!found.serviceable) return { serviceable: false };
  return { serviceable: true, charge: found.charge, courier: NAME, courier_id: null, etd: etdIn(found.days), days: found.days, options: 1, city: found.city, state: found.state };
}

// The same for a parcel on an order's page: { serviceable, charge, days, etd, zone_name, service, chargeable }
async function quote(ctx, { from, to, grams }) {
  const found = await rate(ctx, String(from), String(to), grams);
  const service = found.mode === 'express' ? 'Express' : 'Surface';
  if (!found.serviceable) return { serviceable: false, service, message: found.why || '' };
  return {
    serviceable: true, charge: found.charge, days: found.days, etd: etdIn(found.days), service,
    zone_name: found.zone ? `Zone ${String(found.zone).toUpperCase()}` : '', chargeable: slabGrams(grams),
  };
}

// ---- Booking ----

const digits = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
const line = (value, max = 200) => String(value || '').replace(/\n/g, ', ').replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

// India's time now, as "YYYY-MM-DD" and the hour, for asking for a pickup
function indiaNow(at = new Date()) {
  const ist = new Date(at.getTime() + 5.5 * 60 * 60 * 1000); // India is UTC+5:30 all year
  return { day: ist.toISOString().slice(0, 10), hour: ist.getUTCHours(), plusDay: new Date(ist.getTime() + 24 * 60 * 60 * 1000).toISOString().slice(0, 10) };
}

// Asks Delhivery to collect from the pickup location: today at 2 pm when asked in the morning,
// else tomorrow at 11 am. Answers { note, at }: `note` for the admin when it was not booked for the
// parcel (one already asked for that day is enough: Delhivery takes every parcel ready there), ''
// when it was; `at` when the pickup is, India's time ("2026-12-24 11:00"), '' when not known.
async function askPickup(ctx, location) {
  const now = indiaNow();
  const [day, time] = now.hour < 11 ? [now.day, '14:00:00'] : [now.plusDay, '11:00:00'];
  const at = `${day} ${time.slice(0, 5)}`;
  try {
    const answer = await call(ctx, '/fm/request/new/', { method: 'POST', json: { pickup_location: location, pickup_date: day, pickup_time: time, expected_package_count: 1 } });
    if (answer.status < 300 && answer.body && answer.body.pickup_id) return { note: '', at };
    const why = answer.body ? Object.values(answer.body).flat().filter((v) => typeof v === 'string').join('; ') : answer.text.slice(0, 160);
    if (/already exist/i.test(why)) return { note: '', at };
    if (/auto pickup/i.test(why)) return { note: '', at: '' };
    return { note: `Delhivery did not take the pickup request (${why || `answer ${answer.status}`}): ask for a pickup in Delhivery's panel`, at: '' };
  } catch (err) {
    return { note: `Delhivery did not take the pickup request (${err.message}): ask for a pickup in Delhivery's panel`, at: '' };
  }
}

// The pickup locations registered in the shop's Delhivery account, to choose one on an order's page:
// { locations: [{ name, pincode, city, active, saved }], listed (Delhivery gave its list) }.
// Delhivery documents no way to list them; its panel and other integrations read
// /api/backend/clientwarehouse/json/, so that is asked (any of the shapes seen), and the names the
// shop has booked from before (delhivery_locations) are added. Without a token: those alone.
async function locations(ctx) {
  const settings = await Setting.all(ctx.store);
  let found = [];
  if (hasLogin(ctx)) {
    try {
      const answer = await call(ctx, '/api/backend/clientwarehouse/json/');
      const body = answer.body;
      const list = answer.status >= 300 || !body ? [] : Array.isArray(body) ? body
        : [body.data, body.warehouses, body.results, body.client_warehouses].find(Array.isArray) || [];
      found = list.filter((w) => w && typeof w === 'object').map((w) => ({
        name: String(w.name || w.warehouse_name || '').trim(),
        pincode: String(w.pin ?? w.pincode ?? w.pin_code ?? '').replace(/\D/g, '').slice(0, 6),
        city: String(w.city || ''), active: w.active !== false && !/inactive/i.test(String(w.status || '')), saved: false,
      })).filter((w) => w.name);
    } catch { found = []; }
  }
  const names = new Set(found.map((w) => w.name));
  const saved = [...settings.delhivery_locations, ...(settings.delhivery_warehouse ? [{ name: settings.delhivery_warehouse, pincode: '' }] : [])]
    .filter((l) => !names.has(l.name) && names.add(l.name)).map((l) => ({ name: l.name, pincode: l.pincode, city: '', active: true, saved: true }));
  return { locations: [...found, ...saved], listed: found.length > 0 };
}

// Remembers a pickup location the shop has booked from, for the order page's list
async function remember(ctx, name, pincode) {
  const settings = await Setting.all(ctx.store);
  if (settings.delhivery_locations.some((l) => l.name === name)) return;
  await Setting.set('delhivery_locations', JSON.stringify([...settings.delhivery_locations, { name, pincode: /^\d{6}$/.test(pincode || '') ? pincode : '' }].slice(-30)), ctx.store);
}

// Books one parcel with Delhivery (it charges the shop's account once the parcel is collected),
// asks for its pickup and answers { awb, courier, pickup_note, pickup_at, location }. `parcel` is { ref (after
// the order number), weightGrams (as packed), dims (the box: { length, breadth, height } in cm; none:
// a small carton), from: the pickup point { name, address, pincode, city, state,
// phone, contact }, location: the Delhivery pickup location chosen on the order's page }. Without
// one: the shop's usual one (delhivery_warehouse), else one it has booked from at the pickup
// point's PIN code, else the pickup point's name.
async function book(ctx, order, items, parcel) {
  if (await isTest(ctx)) return { awb: `TEST${String(order.id).padStart(5, '0')}${String(parcel.ref || '').replace(/\D/g, '').padStart(3, '0')}`, courier: NAME };
  const settings = await Setting.all(ctx.store);
  const value = items.reduce((sum, item) => sum + item.price * item.quantity - (item.discount || 0), 0);
  // Goods worth ₹50,000 or more travel with an e-way bill, which this does not make
  if (value >= 5000000) throw failure('book the parcel', 'goods worth ₹50,000 or more need an e-way bill: book this one in Delhivery\'s panel');
  const location = parcel.location || settings.delhivery_warehouse
    || (settings.delhivery_locations.find((l) => l.pincode && l.pincode === parcel.from.pincode) || {}).name || parcel.from.name;
  const shipment = {
    name: line(order.customer_name, 80), add: line(order.address), pin: String(order.pincode), city: line(order.city, 60), state: line(order.state, 60), country: 'India',
    phone: digits(order.phone), order: `${order.order_no}${parcel.ref || ''}`.slice(0, 50), payment_mode: 'Prepaid', cod_amount: 0, total_amount: Number((value / 100).toFixed(2)),
    products_desc: line(items.map((item) => `${item.quantity} x ${item.name}`).join(', '), 240), hsn_code: items.map((item) => item.hsn).filter(Boolean).join(','),
    quantity: String(items.reduce((sum, item) => sum + item.quantity, 0)), order_date: String(order.created_at || '').replace('T', ' ').slice(0, 19),
    seller_name: line(parcel.from.contact || parcel.from.name, 80), seller_add: line(parcel.from.address), seller_inv: '', seller_gst_tin: settings.gstin || '',
    waybill: '', weight: Math.max(Math.round(parcel.weightGrams), 50),
    // The box entered on the order's page, else a small carton
    shipment_length: parcel.dims ? parcel.dims.length : 20, shipment_width: parcel.dims ? parcel.dims.breadth : 15, shipment_height: parcel.dims ? parcel.dims.height : 10,
    shipping_mode: settings.delhivery_mode === 'express' ? 'Express' : 'Surface', address_type: 'home',
  };
  const data = { pickup_location: { name: location }, shipments: [shipment] };
  const answer = await call(ctx, '/api/cmu/create.json', { method: 'POST', form: { format: 'json', data: JSON.stringify(data) }, wait: 30000 });
  mustBeLetIn(answer, 'book the parcel');
  const body = answer.body || {};
  const pack = [].concat(body.packages || [])[0] || {};
  if (answer.status >= 400 || body.success === false || !pack.waybill || String(pack.status || '').toLowerCase() !== 'success') {
    const why = [].concat(pack.remarks || []).filter(Boolean).join('; ') || body.rmk || (typeof body.error === 'string' && body.error) || body.detail || `answer ${answer.status}`;
    const named = parcel.location
      ? `no pickup location named "${location}" in your Delhivery account: choose one from the list on this page, or type the name exactly as Delhivery lists it (Settings › Pickup locations there)`
      : settings.delhivery_warehouse
      ? `no pickup location named "${location}" in your Delhivery account: type the name exactly as Delhivery lists it (Settings › Pickup locations there) under Settings › Shipping › Delhivery`
      : `no pickup location named "${location}" (your pickup point's name, as no Delhivery name is set) in your Delhivery account: type the name of your pickup location exactly as Delhivery lists it (Settings › Pickup locations there) under Settings › Shipping › Delhivery`;
    throw failure('book the parcel', /ClientWarehouse matching/i.test(why) ? named : why);
  }
  // Booked: a failure to remember the name must not lose the tracking number
  await remember(ctx, location, parcel.locationPincode || '').catch(() => {});
  const pickup = await askPickup(ctx, location);
  return { awb: String(pack.waybill), courier: NAME, pickup_note: pickup.note, pickup_at: pickup.at, location };
}

// The parcel's shipping label: { type, data (a PDF) }. Delhivery answers with a link to the PDF.
async function label(ctx, awb) {
  const answer = await call(ctx, `/api/p/packing_slip?${new URLSearchParams({ wbns: awb, pdf: 'true', pdf_size: '4R' })}`);
  mustBeLetIn(answer, 'give the label');
  const pack = (answer.body && [].concat(answer.body.packages || [])[0]) || {};
  const link = pack.pdf_download_link;
  if (answer.status >= 400 || !link) throw failure('give the label', answer.body && answer.body.packages_found === 0 ? 'it has no parcel with that tracking number yet' : `answer ${answer.status}`);
  const res = await fetch(link, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw failure('give the label', `answer ${res.status}`);
  return { type: 'application/pdf', data: Buffer.from(await res.arrayBuffer()) };
}

// "2026-12-12T14:05:33.000" as Delhivery gives it: "2026-12-12 14:05"
const when = (value) => String(value || '').replace('T', ' ').slice(0, 16);

// Cancels a parcel booked with Delhivery, before it is collected (Delhivery's shipment cancellation:
// /api/p/edit with cancellation "true"); one Delhivery says is cancelled already counts as
// cancelled. A test booking only pretends.
async function cancel(ctx, awb) {
  if (isTestAwb(awb)) return;
  const answer = await call(ctx, '/api/p/edit', { method: 'POST', json: { waybill: String(awb), cancellation: 'true' }, wait: 20000 });
  mustBeLetIn(answer, 'cancel the parcel');
  const body = answer.body && typeof answer.body === 'object' ? answer.body : {};
  const said = String(body.remark || body.error || body.message || body.detail || '').trim();
  if (answer.status < 300 && (body.status === true || String(body.status).toLowerCase() === 'true')) return;
  if (/already\s+(been\s+)?cancel/i.test(said)) return;
  throw failure('cancel the parcel', said || `answer ${answer.status}`);
}
// Delhivery can be asked to cancel a booking from here (partnerService.cancels)
const CANCELS = true;

// Where the parcel is now: { status, url, events: [{ date, text, place }], delivered, delivered_at }.
// `delivered`: Delhivery delivered it to the customer (its status "Delivered", of type DL; a parcel
// returned to the shop says RTO), `delivered_at` when ("2026-12-26 15:42", as Delhivery gives it).
async function track(ctx, awb) {
  const url = trackingPage(awb);
  if (isTestAwb(awb)) {
    return { status: 'Booked (test)', url: '', events: [{ date: new Date().toISOString().slice(0, 16).replace('T', ' '), text: 'Booked with Delhivery (made-up test tracking)', place: 'Pickup point' }] };
  }
  const answer = await call(ctx, `/api/v1/packages/json/?${new URLSearchParams({ waybill: awb })}`);
  mustBeLetIn(answer, 'track the parcel');
  const shipment = (answer.body && ([].concat(answer.body.ShipmentData || [])[0] || {}).Shipment) || null;
  if (answer.status >= 400 || !shipment) throw failure('track the parcel', (answer.body && answer.body.Error) || `answer ${answer.status}`);
  const scans = [].concat(shipment.Scans || []).map((scan) => scan.ScanDetail || scan).reverse().slice(0, 20);
  const state = shipment.Status || {};
  const delivered = /^delivered$/i.test(String(state.Status || '').trim()) && (!state.StatusType || String(state.StatusType).trim().toUpperCase() === 'DL');
  return {
    status: String(state.Status || 'Booked'), url,
    events: scans.map((scan) => ({ date: when(scan.ScanDateTime || scan.StatusDateTime), text: String(scan.Instructions || scan.Scan || ''), place: String(scan.ScannedLocation || '') })),
    delivered, ...(delivered ? { delivered_at: when(state.StatusDateTime) || (scans[0] ? when(scans[0].ScanDateTime || scans[0].StatusDateTime) : '') } : {}),
  };
}

// Confirms the token works, for the admin's "Test connection", without booking anything
async function check(ctx) {
  if (!hasLogin(ctx)) throw new Error(noLogin(ctx));
  kept.clear();
  await pincode(ctx, '110001');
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
    cancel: (awb) => cancel(ctx, awb),
    locations: () => locations(ctx),
    label: (awb) => label(ctx, awb),
    track: (awb) => track(ctx, awb),
    check: () => check(ctx),
  };
}

module.exports = { KEY, NAME, SHARED, MODES, CANCELS, of, accountOf, namesOf, loginNames, isTestAwb, trackingPage, zoneOf };
