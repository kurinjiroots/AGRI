const Order = require('../../models/orderModel');
const orderService = require('../../services/orderService');
const { ORDER_STATUSES, text } = require('../../utils/helpers');
const { now } = require('../../config/db');
const { readList } = require('../../utils/listQuery');
const Setting = require('../../models/settingModel');
const Product = require('../../models/productModel');
const shiprocket = require('../../services/shiprocketService');
const shipping = require('../../services/shippingService');
const Pickup = require('../../models/pickupModel');

// The shop's own items of an order (sellers send theirs), one group per pickup point they are sent
// from (each item's point as it was when ordered; one deleted since goes to the main point), each
// with its shipment so far: [{ key, pickup_id, point, location, pincode, city, items, weight,
// method, shiprocket_order_id, shiprocket_shipment_id, awb, courier, tracking_url, note, sent_at }].
// `method` is how the parcel goes (null until chosen): 'shiprocket' (booked through Shiprocket),
// 'direct' (the shop delivers it itself: no tracking number, `note` for the customer) or 'other'
// (another courier the shop booked itself: `courier`, `awb` and maybe `tracking_url`, typed in).
async function shopShipments(order, items, settings) {
  const own = items.filter((item) => !item.seller_id && item.status !== 'cancelled');
  const points = await Pickup.list(Pickup.shopOf(order.store));
  const groups = new Map();
  for (const item of own) {
    const point = points.find((p) => p.id === item.pickup_id) || points[0] || null;
    const key = point ? `pickup-${point.id}` : 'shop';
    if (!groups.has(key)) {
      groups.set(key, {
        key, pickup_id: point ? point.id : null, point: point ? point.name : '', location: (point && point.location) || settings.pickup_location || 'Primary',
        pincode: point ? point.pincode : settings.pickup_pincode || '', city: point ? point.city : settings.pickup_city || '', items: [],
      });
    }
    groups.get(key).items.push(item);
  }
  const list = [...groups.values()];
  // An order shipped before shipments were kept per pickup point has its one shipment on the order
  const saved = order.shipments || (order.shiprocket_shipment_id && list.length ? [{ key: list[0].key, shiprocket_order_id: order.shiprocket_order_id, shiprocket_shipment_id: order.shiprocket_shipment_id, awb: order.awb, courier: order.courier }] : []);
  const sellerItems = items.some((item) => item.seller_id);
  for (const group of list) {
    // The weight worked out at checkout for this parcel, else the order's when it is the only one,
    // else the products' weights as they are now
    const quoted = (order.parcels || []).find((parcel) => parcel.from && !parcel.from.seller_id && (parcel.from.pickup_id ?? null) === group.pickup_id);
    let weight = quoted ? quoted.weight : list.length === 1 && !sellerItems ? order.weight : 0;
    if (!weight) {
      for (const item of group.items) {
        const found = item.product_id ? await Product.findById(item.product_id) : null;
        const sized = found ? Product.inSize(found, item.variant_id) || found : null;
        weight += ((sized && sized.weight) || settings.default_weight) * item.quantity;
      }
    }
    const shipment = saved.find((x) => x.key === group.key) || {};
    Object.assign(group, {
      weight, shiprocket_order_id: shipment.shiprocket_order_id || '', shiprocket_shipment_id: shipment.shiprocket_shipment_id || '', awb: shipment.awb || '', courier: shipment.courier || '',
      method: shipment.method || (shipment.shiprocket_shipment_id ? 'shiprocket' : null),
      tracking_url: shipment.tracking_url || '', note: shipment.note || '', sent_at: shipment.sent_at || null,
      // The courier chosen on the order's page and what Shiprocket quoted for it (none when Shiprocket chose)
      courier_id: shipment.courier_id || null, charge: shipment.charge ?? null,
    });
  }
  return list;
}

