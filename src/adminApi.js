// Admin panel API. Everything except login requires a signed-in admin.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const express = require('express');
const bcrypt = require('bcryptjs');
const multer = require('multer');
const { rateLimit } = require('express-rate-limit');
const { db, getSettings, setSetting, UPLOAD_DIR } = require('./db');
const payments = require('./payments');
const orders = require('./orders');
const { toMinor, slugify, text, ORDER_STATUSES } = require('./helpers');

const router = express.Router();

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };
const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('type'))),
});

// Upload problems are reported as a normal validation error instead of a 500
const uploadImage = (req, res, next) => upload.single('image')(req, res, (err) => {
  if (err) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be under 4 MB' : 'Image must be a JPG, PNG or WebP file';
    return res.status(422).json({ error: message, errors: { image: message } });
  }
  next();
});

const removeImage = (name) => {
  if (name) fs.unlink(path.join(UPLOAD_DIR, path.basename(name)), () => {});
};

function uniqueSlug(table, name) {
  const base = slugify(name);
  const exists = db.prepare(`SELECT 1 FROM ${table} WHERE slug = ?`);
  let slug = base;
  for (let n = 2; exists.get(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// ---- Auth ----

const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

router.post('/login', loginLimiter, (req, res) => {
  const body = req.body || {};
  const admin = db.prepare('SELECT * FROM admins WHERE email = ?').get(text(body.email, 160).toLowerCase());
  if (!admin || !bcrypt.compareSync(String(body.password || ''), admin.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  req.session.adminId = admin.id;
  res.json({ email: admin.email });
});

router.post('/logout', (req, res) => {
  // Only the admin sign-in is dropped; a customer sign-in in the same browser is kept
  delete req.session.adminId;
  res.json({ ok: true });
});

router.use((req, res, next) => {
  const admin = req.session.adminId && db.prepare('SELECT id, email FROM admins WHERE id = ?').get(req.session.adminId);
  if (!admin) return res.status(401).json({ error: 'Please sign in' });
  req.admin = admin;
  next();
});

router.get('/me', (req, res) => res.json({ email: req.admin.email }));

router.put('/password', (req, res) => {
  const body = req.body || {};
  const admin = db.prepare('SELECT * FROM admins WHERE id = ?').get(req.admin.id);
  if (!bcrypt.compareSync(String(body.current || ''), admin.password_hash)) {
    return res.status(422).json({ error: 'Current password is incorrect' });
  }
  if (String(body.next || '').length < 8) {
    return res.status(422).json({ error: 'New password must be at least 8 characters' });
  }
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(bcrypt.hashSync(String(body.next), 12), admin.id);
  res.json({ ok: true });
});

// ---- Dashboard ----

router.get('/dashboard', (req, res) => {
  const paid = db.prepare(`
    SELECT COUNT(*) AS orders, COALESCE(SUM(total), 0) AS revenue
    FROM orders WHERE payment_status = 'paid' AND status != 'cancelled'`).get();
  res.json({
    revenue: paid.revenue,
    paidOrders: paid.orders,
    toFulfil: db.prepare("SELECT COUNT(*) AS n FROM orders WHERE status = 'processing'").get().n,
    products: db.prepare('SELECT COUNT(*) AS n FROM products WHERE active = 1').get().n,
    lowStock: db.prepare('SELECT id, name, unit, stock FROM products WHERE active = 1 AND stock <= 5 ORDER BY stock, name LIMIT 10').all(),
    recentOrders: db.prepare("SELECT * FROM orders WHERE payment_status = 'paid' ORDER BY id DESC LIMIT 8").all(),
    paymentProvider: payments.PROVIDER,
    paymentConfigError: payments.configError(),
  });
});

// ---- Products ----

function readProduct(body) {
  const errors = {};
  const values = {
    name: text(body.name, 150),
    category_id: Number(body.category_id) || null,
    unit: text(body.unit, 60),
    description: text(body.description, 5000),
    price: toMinor(body.price),
    stock: /^\d+$/.test(String(body.stock ?? '').trim()) ? Number(body.stock) : null,
    featured: body.featured === '1' || body.featured === true ? 1 : 0,
    active: body.active === '0' || body.active === false ? 0 : 1,
  };
  if (values.name.length < 2) errors.name = 'Enter a product name';
  if (values.price === null) errors.price = 'Enter a valid price';
  if (values.stock === null) errors.stock = 'Enter stock as a whole number';
  if (values.category_id && !db.prepare('SELECT 1 FROM categories WHERE id = ?').get(values.category_id)) {
    errors.category_id = 'Choose a valid category';
  }
  return { values, errors };
}

const getProduct = (id) => db.prepare('SELECT * FROM products WHERE id = ?').get(Number(id));

router.get('/products', (req, res) => {
  res.json(db.prepare(`
    SELECT p.*, c.name AS category_name FROM products p
    LEFT JOIN categories c ON c.id = p.category_id ORDER BY p.id DESC`).all());
});

router.get('/products/:id', (req, res) => {
  const product = getProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
});

router.post('/products', uploadImage, (req, res) => {
  const { values: v, errors } = readProduct(req.body || {});
  if (Object.keys(errors).length) {
    removeImage(req.file && req.file.filename);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const info = db.prepare(`
    INSERT INTO products (category_id, name, slug, description, unit, price, stock, image, featured, active)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(v.category_id, v.name, uniqueSlug('products', v.name), v.description, v.unit, v.price, v.stock,
    req.file ? req.file.filename : null, v.featured, v.active);
  res.status(201).json(getProduct(info.lastInsertRowid));
});

router.put('/products/:id', uploadImage, (req, res) => {
  const product = getProduct(req.params.id);
  const body = req.body || {};
  const { values: v, errors } = readProduct(body);
  if (!product || Object.keys(errors).length) {
    removeImage(req.file && req.file.filename);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.status(422).json({ error: 'Please check the form', errors });
  }

  let image = product.image;
  if (req.file) image = req.file.filename;
  else if (body.remove_image === '1') image = null;
  if (image !== product.image) removeImage(product.image);

  db.prepare(`
    UPDATE products SET category_id = ?, name = ?, description = ?, unit = ?, price = ?, stock = ?,
                        image = ?, featured = ?, active = ?
    WHERE id = ?
  `).run(v.category_id, v.name, v.description, v.unit, v.price, v.stock, image, v.featured, v.active, product.id);
  res.json(getProduct(product.id));
});

router.delete('/products/:id', (req, res) => {
  const product = getProduct(req.params.id);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  db.prepare('DELETE FROM products WHERE id = ?').run(product.id);
  removeImage(product.image);
  res.json({ ok: true });
});

// ---- Categories ----

router.get('/categories', (req, res) => {
  res.json(db.prepare(`
    SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
    FROM categories c ORDER BY c.sort, c.name`).all());
});

router.post('/categories', (req, res) => {
  const name = text((req.body || {}).name, 80);
  if (name.length < 2) return res.status(422).json({ error: 'Enter a category name' });
  const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM categories').get().n;
  db.prepare('INSERT INTO categories (name, slug, sort) VALUES (?, ?, ?)').run(name, uniqueSlug('categories', name), sort);
  res.status(201).json({ ok: true });
});

router.put('/categories/:id', (req, res) => {
  const name = text((req.body || {}).name, 80);
  if (name.length < 2) return res.status(422).json({ error: 'Enter a category name' });
  const changed = db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, Number(req.params.id)).changes;
  if (!changed) return res.status(404).json({ error: 'Category not found' });
  res.json({ ok: true });
});

router.delete('/categories/:id', (req, res) => {
  // Products in the category are kept and become uncategorised
  db.prepare('DELETE FROM categories WHERE id = ?').run(Number(req.params.id));
  res.json({ ok: true });
});

// ---- Orders ----

const ORDER_FILTERS = {
  all: '1 = 1',
  paid: "payment_status = 'paid'",
  processing: "status = 'processing'",
  shipped: "status = 'shipped'",
  delivered: "status = 'delivered'",
  cancelled: "status = 'cancelled'",
  unpaid: "payment_status = 'unpaid' AND status != 'cancelled'",
};

router.get('/orders', (req, res) => {
  const where = ORDER_FILTERS[req.query.filter] || ORDER_FILTERS.paid;
  res.json(db.prepare(`SELECT * FROM orders WHERE ${where} ORDER BY id DESC LIMIT 500`).all());
});

const orderDetail = (order) => ({ ...order, items: orders.getItems(order.id) });

router.get('/orders/:id', (req, res) => {
  const order = orders.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(orderDetail(order));
});

router.put('/orders/:id/status', (req, res) => {
  const order = orders.getOrder(Number(req.params.id));
  const status = (req.body || {}).status;
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (!ORDER_STATUSES.includes(status) || status === 'awaiting_payment') {
    return res.status(422).json({ error: 'Choose a valid status' });
  }
  if (order.payment_status !== 'paid' && status !== 'cancelled') {
    return res.status(422).json({ error: 'An unpaid order can only be cancelled' });
  }
  orders.setStatus(order, status);
  res.json(orderDetail(orders.getOrder(order.id)));
});

// Ask the payment provider again, for orders where the customer paid but never came back to the site
router.post('/orders/:id/verify', async (req, res) => {
  const order = orders.getOrder(Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  try {
    res.json(orderDetail(await orders.refreshPayment(order)));
  } catch (err) {
    console.error('Could not check payment:', err.message);
    res.status(502).json({ error: 'Could not reach the payment provider' });
  }
});

// ---- Settings ----

router.get('/settings', (req, res) => {
  const { seeded, ...settings } = getSettings();
  res.json(settings);
});

router.put('/settings', (req, res) => {
  const body = req.body || {};
  const errors = {};
  const values = {
    store_name: text(body.store_name, 80),
    tagline: text(body.tagline, 200),
    currency: text(body.currency, 3).toUpperCase(),
    shipping_fee: toMinor(body.shipping_fee),
    free_shipping_over: toMinor(body.free_shipping_over || '0'),
    contact_email: text(body.contact_email, 160),
    contact_phone: text(body.contact_phone, 40),
  };
  if (values.store_name.length < 2) errors.store_name = 'Enter a store name';
  if (!/^[A-Z]{3}$/.test(values.currency)) errors.currency = 'Use a 3-letter currency code, e.g. SAR';
  if (values.shipping_fee === null) errors.shipping_fee = 'Enter a valid amount';
  if (values.free_shipping_over === null) errors.free_shipping_over = 'Enter a valid amount';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  db.transaction(() => {
    for (const [key, value] of Object.entries(values)) setSetting(key, value);
  })();
  res.json({ ok: true });
});

module.exports = router;
