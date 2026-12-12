// DTDC, booked directly with the shop's own DTDC business account (asked for on 12 Dec 2026: "DTDC
// Delivery add"), next to Shiprocket. DTDC gives a business customer an API key and a customer code
// for booking, and a username and password for tracking. In backend/.env:
//   DTDC_API_KEY=…  DTDC_CUSTOMER_CODE=…                booking parcels
//   DTDC_TRACKING_USERNAME=…  DTDC_TRACKING_PASSWORD=…  following them (optional: without them the
//                                                       customer is sent to DTDC's tracking page)
// A shop's own account: the same names with the shop in front (AGRO_DTDC_API_KEY, …), as with
// Shiprocket; a shop without one uses the names above. DTDC_API_URL, DTDC_TRACKING_API_URL and
// DTDC_PINCODE_URL can point somewhere else: DTDC's demo servers are https://alphademodashboardapi.shipsy.io
// (or https://demodashboardapi.shipsy.in, whichever the demo key is for) and
// https://dtdcstagingapi.dtdc.com/dtdc-tracking-api. (DTDC hands its API out to customers only; this
// follows the calls DTDC's own Shipsy plugin and other working integrations make, as of Dec 2026.)
//
// DTDC has no API for what a parcel costs: a business customer pays its contract's rate card. The
// shop types that in (Settings › Shipping › DTDC, the setting dtdc_rates): for each zone the first
// 500 g, each further 500 g and the days it takes. A parcel's zone comes from the two PIN codes
// (zoneOf). Whether DTDC delivers to a PIN code is asked of DTDC once the booking login is set.
//
// Test or live delivery is the shop's own choice (Settings › Online orders, shipping_mode), as for
// Shiprocket. In test nothing is booked: booking only pretends, with tracking numbers that start
// with TEST, and without a login every PIN code is served but those starting with 99.
const Setting = require('../models/settingModel');
const { isStore } = require('../config/sites');

const KEY = 'dtdc';
const NAME = 'DTDC';

const env = (name) => String(process.env[name] || '').trim();
const API = () => (env('DTDC_API_URL') || 'https://dtdcapi.shipsy.io').replace(/\/+$/, '');
const TRACKING_API = () => (env('DTDC_TRACKING_API_URL') || 'https://blktracksvc.dtdc.com').replace(/\/+$/, '');
// DTDC's PIN code service needs no login
const PINCODE_API = () => env('DTDC_PINCODE_URL') || 'https://smarttrack-ctbsplus.dtdc.com/ratecalapi/PincodeApiCall';
// Where a customer follows a DTDC parcel (DTDC's page fills in the number; the customer solves its captcha)
const trackingPage = (awb) => `https://www.dtdc.com/track-your-shipment/?awb=${encodeURIComponent(awb)}`;

// The kinds of service a parcel can be booked as (DTDC's service_type_id, by name), the usual first.
// Which a shop can use is on its DTDC contract: B2C PRIORITY goes by air, B2C SMART EXPRESS is the
// cheapest by road.
const SERVICES = ['B2C PRIORITY', 'B2C SMART EXPRESS', 'B2C GROUND ECONOMY', 'B2C PREMIUM', 'PRIORITY', 'GROUND_EXPRESS', 'PREMIUM', 'STANDARD_AIR'];

// ---- The rate card ----

// The zones of a DTDC rate card, from the nearest: [key, name, what it covers], with what each
// costs until the shop types in its own contract's (first 500 g, each further 500 g, in minor units)
const ZONES = [
  ['local', 'Same city', 'Both PIN codes start with the same three digits'],
  ['state', 'Same state', 'Within the state the parcel is sent from'],
  ['zone', 'Same region', 'Within North, West, South or East India'],
  ['metro', 'Metro to metro', 'Between Delhi, Mumbai, Kolkata, Chennai, Bengaluru and Hyderabad'],
  ['national', 'Rest of India', 'Everywhere else'],
  ['special', 'North East, J&K and islands', 'Assam and the North East, Sikkim, Jammu & Kashmir, Ladakh, Andaman & Nicobar, Lakshadweep'],
];
const DEFAULT_RATES = {
  local: { first: 4000, extra: 3000, days: 2 },
  state: { first: 5000, extra: 4000, days: 3 },
  zone: { first: 6000, extra: 5000, days: 4 },
  metro: { first: 7000, extra: 6000, days: 4 },
  national: { first: 8500, extra: 7000, days: 6 },
  special: { first: 12000, extra: 10000, days: 8 },
};

