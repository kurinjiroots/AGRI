// Orders. Each keeps its own copy of everything it was placed with (addresses, prices, tax) and
// its lines in `items`, so later changes to products or settings never alter it.
const crypto = require('crypto');
const { col, nextId, now, timeIn, dayBefore } = require('../config/db');
const Product = require('./productModel');
const Pickup = require('./pickupModel');
const { STORES } = require('../config/sites');
const { matchWords, numberOf, pageOf, inPeriod, periodBefore } = require('../utils/listQuery');
const { containing } = require('../utils/helpers');

const O = () => col('orders');
// Emails and WhatsApp messages about orders (read when needed: it reads this model too)
const notify = () => require('../services/notifyService');
// An order without its lines (read those with items())
const NO_LINES = { projection: { _id: 0, items: 0 } };

// Limits a query to one shop's orders; without a known shop it limits nothing
const inStore = (store) => (STORES.includes(store) ? { store } : {});

const findById = (id) => O().findOne({ id }, NO_LINES);
const findByToken = (token) => O().findOne({ token: String(token || '') }, NO_LINES);

// The names of sellers by id
async function sellerNames(ids) {
  const wanted = [...new Set(ids.filter(Boolean))];
  const sellers = wanted.length ? await col('sellers').find({ id: { $in: wanted } }, { projection: { id: 1, name: 1 } }).toArray() : [];
  return new Map(sellers.map((s) => [s.id, s.name]));
}

// Each line with its seller's name (none for the store's own products): the one kept when the
// order was placed, else (an order placed before lines kept it) the seller's name now
async function namingSellers(lines) {
  const names = await sellerNames(lines.filter((line) => line.seller_name === undefined).map((line) => line.seller_id));
  return lines.map((line) => ({ ...line, seller_name: !line.seller_id ? null : line.seller_name !== undefined ? line.seller_name : names.get(line.seller_id) ?? null }));
}

// The lines of an order, each with the name of its seller
async function items(orderId) {
  const order = await O().findOne({ id: orderId }, { projection: { _id: 0, items: 1 } });
  return (await namingSellers((order && order.items) || [])).map((line) => ({ ...line, order_id: orderId }));
}

// The parcels of a delivery quote (services/shippingService.js), as an order keeps them
const parcelsFor = (delivery) => ((delivery && delivery.parcels) || []).map((p) => ({
  from: p.from, weight: p.weight, charge: p.charge || 0, courier: p.courier || '', etd: p.etd || '', days: p.days || null,
  // Charged by the cheaper of the delivery partners: which one it was (partnerService)
  ...(p.partner ? { partner: p.partner } : {}),
  // Sent within the customer's own PIN code, so free
  ...(p.local ? { local: true } : {}),
  // Products in it whose delivery is always charged, even when the rest goes free
  ...(p.excluded ? { excluded: p.excluded } : {}),
  items: p.items.map((i) => ({ name: i.name, unit: i.unit, qty: i.qty })),
}));

// `delivery` and `billing` are entries from the customer's address book; the order keeps
// its own copy so later edits to the address book do not change past orders.
// `cart` is a priced cart from orderService.priceCart. `store` is the shop it was placed in.
// `whatsappUpdates`: the customer is happy to get this order's updates on WhatsApp (checkout).
// `browser`: what the browser said at checkout, for the order's purchase event to Meta, when the
// shop has a Meta Pixel (metaService.browserOf).
async function create({ store = 'agro', customer, delivery, billing, notes, cart, currency, provider, paymentMode = null, whatsappUpdates = true, browser = null }) {
  const id = await nextId('orders');
  const lines = [];
  const points = new Map();
  const sellers = await sellerNames(cart.lines.map((line) => line.product.seller_id));
  for (const line of cart.lines) {
    // The pickup point it is sent from (pickupModel), as it was when the order was placed
    const point = await Pickup.forProduct(line.product, points);
    // `unit` is the pack size for a product with sizes ("100 g"); `discount` is this line's share
    // of the discount code (the line costs price × quantity − discount)
    lines.push({
      id: await nextId('order_items'), product_id: line.product.id, variant_id: line.product.variant_id ?? null, name: line.product.name, unit: line.product.unit || '',
      price: line.product.price, quantity: line.qty, discount: line.discount || 0, tax_rate: line.tax_rate || 0, tax: line.tax || 0, hsn: line.product.hsn || '',
      sku: line.product.sku || '', barcode: line.product.barcode || '',
      seller_id: line.product.seller_id || null, commission: line.commission || 0, commission_gst: line.commission_gst || 0, status: 'processing',
      pickup_id: point ? point.id : null, pickup_name: point ? point.name : '',
      // Kept as they were, so renaming the seller, or changing the product's weight or category,
      // later does not change this order: `weight` is one of the size bought, in grams (null when
      // the product had none, so the store's usual weight is used)
      seller_name: line.product.seller_id ? sellers.get(line.product.seller_id) ?? null : null,
      weight: line.product.weight || null, category_id: line.product.category_id ?? null,
    });
  }
  await O().insertOne({
    id, store,
    token: crypto.randomBytes(16).toString('hex'),
    // The number shown to people. The running number at the end keeps it unique; the random
    // digits stop anyone working out one order's number from another's.
    order_no: `AR${crypto.randomInt(10000, 100000)}PM${String(id).padStart(3, '0')}`,
    customer_id: customer.id, email: customer.email, notes, whatsapp_updates: !!whatsappUpdates, ...(browser ? { meta_browser: browser } : {}),
    customer_name: delivery.name, phone: delivery.phone, address: delivery.address, city: delivery.city, state: delivery.state || '', pincode: delivery.pincode || '',
    billing_name: billing.name, billing_phone: billing.phone, billing_address: billing.address, billing_city: billing.city, billing_state: billing.state || '', billing_pincode: billing.pincode || '',
    subtotal: cart.subtotal, shipping: cart.shipping, total: cart.total, currency,
    discount: cart.discount || 0, coupon_code: cart.coupon && cart.coupon.valid ? cart.coupon.code : '',
    tax: cart.tax || 0, tax_inclusive: cart.tax_inclusive === false ? 0 : 1, tax_label: cart.tax ? cart.tax_label : '',
    weight: cart.weight || 0, courier: (cart.delivery && cart.delivery.courier) || '',
    // How delivery was worked out (live rates): one parcel per place it is sent from, each with
    // its route, weight, courier and charge; `shipping_cost` is what they cost before free delivery
    parcels: parcelsFor(cart.delivery), shipping_cost: (cart.delivery && cart.delivery.cost) ?? cart.shipping ?? 0,
    status: 'awaiting_payment', payment_status: 'unpaid', payment_provider: provider, payment_mode: paymentMode, payment_ref: null,
    shiprocket_order_id: '', shiprocket_shipment_id: '', awb: '',
    created_at: now(), paid_at: null, shipped_at: null,
    items: lines,
  });
  return findById(id);
}

