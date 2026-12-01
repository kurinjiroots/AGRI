const crypto = require('crypto');
const { db } = require('../config/db');
const Product = require('./productModel');
const { STORES } = require('../config/sites');

// " AND store = 'hills'": limits a query to one shop's orders. Only a known shop name is ever
// put in the SQL. Without a shop it limits nothing.
const inStore = (store, column = 'store') => (STORES.includes(store) ? ` AND ${column} = '${store}'` : '');

const findById = (id) => db.prepare('SELECT * FROM orders WHERE id = ?').get(id);
const findByToken = (token) => db.prepare('SELECT * FROM orders WHERE token = ?').get(String(token || ''));
// The lines of an order, each with the name of its seller (none for the store's own products)
const items = (orderId) => db.prepare(`
  SELECT i.*, s.name AS seller_name FROM order_items i LEFT JOIN sellers s ON s.id = i.seller_id
  WHERE i.order_id = ? ORDER BY i.id`).all(orderId);

// `delivery` and `billing` are entries from the customer's address book; the order keeps
// its own copy so later edits to the address book do not change past orders.
// `cart` is a priced cart from orderService.priceCart.
// `store` is the shop it was placed in.
const create = db.transaction(({ store = 'agro', customer, delivery, billing, notes, cart, currency, provider }) => {
  const token = crypto.randomBytes(16).toString('hex');
  const info = db.prepare(`
    INSERT INTO orders (token, customer_id, email, notes,
                        customer_name, phone, address, city, state, pincode,
                        billing_name, billing_phone, billing_address, billing_city, billing_state, billing_pincode,
                        subtotal, shipping, total, currency, payment_provider, tax, tax_inclusive, tax_label, weight, courier, store)
    VALUES (?, ?, ?, ?,  ?, ?, ?, ?, ?, ?,  ?, ?, ?, ?, ?, ?,  ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(token, customer.id, customer.email, notes,
    delivery.name, delivery.phone, delivery.address, delivery.city, delivery.state, delivery.pincode,
    billing.name, billing.phone, billing.address, billing.city, billing.state, billing.pincode,
    cart.subtotal, cart.shipping, cart.total, currency, provider, cart.tax || 0, cart.tax_inclusive === false ? 0 : 1, cart.tax ? cart.tax_label : '',
    cart.weight || 0, (cart.delivery && cart.delivery.courier) || '', store);

  // The number shown to people. The running number at the end keeps it unique; the random
  // digits stop anyone working out one order's number from another's.
  db.prepare('UPDATE orders SET order_no = ? WHERE id = ?')
    .run(`AR${crypto.randomInt(10000, 100000)}PM${String(info.lastInsertRowid).padStart(3, '0')}`, info.lastInsertRowid);

  const insertItem = db.prepare(
    'INSERT INTO order_items (order_id, product_id, name, unit, price, quantity, tax_rate, tax, hsn, seller_id, commission) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const line of cart.lines) {
    insertItem.run(info.lastInsertRowid, line.product.id, line.product.name, line.product.unit, line.product.price, line.qty,
      line.tax_rate || 0, line.tax || 0, line.product.hsn || '', line.product.seller_id || null, line.commission || 0);
  }
  return findById(info.lastInsertRowid);
});

function adjustStock(orderId, direction) {
  for (const item of items(orderId)) {
    if (item.product_id) Product.adjustStock(item.product_id, direction * item.quantity);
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

// Admin status change. Cancelling a paid order puts its items back in stock.
const setStatus = db.transaction((order, status) => {
  if (order.status === status) return;
  if (order.payment_status === 'paid') {
    if (status === 'cancelled') adjustStock(order.id, +1);
    else if (order.status === 'cancelled') adjustStock(order.id, -1);
  }
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(status, order.id);
  // The store moves the whole order, so every line follows
  if (status !== 'awaiting_payment') db.prepare('UPDATE order_items SET status = ? WHERE order_id = ?').run(status, order.id);
  // The first time it is shipped (or marked delivered straight away) fixes the invoice date
  if (status === 'shipped' || status === 'delivered') {
    db.prepare("UPDATE orders SET shipped_at = COALESCE(shipped_at, datetime('now')) WHERE id = ?").run(order.id);
  }
});

// A seller moves their own lines of an order on. The order as a whole follows its lines:
// delivered once every line is, shipped once every line has at least been sent.
const setSellerItemsStatus = db.transaction((orderId, sellerId, status) => {
  db.prepare("UPDATE order_items SET status = ? WHERE order_id = ? AND seller_id = ? AND status != 'cancelled'").run(status, orderId, sellerId);
  const order = findById(orderId);
  if (order.payment_status !== 'paid' || order.status === 'cancelled') return;
  const lines = items(orderId).filter((line) => line.status !== 'cancelled').map((line) => line.status);
  let next = 'processing';
  if (lines.length && lines.every((s) => s === 'delivered')) next = 'delivered';
  else if (lines.length && lines.every((s) => s === 'shipped' || s === 'delivered')) next = 'shipped';
  if (next === order.status) return;
  db.prepare('UPDATE orders SET status = ? WHERE id = ?').run(next, orderId);
  if (next !== 'processing') db.prepare("UPDATE orders SET shipped_at = COALESCE(shipped_at, datetime('now')) WHERE id = ?").run(orderId);
});

// The paid orders that contain something of this seller's, newest first. Each carries only
// the seller's own lines, what the seller needs to send them, and `status`: how far the
// seller has got with their part of it.
function listForSeller(sellerId) {
  const orders = db.prepare(`
    SELECT DISTINCT o.id, o.order_no, o.store, o.created_at, o.paid_at, o.currency, o.status AS order_status,
           o.customer_name, o.phone, o.address, o.city, o.state, o.pincode, o.notes
    FROM orders o JOIN order_items i ON i.order_id = o.id
    WHERE i.seller_id = ? AND o.payment_status = 'paid' ORDER BY o.id DESC LIMIT 500`).all(sellerId);
  return orders.map((order) => {
    const lines = items(order.id).filter((line) => line.seller_id === sellerId);
    const live = lines.filter((line) => line.status !== 'cancelled');
    let status = 'cancelled';
    if (order.order_status !== 'cancelled' && live.length) {
      status = live.every((l) => l.status === 'delivered') ? 'delivered' : live.every((l) => l.status !== 'processing') ? 'shipped' : 'processing';
    }
    const total = live.reduce((sum, l) => sum + l.price * l.quantity, 0);
    const commission = live.reduce((sum, l) => sum + l.commission, 0);
    return { ...order, status, items: lines, total, commission, earning: total - commission };
  });
}

// The invoice of an order: issued once a paid order has been shipped, not before.
// Returns { number, date }, or null while there is none.
function invoiceOf(order) {
  const shipped = order.status === 'shipped' || order.status === 'delivered';
  if (!shipped || order.payment_status !== 'paid') return null;
  const date = order.shipped_at || order.paid_at || order.created_at;
  return { number: `INV-${date.slice(0, 4)}-${String(order.id).padStart(5, '0')}`, date };
}

// The shipment booked with Shiprocket for this order. Only the fields given are changed.
function setShipment(id, fields) {
  const names = ['shiprocket_order_id', 'shiprocket_shipment_id', 'awb', 'courier'].filter((name) => fields[name] !== undefined);
  if (names.length) db.prepare(`UPDATE orders SET ${names.map((name) => `${name} = ?`).join(', ')} WHERE id = ?`).run(...names.map((name) => fields[name]), id);
}

function setPaymentRef(id, ref, provider) {
  db.prepare('UPDATE orders SET payment_ref = ?, payment_provider = ? WHERE id = ?').run(ref, provider, id);
}

// Test payments only: records that the mock payment page was completed
function setMockPaid(id) {
  db.prepare("UPDATE orders SET payment_ref = 'mock-paid' WHERE id = ? AND payment_status = 'unpaid'").run(id);
}

// A customer's orders in one shop
const listByCustomer = (customerId, store) => db.prepare(`
  SELECT id, order_no, token, total, currency, status, payment_status, created_at
  FROM orders WHERE customer_id = ?${inStore(store)} ORDER BY id DESC LIMIT 200`).all(customerId);

// ---- Admin. Everything below is about one shop's orders (`store`), except a customer's
// full history, which spans both shops. ----

const FILTERS = {
  all: '1 = 1',
  paid: "payment_status = 'paid'",
  processing: "status = 'processing'",
  shipped: "status = 'shipped'",
  delivered: "status = 'delivered'",
  cancelled: "status = 'cancelled'",
  unpaid: "payment_status = 'unpaid' AND status != 'cancelled'",
};

// How many orders each filter holds, and the value of those waiting to ship and those unpaid
const filterCounts = (store) => db.prepare(`
  SELECT ${Object.entries(FILTERS).map(([name, where]) => `COALESCE(SUM(CASE WHEN ${where} THEN 1 ELSE 0 END), 0) AS ${name === 'all' ? 'total' : name}`).join(', ')},
         COALESCE(SUM(CASE WHEN ${FILTERS.processing} THEN total ELSE 0 END), 0) AS processingValue,
         COALESCE(SUM(CASE WHEN ${FILTERS.unpaid} THEN total ELSE 0 END), 0) AS unpaidValue
  FROM orders WHERE 1 = 1${inStore(store)}`).get();

const list = (filter, store) => db.prepare(`SELECT * FROM orders WHERE (${FILTERS[filter] || FILTERS.paid})${inStore(store)} ORDER BY id DESC LIMIT 500`).all();

const listAllByCustomer = (customerId) => db.prepare('SELECT * FROM orders WHERE customer_id = ? ORDER BY id DESC').all(customerId);

const recentPaid = (store) => db.prepare(`SELECT * FROM orders WHERE payment_status = 'paid'${inStore(store)} ORDER BY id DESC LIMIT 50`).all();

// Limits a query to a period: the last `days` days up to today, or, with `skip`, the same
// number of days before that (for "compared with the period before"). No days = all time.
function within(days, column = 'paid_at', skip = 0) {
  const n = Math.floor(Number(days));
  if (!(n > 0)) return '';
  const back = Math.floor(Number(skip)) || 0;
  return ` AND date(${column}) > date('now', '-${n + back} days') AND date(${column}) <= date('now', '-${back} days')`;
}

const paidTotals = (days, skip, store) => db.prepare(`
  SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue, COALESCE(SUM(tax), 0) AS tax
  FROM orders WHERE payment_status = 'paid' AND status != 'cancelled'${within(days, 'paid_at', skip)}${inStore(store)}`).get();

// ---- Dashboard figures. "Sales" are paid orders that were not cancelled. ----

const SOLD = "payment_status = 'paid' AND status != 'cancelled'";

// One row per day that had sales in the last `days` days: { day: 'YYYY-MM-DD', orders, revenue }
const dailySales = (days, store) => db.prepare(`
  SELECT date(paid_at) AS day, COUNT(*) AS orders, SUM(total) AS revenue
  FROM orders WHERE ${SOLD} AND date(paid_at) > date('now', ?)${inStore(store)}
  GROUP BY day ORDER BY day`).all(`-${days} days`);

// How many orders are in each status, of those placed in the period
const statusCounts = (days, store) => db.prepare(`SELECT status, COUNT(*) AS n FROM orders WHERE 1 = 1${within(days, 'created_at')}${inStore(store)} GROUP BY status`).all();

// Best sellers by number of items sold
const topProducts = (limit, days, store) => db.prepare(`
  SELECT i.name, SUM(i.quantity) AS quantity, SUM(i.price * i.quantity) AS revenue
  FROM order_items i JOIN orders o ON o.id = i.order_id
  WHERE o.${SOLD.replace(' AND ', ' AND o.')}${within(days, 'o.paid_at')}${inStore(store, 'o.store')}
  GROUP BY COALESCE(i.product_id, i.name), i.name ORDER BY quantity DESC, revenue DESC LIMIT ?`).all(limit);

// Sales paid for today (UTC day, like every date the server keeps)
const todayTotals = (store) => db.prepare(`
  SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue FROM orders WHERE ${SOLD} AND date(paid_at) = date('now')${inStore(store)}`).get();

// What the money received is made of: products, delivery charges and tax added on top; and,
// within the products, how much sellers sold and the store's commission on it.
function moneySplit(days, store) {
  const orders = db.prepare(`
    SELECT COALESCE(SUM(subtotal), 0) AS products, COALESCE(SUM(shipping), 0) AS delivery,
           COALESCE(SUM(CASE WHEN tax_inclusive = 0 THEN tax ELSE 0 END), 0) AS taxAdded, COALESCE(SUM(total), 0) AS total
    FROM orders WHERE ${SOLD}${within(days)}${inStore(store)}`).get();
  const lines = db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN i.seller_id IS NOT NULL THEN i.price * i.quantity ELSE 0 END), 0) AS sellerSales,
           COALESCE(SUM(i.commission), 0) AS commission
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE o.payment_status = 'paid' AND o.status != 'cancelled' AND i.status != 'cancelled'${within(days, 'o.paid_at')}${inStore(store, 'o.store')}`).get();
  return { ...orders, ...lines, ownSales: orders.products - lines.sellerSales };
}

// Sales by main category, biggest first. Products that were deleted since count under "Other".
const salesByCategory = (limit, days, store) => db.prepare(`
  SELECT COALESCE(gc.name, pc.name, c.name, 'Other') AS name, SUM(i.price * i.quantity) AS revenue, SUM(i.quantity) AS quantity
  FROM order_items i JOIN orders o ON o.id = i.order_id
  LEFT JOIN products p ON p.id = i.product_id
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN categories gc ON gc.id = pc.parent_id
  WHERE o.payment_status = 'paid' AND o.status != 'cancelled'${within(days, 'o.paid_at')}${inStore(store, 'o.store')}
  GROUP BY 1 ORDER BY revenue DESC LIMIT ?`).all(limit);

// The customers who have spent the most
const topCustomers = (limit, days, store) => db.prepare(`
  SELECT c.id, c.name, c.email, COUNT(*) AS orders, SUM(o.total) AS spent
  FROM orders o JOIN customers c ON c.id = o.customer_id
  WHERE o.payment_status = 'paid' AND o.status != 'cancelled'${within(days, 'o.paid_at')}${inStore(store, 'o.store')}
  GROUP BY c.id ORDER BY spent DESC LIMIT ?`).all(limit);

const countToFulfil = (store) => db.prepare(`SELECT COUNT(*) AS n FROM orders WHERE status = 'processing'${inStore(store)}`).get().n;

module.exports = {
  findById, findByToken, items, invoiceOf, setSellerItemsStatus, listForSeller, setShipment, create, markPaid, setStatus, setPaymentRef, setMockPaid, listByCustomer,
  list, filterCounts, listAllByCustomer, recentPaid, paidTotals, countToFulfil, todayTotals, moneySplit, salesByCategory, topCustomers, dailySales, statusCounts, topProducts,
};