// A parcel on its way: booked with a courier (a tracking number), or being delivered by the shop
const sent = (group) => !!group.awb || group.method === 'direct';
// Sent without Shiprocket: by the shop itself, or with a courier the shop booked itself
const manual = (group) => group.method === 'direct' || group.method === 'other';

// Keeps the shipments that exist, with `fields` given to the one for `key`
async function saveShipment(order, groups, key, fields) {
  const shipments = groups.map((g) => ({
    key: g.key, pickup_id: g.pickup_id, point: g.point, method: g.method,
    shiprocket_order_id: g.shiprocket_order_id, shiprocket_shipment_id: g.shiprocket_shipment_id, awb: g.awb, courier: g.courier, courier_id: g.courier_id, charge: g.charge,
    tracking_url: g.tracking_url, note: g.note, sent_at: g.sent_at,
    ...(g.key === key ? fields : {}),
  })).filter((x) => x.shiprocket_shipment_id || manual(x));
  await Order.setShipments(order.id, shipments);
  return shipments;
}

const detail = async ({ invoice_suppliers, ...order }) => {
  const items = await Order.items(order.id);
  const shipments = (await shopShipments(order, items, await Setting.all(order.store))).map(({ items: held, ...group }) => ({ ...group, items: held.map((item) => ({ name: item.name, unit: item.unit || '', qty: item.quantity })) }));
  return { ...order, items, shipments, invoice: await Order.invoiceFor({ ...order, invoice_suppliers }, items) };
};

// The orders of the shop being managed (req.store) under ?filter (see Order.FILTERS), or with
// ?customer=<id> all of one customer's orders. ?q searches them; with ?page (and ?limit) the
// answer is one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => {
  const customer = Number(req.query.customer) || null;
  res.json(await Order.search({ filter: req.query.filter, store: req.store, customer }, readList(req.query)));
};

// { total, paid, processing, shipped, delivered, cancelled, unpaid, processingValue, unpaidValue, currency }
exports.counts = async (req, res) => res.json({ ...await Order.filterCounts(req.store), currency: (await Setting.all()).currency });

exports.show = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(await detail(order));
};

exports.setStatus = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  const status = (req.body || {}).status;
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!ORDER_STATUSES.includes(status) || status === 'awaiting_payment') {
    return res.status(422).json({ error: 'Choose a valid status' });
  }
  if (order.payment_status !== 'paid' && status !== 'cancelled') {
    return res.status(422).json({ error: 'An unpaid order can only be cancelled' });
  }
  await Order.setStatus(order, status);
  res.json(await detail(await Order.findById(order.id)));
};

// Ask the payment provider again, for orders where the customer paid but never came back to the site
exports.verifyPayment = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    const checked = await orderService.checkPayment(order);
    // `payment_check.note` says why it is still not paid
    res.json({ ...(await detail(checked.order)), payment_check: { paid: checked.order.payment_status === 'paid', note: checked.note } });
  } catch (err) {
    console.error('Could not check payment:', err.message);
    // A link made with other keys (test keys before live ones, say) is unknown to the provider
    const otherKeys = /does not exist|not found/i.test(err.message) ? ' The payment may have been started with different payment keys (for example test keys before the live ones were set).' : '';
    res.status(502).json({ error: `Could not check this payment with the payment provider (${err.message}).${otherKeys}` });
  }
};

// ---- Shipment with Shiprocket ----

const shippable = (order) => order.payment_status === 'paid' && order.status !== 'cancelled';

// Enters one of the shop's parcels (a group of shopShipments) in Shiprocket and keeps its ids. The
// first parcel keeps the order number; the others add -2, -3…
async function enter(order, groups, group, settings) {
  const index = groups.indexOf(group);
  const made = await shiprocket.createOrder(order, group.items, { weightGrams: group.weight || settings.default_weight, pickupLocation: group.location, ref: index ? `-${index + 1}` : '' });
  Object.assign(group, { shiprocket_order_id: made.orderId, shiprocket_shipment_id: made.shipmentId, awb: '', courier: '' });
  await saveShipment(order, groups, group.key, {});
}