// Takes the order's items out of stock (direction -1) or puts them back (+1). The shop's own go
// through its stock records (stockModel), so each sale carries what the goods cost; a seller's
// stock is theirs and simply changes.
async function adjustStock(orderId, direction) {
  const Stock = require('./stockModel');
  const order = await O().findOne({ id: orderId }, { projection: { store: 1, order_no: 1, channel: 1 } });
  for (const item of await items(orderId)) {
    if (!item.product_id) continue;
    if (item.seller_id) {
      await Product.adjustStock(item.product_id, direction * item.quantity, item.variant_id ?? null);
      continue;
    }
    const moved = await Stock.move({
      store: order.store, type: direction < 0 ? 'order' : 'order_return', ref: { kind: 'product', id: item.product_id, variant_id: item.variant_id ?? null },
      qty: direction * item.quantity, ref_type: 'order', ref_id: orderId, ref_no: order.order_no, by: order.channel === 'offline' ? 'Offline order' : 'Online order',
    });
    // A product or size deleted since: its stock is no longer kept
    if (!moved) await Product.adjustStock(item.product_id, direction * item.quantity, item.variant_id ?? null);
  }
}

// Safe to call more than once for the same order (browser return + webhook): only the call
// that actually marks it paid takes the stock out and counts the use of its discount code.
// A payment that still went through after the order was cancelled (not paid in time, a payment
// already under way) brings it back, lines and all, marked `paid_after_cancel` for the admin.
async function markPaid(orderId) {
  const before = await O().findOne({ id: orderId }, { projection: { status: 1 } });
  const set = { payment_status: 'paid', status: 'processing', paid_at: now(), 'items.$[].status': 'processing' };
  if (before && before.status === 'cancelled') set.paid_after_cancel = true;
  const changed = await O().updateOne({ id: orderId, payment_status: 'unpaid' }, { $set: set });
  if (!changed.modifiedCount) return;
  await adjustStock(orderId, -1);
  const order = await O().findOne({ id: orderId }, { projection: { coupon_code: 1 } });
  if (order && order.coupon_code) await col('coupons').updateOne({ code: order.coupon_code }, { $inc: { used: 1 } });
  notify().orderPaid(orderId);
  // Told to Meta for its ads, when the shop has its pixel and a Conversions API token
  require('../services/metaService').purchaseLater(orderId);
}

// The first time it is shipped (or marked delivered straight away) issues the invoice, if approving
// it has not already: its date and the details of the suppliers it names (services/invoiceService.js)
async function markShipped(orderId) {
  const first = await O().updateOne({ id: orderId, shipped_at: null }, { $set: { shipped_at: now() } });
  if (first.modifiedCount) await require('../services/invoiceService').freeze(orderId);
}

// Has the shop approved the order (it is ready for shipment, or further on)? An order sent or
// delivered before orders were approved counts as approved.
const approved = (order) => !!order.approved_at || ['ready', 'shipped', 'delivered'].includes(order.status);

