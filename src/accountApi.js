// Customer accounts: register, sign in, and the signed-in customer's own orders.
const express = require('express');
const bcrypt = require('bcryptjs');
const { rateLimit } = require('express-rate-limit');
const { db } = require('./db');
const { text } = require('./helpers');

const router = express.Router();

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const publicCustomer = ({ id, name, email, phone, address, city }) => ({ id, name, email, phone, address, city });

// The signed-in customer for this request, or undefined
function currentCustomer(req) {
  const id = req.session && req.session.customerId;
  return id ? db.prepare('SELECT * FROM customers WHERE id = ?').get(id) : undefined;
}

// Only failed attempts count, so ordinary sign-ins are never blocked
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

router.get('/', (req, res) => {
  const customer = currentCustomer(req);
  res.json({ customer: customer ? publicCustomer(customer) : null });
});

router.post('/register', authLimiter, async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  const email = text(body.email, 160).toLowerCase();
  const password = String(body.password || '');

  const errors = {};
  if (name.length < 2) errors.name = 'Enter your full name';
  if (!EMAIL.test(email)) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  if (!errors.email && db.prepare('SELECT 1 FROM customers WHERE email = ?').get(email)) {
    errors.email = 'An account with this email already exists. Sign in instead.';
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  const info = db.prepare('INSERT INTO customers (name, email, password_hash) VALUES (?, ?, ?)')
    .run(name, email, await bcrypt.hash(password, 12));
  req.session.customerId = info.lastInsertRowid;
  res.status(201).json({ customer: publicCustomer(db.prepare('SELECT * FROM customers WHERE id = ?').get(info.lastInsertRowid)) });
});

router.post('/login', authLimiter, async (req, res) => {
  const body = req.body || {};
  const customer = db.prepare('SELECT * FROM customers WHERE email = ?').get(text(body.email, 160).toLowerCase());
  if (!customer || !(await bcrypt.compare(String(body.password || ''), customer.password_hash))) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  req.session.customerId = customer.id;
  res.json({ customer: publicCustomer(customer) });
});

router.post('/logout', (req, res) => {
  delete req.session.customerId;
  res.json({ ok: true });
});

router.get('/orders', (req, res) => {
  const customer = currentCustomer(req);
  if (!customer) return res.status(401).json({ error: 'Please sign in' });
  res.json(db.prepare(`
    SELECT id, token, total, currency, status, payment_status, created_at
    FROM orders WHERE customer_id = ? ORDER BY id DESC LIMIT 200`).all(customer.id));
});

module.exports = { router, currentCustomer };