// What the goods in a parcel were paid for
const valueOf = (items) => items.reduce((sum, item) => sum + item.price * item.quantity - (item.discount || 0), 0);

// Step 1: enter a parcel in Shiprocket. Nothing is charged yet. Sellers send their own products,
// so the shop ships only its own, one shipment per pickup point they are sent from, each picked up
// from that point's address in Shiprocket. { key } says which (the first not yet entered when left out).
exports.createShipment = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shippable(order)) return res.status(422).json({ error: 'Only a paid order that is not cancelled can be shipped' });
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  if (!groups.length) return res.status(422).json({ error: 'Every item in this order is sent by its seller, so there is nothing for the shop to ship' });
  const key = (req.body || {}).key;
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => !g.shiprocket_shipment_id);
  if (!group) return res.status(key ? 404 : 422).json({ error: key ? 'Nothing in this order is sent from that pickup point' : 'This order is already in Shiprocket' });
  if (manual(group)) return res.status(422).json({ error: `This parcel is already on its way ${group.method === 'direct' ? 'with your own delivery' : `with ${group.courier}`}` });
  if (group.shiprocket_shipment_id) return res.status(422).json({ error: groups.length > 1 ? 'This parcel is already in Shiprocket' : 'This order is already in Shiprocket' });
  try {
    await enter(order, groups, group, settings);
    res.json(await detail(await Order.findById(order.id)));
  } catch (err) {
    console.error('Shiprocket:', err.message);
    res.status(502).json({ error: err.message });
  }
};

// What each courier would charge to send this order, worked out from the order itself: one parcel
// per place it is sent from (the shop's pickup address, or a seller's), its weight from the
// products' own weights as they are now (the store's usual weight for a product without one), its
// value from what was paid for the goods, prepaid, to the order's PIN code. Answers { test, to,
// charged (what the customer paid for delivery), parcels: [{ from, items, weight, value, card }] },
// `card` as the rate calculator's (shiprocket.rateCard), or `error` when that parcel cannot be priced.
exports.rates = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shipping.PINCODE.test(order.pincode || '')) return res.status(422).json({ error: 'This order\'s delivery address has no 6-digit PIN code' });
  const missing = await shiprocket.configError();
  if (missing) return res.status(422).json({ error: missing });
  const settings = await Setting.all(order.store);
  const items = (await Order.items(order.id)).filter((item) => item.status !== 'cancelled');
  if (!items.length) return res.status(422).json({ error: 'This order has no items left to send' });

  // Each line with its product's weight now (the size bought, for a product with sizes)
  const lines = [];
  for (const item of items) {
    const found = item.product_id ? await Product.findById(item.product_id) : null;
    const sized = found ? Product.inSize(found, item.variant_id) || found : null;
    const weight = sized && sized.weight ? sized.weight : null;
    // Sent from the pickup point it was ordered from (the product's own now, for an older order)
    const pickupId = item.pickup_id !== undefined ? item.pickup_id : found ? found.pickup_id ?? null : null;
    lines.push({ item, qty: item.quantity, product: { name: item.name, unit: item.unit, seller_id: item.seller_id || null, weight, store: order.store, pickup_id: pickupId } });
  }
  // The shop's own parcels as they are booked (shopShipments), to say which can be booked from here
  const groups = await shopShipments(order, items, settings);
  const parcels = [];
  for (const { from, lines: held } of await shipping.parcelsOf(lines, settings)) {
    const grams = shipping.weightOf(held, settings);
    const value = valueOf(held.map((line) => line.item));
    const parcel = {
      from: { name: from.name, point: from.point, pickup_id: from.pickup_id, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
      items: held.map((line) => ({ name: line.item.name, unit: line.item.unit || '', qty: line.qty, weight: (line.product.weight || settings.default_weight) * line.qty, guessed: !line.product.weight })),
      weight: grams, value,
    };
    // One of the shop's: `key` books it with a courier chosen from its card (POST …/shipment/awb),
    // `booked` says with whom once it is
    if (!from.seller_id) {
      const group = groups.find((g) => g.pickup_id === (from.pickup_id ?? null)) || (groups.length === 1 ? groups[0] : null);
      if (group) {
        parcel.key = group.key;
        parcel.booked = sent(group) ? { method: group.method, awb: group.awb, courier: group.courier, courier_id: group.courier_id, charge: group.charge } : null;
      }
    }
    if (!shipping.PINCODE.test(from.pincode || '')) parcel.error = from.seller_id ? 'This seller has no pickup point yet' : 'The shop has no pickup point yet: add one in the seller panel, signed in with the shop’s own account';
    else {
      try {
        parcel.card = await shiprocket.rateCard({ from: from.pincode, to: order.pincode, grams, cod: false, value });
      } catch (err) {
        parcel.error = err.message;
      }
    }
    parcels.push(parcel);
  }
  // `test`: the rates are made up (no Shiprocket login); `testBooking`: booking only pretends
  res.json({ test: await shiprocket.madeUp(), testBooking: await shiprocket.isTest(), to: { pincode: order.pincode, city: order.city || '', state: order.state || '' }, charged: order.shipping || 0, parcels });
};