// Where an order may be moved by hand (the admin panel, the shop's own account in the seller
// panel), from where it is: approved once placed and paid, delivered once shipped (shipped only
// by sending its parcels: shipmentService), back a step after a mistake, cancelled at any time,
// and brought back from cancelled to be approved again. Null when the move is allowed, else why not.
const MOVES = {
  processing: ['ready', 'cancelled'],
  ready: ['processing', 'shipped', 'cancelled'],
  shipped: ['delivered', 'cancelled'],
  delivered: ['shipped', 'cancelled'],
  cancelled: ['processing'],
  awaiting_payment: ['cancelled'],
};
function refusedMove(order, status) {
  if (order.status === status) return null;
  // Once a parcel of it is on its way, the approval stays
  const sentSome = (order.shipments || []).some((s) => s.awb || s.method === 'direct' || s.sent_at);
  if (order.status === 'ready' && status === 'processing' && sentSome) return 'Some of this order is already on its way, so it stays approved';
  if ((MOVES[order.status] || []).includes(status)) return null;
  if (order.status === 'processing' && (status === 'shipped' || status === 'delivered')) return 'Approve the order first: it is shipped once it is ready for shipment';
  if (order.status === 'cancelled') return 'A cancelled order is brought back as placed, to be approved again';
  return `An order that is ${LABELS[order.status] || order.status} cannot be moved to ${LABELS[status] || status}`;
}
const LABELS = { awaiting_payment: 'awaiting payment', processing: 'placed', ready: 'ready for shipment', shipped: 'shipped', delivered: 'delivered', cancelled: 'cancelled' };

// Admin status change. Cancelling a paid order puts its items back in stock. Approving it
// ('ready') keeps when, and readies every line still to be sent, the sellers' too; taking the
// approval back (to 'processing') puts them back. A cancelled order brought back is placed again.
async function setStatus(order, status) {
  if (order.status === status) return;
  if (order.payment_status === 'paid') {
    if (status === 'cancelled') await adjustStock(order.id, +1);
    else if (order.status === 'cancelled') await adjustStock(order.id, -1);
  }
  if (status === 'ready' || (status === 'processing' && order.status === 'ready')) {
    const from = status === 'ready' ? 'processing' : 'ready';
    await O().updateOne({ id: order.id }, {
      $set: { status, 'items.$[line].status': status, approved_at: status === 'ready' ? now() : null },
    }, { arrayFilters: [{ 'line.status': from }] });
    // Approving a paid order issues its invoice (services/invoiceService.js), before any parcel is booked
    if (status === 'ready') await require('../services/invoiceService').freeze(order.id);
    notify().orderStatus(order.id, status);
    return;
  }
  // The store moves the whole order, so every line follows
  const set = status === 'awaiting_payment' ? { status } : { status, 'items.$[].status': status };
  if (status === 'processing') set.approved_at = null;
  await O().updateOne({ id: order.id }, { $set: set });
  if (status === 'shipped' || status === 'delivered') await markShipped(order.id);
  notify().orderStatus(order.id, status);
}

// A seller moves their own lines of an order on. The order as a whole follows its lines:
// delivered once every line is, shipped once every line has at least been sent, else ready for
// shipment once the shop has approved it (placed before). A line taken back from shipped goes
// back to ready (to placed, while the order is not approved).
async function setSellerItemsStatus(orderId, sellerId, status) {
  const before = await O().findOne({ id: orderId }, { projection: { status: 1, approved_at: 1 } });
  const waiting = before && approved(before) ? 'ready' : 'processing';
  const lineStatus = status === 'processing' || status === 'ready' ? waiting : status;
  await O().updateOne({ id: orderId }, { $set: { 'items.$[line].status': lineStatus } },
    { arrayFilters: [{ 'line.seller_id': sellerId, 'line.status': { $ne: 'cancelled' } }] });
  const order = await O().findOne({ id: orderId });
  if (order.payment_status !== 'paid' || order.status === 'cancelled') return;
  const lines = order.items.filter((line) => line.status !== 'cancelled').map((line) => line.status);
  let next = waiting;
  if (lines.length && lines.every((s) => s === 'delivered')) next = 'delivered';
  else if (lines.length && lines.every((s) => s === 'shipped' || s === 'delivered')) next = 'shipped';
  if (next === order.status) return;
  await O().updateOne({ id: orderId }, { $set: { status: next } });
  if (next === 'shipped' || next === 'delivered') await markShipped(orderId);
  notify().orderStatus(orderId, next);
}

