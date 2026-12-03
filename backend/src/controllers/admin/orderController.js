const Order = require('../../models/orderModel');
const orderService = require('../../services/orderService');
const { ORDER_STATUSES } = require('../../utils/helpers');
const { readList } = require('../../utils/listQuery');
const Setting = require('../../models/settingModel');
const Product = require('../../models/productModel');
const shiprocket = require('../../services/shiprocketService');
const shipping = require('../../services/shippingService');

const detail = async ({ invoice_suppliers, ...order }) => {
  const items = await Order.items(order.id);
  return { ...order, items, invoice: await Order.invoiceFor({ ...order, invoice_suppliers }, items) };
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

// Step 1: enter the order in Shiprocket. Nothing is charged yet.
exports.createShipment = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shippable(order)) return res.status(422).json({ error: 'Only a paid order that is not cancelled can be shipped' });
  if (order.shiprocket_shipment_id) return res.status(422).json({ error: 'This order is already in Shiprocket' });
  // Picked up from the address of the shop the order was placed in. Sellers send their own
  // products, so only the shop's own go in this shipment, at the weight of the shop's parcel.
  const settings = await Setting.all(order.store);
  const items = await Order.items(order.id);
  const ours = items.filter((item) => !item.seller_id);
  if (!ours.length) return res.status(422).json({ error: 'Every item in this order is sent by its seller, so there is nothing for the shop to ship' });
  const shopParcel = (order.parcels || []).find((p) => !p.from || !p.from.seller_id);
  const weightGrams = ours.length === items.length ? order.weight : (shopParcel && shopParcel.weight) || order.weight;
  try {
    const made = await shiprocket.createOrder(order, ours, { weightGrams: weightGrams || settings.default_weight, pickupLocation: settings.pickup_location });
    await Order.setShipment(order.id, { shiprocket_order_id: made.orderId, shiprocket_shipment_id: made.shipmentId });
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
  const missing = shiprocket.configError();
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
    lines.push({ item, qty: item.quantity, product: { name: item.name, unit: item.unit, seller_id: item.seller_id || null, weight } });
  }
  const parcels = [];
  for (const { from, lines: held } of await shipping.parcelsOf(lines, settings)) {
    const grams = shipping.weightOf(held, settings);
    const value = held.reduce((sum, line) => sum + line.item.price * line.qty - (line.item.discount || 0), 0);
    const parcel = {
      from: { name: from.name, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
      items: held.map((line) => ({ name: line.item.name, unit: line.item.unit || '', qty: line.qty, weight: (line.product.weight || settings.default_weight) * line.qty, guessed: !line.product.weight })),
      weight: grams, value,
    };
    if (!shipping.PINCODE.test(from.pincode || '')) parcel.error = from.seller_id ? 'This seller has no pickup PIN code yet' : 'The shop has no pickup PIN code yet: add it under Settings › Shipping';
    else {
      try {
        parcel.card = await shiprocket.rateCard({ from: from.pincode, to: order.pincode, grams, cod: false, value });
      } catch (err) {
        parcel.error = err.message;
      }
    }
    parcels.push(parcel);
  }
  res.json({ test: shiprocket.TEST, to: { pincode: order.pincode, city: order.city || '', state: order.state || '' }, charged: order.shipping || 0, parcels });
};

// Step 2: book a courier (Shiprocket charges for this) and ask for the pickup. The order
// gets its tracking number and is marked shipped.
exports.assignAwb = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!shippable(order)) return res.status(422).json({ error: 'Only a paid order that is not cancelled can be shipped' });
  if (!order.shiprocket_shipment_id) return res.status(422).json({ error: 'Create the shipment in Shiprocket first' });
  if (order.awb) return res.status(422).json({ error: 'A courier is already booked for this order' });
  try {
    const booked = await shiprocket.assignAwb(order.shiprocket_shipment_id);
    await Order.setShipment(order.id, { awb: booked.awb, courier: booked.courier });
    if (order.status === 'processing') await Order.setStatus(order, 'shipped');
    res.json(await detail(await Order.findById(order.id)));
  } catch (err) {
    console.error('Shiprocket:', err.message);
    res.status(502).json({ error: err.message });
  }
};

// Where the parcel is, from the courier
exports.trackShipment = async (req, res) => {
  const order = await Order.findById(Number(req.params.id));
  if (!order || !order.awb) return res.status(404).json({ error: 'No tracking number for this order yet' });
  try {
    res.json(await shiprocket.track(order.awb));
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};