// The rate card as saved (JSON), every zone filled in: { <zone>: { first, extra, days } }
function readRates(value) {
  let saved = {};
  try { saved = typeof value === 'object' && value ? value : JSON.parse(value || '{}'); } catch { saved = {}; }
  const out = {};
  for (const [key] of ZONES) {
    const row = (saved && saved[key]) || {};
    const whole = (n, fallback) => (Number.isInteger(Number(n)) && Number(n) >= 0 ? Number(n) : fallback);
    out[key] = { first: whole(row.first, DEFAULT_RATES[key].first), extra: whole(row.extra, DEFAULT_RATES[key].extra), days: whole(row.days, DEFAULT_RATES[key].days) || DEFAULT_RATES[key].days };
  }
  return out;
}

// The postal circle (roughly the state) of a PIN code, from its first digits, as India Post gives them
const CIRCLES = [
  [/^11/, 'DL'], [/^1[23]/, 'HR'], [/^1[456]/, 'PB'], [/^17/, 'HP'], [/^1[89]/, 'JK'], [/^2/, 'UP'],
  [/^3[0-4]/, 'RJ'], [/^3[6-9]/, 'GJ'], [/^403/, 'GA'], [/^4[0-4]/, 'MH'], [/^4[5-8]/, 'MP'], [/^49/, 'CG'],
  [/^50/, 'TG'], [/^5[1-3]/, 'AP'], [/^5[6-9]/, 'KA'], [/^6[0-4]/, 'TN'], [/^6[7-9]/, 'KL'],
  [/^737/, 'SK'], [/^744/, 'AN'], [/^7[0-4]/, 'WB'], [/^7[5-7]/, 'OD'], [/^78/, 'AS'], [/^79/, 'NE'],
  [/^8[1-3]/, 'JH'], [/^8/, 'BR'],
];
const circleOf = (pincode) => (CIRCLES.find(([pattern]) => pattern.test(pincode)) || [null, ''])[1];
// North (1, 2), West (3, 4), South (5, 6) or East (7, 8) India, from the first digit
const regionOf = (pincode) => ({ 1: 'N', 2: 'N', 3: 'W', 4: 'W', 5: 'S', 6: 'S', 7: 'E', 8: 'E' })[String(pincode)[0]] || '';
const METROS = [/^11/, /^40[01]/, /^70[01]/, /^60[01]/, /^56[01]/, /^50[01]/];
const isMetro = (pincode) => METROS.some((pattern) => pattern.test(pincode));
const isSpecial = (pincode) => /^(1[89]|7[89]|737|744|6825)/.test(pincode);

// The zone of the rate card a parcel from one PIN code to another is charged by. `known` is what
// DTDC's PIN code service says of the two (serves): their city and state codes, and whether the
// destination is one of its special ones; without it, the PIN codes' digits decide.
function zoneOf(from, to, known = {}) {
  if (known.special || isSpecial(to)) return 'special';
  if ((known.fromCity && known.fromCity === known.toCity) || from.slice(0, 3) === to.slice(0, 3)) return 'local';
  if (known.fromState && known.toState ? known.fromState === known.toState : circleOf(from) && circleOf(from) === circleOf(to)) return 'state';
  if (regionOf(from) && regionOf(from) === regionOf(to)) return 'zone';
  if (isMetro(from) && isMetro(to)) return 'metro';
  return 'national';
}

// Couriers charge by the half kilogram, with half a kilogram the least
const slabsOf = (grams) => Math.max(1, Math.ceil(Math.max(Number(grams) || 0, 1) / 500));

// What the rate card charges for a parcel: { zone, charge, days, chargeable (grams) }. `known` as zoneOf's.
function priceOf(rates, from, to, grams, known = {}) {
  const zone = zoneOf(from, to, known);
  const row = rates[zone];
  const slabs = slabsOf(grams);
  return { zone, charge: row.first + (slabs - 1) * row.extra, days: row.days, chargeable: slabs * 500 };
}