// The paid orders that contain something of this seller's (sellerId null: the shop's own items,
// for the house account), newest first. Each carries only
// the seller's own lines, what the seller needs to send them, and `status`: how far the
// seller has got with their part of it. `q` keeps those found by a search: by the order number,
// the customer and where it goes, or the name or code of one of the seller's own items. `shops`
// narrows them to some shops' orders (sellerModel.ordersIn: a shop's own house login).
async function listForSeller(sellerId, q = '', shops = {}) {
  const found = await matchWords(q, ['order_no', 'customer_name', 'phone', 'address', 'city', 'state', 'pincode'], (word) => [
    { items: { $elemMatch: { seller_id: sellerId, $or: ['name', 'sku', 'barcode'].map((field) => ({ [field]: containing(word) })) } } },
    ...(numberOf(word) !== null ? [{ id: numberOf(word) }] : []),
  ]);
  const orders = await O().find({ 'items.seller_id': sellerId, payment_status: 'paid', ...shops, ...found }, { projection: SELLER_PART }).sort({ id: -1 }).limit(500).toArray();
  return orders.map((order) => sellerPart(order, sellerId));
}
const SELLER_PART = { _id: 0, id: 1, order_no: 1, store: 1, created_at: 1, paid_at: 1, currency: 1, status: 1, customer_name: 1, phone: 1, address: 1, city: 1, state: 1, pincode: 1, notes: 1, items: 1 };
function sellerPart({ items: all, status: orderStatus, ...order }, sellerId) {
  const lines = all.filter((line) => (line.seller_id ?? null) === sellerId).map((line) => ({ ...line, order_id: order.id }));
  const live = lines.filter((line) => line.status !== 'cancelled');
  // Placed (waiting for the shop to approve the order), ready for shipment, shipped, delivered
  let status = 'cancelled';
  if (orderStatus !== 'cancelled' && live.length) {
    status = live.every((l) => l.status === 'delivered') ? 'delivered'
      : live.every((l) => l.status === 'shipped' || l.status === 'delivered') ? 'shipped'
        : orderStatus === 'processing' ? 'processing' : 'ready';
  }
  const total = live.reduce((sum, l) => sum + l.price * l.quantity, 0);
  const commission = live.reduce((sum, l) => sum + l.commission, 0);
  // The GST the store adds on its commission (none on orders from before it was added)
  const commissionGst = live.reduce((sum, l) => sum + (l.commission_gst || 0), 0);
  return { ...order, order_status: orderStatus, status, items: lines, total, commission, commission_gst: commissionGst, earning: total - commission - commissionGst };
}
// One paid order with something of this seller's (sellerId null: the shop's own), as listForSeller
// gives it, or null (`shops`: as listForSeller)
async function findForSeller(orderId, sellerId, shops = {}) {
  const order = await O().findOne({ id: orderId, 'items.seller_id': sellerId, payment_status: 'paid', ...shops }, { projection: SELLER_PART });
  return order ? sellerPart(order, sellerId) : null;
}

// The invoice of an order (services/invoiceService.js): issued once a paid order has been approved,
// one sheet per supplier. Null while there is none. `lines` are its lines (items), if already read.
const invoiceFor = async (order, lines) => require('../services/invoiceService').invoiceFor(order, lines || await items(order.id));

// The shipment booked with Shiprocket for this order. Only the fields given are changed.
async function setShipment(id, fields) {
  const set = Object.fromEntries(['shiprocket_order_id', 'shiprocket_shipment_id', 'awb', 'courier'].filter((name) => fields[name] !== undefined).map((name) => [name, fields[name]]));
  if (Object.keys(set).length) await O().updateOne({ id }, { $set: set });
}

// The shop's own items travel as one Shiprocket shipment per pickup point they are sent from:
// [{ key, pickup_id, point, shiprocket_order_id, shiprocket_shipment_id, awb, courier }]. The
// order's single shipment fields copy the first, for searching and for pages from before.
async function setShipments(id, shipments) {
  const first = shipments[0] || {};
  await O().updateOne({ id }, { $set: {
    shipments,
    shiprocket_order_id: first.shiprocket_order_id || '', shiprocket_shipment_id: first.shiprocket_shipment_id || '',
    awb: first.awb || '', courier: first.courier || '',
  } });
}

// How one of the shop's parcels (`key`) is to be booked once the order is approved, chosen on the
// order's page (shipmentService.choose): `ship_choices.<key>`, or (null) left to the shop's way
async function setShipChoice(id, key, choice) {
  const field = `ship_choices.${String(key).replace(/[.$]/g, '')}`;
  await O().updateOne({ id }, choice ? { $set: { [field]: choice } } : { $unset: { [field]: '' } });
}

// The packed weight and box of one of the shop's parcels (`key`), entered on the order's page
// (shipmentService.pack): `packing.<key>`, or (null) its products' weight again
async function setPacking(id, key, packing) {
  const field = `packing.${String(key).replace(/[.$]/g, '')}`;
  await O().updateOne({ id }, packing ? { $set: { [field]: packing } } : { $unset: { [field]: '' } });
}

// A courier booking cancelled from the order's page (shipmentService.cancelBooking), kept for the record
async function keepCancelledBooking(id, booking) {
  await O().updateOne({ id }, { $push: { cancelled_bookings: booking } });
}

// The customer is to be told of this again (notifyService's notified.<event>): an order shipped
// again after its courier booking was cancelled is told its new tracking number
async function forgetNotified(id, event) {
  await O().updateOne({ id }, { $unset: { [`notified.${event}`]: '' } });
}

