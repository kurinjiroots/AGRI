// The seller panel: a seller's own products, the orders that contain them, and their earnings.
// Everything here is limited to the signed-in seller's own things.
const bcrypt = require('bcryptjs');
const Seller = require('../models/sellerModel');
const Product = require('../models/productModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const { removeImage, MAX_PHOTOS } = require('../middleware/upload');
const { readProduct, readPhotos } = require('./admin/productController');
const { isStore } = require('../config/sites');
const { text, EMAIL } = require('../utils/helpers');

const uploaded = (req) => (req.files || []).map((file) => file.filename);
const discard = (filenames) => filenames.forEach(removeImage);

// The commission the store keeps from this seller, in percent
const rateOf = (seller) => (seller.commission_rate === null ? Setting.all().commission_rate : seller.commission_rate);
const profile = (seller) => ({ ...Seller.toPublic(seller), commission: rateOf(seller) });

exports.login = (req, res) => {
  const body = req.body || {};
  const seller = Seller.findByEmail(text(body.email, 160).toLowerCase());
  if (!seller || !bcrypt.compareSync(String(body.password || ''), seller.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  if (seller.approval === 'pending') return res.status(403).json({ error: 'Your seller account is waiting for approval. We will be in touch once it has been reviewed.' });
  if (seller.approval === 'rejected') return res.status(403).json({ error: 'Your seller application was not approved. Please contact the store.' });
  if (!seller.active) return res.status(403).json({ error: 'This seller account is switched off. Please contact the store.' });
  req.session.sellerId = seller.id;
  res.json(profile(seller));
};

// A business applies to sell. The account can be used only after the store approves it.
exports.register = (req, res) => {
  const body = req.body || {};
  const values = {
    name: text(body.name, 120),
    contact_name: text(body.contact_name, 120),
    email: text(body.email, 160).toLowerCase(),
    phone: text(body.phone, 40),
    address: text(body.address, 300),
    gstin: text(body.gstin, 20).toUpperCase(),
    commission_rate: null, // the store's usual rate, unless the store sets another
    approval: 'pending',
  };
  const password = String(body.password || '');
  const errors = {};
  if (values.name.length < 2) errors.name = 'Enter your business name';
  if (values.contact_name.length < 2) errors.contact_name = 'Enter your name';
  if (!EMAIL.test(values.email)) errors.email = 'Enter a valid email address';
  else if (Seller.findByEmail(values.email)) errors.email = 'A seller account with this email already exists. Sign in instead.';
  if (values.phone.replace(/\D/g, '').length < 10) errors.phone = 'Enter a 10-digit mobile number';
  if (values.address.length < 10) errors.address = 'Enter your business address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  Seller.create(values, bcrypt.hashSync(password, 12));
  res.status(201).json({ ok: true });
};

exports.logout = (req, res) => {
  delete req.session.sellerId;
  res.json({ ok: true });
};

exports.me = (req, res) => res.json(profile(req.seller));

exports.changePassword = (req, res) => {
  const body = req.body || {};
  if (!bcrypt.compareSync(String(body.current || ''), req.seller.password_hash)) return res.status(422).json({ error: 'Current password is incorrect' });
  if (String(body.next || '').length < 8) return res.status(422).json({ error: 'New password must be at least 8 characters' });
  Seller.setPassword(req.seller.id, bcrypt.hashSync(String(body.next), 12));
  res.json({ ok: true });
};

exports.dashboard = (req, res) => {
  res.json({
    ...Seller.counts(req.seller.id), money: Seller.money(req.seller.id), commission: rateOf(req.seller),
    currency: Setting.all().currency, recentOrders: Order.listForSeller(req.seller.id).slice(0, 5),
  });
};

// ---- Products ----

// Only ever finds a product that belongs to the signed-in seller
const own = (req) => {
  const product = Product.findById(Number(req.params.id));
  return product && product.seller_id === req.seller.id ? product : null;
};

// The seller's products in both shops
exports.products = (req, res) => res.json(Product.listAll().filter((p) => p.seller_id === req.seller.id));

exports.product = (req, res) => {
  const product = own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
};

// A new product waits for the store to approve it before shoppers can see it. The seller
// chooses the shop it is sold in (`store`: agro or hills).
exports.createProduct = (req, res) => {
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : 'agro';
  const { values, errors } = readProduct(body, store);
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const photos = readPhotos(body, [], added);
  discard(added.filter((name) => !photos.includes(name)));
  // Featuring a product on the home page is the store's decision
  res.status(201).json(Product.create({ ...values, store, featured: 0, seller_id: req.seller.id, approval: 'pending' }, photos));
};

// What shoppers read about a product, and the shop it is in. Changing any of it sends the product
// back for approval; stock and "visible in the store" can be changed freely.
const DESCRIBED = ['store', 'name', 'category_id', 'unit', 'description', 'price', 'mrp', 'brand', 'tax_rate', 'hsn', 'weight'];

exports.updateProduct = (req, res) => {
  const product = own(req);
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : product ? product.store : 'agro';
  const { values, errors } = readProduct(body, store);
  values.store = store;
  const photos = product ? readPhotos(body, product.images, added) : [];
  if (photos.length > MAX_PHOTOS) errors.images = `A product can have up to ${MAX_PHOTOS} photos`;
  if (!product || Object.keys(errors).length) {
    discard(added);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.status(422).json({ error: 'Please check the form', errors });
  }

  const changed = DESCRIBED.some((field) => values[field] !== product[field]) || photos.join('|') !== product.images.join('|');
  Product.update(product.id, { ...values, featured: product.featured }, photos);
  if (changed && product.approval !== 'pending') Product.setApproval(product.id, 'pending', '');
  discard([...product.images, ...added].filter((name) => !photos.includes(name)));
  res.json(Product.findById(product.id));
};

exports.removeProduct = (req, res) => {
  const product = own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  Product.remove(product.id);
  discard(product.images);
  res.json({ ok: true });
};

// ---- Orders ----

exports.orders = (req, res) => res.json(Order.listForSeller(req.seller.id));

// The seller moves their own items of an order on: shipped, then delivered
exports.setOrderStatus = (req, res) => {
  const status = (req.body || {}).status;
  if (!['processing', 'shipped', 'delivered'].includes(status)) return res.status(422).json({ error: 'Choose a valid status' });
  const order = Order.listForSeller(req.seller.id).find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.status === 'cancelled') return res.status(422).json({ error: 'This order was cancelled' });
  Order.setSellerItemsStatus(order.id, req.seller.id, status);
  res.json(Order.listForSeller(req.seller.id).find((o) => o.id === order.id));
};

// ---- Earnings ----

exports.earnings = (req, res) => {
  res.json({ money: Seller.money(req.seller.id), commission: rateOf(req.seller), payouts: Seller.payouts(req.seller.id), currency: Setting.all().currency });
};
