// Order workflow that spans several models and the payment gateway.
const Product = require('../models/productModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const payments = require('./paymentService');
const tax = require('./taxService');
const Seller = require('../models/sellerModel');
const shipping = require('./shippingService');

// Prices a cart sent by the browser ([{ id, qty }]) from the database, dropping items that
// are no longer for sale and capping quantities at the available stock. `adjusted` tells
// the caller the result differs from what was sent.
// Every line carries its tax; when listed prices do not include tax, it is added to the total.
// `pincode` is where it is going, for the delivery charge. With live courier rates and no
// pincode yet, `shipping` is null and the total is without delivery; `delivery` says where
// things stand (see shippingService.quote). Only products of `store`, the shop being bought from, count.
async function priceCart(items, pincode, store = 'agro') {
  const settings = await Setting.all(store);
  const wanted = new Map();
  let adjusted = false;

  for (const item of Array.isArray(items) ? items.slice(0, 100) : []) {
    const id = Number(item && item.id);
    const qty = parseInt(item && item.qty, 10);
    if (Number.isInteger(id) && qty > 0) wanted.set(id, (wanted.get(id) || 0) + qty);
    else adjusted = true;
  }

  const lines = [];
  for (const [id, quantity] of wanted) {
    const product = await Product.findActiveById(id, store);
    if (!product || product.stock < 1) {
      adjusted = true;
      continue;
    }
    const qty = Math.min(quantity, product.stock);
    if (qty !== quantity) adjusted = true;
    const total = product.price * qty;
    const rate = tax.rateFor(product, settings);
    lines.push({ product, qty, total, tax_rate: rate, tax: tax.taxOn(total, rate, settings.tax_inclusive) });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const delivery = await shipping.quote({ subtotal, lines, pincode }, settings);
  const taxTotal = lines.reduce((sum, l) => sum + l.tax, 0);
  return {
    lines, subtotal, adjusted, delivery,
    shipping: delivery.charge, weight: shipping.weightOf(lines, settings),
    tax: taxTotal, tax_inclusive: settings.tax_inclusive, tax_label: settings.tax_label,
    total: subtotal + (delivery.charge || 0) + (settings.tax_inclusive ? 0 : taxTotal),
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
  if (order.payment_status === 'paid') return order;
  if (await payments.verify(order)) await Order.markPaid(order.id);
  return await Order.findById(order.id);
}

// Starts a new hosted payment for an order and returns the URL to send the customer to.
async function startPayment(order, baseUrl) {
  const payment = await payments.create(order, await Order.items(order.id), baseUrl);
  if (!payment.url) throw new Error('Payment provider did not return a payment page');
  await Order.setPaymentRef(order.id, payment.ref, payments.PROVIDER);
  return payment.url;
}

module.exports = { priceCart, addCommission, refreshPayment, startPayment };