// What tracking says for a parcel sent with a courier the shop booked itself (Shiprocket cannot
// track it): the courier's own tracking page, when the shop gave one. Null for any other parcel.
function manualShipment(order, awb) {
  const shipment = (order.shipments || []).find((s) => s.awb === awb && s.method === 'other');
  return shipment ? { status: `Sent with ${shipment.courier}`, url: shipment.tracking_url || '', events: [], manual: true } : null;
}

// Every tracking number of the order: one per shipment booked (the single one, for an order from
// before shipments were kept per pickup point)
const awbsOf = (order) => {
  const list = (order.shipments || []).map((s) => s.awb).filter(Boolean);
  return list.length ? list : order.awb ? [order.awb] : [];
};

// `mode`: 'test' (no real money) or 'live', the gateway keys the payment was started with.
// `payBy`: when the order is cancelled if still not paid (each new payment starts the time again).
// `account`: whose gateway keys the payment was started with (paymentService), so it is checked with them
const setPaymentRef = (id, ref, provider, mode, payBy, account = 'shared') => O().updateOne({ id }, { $set: { payment_ref: ref, payment_provider: provider, payment_mode: mode, payment_account: account, pay_by: payBy } });

// Unpaid orders whose time to pay is up (`minutes` after they were placed, for an order from
// before each order had its own pay_by), oldest first, a batch at a time
const lapsedUnpaid = (minutes, limit = 50) => O().find({
  status: 'awaiting_payment', payment_status: 'unpaid',
  $or: [{ pay_by: { $lt: now() } }, { pay_by: null, created_at: { $lt: timeIn(-minutes) } }],
}, { projection: { _id: 0 } }).sort({ id: 1 }).limit(limit).toArray();

// Cancels an order that was not paid in time, unless it has been paid or moved on meanwhile.
// Nothing goes back in stock: an unpaid order never took any. Answers whether it was cancelled.
async function cancelUnpaid(id) {
  const changed = await O().updateOne({ id, status: 'awaiting_payment', payment_status: 'unpaid' },
    { $set: { status: 'cancelled', 'items.$[].status': 'cancelled', cancel_reason: 'unpaid', cancelled_at: now() } });
  return changed.modifiedCount === 1;
}

// An order the shop took itself, by phone, WhatsApp or at the counter, to send by courier (admin ›
// Offline sales › By courier): paid outside the website, `method` as the accounts name it (cash,
// upi, bank…), `ref` its reference (a UPI transaction number…), `by` who took it
const markOffline = (id, { method, ref, by }) => O().updateOne({ id }, { $set: { channel: 'offline', paid_with: method, payment_ref: ref || null, placed_by: by } });

// Test payments only: records that the mock payment page was completed
const setMockPaid = (id) => O().updateOne({ id, payment_status: 'unpaid' }, { $set: { payment_ref: 'mock-paid' } });

// A customer's orders in one shop
const listByCustomer = (customerId, store) => O().find({ customer_id: customerId, ...inStore(store) }, {
  projection: { _id: 0, id: 1, order_no: 1, token: 1, total: 1, currency: 1, status: 1, payment_status: 1, created_at: 1 },
}).sort({ id: -1 }).limit(200).toArray();

// ---- Admin. Everything below is about one shop's orders (`store`), except a customer's
// full history, which spans both shops. ----

const FILTERS = {
  all: {},
  paid: { payment_status: 'paid' },
  // Placed, waiting for the shop to approve it; then ready for shipment
  processing: { status: 'processing' },
  ready: { status: 'ready' },
  shipped: { status: 'shipped' },
  delivered: { status: 'delivered' },
  cancelled: { status: 'cancelled' },
  unpaid: { payment_status: 'unpaid', status: { $ne: 'cancelled' } },
};

// Does `order` match one of the FILTERS?
const matches = (order, filter) => Object.entries(FILTERS[filter]).every(([field, want]) => (typeof want === 'object' ? order[field] !== want.$ne : order[field] === want));

// How many orders each filter holds, and the value of those waiting to be approved, those ready
// to ship and those unpaid
async function filterCounts(store) {
  const orders = await O().find(inStore(store), { projection: { _id: 0, status: 1, payment_status: 1, total: 1, payment_mode: 1 } }).toArray();
  // `test`: how many are test orders (paid with the gateway's test keys), which the admin may delete
  const out = { processingValue: 0, readyValue: 0, unpaidValue: 0, test: orders.filter((o) => o.payment_mode === 'test').length };
  for (const name of Object.keys(FILTERS)) out[name === 'all' ? 'total' : name] = orders.filter((o) => matches(o, name)).length;
  for (const o of orders) {
    if (matches(o, 'processing')) out.processingValue += o.total;
    if (matches(o, 'ready')) out.readyValue += o.total;
    if (matches(o, 'unpaid')) out.unpaidValue += o.total;
  }
  return out;
}

const list = (filter, store) => O().find({ ...(FILTERS[filter] || FILTERS.paid), ...inStore(store) }, NO_LINES).sort({ id: -1 }).limit(500).toArray();

