// Order workflow that spans several models and the payment gateway.
const Product = require('../models/productModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const payments = require('./paymentService');
const tax = require('./taxService');
const Seller = require('../models/sellerModel');
const shipping = require('./shippingService');
const coupons = require('./couponService');

// Prices a cart sent by the browser ([{ id, variant, qty }]: `variant` is the pack size, for a
// product that has sizes) from the database, dropping items that are no longer for sale and
// capping quantities at the available stock. `adjusted` tells the caller the result differs from
// what was sent. Each size of a product is a line of its own.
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
  for (const { id, variant, qty: quantity } of wanted.values()) {
    const found = await Product.findActiveById(id, store);
    // A product with sizes is bought in one of them (a size no longer sold drops out)
    const product = found && Product.inSize(found, variant);
    if (!product || product.stock < 1) {
      adjusted = true;
      continue;
    }
    const qty = Math.min(quantity, product.stock);
    if (qty !== quantity) adjusted = true;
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
  const delivery = await shipping.quote({ subtotal: goods, lines, pincode }, settings);
  const taxTotal = lines.reduce((sum, l) => sum + l.tax, 0);
  return {
    lines, subtotal, discount, coupon: couponResult, adjusted, delivery,
    shipping: delivery.charge, weight: shipping.weightOf(lines, settings),
    tax: taxTotal, tax_inclusive: settings.tax_inclusive, tax_label: settings.tax_label,
    total: goods + (delivery.charge || 0) + (settings.tax_inclusive ? 0 : taxTotal),
  };
}

// Works out the store's commission on every line that belongs to a seller, at the seller's own
// rate or the store's usual one. Done when the order is placed, not while the cart is priced,
// so shoppers are never sent it.
async function addCommission(cart) {
  const usual = (await Setting.all()).commission_rate;
  for (const line of cart.lines) {
    const seller = line.product.seller_id && await Seller.findById(line.product.seller_id);
    const rate = seller ? (seller.commission_rate === null ? usual : seller.commission_rate) : 0;
    line.commission = Math.round((line.total * rate) / 100);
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

// Starts a new hosted payment for an order and returns the URL to send the customer to.
async function startPayment(order, baseUrl) {
  const payment = await payments.create(order, await Order.items(order.id), baseUrl);
  if (!payment.url) throw new Error('Payment provider did not return a payment page');
  // The order remembers test or live, so the payment is checked with the same keys later
  await Order.setPaymentRef(order.id, payment.ref, payments.PROVIDER, payment.mode);
  return payment.url;
}

module.exports = { priceCart, addCommission, refreshPayment, checkPayment, startPayment };