// Step 2: book a courier for one of the shop's parcels (Shiprocket charges for this) and ask for the
// pickup. { key } says which (the first entered but not booked when left out). { courier_id } books
// the courier chosen from the order's courier rates (a courier_company_id from rateCard), after
// checking it still serves the route, and enters the parcel in Shiprocket first when it is not yet;
// without it the parcel must be entered already and Shiprocket chooses the courier. The shop's
// items are marked shipped once every parcel of the shop's has its tracking number, and the order
// with them when nothing of a seller's is still to be sent.
exports.assignAwb = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shippable(order)) return res.status(422).json({ error: 'Only a paid order that is not cancelled can be shipped' });
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const { key, courier_id: chosen } = req.body || {};
  const courierId = chosen === undefined || chosen === null || chosen === '' ? null : Number(chosen);
  if (courierId !== null && !(Number.isInteger(courierId) && courierId > 0)) return res.status(422).json({ error: 'Choose a courier from the rates' });
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => g.shiprocket_shipment_id && !g.awb) || groups.find((g) => !sent(g));
  if (key && !group) return res.status(404).json({ error: 'Nothing in this order is sent from that pickup point' });
  if (group && manual(group)) return res.status(422).json({ error: `This parcel is already on its way ${group.method === 'direct' ? 'with your own delivery' : `with ${group.courier}`}` });
  if (!group || (!group.shiprocket_shipment_id && courierId === null)) return res.status(422).json({ error: 'Create the shipment in Shiprocket first' });
  if (group.awb) return res.status(422).json({ error: groups.length > 1 ? 'A courier is already booked for this parcel' : 'A courier is already booked for this order' });
  try {
    // The chosen courier's price for this parcel now, which also says it still serves the route
    let quote = null;
    if (courierId !== null) {
      if (!shipping.PINCODE.test(group.pincode || '')) return res.status(422).json({ error: 'This parcel\'s pickup point has no PIN code' });
      if (!shipping.PINCODE.test(order.pincode || '')) return res.status(422).json({ error: 'This order\'s delivery address has no 6-digit PIN code' });
      const card = await shiprocket.rateCard({ from: group.pincode, to: order.pincode, grams: group.weight || settings.default_weight, cod: false, value: valueOf(group.items) });
      quote = (card.couriers || []).find((c) => c.id === courierId);
      if (!quote) return res.status(422).json({ error: 'That courier does not serve this route now. Check the rates again and choose another.' });
      if (!group.shiprocket_shipment_id) await enter(order, groups, group, settings);
    }
    const booked = await shiprocket.assignAwb(group.shiprocket_shipment_id, courierId);
    Object.assign(group, { method: 'shiprocket', awb: booked.awb, courier: booked.courier || (quote ? quote.name : ''), courier_id: courierId, charge: quote ? quote.charge : null, sent_at: now() });
    await saveShipment(order, groups, group.key, {});
    await shopSent(order, groups);
    res.json(await detail(await Order.findById(order.id)));
  } catch (err) {
    console.error('Shiprocket:', err.message);
    res.status(502).json({ error: err.message });
  }
};

