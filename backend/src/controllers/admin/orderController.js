const Order = require('../../models/orderModel');
const orderService = require('../../services/orderService');
const { ORDER_STATUSES } = require('../../utils/helpers');
const { readList, periodOf } = require('../../utils/listQuery');
const Setting = require('../../models/settingModel');
const Shipments = require('../../services/shipmentService');
const { adminMay } = require('../../middleware/auth');
const clearing = require('../../services/orderClearService');
const Customer = require('../../models/customerModel');
const Address = require('../../models/addressModel');
const Accounts = require('../../models/accountsModel');
const tax = require('../../services/taxService');
const { text, toMinor } = require('../../utils/helpers');

const who = (req) => req.admin.name || req.admin.email;

// The order :id, when this login may open it (a shop's own login: its shop's only), else null
const orderFor = async (req) => {
  const order = await Order.findById(Number(req.params.id));
  return adminMay(req, order) ? order : null;
};

// An order with all its lines, the shop's own parcels (`shipments`: what the admin sends), the
// sellers' (`seller_shipments`: what each seller sends, and how far they have got) and how the
// shop's can be sent (`sending`: Shipments.sendingFor)
const detail = async ({ invoice_suppliers, ...order }) => {
  const items = await Order.items(order.id);
  const settings = await Setting.all(order.store);
  // Each of the shop's parcels not yet on its way with how it is booked once the order is approved (`choice`)
  const shipments = (await Shipments.withChoices(order, await Shipments.shopShipments(order, items, settings), settings)).map(Shipments.shown);
  const sellerShipments = (await Shipments.sellersParcels(order, items)).map(Shipments.shown);
  return { ...order, items, shipments, seller_shipments: sellerShipments, sending: await Shipments.sendingFor(order.store), invoice: await Order.invoiceFor({ ...order, invoice_suppliers }, items) };
};

