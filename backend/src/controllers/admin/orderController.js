const Order = require('../../models/orderModel');
const orderService = require('../../services/orderService');
const { ORDER_STATUSES } = require('../../utils/helpers');
const Setting = require('../../models/settingModel');
const shiprocket = require('../../services/shiprocketService');

const detail = async (order) => ({ ...order, items: await Order.items(order.id), invoice: Order.invoiceOf(order) });

// The orders of the shop being managed (req.store)
exports.list = async (req, res) => res.json(await Order.list(req.query.filter, req.store));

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
    res.json(await detail(await orderService.refreshPayment(order)));
  } catch (err) {
    console.error('Could not check payment:', err.message);
    res.status(502).json({ error: 'Could not reach the payment provider' });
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
  // Picked up from the address of the shop the order was placed in
  const settings = await Setting.all(order.store);
  try {
    const made = await shiprocket.createOrder(order, await Order.items(order.id), { weightGrams: order.weight || settings.default_weight, pickupLocation: settings.pickup_location });
    await Order.setShipment(order.id, { shiprocket_order_id: made.orderId, shiprocket_shipment_id: made.shipmentId });
    res.json(await detail(await Order.findById(order.id)));
  } catch (err) {
    console.error('Shiprocket:', err.message);
    res.status(502).json({ error: err.message });
  }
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