// The shop's own items are on their way once every parcel of the shop's is (its tracking number,
// or the shop delivering it itself); the order with them when nothing of a seller's is still to be
// sent. That is when the customer hears it has shipped, with every courier and tracking number.
async function shopSent(order, groups) {
  if (order.status === 'processing' && groups.every(sent)) await Order.setSellerItemsStatus(order.id, null, 'shipped');
}

const AWB = /^[A-Za-z0-9-]{4,40}$/;
// Sent without Shiprocket, for one of the shop's parcels ({ key }, the first not yet sent when
// left out). { method: 'direct' } the shop delivers it itself, with an optional { note } for the
// customer ("Our van brings it on Saturday"); { method: 'other', courier, awb, tracking_url } it
// went with a courier the shop booked itself, whose name and tracking number the customer is
// given (and the courier's tracking page, when given). Sent again, it corrects what was typed;
// the customer is not told twice.
exports.sendManually = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shippable(order)) return res.status(422).json({ error: 'Only a paid order that is not cancelled can be shipped' });
  const body = req.body || {};
  const method = body.method === 'direct' || body.method === 'other' ? body.method : null;
  if (!method) return res.status(422).json({ error: 'Choose your own delivery or another courier' });
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  if (!groups.length) return res.status(422).json({ error: 'Every item in this order is sent by its seller, so there is nothing for the shop to ship' });
  const group = body.key ? groups.find((g) => g.key === body.key) : groups.find((g) => !sent(g));
  if (!group) return res.status(body.key ? 404 : 422).json({ error: body.key ? 'Nothing in this order is sent from that pickup point' : 'Every parcel of this order is already on its way' });
  if (group.method === 'shiprocket' && group.awb) return res.status(422).json({ error: 'This parcel is already booked with a courier through Shiprocket' });

  const errors = {};
  const fields = { method, note: '', courier: '', awb: '', tracking_url: '' };
  if (method === 'direct') fields.note = text(body.note, 200);
  else {
    fields.courier = text(body.courier, 60);
    fields.awb = String(body.awb ?? '').replace(/\s+/g, '').toUpperCase();
    fields.tracking_url = text(body.tracking_url, 300);
    if (fields.courier.length < 2) errors.courier = 'Enter the courier\'s name';
    if (!AWB.test(fields.awb)) errors.awb = 'Enter the tracking (AWB) number: letters and digits, 4 to 40';
    if (fields.tracking_url && !/^https?:\/\/[^\s]+$/i.test(fields.tracking_url)) errors.tracking_url = 'Enter the address of the courier\'s tracking page, starting with https://';
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the shipment details', errors });

  // The Shiprocket ids stay, so a parcel entered there and then sent another way can be found there
  Object.assign(group, fields, { courier_id: null, charge: null, sent_at: group.sent_at || now() });
  await saveShipment(order, groups, group.key, {});
  await shopSent(order, groups);
  res.json(await detail(await Order.findById(order.id)));
};

// Where a parcel is, from the courier: ?awb= one of the order's tracking numbers (its first when
// left out). A courier the shop booked itself is not asked: its tracking page is given instead.
exports.trackShipment = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  const awbs = order ? Order.awbsOf(order) : [];
  const awb = req.query.awb || awbs[0];
  if (!awb || !awbs.includes(awb)) return res.status(404).json({ error: 'No tracking number for this order yet' });
  const other = Order.manualShipment(order, awb);
  if (other) return res.json(other);
  try {
    res.json(await shiprocket.track(awb));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};