// ---- An order taken by phone, WhatsApp or at the counter, and sent by courier ----
// Admin › Offline sales › New sale › By courier (asked for on 30 Dec 2026: "Offline order also we can
// select exisitng customer and add address for them by admin", "We can do courier processing like
// online orders follow"). It is placed for one of the shop's customers, to an entry of their address
// book, already paid outside the website (cash, UPI, bank…), and from then on is an order like any
// other: approved, its courier chosen, booked, tracked and delivered on its page, the customer told
// at each step. Its money counts in the accounts with the other orders, and its goods leave stock
// as theirs do.
//
// The body: { customer_id, address_id, items: [{ id, variant, qty, price }] (price in rupees: the
// product's own when left empty), shipping (rupees: what the website would charge to that address
// when left empty), method (one of the accounts' payment methods), payment_ref, notes,
// whatsapp_updates }. Answers { refused: { status, error, errors } } when there is nothing to price,
// else the priced cart at the prices typed, with `errors` what is wrong with its lines (items.<n>),
// the address or the delivery charge, and `worked` the delivery charge the website would ask.
async function offlineCart(req) {
  const body = req.body || {};
  const customer = await Customer.findById(Number(body.customer_id));
  if (!customer || customer.store !== req.store) return { refused: { status: 422, error: 'Choose the customer', errors: { customer_id: 'Choose the customer' } } };
  const address = await Address.findForCustomer(Number(body.address_id), customer.id);
  if (!address) return { refused: { status: 422, error: 'Choose the address it goes to', errors: { address_id: 'Choose or add the address it goes to' } } };
  const delivery = Address.deliveryForOrder(address);
  const errors = {};
  const rows = [];
  (Array.isArray(body.items) ? body.items.slice(0, 50) : []).forEach((row, i) => {
    if (!row || !row.id) return;
    const id = Number(row.id);
    const variant = row.variant === undefined || row.variant === null || row.variant === '' ? null : Number(row.variant);
    const qty = Number(String(row.qty ?? '').trim());
    const typed = String(row.price ?? '').trim();
    const price = typed === '' ? null : toMinor(typed);
    if (rows.some((other) => other.id === id && other.variant === variant)) errors[`items.${i}`] = 'Already on the order: change the quantity there';
    else if (!Number.isInteger(qty) || qty < 1) errors[`items.${i}`] = 'Enter how many';
    else if (typed !== '' && !price) errors[`items.${i}`] = 'Enter the price each';
    else rows.push({ i, id, variant, qty, price });
  });
  if (!rows.length && !Object.keys(errors).length) return { refused: { status: 422, error: 'Add what was sold', errors: { items: 'Add what was sold' } } };
  const cart = await orderService.priceCart(rows.map(({ id, variant, qty }) => ({ id, variant, qty })), delivery.pincode, req.store, { customerId: customer.id });
  const rowOf = (id, variant) => rows.find((row) => row.id === id && row.variant === (variant ?? null));
  for (const change of cart.changes) {
    const row = rowOf(change.id, change.variant_id);
    if (row) errors[`items.${row.i}`] = change.why === 'fewer' ? `Only ${change.kept} in stock` : change.why === 'out_of_stock' ? 'Out of stock' : 'Not for sale now';
  }
  // The prices typed, each line's tax on what it now costs
  const settings = await Setting.all(req.store);
  for (const line of cart.lines) {
    const row = rowOf(line.product.id, line.product.variant_id);
    if (row && row.price) {
      line.product = { ...line.product, price: row.price };
      line.total = row.price * line.qty;
    }
    line.tax = tax.taxOn(line.total - line.discount, line.tax_rate, settings.tax_inclusive);
  }
  cart.subtotal = cart.lines.reduce((sum, line) => sum + line.total, 0);
  cart.tax = cart.lines.reduce((sum, line) => sum + line.tax, 0);
  // The delivery charge typed, else the website's
  const worked = cart.shipping ?? null;
  const typedShipping = String(body.shipping ?? '').trim();
  if (typedShipping !== '') {
    const charge = toMinor(typedShipping);
    if (charge === null) errors.shipping = 'Enter the delivery charge in rupees, or leave it empty';
    else cart.shipping = charge;
  } else if (cart.delivery.serviceable === false) {
    errors.address_id = `${cart.delivery.message}. Choose another address, or type a delivery charge to send it yourself.`;
  } else if (worked === null) {
    errors.shipping = 'The delivery charge could not be worked out: type it';
  }
  cart.total = cart.subtotal - (cart.discount || 0) + (cart.shipping || 0) + (settings.tax_inclusive ? 0 : cart.tax);
  return { customer, delivery, billing: Address.billingForOrder(address), cart, worked, errors };
}

// The order's figures as the form shows them while it is filled in
const quoted = ({ cart, worked, errors }) => ({
  lines: cart.lines.map((line) => ({
    id: line.product.id, variant_id: line.product.variant_id ?? null, name: line.product.name, unit: line.product.unit || '',
    price: line.product.price, qty: line.qty, tax_rate: line.tax_rate, tax: line.tax, total: line.total,
  })),
  subtotal: cart.subtotal, tax: cart.tax, tax_inclusive: !!cart.tax_inclusive, tax_label: cart.tax_label || '',
  shipping: cart.shipping ?? null, worked, courier: (cart.delivery && cart.delivery.courier) || '', free_for: (cart.delivery && cart.delivery.free_for) || null,
  total: cart.total, errors,
});

// What the order comes to, as it is filled in: the lines at the prices typed, the delivery charge and
// the total, and `errors` (what has to change before it can be placed)
exports.offlineQuote = async (req, res) => {
  const found = await offlineCart(req);
  if (found.refused) {
    const { status, ...answer } = found.refused;
    return res.status(status).json(answer);
  }
  res.json(quoted(found));
};