// "Dec 16, 2026", `days` from now (as Shiprocket gives its dates)
const etdIn = (days) => new Date(Date.now() + days * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });

// ---- The account ----

const SHARED = 'shared';
const NAMES = ['API_KEY', 'CUSTOMER_CODE', 'TRACKING_USERNAME', 'TRACKING_PASSWORD'];
const namesOf = (account = SHARED) => {
  const prefix = account === SHARED ? 'DTDC_' : `${account.toUpperCase()}_DTDC_`;
  return Object.fromEntries(NAMES.map((name) => [name, `${prefix}${name}`]));
};
// A shop's own account once any of its settings is there, else the shared one
const accountOf = (store) => (isStore(store) && Object.values(namesOf(store)).some((name) => env(name)) ? store : SHARED);
const loginOf = (account) => Object.fromEntries(Object.entries(namesOf(account)).map(([key, name]) => [key, env(name)]));

// `ctx` below is { store, account }: the shop, and whose login (of() makes it)
const hasLogin = (ctx) => {
  const login = loginOf(ctx.account);
  return !!(login.API_KEY && login.CUSTOMER_CODE);
};
const canTrack = (ctx) => {
  const login = loginOf(ctx.account);
  return !!(login.TRACKING_USERNAME && login.TRACKING_PASSWORD);
};
const loginNames = (account) => [namesOf(account).API_KEY, namesOf(account).CUSTOMER_CODE];
const noLogin = (ctx) => `${loginNames(ctx.account).join(' and ')} are not set in backend/.env`;
const isTest = async (ctx) => (await Setting.shippingMode(ctx.store)) === 'test';
// PIN code checks are made up: in test, with no DTDC login
const madeUp = async (ctx) => !hasLogin(ctx) && (await isTest(ctx));
const configError = async (ctx) => (hasLogin(ctx) || (await isTest(ctx)) ? null : noLogin(ctx));
const isTestAwb = (awb) => String(awb || '').startsWith('TEST');

const failure = (what, detail) => new Error(`DTDC could not ${what}${detail ? `: ${detail}` : ''}`);

async function call(url, { method = 'GET', headers = {}, body, raw = false } = {}) {
  const res = await fetch(url, {
    method,
    headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  });
  if (raw) return res;
  const text = await res.text();
  let json = null;
  try { json = JSON.parse(text); } catch { json = null; }
  return { status: res.status, body: json, text };
}

// ---- Which PIN codes DTDC delivers to ----

// Answers are kept for a while: the product page, the cart and checkout ask about the same route again and again
const CACHE_MS = 6 * 60 * 60 * 1000;
const served = new Map(); // "from|to" -> { at, answer }

// Does DTDC collect from `from` and deliver to `to`? { serviceable, city, state, known (for
// zoneOf), tat: { <service>: days } }. DTDC answers MESSAGE "SUCCESS" for good PIN codes (its
// SERVFLAG says Y even for ones that do not exist) and whether it delivers parcels there
// (b2C_SERVICEABLE), with each PIN code's city and state, and each service's days.
async function serves(ctx, from, to) {
  if (await madeUp(ctx)) return { serviceable: !String(to).startsWith('99'), city: '', state: '', known: {}, tat: {} };
  const key = `${from}|${to}`;
  const kept = served.get(key);
  if (kept && Date.now() - kept.at < CACHE_MS) return kept.answer;
  const answer = await call(PINCODE_API(), { method: 'POST', body: { orgPincode: String(from), desPincode: String(to) } });
  if (answer.status >= 500 || !answer.body) throw failure('check the PIN code', answer.status >= 400 ? `answer ${answer.status}` : 'no answer');
  const body = answer.body;
  const zips = [].concat(body.ZIPCODE_RESP || []);
  const list = [].concat(body.SERV_LIST || [])[0] || {};
  const yes = (value) => String(value || '').toUpperCase() === 'YES';
  const places = [].concat(body.PIN_CITY || []);
  const place = (pin) => places.find((row) => String(row.PIN || '') === String(pin)) || {};
  const there = place(to);
  const here = place(from);
  const tat = {};
  for (const service of [].concat(body.SERV_LIST_DTLS || [])) if (service && service.NAME && Number(service.TAT)) tat[String(service.NAME).toUpperCase()] = Number(service.TAT);
  const result = {
    serviceable: zips.some((row) => String(row.MESSAGE || '').toUpperCase() === 'SUCCESS') && yes(list.b2C_SERVICEABLE),
    city: String(there.CITY || ''), state: String(there.STATE_NAME || ''),
    known: {
      fromCity: String(here.CITY_CODE || ''), toCity: String(there.CITY_CODE || ''), fromState: String(here.STATE_CODE || ''), toState: String(there.STATE_CODE || ''),
      special: yes(list.special_Destination),
    },
    tat,
  };
  if (served.size > 2000) served.clear();
  served.set(key, { at: Date.now(), answer: result });
  return result;
}

