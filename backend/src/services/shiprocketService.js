// Shiprocket: which pincodes can be delivered to, what it costs, and booking the shipment.
// Needs an API user from the Shiprocket panel (Settings → API → Configure) in .env:
//   SHIPROCKET_EMAIL=…   SHIPROCKET_PASSWORD=…
// SHIPROCKET_API_URL can point somewhere else for testing.
//
// SHIPROCKET_MODE=test runs without a Shiprocket account, like PAYMENT_PROVIDER=mock does for
// payments: nothing is sent to Shiprocket, and rates, tracking numbers and tracking are made up
// so the whole flow can be tried. PIN codes starting with 99 count as "no courier delivers here".

const BASE = (process.env.SHIPROCKET_API_URL || 'https://apiv2.shiprocket.in/v1/external').replace(/\/+$/, '');

const TEST = (process.env.SHIPROCKET_MODE || '').trim().toLowerCase() === 'test';

const hasLogin = () => !!(process.env.SHIPROCKET_EMAIL && process.env.SHIPROCKET_PASSWORD);
const configError = () => (TEST || hasLogin() ? null : 'SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are not set in backend/.env');

// ---- Test mode: made-up answers in the shapes the real calls give ----

const TEST_COURIER = 'Test Courier';
// "Oct 14, 2026", four days from now
const testEtd = () => new Date(Date.now() + 4 * 24 * 60 * 60 * 1000).toLocaleDateString('en-US', { month: 'short', day: '2-digit', year: 'numeric' });
const testMode = {
  serviceability: (pickup, delivery, weightGrams) => (String(delivery).startsWith('99')
    ? { serviceable: false }
    // 45 rupees, plus 20 for every kilogram
    : { serviceable: true, charge: Math.round((45 + 20 * (Math.max(weightGrams, 50) / 1000)) * 100), courier: TEST_COURIER, etd: testEtd(), days: 4 }),
  createOrder: (order) => ({ orderId: `TEST-O${order.id}`, shipmentId: `TEST-S${order.id}` }),
  assignAwb: (shipmentId) => ({ awb: `TEST${String(shipmentId).replace(/\D/g, '').padStart(8, '0')}`, courier: TEST_COURIER }),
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
  const error = configError();
  if (error) throw new Error(error);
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

// Can a parcel of `weightGrams` go from one pincode to the other, and what does it cost?
// Answers { serviceable: false } or { serviceable: true, charge (minor units), courier, etd, days }.
// The cheapest courier that serves the route is the one quoted.
async function serviceability(pickupPincode, deliveryPincode, weightGrams) {
  if (TEST) return testMode.serviceability(pickupPincode, deliveryPincode, weightGrams);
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
  };
}

// Confirms the API login works; used by the admin's "Test connection". In test mode too, so the
// login can be tried before test mode is switched off.
const check = async () => {
  if (!hasLogin()) throw new Error('SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD are not set in backend/.env');
  session = null;
  await signIn();
};

// "2026-10-09 14:05" from the server's UTC "YYYY-MM-DD HH:MM:SS", in Indian time as Shiprocket expects
function orderDate(utc) {
  const date = new Date(`${utc.replace(' ', 'T')}Z`);
  return new Date(date.getTime() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 16).replace('T', ' ');
}

// Enters the order in Shiprocket (nothing is charged yet). Answers { orderId, shipmentId }.
// `parcel` is { weightGrams, pickupLocation }.
async function createOrder(order, items, parcel) {
  if (TEST) return testMode.createOrder(order);
  const answer = await api('/orders/create/adhoc', {
    method: 'POST',
    body: {
      order_id: order.order_no,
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
      // What the goods cost after any discount code
      sub_total: ((order.subtotal - (order.discount || 0)) / 100).toFixed(2),
      total_discount: ((order.discount || 0) / 100).toFixed(2),
      // Shiprocket wants a box size; a small carton stands in until real sizes are kept per product
      length: 20, breadth: 15, height: 10,
      weight: (Math.max(parcel.weightGrams, 50) / 1000).toFixed(2),
    },
  });
  if (answer.status >= 400 || !answer.body.shipment_id) throw failure(answer, 'create the order');
  return { orderId: String(answer.body.order_id), shipmentId: String(answer.body.shipment_id) };
}

// Books a courier for the shipment and asks for the pickup. This is the step Shiprocket charges for.
// Answers { awb, courier }.
async function assignAwb(shipmentId) {
  if (TEST) return testMode.assignAwb(shipmentId);
  const answer = await api('/courier/assign/awb', { method: 'POST', body: { shipment_id: shipmentId } });
  const data = (answer.body.response && answer.body.response.data) || {};
  if (answer.status >= 400 || !data.awb_code) throw failure({ status: answer.status, body: { message: data.awb_assign_error || answer.body.message } }, 'book a courier');
  // The pickup request can fail on its own (for example outside pickup hours); the AWB still stands
  await api('/courier/generate/pickup', { method: 'POST', body: { shipment_id: [shipmentId] } }).catch(() => {});
  return { awb: String(data.awb_code), courier: String(data.courier_name || '') };
}

// Where the parcel is now. Answers { status, url, events: [{ date, text, place }] }.
async function track(awb) {
  if (TEST) return testMode.track(awb);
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

module.exports = { TEST, hasLogin, configError, serviceability, check, createOrder, assignAwb, track };