// What an order can be found by in the admin: its number, the customer and where it goes,
// the payment and the shipment, the date, and the names and codes of what is in it
const SEARCHED = ['order_no', 'customer_name', 'email', 'phone', 'address', 'city', 'state', 'pincode', 'status', 'payment_ref', 'awb', 'courier', 'created_at',
  'items.name', 'items.sku', 'items.barcode'];
const searchMore = (word) => {
  const n = numberOf(word);
  return n === null ? [] : [{ id: n }, { total: Math.round(n * 100) }];
};

// One page of the admin's order list: the orders of one shop under one of the FILTERS, or
// (with `customer`) all of one customer's orders, in either shop, that match the search `q`
// `lines`: each order with its lines, and their sellers' names (downloading the list)
// `onlyStore`: a customer's orders in `store` only (a shop's own admin login), not in both shops
// `period`: only the orders placed on those days (listQuery.periodOf)
async function search({ filter, store, customer, lines = false, onlyStore = false, period = null }, list) {
  const scope = customer ? { customer_id: customer, ...(FILTERS[filter] || {}), ...(onlyStore ? inStore(store) : {}) } : { ...(FILTERS[filter] || FILTERS.paid), ...inStore(store) };
  const where = { ...await matchWords(list.q, SEARCHED, searchMore), ...inPeriod(period, 'created_at', true) };
  return pageOf(O(), { scope, where, project: lines ? {} : { items: 0 }, list, cap: 500, shape: lines ? withSellerNames : undefined });
}

async function withSellerNames(orders) {
  const named = await namingSellers(orders.flatMap((order) => order.items || []));
  let at = 0;
  return orders.map((order) => ({ ...order, items: (order.items || []).map(() => named[at++]) }));
}

const listAllByCustomer = (customerId) => O().find({ customer_id: customerId }, NO_LINES).sort({ id: -1 }).toArray();

const recentPaid = (store) => O().find({ payment_status: 'paid', ...inStore(store) }, NO_LINES).sort({ id: -1 }).limit(50).toArray();

// Limits a query to a period: the last `days` days up to today, or, with `skip`, the same
// number of days before that (for "compared with the period before"). No days = all time.
// `days` may be days of one's own instead ({ from, to }: listQuery.wholePeriod), India time; with
// `skip` (any), the same number of days just before them.
const chosen = (days) => !!days && typeof days === 'object';
function within(days, field = 'paid_at', skip = 0) {
  if (chosen(days)) return inPeriod(skip ? periodBefore(days) : days, field, true);
  const n = Math.floor(Number(days));
  if (!(n > 0)) return {};
  const back = Math.floor(Number(skip)) || 0;
  return { [field]: { $gt: `${dayBefore(n + back)} 23:59:59`, $lte: `${dayBefore(back)} 23:59:59` } };
}

// ---- Dashboard figures. "Sales" are paid orders that were not cancelled. ----

const SOLD = { payment_status: 'paid', status: { $ne: 'cancelled' } };
const first = async (pipeline) => (await O().aggregate(pipeline).toArray())[0];

