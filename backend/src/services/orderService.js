// Order workflow that spans several models and the payment gateway.
const Product = require('../models/productModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const payments = require('./paymentService');
const tax = require('./taxService');
const Seller = require('../models/sellerModel');
const Customer = require('../models/customerModel');
const shipping = require('./shippingService');
const coupons = require('./couponService');
const { timeIn } = require('../config/db');

// Prices a cart sent by the browser ([{ id, variant, qty }]: `variant` is the pack size, for a
// product that has sizes) from the database, dropping items that are no longer for sale and
// capping quantities at the available stock. `adjusted` tells the caller the result differs from
// what was sent, and `changes` what changed, so the shopper is told which items:
// [{ id, variant_id, name, unit, slug, image, wanted, kept, why }], `why` 'out_of_stock' (taken
// out), 'fewer' (only `kept` left) or 'not_sold' (no longer for sale). Each size of a product is a
// line of its own.
// Every line carries its tax; when listed prices do not include tax, it is added to the total.
// `pincode` is where it is going, for the delivery charge. With live courier rates and no
// pincode yet, `shipping` is null and the total is without delivery; `delivery` says where
// things stand (see shippingService.quote). Only products of `store`, the shop being bought from, count.
// `coupon` is a discount code (couponService): `coupon` in the answer says whether it applies and
// why not; `discount` is what it takes off the goods. `customerId` is the signed-in shopper.
async function priceCart(items, pincode, store = 'agro', { coupon = '', customerId = null } = {}) {
  const settings = await Setting.all(store);
  const wanted = new Map();
  let adjusted = false;

  for (const item of Array.isArray(items) ? items.slice(0, 100) : []) {
    const id = Number(item && item.id);
    const qty = parseInt(item && item.qty, 10);
    const typed = item && item.variant !== undefined && item.variant !== null && item.variant !== '';
    const variant = typed ? Number(item.variant) : null;
    if (Number.isInteger(id) && qty > 0 && (variant === null || Number.isInteger(variant))) {
      const key = `${id}:${variant ?? ''}`;
      wanted.set(key, { id, variant, qty: ((wanted.get(key) || {}).qty || 0) + qty });
    } else adjusted = true;
  }

  const lines = [];
  const changes = [];
  const change = (product, values) => changes.push({
    id: product.id, variant_id: product.variant_id ?? null, name: product.name, unit: product.unit || '', slug: product.slug || '', image: product.image || null, ...values,
  });
  for (const { id, variant, qty: quantity } of wanted.values()) {
    const found = await Product.findActiveById(id, store);
    // A product with sizes is bought in one of them (a size no longer sold drops out)
    const product = found && Product.inSize(found, variant);
    if (!product) {
      adjusted = true;
      // Named when it is still known (switched off, or a size taken away), so the shopper sees what went
      const known = found || await Product.findById(id);
      if (known && known.store === store) change(known, { variant_id: variant, wanted: quantity, kept: 0, why: 'not_sold', ...(variant !== null ? { unit: '' } : {}), ...(found ? {} : { slug: '' }) });
      continue;
    }
    if (product.stock < 1) {
      adjusted = true;
      change(product, { wanted: quantity, kept: 0, why: 'out_of_stock' });
      continue;
    }
    const qty = Math.min(quantity, product.stock);
    if (qty !== quantity) {
      adjusted = true;
      change(product, { wanted: quantity, kept: qty, why: 'fewer' });
    }
    lines.push({ product, qty, total: product.price * qty, tax_rate: tax.rateFor(product, settings), discount: 0, tax: 0 });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);

  // The discount code, spread over the lines in proportion to what they cost, so each line's tax
  // is on what is actually paid for it
  let discount = 0;
  let couponResult = null;
  if (String(coupon || '').trim()) {
    const result = await coupons.evaluate(coupon, { store, subtotal, customerId, currency: settings.currency });
    couponResult = { code: result.code, valid: result.ok && subtotal > 0, message: subtotal > 0 ? result.message : 'Your cart is empty', discount: result.ok ? result.discount : 0 };
    if (couponResult.valid) discount = result.discount;
  }
  let left = discount;
  lines.forEach((line, i) => {
    const share = !discount ? 0 : i === lines.length - 1 ? left : Math.min(left, Math.round((discount * line.total) / subtotal));
    line.discount = share;
    left -= share;
    line.tax = tax.taxOn(line.total - line.discount, line.tax_rate, settings.tax_inclusive);
  });

  const goods = subtotal - discount;
  // Free whatever it comes to for everyone, or for this customer (shippingService.freeFor)
  const customer = customerId ? await Customer.findById(customerId) : null;
  const delivery = await shipping.quote({ subtotal: goods, lines, pincode, freeFor: shipping.freeFor(settings, customer) }, settings);
  const taxTotal = lines.reduce((sum, l) => sum + l.tax, 0);
  return {
    lines, subtotal, discount, coupon: couponResult, adjusted, changes, delivery,
    shipping: delivery.charge, weight: shipping.weightOf(lines, settings),
    tax: taxTotal, tax_inclusive: settings.tax_inclusive, tax_label: settings.tax_label,
    total: goods + (delivery.charge || 0) + (settings.tax_inclusive ? 0 : taxTotal),
  };
}

// The priced cart as shoppers are sent it: its products without the shop's own business
// (productModel.forShoppers)
const forShoppers = (cart) => ({ ...cart, lines: cart.lines.map((line) => ({ ...line, product: Product.forShoppers(line.product) })) });

// Works out the store's commission on every line that belongs to a seller, at the seller's own
// rate or the usual one of the shop the order is placed in, and the GST the store adds on it
// (`commission_gst`, at the shop's rate: both come off what the seller is paid). Done when the
// order is placed, not while the cart is priced, so shoppers are never sent it.
async function addCommission(cart, store) {
  const settings = await Setting.all(store);
  const usual = settings.commission_rate;
  for (const line of cart.lines) {
    const seller = line.product.seller_id && await Seller.findById(line.product.seller_id);
    const rate = seller ? (seller.commission_rate === null ? usual : seller.commission_rate) : 0;
    line.commission = Math.round((line.total * rate) / 100);
    line.commission_gst = Math.round((line.commission * (settings.commission_gst_rate || 0)) / 100);
  }
  return cart;
}

// Asks the payment provider about an unpaid order and records the payment if it went through.
async function refreshPayment(order) {
  return (await checkPayment(order)).order;
}

// The same, also saying why the order is still not paid: { order, note }
async function checkPayment(order) {
  if (order.payment_status === 'paid') return { order, note: '' };
  const { paid, note } = await payments.check(order);
  if (paid) await Order.markPaid(order.id);
  return { order: await Order.findById(order.id), note };
}

// How long a customer has to pay once a payment starts. An order still unpaid after that is
// checked with the payment provider one last time and, if not paid, cancelled.
const PAY_WITHIN_MINUTES = 15;

// Closes the order's payment page so nothing more can be paid on it (Razorpay's link is
// cancelled), then asks the provider whether it was paid before that, and marks it paid if so.
// Answers whether it was paid. Throws when the provider cannot be asked.
async function closePayment(order) {
  if (order.payment_ref) {
    try {
      await payments.cancel(order);
    } catch {
      // Already paid, expired or cancelled: the check below says which
    }
  }
  const { paid } = await payments.check(order);
  if (paid) await Order.markPaid(order.id);
  return paid;
}

// Starts a new hosted payment for an order and returns the URL to send the customer to. A payment
// page opened before is closed first, so the order can only be paid on the one it is checked with;
// if it turns out to be paid already, the URL is the order's own page.
async function startPayment(order, baseUrl) {
  if (order.payment_ref && (await closePayment(order))) return `${baseUrl}/order/${order.token}`;
  const payment = await payments.create(order, await Order.items(order.id), baseUrl);
  if (!payment.url) throw new Error('Payment provider did not return a payment page');
  // The order remembers test or live and whose keys (its shop's own or the shared ones), so the
  // payment is checked with the same keys later; and the time to pay starts again
  await Order.setPaymentRef(order.id, payment.ref, payments.PROVIDER, payment.mode, timeIn(PAY_WITHIN_MINUTES), payment.account);
  return payment.url;
}

// Unpaid orders whose time to pay is up. Each one's payment page is closed and the provider asked
// one last time: a paid order goes through, the others are cancelled. An order the provider cannot
// be asked about waits for the next round (said once on the console). Answers how many it cancelled.
const unreachable = new Set();
async function cancelLapsed() {
  let cancelled = 0;
  for (const order of await Order.lapsedUnpaid(PAY_WITHIN_MINUTES)) {
    try {
      if (await closePayment(order)) continue;
    } catch (err) {
      if (!unreachable.has(order.id)) console.error(`Order ${order.order_no}: could not check its payment before cancelling it, will try again: ${err.message}`);
      unreachable.add(order.id);
      continue;
    }
    unreachable.delete(order.id);
    if (await Order.cancelUnpaid(order.id)) cancelled += 1;
  }
  return cancelled;
}

// Runs cancelLapsed every `seconds` while the server runs (one round at a time)
function watchUnpaid(seconds = 60) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    try {
      const cancelled = await cancelLapsed();
      if (cancelled) console.log(`Cancelled ${cancelled} order(s) not paid within ${PAY_WITHIN_MINUTES} minutes`);
    } catch (err) {
      console.error('Could not cancel unpaid orders:', err.message);
    }
    running = false;
  }, seconds * 1000);
  timer.unref();
}

module.exports = { PAY_WITHIN_MINUTES, priceCart, forShoppers, addCommission, refreshPayment, checkPayment, startPayment, closePayment, cancelLapsed, watchUnpaid };
