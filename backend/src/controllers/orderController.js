// Checkout, order pages and payment
const Address = require('../models/addressModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const payments = require('../services/paymentService');
const orderService = require('../services/orderService');
const ordering = require('../services/orderingService');
const shipments = require('../services/shipmentService');
const { storeUrl } = require('../config/sites');
const meta = require('../services/metaService');
const { forCustomer } = require('../services/invoiceService');
const { timeIn } = require('../config/db');
const { text } = require('../utils/helpers');

async function publicOrder(order) {
  const { id, order_no, token, customer_name, email, phone, address, city, state, pincode,
    billing_name, billing_phone, billing_address, billing_city, billing_state, billing_pincode,
    notes, subtotal, shipping, total, tax, tax_inclusive, tax_label, currency, status, payment_status, payment_provider, payment_mode = null, created_at, paid_at, awb, courier, discount = 0, coupon_code = '', parcels = [] } = order;
  // The store's commission on a line is between the store and the seller
  const items = (await Order.items(order.id)).map(({ commission, ...line }) => line);
  return { id, order_no, token, customer_name, email, phone, address, city, state, pincode,
    billing_name, billing_phone, billing_address, billing_city, billing_state, billing_pincode,
    notes, subtotal, shipping, total, tax, tax_inclusive, tax_label, currency, status, payment_status, payment_provider, created_at, paid_at, awb, courier, discount, coupon_code,
    // A test order: paid, if at all, with the gateway's test keys, so no real money was taken
    test: payment_mode === 'test',
    // An order the shop took itself (Offline sales › By courier): how it was paid (cash, upi, bank…)
    paid_with: order.channel === 'offline' ? order.paid_with || 'cash' : '',
    // While it waits to be paid: when it is cancelled if it still is not. Once cancelled for that,
    // cancel_reason is 'unpaid'.
    pay_by: status === 'awaiting_payment' && payment_status === 'unpaid' ? order.pay_by || null : null,
    pay_within: orderService.PAY_WITHIN_MINUTES, cancel_reason: status === 'cancelled' ? order.cancel_reason || '' : '',
    // How delivery was worked out: one parcel per place it is sent from
    parcels,
    // The parcels on their way so far, the shop's and then the sellers' (`seller`): booked with a
    // courier (its name and tracking number, and its tracking page for a courier booked directly),
    // or delivered by hand
    shipments: (order.shipments || []).filter((x) => x.awb || x.method === 'direct').map((x) => ({
      method: x.method || 'shiprocket', awb: x.awb || '', courier: x.courier || '', point: x.point || '', tracking_url: x.tracking_url || '', note: x.note || '',
      ...(x.seller_id ? { seller: true } : {}),
    })),
    // The invoice is theirs once their delivery is booked; the shop has it from approval
    items, invoice: forCustomer(order) ? await Order.invoiceFor(order, items) : null };
}

const PAYMENT_START_FAILED = { error: 'We could not start the card payment. Please try again.' };
// While the shopper cannot order (online orders switched off, or payments still in test, and they
// are not one of the admin's test customers: orderingService): nothing can be ordered or paid
// for, whatever the browser shows. `closed` lets the shop say so in its own words.
const ORDERS_CLOSED = { error: 'Online ordering opens soon. Your cart is saved: please check back shortly.', closed: true };

// Requires a signed-in customer (see routes). The customer picks one entry from their own
// address book; it carries both the delivery address and the billing address.
exports.checkout = async (req, res) => {
  if (!(await ordering.canOrder(req.customer, req.store))) return res.status(503).json(ORDERS_CLOSED);
  const body = req.body || {};
  const address = await Address.findForCustomer(Number(body.address_id), req.customer.id);
  if (!address) {
    return res.status(422).json({ error: 'Choose an address for this order', errors: { address_id: 'Choose an address for this order' } });
  }
  const delivery = Address.deliveryForOrder(address);
  const billing = Address.billingForOrder(address);

  // Delivery is priced to the address the order is going to, whatever the browser showed
  const cart = await orderService.priceCart(body.items, delivery.pincode, req.store, { coupon: text(body.coupon, 40), customerId: req.customer.id });
  // (sent back without the shop's own business: orderService.forShoppers)
  if (!cart.lines.length) return res.status(409).json({ error: 'Your cart is empty', cart: orderService.forShoppers(cart) });
  // A code that no longer applies (expired, used up, already used by this shopper) is not dropped
  // silently: the shopper sees why, and the total without it
  if (cart.coupon && !cart.coupon.valid) return res.status(409).json({ error: cart.coupon.message, errors: { coupon: cart.coupon.message }, cart: orderService.forShoppers(cart) });
  if (cart.adjusted) {
    return res.status(409).json({ error: 'Some items in your cart are no longer available in the quantity you chose. Please review your cart.', cart: orderService.forShoppers(cart) });
  }

  if (cart.delivery.pending) {
    const message = 'This address has no PIN code. Please edit it and add one.';
    return res.status(422).json({ error: message, errors: { address_id: message } });
  }
  if (cart.delivery.serviceable === false) {
    const message = `${cart.delivery.message}. Please choose another address.`;
    return res.status(422).json({ error: message, errors: { address_id: message } });
  }

  const configError = await payments.configError(req.store);
  if (configError) {
    console.error(`Payment not configured: ${configError}`);
    return res.status(503).json({ error: 'Card payment is not available right now. Please try again later.' });
  }

  const shop = await Setting.all(req.store);
  const order = await Order.create({
    store: req.store, customer: req.customer, delivery, billing, notes: text(body.notes, 500), cart: await orderService.addCommission(cart, req.store),
    currency: shop.currency, provider: payments.PROVIDER, paymentMode: await payments.mode(req.store),
    // Order updates on WhatsApp too, unless they untick it at checkout
    whatsappUpdates: body.whatsapp_updates !== false,
    // For its purchase event to Meta, when the shop has a Meta Pixel
    browser: shop.meta_pixel_id ? meta.browserOf(req, storeUrl(req.store, req)) : null,
  });
  try {
    // The customer comes back to the shop the order was placed in
    const url = await orderService.startPayment(order, storeUrl(order.store, req));
    res.json({ token: order.token, url });
  } catch (err) {
    console.error('Could not start payment:', err.message);
    await Order.setStatus(order, 'cancelled');
    res.status(502).json(PAYMENT_START_FAILED);
  }
};

// Anyone with the order link can see the order; loading it re-checks an unpaid payment, also for
// a day after it was cancelled for not being paid in time (a payment already under way then may
// still have gone through: it brings the order back)
exports.show = async (req, res) => {
  let order = await Order.findByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const lapsedLately = order.status === 'cancelled' && order.cancel_reason === 'unpaid' && order.cancelled_at > timeIn(-24 * 60);
  if (order.payment_status === 'unpaid' && (order.status !== 'cancelled' || lapsedLately)) {
    try {
      order = await orderService.refreshPayment(order);
    } catch (err) {
      console.error('Could not check payment:', err.message);
    }
  }
  res.json(await publicOrder(order));
};

// Where a parcel is, for anyone with the order link: ?awb= one of the order's tracking numbers
// (its first when left out)
exports.track = async (req, res) => {
  const order = await Order.findByToken(req.params.token);
  const awbs = order ? Order.awbsOf(order) : [];
  const awb = req.query.awb || awbs[0];
  if (!awb || !awbs.includes(awb)) return res.status(404).json({ error: 'No tracking for this order yet' });
  // A courier the shop booked itself: its own tracking page
  const other = Order.manualShipment(order, awb);
  if (other) return res.json(other);
  try {
    // With the delivery partner it was booked with directly (Delhivery), else the Shiprocket
    // account it was entered in
    res.json(await shipments.track(order, awb));
  } catch (err) {
    res.status(502).json({ error: 'Tracking is not available right now. Please try again later.' });
  }
};

// Retry payment for an order that was not paid. Only the customer who placed it may pay.
exports.pay = async (req, res) => {
  const order = await Order.findByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.customer_id !== req.customer.id) {
    return res.status(403).json({ error: 'This order belongs to a different account' });
  }
  if (order.payment_status === 'paid' || order.status === 'cancelled') {
    return res.status(400).json({ error: 'This order cannot be paid' });
  }
  if (!(await ordering.canOrder(req.customer, order.store))) return res.status(503).json(ORDERS_CLOSED);
  try {
    res.json({ url: await orderService.startPayment(order, storeUrl(order.store, req)) });
  } catch (err) {
    console.error('Could not start payment:', err.message);
    res.status(502).json(PAYMENT_START_FAILED);
  }
};

// Test-mode payment page backend. Only routed when PAYMENT_PROVIDER=mock.
exports.mockPay = async (req, res) => {
  const order = await Order.findByToken(req.params.token);
  if (!order || order.status === 'cancelled') return res.status(404).json({ error: 'Order not found' });
  // The order's own customer decides (a test customer can pay while orders are closed)
  if (!(await ordering.canOrder({ email: order.email }, order.store))) return res.status(503).json(ORDERS_CLOSED);
  await Order.setMockPaid(order.id);
  res.json(await publicOrder(await orderService.refreshPayment(await Order.findById(order.id))));
};

// Payment provider notifications. The body is only used to find the order; the payment
// itself is confirmed with the provider before anything is marked paid.
exports.webhook = async (req, res) => {
  const order = await Order.findByToken(payments.tokenFromWebhook(req.body));
  if (order) await orderService.refreshPayment(order);
  res.json({ received: true });
};