// What a parcel of `weightGrams` costs to send with DTDC, as Shiprocket's serviceability answers:
// { serviceable: false } or { serviceable: true, charge, courier, courier_id, etd, days, options,
// zone, city, state }. The price is the shop's rate card's (Settings › Shipping › DTDC).
async function serviceability(ctx, from, to, weightGrams) {
  const where = await serves(ctx, from, to);
  if (!where.serviceable) return { serviceable: false };
  const settings = await Setting.all(ctx.store);
  const price = priceOf(settings.dtdc_rates, String(from), String(to), weightGrams, where.known);
  // The days DTDC gives for the shop's service, else the rate card's
  const days = where.tat[settings.dtdc_service] || price.days;
  return {
    serviceable: true, charge: price.charge, courier: 'DTDC', courier_id: null, etd: etdIn(days), days,
    options: 1, zone: price.zone, city: where.city, state: where.state,
  };
}

// The same for a parcel on an order's page: the rate card's price and the zone, with the service the
// shop books. { serviceable, zone, zone_name, charge, days, etd, chargeable, service }
async function quote(ctx, { from, to, grams }) {
  const where = await serves(ctx, from, to);
  const settings = await Setting.all(ctx.store);
  if (!where.serviceable) return { serviceable: false, service: settings.dtdc_service };
  const price = priceOf(settings.dtdc_rates, String(from), String(to), grams, where.known);
  const days = where.tat[settings.dtdc_service] || price.days;
  return { serviceable: true, ...price, days, zone_name: ZONES.find(([key]) => key === price.zone)[1], etd: etdIn(days), service: settings.dtdc_service, city: where.city, state: where.state };
}

// ---- Booking ----