// Places the order, paid: its goods leave stock and the customer is sent its confirmation. Answers the order.
exports.createOffline = async (req, res) => {
  const body = req.body || {};
  const found = await offlineCart(req);
  if (found.refused) {
    const { status, ...answer } = found.refused;
    return res.status(status).json(answer);
  }
  const { customer, delivery, billing, cart, errors } = found;
  if (!Accounts.METHODS[body.method]) errors.method = 'Choose how it was paid';
  if (Object.keys(errors).length) return res.status(422).json({ error: Object.values(errors)[0], errors });
  const shop = await Setting.all(req.store);
  const order = await Order.create({
    store: req.store, customer, delivery, billing, notes: text(body.notes, 500), cart: await orderService.addCommission(cart, req.store),
    currency: shop.currency, provider: 'offline', paymentMode: null, whatsappUpdates: body.whatsapp_updates !== false,
  });
  await Order.markOffline(order.id, { method: body.method, ref: text(body.payment_ref, 80), by: who(req) });
  await Order.markPaid(order.id);
  res.status(201).json(await Order.findById(order.id));
};

// The orders of the shop being managed (req.store) under ?filter (see Order.FILTERS), or with
// ?customer=<id> all of one customer's orders (in the shop being managed only, for a shop's own login). ?q searches them; with ?page (and ?limit) the
// answer is one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => {
  const customer = Number(req.query.customer) || null;
  // ?lines=1: with each order's lines (downloading the list); ?from and ?to: placed on those days
  res.json(await Order.search({ filter: req.query.filter, store: req.store, customer, onlyStore: !!req.shopOnly, lines: req.query.lines === '1', period: periodOf(req.query) }, readList(req.query)));
};

// { total, paid, processing, ready, shipped, delivered, cancelled, unpaid, processingValue, readyValue, unpaidValue, currency }
exports.counts = async (req, res) => res.json({ ...await Order.filterCounts(req.store), currency: (await Setting.all(req.store)).currency });

// The test orders of the shop being managed (orderClearService.isTest), newest first, as listed before
// deleting them: [{ id, order_no, customer_name, total, currency, status, payment_status, created_at,
// parcels: tracking numbers of parcels booked for real }]
exports.testOrders = async (req, res) => res.json((await clearing.testOrders(req.store)).reverse().map((order) => ({
  id: order.id, order_no: order.order_no, customer_name: order.customer_name, total: order.total, currency: order.currency,
  status: order.status, payment_status: order.payment_status, created_at: order.created_at, parcels: clearing.realParcels(order),
})));

const ONLY_TEST = 'Only test orders can be deleted. This one was not paid with the payment gateway’s test keys, so it stays, with its invoice.';
// What deleting answers: the order numbers deleted, and a note when order numbers start again from 1
const deleted = (done) => ({ ok: true, removed: done.removed, ...(done.restarted ? { note: 'No order is left, so order numbers start again from 1.' } : {}) });

// Deletes one test order (from its page or its row in the list); any other order is refused
exports.removeTest = async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!clearing.isTest(order)) return res.status(422).json({ error: ONLY_TEST });
  res.json(deleted(await clearing.removeTests(order.store, [order.id])));
};

// Deletes the shop's test orders that were listed (`ids`, from testOrders); others are left
exports.removeTests = async (req, res) => {
  const ids = Array.isArray((req.body || {}).ids) ? req.body.ids.map(Number).filter(Number.isInteger) : [];
  if (!ids.length) return res.status(422).json({ error: 'Choose the test orders to delete' });
  const done = await clearing.removeTests(req.store, ids);
  if (!done.removed.length) return res.status(404).json({ error: 'None of these is a test order of this shop any more' });
  res.json(deleted(done));
};

exports.show = async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(await detail(order));
};

