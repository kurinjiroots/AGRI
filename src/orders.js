const crypto = require('crypto');
const { db, getSettings } = require('./db');
const payments = require('./payments');

function shippingFor(subtotal, settings) {
  if (subtotal === 0) return 0;
  if (settings.free_shipping_over > 0 && subtotal >= settings.free_shipping_over) return 0;
  return settings.shipping_fee;
}

// Prices a cart sent by the browser ([{ id, qty }]) from the database, dropping items that
// are no longer for sale and capping quantities at the available stock. `adjusted` tells
// the caller the result differs from what was sent.
function priceCart(items) {
  const findProduct = db.prepare('SELECT * FROM products WHERE id = ? AND active = 1');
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
    const product = findProduct.get(id);
    if (!product || product.stock < 1) {
      adjusted = true;
      continue;
    }
    const qty = Math.min(quantity, product.stock);
    if (qty !== quantity) adjusted = true;
    lines.push({ product, qty, total: product.price * qty });
  }

  const subtotal = lines.reduce((sum, l) => sum + l.total, 0);
  const shipping = shippingFor(subtotal, getSettings());
  return { lines, subtotal, shipping, total: subtotal + shipping, adjusted };
}

const createOrder = db.transaction((customer, cart, currency) => {
  const token = crypto.randomBytes(16).toString('hex');
  const info = db.prepare(`
    INSERT INTO orders (token, customer_id, customer_name, email, phone, address, city, notes,
                        subtotal, shipping, total, currency, payment_provider)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(token, customer.id, customer.name, customer.email, customer.phone, customer.address, customer.city, customer.notes,
    cart.subtotal, cart.shipping, cart.total, currency, payments.PROVIDER);
  // Remembered so the next checkout is already filled in
  db.prepare('UPDATE customers SET phone = ?, address = ?, city = ? WHERE id = ?')
    .run(customer.phone, customer.address, customer.city, customer.id);

  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, product_id, name, unit, price, quantity) VALUES (?, ?, ?, ?, ?, ?)');
  for (const line of cart.lines) {
    insertItem.run(info.lastInsertRowid, line.product.id, line.product.name, line.product.unit, line.product.price, line.qty);
  }
  return getOrder(info.lastInsertRowid);
});

const getOrder = (id) => db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
const getOrderByToken = (token) => db.prepare('SELECT * FROM orders WHERE token = ?').get(String(token || ''));
const getItems = (orderId) => db.prepare('SELECT * FROM order_items WHERE order_id = ? ORDER BY id').all(orderId);

function adjustStock(orderId, direction) {
  const update = db.prepare('UPDATE products SET stock = MAX(stock + ?, 0) WHERE id = ?');
  for (const item of getItems(orderId)) {
    if (item.product_id) update.run(direction * item.quantity, item.product_id);
  }
}

// Safe to call more than once for the same order (browser return + webhook).
const markPaid = db.transaction((orderId) => {
  const changed = db.prepare(`
    UPDATE orders SET payment_status = 'paid', status = 'processing', paid_at = datetime('now')
    WHERE id = ? AND payment_status = 'unpaid'
  `).run(orderId).changes;
  if (changed) adjustStock(orderId, -1);
});

// Asks the payment provider about an unpaid order and records the payment if it went through.
async function refreshPayment(order) {
  if (order.payment_status === 'paid') return order;
  if (await payments.verify(order)) markPaid(order.id);
  return getOrder(order.id);
}

// Starts a new hosted payment for an order and returns the URL to send the customer to.
async function startPayment(order, baseUrl) {
  const payment = await payments.create(order, getItems(order.id), baseUrl);
  if (!payment.url) throw new Error('Payment provider did not return a payment page');
  db.prepare('UPDATE orders SET payment_ref = ?, payment_provider = ? WHERE id = ?')
    .run(payment.ref, payments.PROVIDER, order.id);
  return payment.url;
}

// Admin status change. Cancelling a paid order puts its items back in stock.
const setStatus = db.transaction((order, status) => {
  if (order.status === status) return;
  if (order.payment_status === 'paid') {
    if (status === 'cancelled') adjustStock(order.id, +1);
    else if (order.status === 'cancelled') adjustStock(order.id, -1);
  }
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);
});

module.exports = {
  priceCart, createOrder, getOrder, getOrderByToken, getItems, markPaid, refreshPayment, startPayment, setStatus,
};