const digits = (phone) => String(phone || '').replace(/\D/g, '').slice(-10);
// DTDC refuses some characters in an address line
const line = (value, max = 200) => String(value || '').replace(/\n/g, ', ').replace(/[&#%;\\]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
// Above this declared value DTDC needs an e-way bill
const EWAY_BILL_OVER = 5000000;

// Books one parcel with DTDC (the step DTDC charges the shop's account for) and answers { awb,
// courier }. `parcel` is { ref (after the order number, "-2" for the second parcel), weightGrams,
// from: the pickup point { name, address, pincode, city, state, phone, contact }, and service:
// the DTDC service, else the shop's (Settings › Shipping) }.
async function book(ctx, order, items, parcel) {
  if (await isTest(ctx)) return { awb: `TEST${String(order.id).padStart(5, '0')}${String(parcel.ref || '').replace(/\D/g, '').padStart(3, '0')}`, courier: 'DTDC' };
  const login = loginOf(ctx.account);
  const service = parcel.service || (await Setting.all(ctx.store)).dtdc_service;
  const value = items.reduce((sum, item) => sum + item.price * item.quantity - (item.discount || 0), 0);
  if (value > EWAY_BILL_OVER) throw failure('book the parcel', 'goods worth more than ₹50,000 need an e-way bill: book this one in DTDC\'s own portal');
  const origin = {
    name: line(parcel.from.contact || parcel.from.name, 80), phone: digits(parcel.from.phone), alternate_phone: '',
    address_line_1: line(parcel.from.address || parcel.from.name), address_line_2: '',
    pincode: parcel.from.pincode, city: line(parcel.from.city, 60), state: line(parcel.from.state, 60),
  };
  // Sent prepaid: DTDC assigns the tracking number (reference_number left empty). commodity_id 7 is
  // "Others" in DTDC's list.
  const consignment = {
    customer_code: login.CUSTOMER_CODE,
    service_type_id: service,
    load_type: 'NON-DOCUMENT',
    consignment_type: 'Forward',
    description: line(items.map((item) => item.name).join(', '), 240),
    dimension_unit: 'cm', length: '20', width: '15', height: '10',
    weight_unit: 'kg', weight: (Math.max(parcel.weightGrams, 50) / 1000).toFixed(2),
    declared_value: (value / 100).toFixed(2),
    num_pieces: '1',
    customer_reference_number: `${order.order_no}${parcel.ref || ''}`,
    reference_number: '',
    commodity_id: '7',
    cod_collection_mode: '', cod_amount: '',
    eway_bill: '', invoice_number: '', invoice_date: '',
    origin_details: origin,
    destination_details: {
      name: line(order.customer_name, 80), phone: digits(order.phone), alternate_phone: '',
      address_line_1: line(order.address), address_line_2: '',
      pincode: order.pincode, city: line(order.city, 60), state: line(order.state, 60),
    },
    // Returned parcels come back to where they were sent from
    return_details: { ...origin, country: 'India', email: '' },
  };
  const answer = await call(`${API()}/api/customer/integration/consignment/softdata`, { method: 'POST', headers: { 'api-key': login.API_KEY }, body: { consignments: [consignment] } });
  // A refusal comes back as 200 too: { data: [{ success: false, reason, message }] }
  const first = (answer.body && Array.isArray(answer.body.data) && answer.body.data[0]) || {};
  const awb = first.reference_number;
  if (answer.status >= 400 || first.success !== true || !awb) {
    const why = first.message || first.reason || (answer.body && (answer.body.message || (answer.body.error && answer.body.error.message))) || `answer ${answer.status}`;
    throw failure('book the parcel', first.reason === 'AUTO_ALLOCATED_HUB_NOT_FOUND' ? `no DTDC branch collects from ${parcel.from.pincode} (${why})` : why);
  }
  return { awb: String(awb), courier: 'DTDC' };
}

// The parcel's shipping label, to print and stick on it: { type, data (a PDF) }
async function label(ctx, awb) {
  if (isTestAwb(awb)) throw failure('give a label', 'a parcel booked in test has none');
  const login = loginOf(ctx.account);
  const query = new URLSearchParams({ reference_number: awb, label_code: 'SHIP_LABEL_4X6', label_format: 'pdf' });
  const res = await call(`${API()}/api/customer/integration/consignment/shippinglabel/stream?${query}`, { headers: { 'api-key': login.API_KEY }, raw: true });
  const type = res.headers.get('content-type') || '';
  if (!res.ok || !/pdf|octet/i.test(type)) throw failure('give the label', `answer ${res.status}`);
  return { type: 'application/pdf', data: Buffer.from(await res.arrayBuffer()) };
}

// ---- Tracking ----

const tokens = new Map(); // account -> { token, until }

async function trackingToken(ctx, renew = false) {
  const kept = tokens.get(ctx.account);
  if (!renew && kept && kept.until > Date.now()) return kept.token;
  const login = loginOf(ctx.account);
  const query = new URLSearchParams({ username: login.TRACKING_USERNAME, password: login.TRACKING_PASSWORD });
  const answer = await call(`${TRACKING_API()}/dtdc-api/api/dtdc/authenticate?${query}`);
  const token = String(answer.text || '').trim().replace(/^"|"$/g, '');
  if (answer.status >= 400 || !token || token.length > 400 || /\s/.test(token)) throw failure('sign in for tracking', `answer ${answer.status}`);
  tokens.set(ctx.account, { token, until: Date.now() + 12 * 60 * 60 * 1000 });
  return token;
}

// "12122026" and "1405" as DTDC gives them: "2026-12-12 14:05"
function when(date, time) {
  const d = String(date || '');
  const t = String(time || '').padStart(4, '0');
  if (/^\d{8}$/.test(d)) return `${d.slice(4)}-${d.slice(2, 4)}-${d.slice(0, 2)}${/^\d{4}$/.test(t) ? ` ${t.slice(0, 2)}:${t.slice(2)}` : ''}`;
  return [d, time].filter(Boolean).join(' ');
}

// Where the parcel is now: { status, url, events: [{ date, text, place }] }. Without the tracking
// login (or for a test booking) the customer is sent to DTDC's own tracking page.
async function track(ctx, awb) {
  const url = trackingPage(awb);
  if (isTestAwb(awb)) {
    return { status: 'Booked (test)', url: '', events: [{ date: new Date().toISOString().slice(0, 16).replace('T', ' '), text: 'Booked with DTDC (made-up test tracking)', place: 'Pickup point' }] };
  }
  if (!canTrack(ctx)) return { status: 'Booked with DTDC', url, events: [], manual: true };
  const ask = async (renew) => call(`${TRACKING_API()}/dtdc-api/rest/JSONCnTrk/getTrackDetails`, {
    method: 'POST', headers: { 'X-Access-Token': await trackingToken(ctx, renew) }, body: { trkType: 'cnno', strcnno: awb, addtnlDtl: 'Y' },
  });
  let answer = await ask(false);
  if (answer.status === 401 || answer.status === 403) answer = await ask(true);
  const body = answer.body || {};
  if (answer.status >= 400 || !body.trackHeader) {
    const detail = [].concat(body.errorDetails || [])[0];
    throw failure('track the parcel', (detail && (detail.value || detail.message)) || `answer ${answer.status}`);
  }
  const events = (body.trackDetails || []).slice().reverse().slice(0, 20).map((event) => ({
    date: when(event.strActionDate, event.strActionTime), text: [event.strAction, event.sTrRemarks].filter(Boolean).join(': '), place: String(event.strOrigin || ''),
  }));
  return { status: String(body.trackHeader.strStatus || 'Booked'), url, events };
}

// Confirms the booking login works, for the admin's "Test connection", without booking anything: the
// label of a parcel that does not exist is asked for, which DTDC refuses with 401 only for a wrong
// API key. The tracking login is tried too, when set.
async function check(ctx) {
  if (!hasLogin(ctx)) throw new Error(noLogin(ctx));
  const query = new URLSearchParams({ reference_number: 'CHECK0000', label_code: 'SHIP_LABEL_4X6', label_format: 'pdf' });
  const answer = await call(`${API()}/api/customer/integration/consignment/shippinglabel/stream?${query}`, { headers: { 'api-key': loginOf(ctx.account).API_KEY } });
  if (answer.status === 401 || answer.status === 403) throw failure('accept the API key', (answer.body && answer.body.error && answer.body.error.message) || `answer ${answer.status}`);
  if (answer.status >= 500) throw failure('be reached', `answer ${answer.status}`);
  if (canTrack(ctx)) await trackingToken(ctx, true);
}

// This service for one shop: with its own account, or `account` when given (the one a parcel was
// booked with: 'shared', or a shop's)
function of(store, account) {
  const ctx = { store, account: account === undefined || account === null || account === '' ? accountOf(store) : isStore(account) ? account : SHARED };
  return {
    key: KEY, name: NAME, store, account: ctx.account, own: ctx.account !== SHARED, login: loginNames(ctx.account), names: namesOf(ctx.account),
    isTest: () => isTest(ctx),
    madeUp: () => madeUp(ctx),
    hasLogin: () => hasLogin(ctx),
    canTrack: () => canTrack(ctx),
    configError: () => configError(ctx),
    serviceability: (...args) => serviceability(ctx, ...args),
    quote: (parcel) => quote(ctx, parcel),
    book: (...args) => book(ctx, ...args),
    label: (awb) => label(ctx, awb),
    track: (awb) => track(ctx, awb),
    check: () => check(ctx),
  };
}

module.exports = { KEY, NAME, SHARED, ZONES, SERVICES, DEFAULT_RATES, of, accountOf, namesOf, loginNames, readRates, zoneOf, priceOf, isTestAwb, trackingPage };