exports.setStatus = async (req, res) => {
  const order = await orderFor(req);
  const status = (req.body || {}).status;
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!ORDER_STATUSES.includes(status) || status === 'awaiting_payment') {
    return res.status(422).json({ error: 'Choose a valid status' });
  }
  if (order.payment_status !== 'paid' && status !== 'cancelled') {
    return res.status(422).json({ error: 'An unpaid order can only be cancelled' });
  }
  // Placed → approved (ready for shipment) → shipped → delivered, or cancelled (Order.refusedMove)
  const refused = Order.refusedMove(order, status);
  if (refused) return res.status(422).json({ error: refused });
  const approving = status === 'ready' && order.status === 'processing';
  await Order.setStatus(order, status);
  // Approved from its page with { book: true }: the shop's parcels are booked as chosen there, each
  // with its pickup asked for (`booking`: [{ key, method, booked, error }])
  const booking = approving && (req.body || {}).book === true ? await Shipments.bookChosen(await Order.findById(order.id)) : null;
  res.json({ ...(await detail(await Order.findById(order.id))), ...(booking ? { booking } : {}) });
};

// Ask the payment provider again, for orders where the customer paid but never came back to the site
exports.verifyPayment = async (req, res) => {
  const order = await orderFor(req);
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

// ---- Shipment (services/shipmentService.js) ----

// Runs one of the shipment service's actions on the order, then answers with the order as it is now
const act = (work) => async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    await work(order, req.body || {});
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    return res.status(err.status).json({ error: err.message, ...(err.errors ? { errors: err.errors } : {}) });
  }
  res.json(await detail(await Order.findById(order.id)));
};

// Step 1: enter one of the shop's parcels in Shiprocket ({ key }: which; nothing is charged yet)
exports.createShipment = act((order, body) => Shipments.createShipment(order, body.key, body.pickup_id));

// How one of the shop's parcels is booked once the order is approved ({ key, method, courier_id,
// courier, pickup_id, location }; no method: the shop's way), chosen before approving it
exports.chooseShipping = act((order, body) => Shipments.choose(order, body));

// The packed weight and box of one of the shop's parcels ({ key, weight (grams), length, breadth,
// height (cm) }), entered before it is booked: its courier rates and its booking use them
exports.packParcel = act((order, body) => Shipments.pack(order, body));

// The courier booking of one of the shop's parcels cancelled ({ key, here_only: cancelled in the
// courier's own panel already }), so it can be booked again
exports.cancelBooking = act((order, body) => Shipments.cancelBooking(order, body));

// A parcel booked with a delivery partner given the tracking number of a booking made in the
// partner's own panel instead ({ key, awb, tell: email the customer the new one })
exports.changeTracking = act((order, body) => Shipments.changeTracking(order, body));

// Step 2: book a courier for one of the shop's parcels ({ key, courier_id }), charged to the
// shop's Shiprocket wallet
exports.assignAwb = act((order, body) => Shipments.bookCourier(order, body));

// Sent without Shiprocket: by the shop itself ({ method: 'direct', note }) or with a courier the
// shop booked itself ({ method: 'other', courier, awb, tracking_url })
exports.sendManually = act((order, body) => Shipments.sendManually(order, body, null));

// Booked directly with a delivery partner ({ partner: 'delhivery', key: which parcel }), on
// the shop's own account with it
exports.bookDirect = act((order, body) => Shipments.bookDirect(order, body));

// The shipping label of one of the order's parcels booked with a delivery partner (?awb=), a PDF to print
exports.partnerLabel = async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    const awb = String(req.query.awb || '');
    const label = await Shipments.partnerLabel(order, awb);
    res.type(label.type).set('Content-Disposition', `inline; filename="label-${awb.replace(/[^A-Za-z0-9-]/g, '')}.pdf"`).send(label.data);
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};

// What each courier would charge to send this order, parcel by parcel
exports.rates = async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    res.json(await Shipments.rates(order));
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};

// Where a parcel is, from the courier: ?awb= one of the order's tracking numbers (its first when
// left out). A courier booked directly is not asked: its tracking page is given instead.
exports.trackShipment = async (req, res) => {
  const order = await orderFor(req);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    res.json(await Shipments.track(order, req.query.awb));
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};