async function paidTotals(days, skip, store) {
  const row = await first([
    { $match: { ...SOLD, ...within(days, 'paid_at', skip), ...inStore(store) } },
    { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' }, tax: { $sum: '$tax' } } },
  ]);
  return { orders: row?.orders || 0, revenue: row?.revenue || 0, tax: row?.tax || 0 };
}

// The days of a chart: the last `days` days by the day kept (UTC), or days of one's own (`days` a
// period, as within()) by the day in India
const chartDays = (days) => (chosen(days) ? within(days) : { paid_at: { $gt: `${dayBefore(days)} 23:59:59` } });
const INDIA_DAY = { $dateToString: { date: { $dateFromString: { dateString: '$paid_at', format: '%Y-%m-%d %H:%M:%S', timezone: 'UTC' } }, format: '%Y-%m-%d', timezone: '+05:30' } };
const chartDay = (days) => (chosen(days) ? INDIA_DAY : { $substrBytes: ['$paid_at', 0, 10] });

// One row per day that had sales in the last `days` days (or days of one's own, see chartDays):
// { day: 'YYYY-MM-DD', orders, revenue }
const dailySales = async (days, store) => (await O().aggregate([
  { $match: { ...SOLD, ...chartDays(days), ...inStore(store) } },
  { $group: { _id: chartDay(days), orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
  { $sort: { _id: 1 } },
]).toArray()).map((row) => ({ day: row._id, orders: row.orders, revenue: row.revenue }));

// The seller panel's chart: per day, how many paid orders had something of this seller's (null:
// the shop's own items, for the house account) and what those items sold for. Cancelled lines
// and orders are left out.
const sellerDailySales = async (sellerId, days, shops = {}) => (await O().aggregate([
  { $match: { ...SOLD, ...shops, ...chartDays(days), 'items.seller_id': sellerId } },
  { $unwind: '$items' },
  { $match: { 'items.seller_id': sellerId, 'items.status': { $ne: 'cancelled' } } },
  { $group: { _id: chartDay(days), ids: { $addToSet: '$id' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
  { $sort: { _id: 1 } },
]).toArray()).map((row) => ({ day: row._id, orders: row.ids.length, revenue: row.revenue }));

// The seller dashboard's figures for a period, for one seller's items (sellerId null: the shop's own,
// for the house account). `shops` narrows to a shop's orders (sellerModel.ordersIn); `skip` moves the
// period back, as within(). Cancelled lines and orders are left out. Gives the paid orders with any
// of the items, what the items sold for, how many were sold and to how many customers, and the same
// for each shop (orders from before orders said their shop are Agro's).
async function sellerSales(sellerId, days, skip = 0, shops = {}) {
  const [row] = await O().aggregate([
    { $match: { ...SOLD, ...shops, ...within(days, 'paid_at', skip), 'items.seller_id': sellerId } },
    { $unwind: '$items' },
    { $match: { 'items.seller_id': sellerId, 'items.status': { $ne: 'cancelled' } } },
    { $group: {
      _id: '$id', revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } }, items: { $sum: '$items.quantity' },
      buyer: { $first: { $ifNull: ['$customer_id', '$email'] } }, store: { $first: { $ifNull: ['$store', 'agro'] } },
    } },
    { $facet: {
      all: [{ $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$revenue' }, items: { $sum: '$items' }, buyers: { $addToSet: '$buyer' } } }],
      byShop: [{ $group: { _id: '$store', orders: { $sum: 1 }, revenue: { $sum: '$revenue' } } }, { $sort: { revenue: -1 } }],
    } },
  ]).toArray();
  const all = row?.all[0];
  return {
    orders: all?.orders || 0, revenue: all?.revenue || 0, items: all?.items || 0, customers: all ? all.buyers.length : 0,
    byShop: (row?.byShop || []).map((shop) => ({ store: shop._id, orders: shop.orders, revenue: shop.revenue })),
  };
}

// Where a seller's part of each order paid for in the period is now: placed (waiting for the shop
// to approve it) or ready for shipment while any of their items is, then shipped, then delivered;
// cancelled when all their items (or the order) were
const sellerStatusCounts = async (sellerId, days, shops = {}) => {
  const counts = { processing: 0, ready: 0, shipped: 0, delivered: 0, cancelled: 0 };
  const orders = await O().aggregate([
    { $match: { payment_status: 'paid', ...shops, ...within(days), 'items.seller_id': sellerId } },
    { $unwind: '$items' },
    { $match: { 'items.seller_id': sellerId } },
    { $group: { _id: '$id', order: { $first: '$status' }, lines: { $addToSet: '$items.status' } } },
  ]).toArray();
  for (const { order, lines } of orders) {
    const status = order === 'cancelled' ? 'cancelled' : ['processing', 'ready', 'shipped', 'delivered'].find((one) => lines.includes(one)) || 'cancelled';
    counts[status] += 1;
  }
  return counts;
};

// A seller's best sellers in the period, by number of items sold (as topProducts)
const sellerTopProducts = async (sellerId, limit, days, shops = {}) => (await O().aggregate([
  { $match: { ...SOLD, ...shops, ...within(days), 'items.seller_id': sellerId } },
  { $unwind: '$items' },
  { $match: { 'items.seller_id': sellerId, 'items.status': { $ne: 'cancelled' } } },
  { $group: { _id: { $ifNull: ['$items.product_id', '$items.name'] }, product_id: { $first: '$items.product_id' }, name: { $last: '$items.name' }, quantity: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
  { $sort: { quantity: -1, revenue: -1 } },
  { $limit: limit },
]).toArray()).map((row) => ({ product_id: row.product_id ?? null, name: row.name, quantity: row.quantity, revenue: row.revenue }));

// How many orders are in each status, of those placed in the period
const statusCounts = async (days, store) => (await O().aggregate([
  { $match: { ...within(days, 'created_at'), ...inStore(store) } },
  { $group: { _id: '$status', n: { $sum: 1 } } },
]).toArray()).map((row) => ({ status: row._id, n: row.n }));

// Best sellers by number of items sold
const topProducts = async (limit, days, store) => (await O().aggregate([
  { $match: { ...SOLD, ...within(days), ...inStore(store) } },
  { $unwind: '$items' },
  { $group: { _id: { product: { $ifNull: ['$items.product_id', '$items.name'] }, name: '$items.name' }, quantity: { $sum: '$items.quantity' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } } } },
  { $sort: { quantity: -1, revenue: -1 } },
  { $limit: limit },
]).toArray()).map((row) => ({ name: row._id.name, quantity: row.quantity, revenue: row.revenue }));

// Sales paid for today (UTC day, like every date the server keeps)
async function todayTotals(store) {
  const today = dayBefore(0);
  const row = await first([
    { $match: { ...SOLD, paid_at: { $gte: `${today} 00:00:00`, $lte: `${today} 23:59:59` }, ...inStore(store) } },
    { $group: { _id: null, orders: { $sum: 1 }, revenue: { $sum: '$total' } } },
  ]);
  return { orders: row?.orders || 0, revenue: row?.revenue || 0 };
}

// What the money received is made of: products, delivery charges and tax added on top; and,
// within the products, how much sellers sold and the store's commission on it.
async function moneySplit(days, store) {
  const match = { $match: { ...SOLD, ...within(days), ...inStore(store) } };
  const orders = await first([match, { $group: {
    _id: null, products: { $sum: '$subtotal' }, delivery: { $sum: '$shipping' },
    taxAdded: { $sum: { $cond: [{ $eq: ['$tax_inclusive', 0] }, '$tax', 0] } }, total: { $sum: '$total' },
  } }]);
  const lines = await first([match, { $unwind: '$items' }, { $match: { 'items.status': { $ne: 'cancelled' } } }, { $group: {
    _id: null,
    sellerSales: { $sum: { $cond: [{ $gt: ['$items.seller_id', null] }, { $multiply: ['$items.price', '$items.quantity'] }, 0] } },
    commission: { $sum: '$items.commission' },
  } }]);
  const products = orders?.products || 0;
  const sellerSales = lines?.sellerSales || 0;
  return {
    products, delivery: orders?.delivery || 0, taxAdded: orders?.taxAdded || 0, total: orders?.total || 0,
    sellerSales, commission: lines?.commission || 0, ownSales: products - sellerSales,
  };
}

// Sales by main category, biggest first. Products that were deleted since count under "Other".
async function salesByCategory(limit, days, store) {
  const byProduct = await O().aggregate([
    { $match: { ...SOLD, ...within(days), ...inStore(store) } },
    { $unwind: '$items' },
    // The category a line was sold in (kept on it), else (an older order) the product's now
    { $group: { _id: { product: '$items.product_id', category: '$items.category_id' }, revenue: { $sum: { $multiply: ['$items.price', '$items.quantity'] } }, quantity: { $sum: '$items.quantity' } } },
  ]).toArray();
  const older = byProduct.filter((r) => r._id.category === undefined).map((r) => r._id.product).filter(Boolean);
  const products = new Map((older.length ? await col('products').find({ id: { $in: older } }, { projection: { id: 1, category_id: 1 } }).toArray() : []).map((p) => [p.id, p.category_id]));
  const categories = new Map((await col('categories').find({}, { projection: { id: 1, name: 1, parent_id: 1 } }).toArray()).map((c) => [c.id, c]));
  const totals = new Map();
  for (const row of byProduct) {
    // The top-most category above the product's own
    let c = categories.get(row._id.category !== undefined ? row._id.category : products.get(row._id.product));
    for (let up = 0; c && c.parent_id && categories.get(c.parent_id) && up < 3; up++) c = categories.get(c.parent_id);
    const name = c ? c.name : 'Other';
    const t = totals.get(name) || { name, revenue: 0, quantity: 0 };
    t.revenue += row.revenue;
    t.quantity += row.quantity;
    totals.set(name, t);
  }
  return [...totals.values()].sort((a, b) => b.revenue - a.revenue).slice(0, limit);
}

// The customers who have spent the most
async function topCustomers(limit, days, store) {
  const rows = await O().aggregate([
    { $match: { ...SOLD, customer_id: { $ne: null }, ...within(days), ...inStore(store) } },
    { $group: { _id: '$customer_id', orders: { $sum: 1 }, spent: { $sum: '$total' } } },
    { $sort: { spent: -1 } },
    { $limit: limit },
  ]).toArray();
  const customers = new Map((await col('customers').find({ id: { $in: rows.map((r) => r._id) } }, { projection: { id: 1, name: 1, email: 1 } }).toArray()).map((c) => [c.id, c]));
  return rows.filter((r) => customers.has(r._id)).map((r) => ({ id: r._id, name: customers.get(r._id).name, email: customers.get(r._id).email, orders: r.orders, spent: r.spent }));
}

// Orders waiting for the shop: placed ones to approve, and approved ones to ship
const countToApprove = (store) => O().countDocuments({ status: 'processing', ...inStore(store) });
const countToFulfil = (store) => O().countDocuments({ status: 'ready', ...inStore(store) });

module.exports = {
  markOffline,
  findById, findByToken, items, invoiceFor, adjustStock, approved, refusedMove, setSellerItemsStatus, listForSeller, findForSeller, setShipment, setShipments, setShipChoice, setPacking, keepCancelledBooking, forgetNotified, awbsOf, manualShipment, create, markPaid, setStatus, setPaymentRef, setMockPaid, listByCustomer,
  lapsedUnpaid, cancelUnpaid,
  list, search, filterCounts, listAllByCustomer, recentPaid, paidTotals, countToApprove, countToFulfil, todayTotals, moneySplit, salesByCategory, topCustomers, dailySales, sellerDailySales, sellerSales, sellerStatusCounts, sellerTopProducts, statusCounts, topProducts,
};
