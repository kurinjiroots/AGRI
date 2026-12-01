// Public storefront API
const express = require('express');
const { db, getSettings } = require('./db');
const payments = require('./payments');
const orders = require('./orders');
const { text, baseUrl } = require('./helpers');
const { currentCustomer } = require('./accountApi');

const router = express.Router();

const PRODUCT_SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug
  FROM products p LEFT JOIN categories c ON c.id = p.category_id
  WHERE p.active = 1`;

const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  name: 'p.name COLLATE NOCASE ASC',
};

function publicOrder(order) {
  const { id, token, customer_name, email, phone, address, city, notes, subtotal, shipping, total,
    currency, status, payment_status, created_at } = order;
  return { id, token, customer_name, email, phone, address, city, notes, subtotal, shipping, total,
    currency, status, payment_status, created_at, items: orders.getItems(order.id) };
}

router.get('/store', (req, res) => {
  const { store_name, tagline, currency, shipping_fee, free_shipping_over, contact_email, contact_phone } = getSettings();
  res.json({
    settings: { store_name, tagline, currency, shipping_fee, free_shipping_over, contact_email, contact_phone },
    categories: db.prepare('SELECT * FROM categories ORDER BY sort, name').all(),
    paymentProvider: payments.PROVIDER,
  });
});

router.get('/products', (req, res) => {
  let sql = PRODUCT_SELECT;
  const params = [];
  const q = text(req.query.q, 80);
  if (req.query.category) {
    sql += ' AND c.slug = ?';
    params.push(String(req.query.category));
  }
  if (q) {
    sql += ' AND (p.name LIKE ? OR p.description LIKE ?)';
    params.push(`%${q}%`, `%${q}%`);
  }
  if (req.query.featured) sql += ' AND p.featured = 1';
  sql += ` ORDER BY ${SORTS[req.query.sort] || SORTS.newest} LIMIT 200`;
  res.json(db.prepare(sql).all(...params));
});

router.get('/products/:slug', (req, res) => {
  const product = db.prepare(`${PRODUCT_SELECT} AND p.slug = ?`).get(req.params.slug);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
});

router.post('/cart', (req, res) => {
  res.json(orders.priceCart(req.body && req.body.items));
});

const SIGN_IN_REQUIRED = { error: 'Please sign in to pay for your order', signInRequired: true };

router.post('/checkout', async (req, res) => {
  const account = currentCustomer(req);
  if (!account) return res.status(401).json(SIGN_IN_REQUIRED);

  const body = req.body || {};
  const input = body.customer || {};
  const customer = {
    id: account.id,
    name: text(input.name, 120),
    email: account.email,
    phone: text(input.phone, 40),
    address: text(input.address, 300),
    city: text(input.city, 80),
    notes: text(input.notes, 500),
  };

  const errors = {};
  if (customer.name.length < 2) errors.name = 'Enter your full name';
  if (customer.phone.replace(/\D/g, '').length < 7) errors.phone = 'Enter a valid phone number';
  if (customer.address.length < 5) errors.address = 'Enter your delivery address';
  if (customer.city.length < 2) errors.city = 'Enter your city';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  const cart = orders.priceCart(body.items);
  if (!cart.lines.length) return res.status(409).json({ error: 'Your cart is empty', cart });
  if (cart.adjusted) {
    return res.status(409).json({ error: 'Some items in your cart are no longer available in the quantity you chose. Please review your cart.', cart });
  }

  const configError = payments.configError();
  if (configError) {
    console.error(`Payment not configured: ${configError}`);
    return res.status(503).json({ error: 'Card payment is not available right now. Please try again later.' });
  }

  const order = orders.createOrder(customer, cart, getSettings().currency);
  try {
    const url = await orders.startPayment(order, baseUrl(req));
    res.json({ token: order.token, url });
  } catch (err) {
    console.error('Could not start payment:', err.message);
    db.prepare("UPDATE orders SET status = 'cancelled' WHERE id = ?").run(order.id);
    res.status(502).json({ error: 'We could not start the card payment. Please try again.' });
  }
});

router.get('/orders/:token', async (req, res) => {
  let order = orders.getOrderByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.payment_status === 'unpaid' && order.status !== 'cancelled') {
    try {
      order = await orders.refreshPayment(order);
    } catch (err) {
      console.error('Could not check payment:', err.message);
    }
  }
  res.json(publicOrder(order));
});

// Retry payment for an order that was not paid
router.post('/orders/:token/pay', async (req, res) => {
  const order = orders.getOrderByToken(req.params.token);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const account = currentCustomer(req);
  if (!account) return res.status(401).json(SIGN_IN_REQUIRED);
  if (order.customer_id !== account.id) {
    return res.status(403).json({ error: 'This order belongs to a different account' });
  }
  if (order.payment_status === 'paid' || order.status === 'cancelled') {
    return res.status(400).json({ error: 'This order cannot be paid' });
  }
  try {
    res.json({ url: await orders.startPayment(order, baseUrl(req)) });
  } catch (err) {
    console.error('Could not start payment:', err.message);
    res.status(502).json({ error: 'We could not start the card payment. Please try again.' });
  }
});

// Test-mode payment page backend. Only exists when PAYMENT_PROVIDER=mock.
if (payments.PROVIDER === 'mock') {
  router.post('/pay/mock/:token', async (req, res) => {
    const order = orders.getOrderByToken(req.params.token);
    if (!order || order.status === 'cancelled') return res.status(404).json({ error: 'Order not found' });
    db.prepare("UPDATE orders SET payment_ref = 'mock-paid' WHERE id = ? AND payment_status = 'unpaid'").run(order.id);
    res.json(publicOrder(await orders.refreshPayment(orders.getOrder(order.id))));
  });
}

module.exports = router;
