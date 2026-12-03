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
const { readList, pageOfRows } = require('../utils/listQuery');

const uploaded = (req) => (req.files || []).map((file) => file.filename);
const discard = (filenames) => filenames.forEach(removeImage);

// The commission the store keeps from this seller, in percent
const rateOf = async (seller) => (seller.commission_rate === null ? (await Setting.all()).commission_rate : seller.commission_rate);
const profile = async (seller) => ({ ...Seller.toPublic(seller), commission: await rateOf(seller) });

exports.login = async (req, res) => {
  const body = req.body || {};
  const seller = await Seller.findByEmail(text(body.email, 160).toLowerCase());
  if (!seller || !bcrypt.compareSync(String(body.password || ''), seller.password_hash)) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  if (seller.approval === 'pending') return res.status(403).json({ error: 'Your seller account is waiting for approval. We will be in touch once it has been reviewed.' });
  if (seller.approval === 'rejected') return res.status(403).json({ error: 'Your seller application was not approved. Please contact the store.' });
  if (!seller.active) return res.status(403).json({ error: 'This seller account is switched off. Please contact the store.' });
  req.session.sellerId = seller.id;
  res.json(await profile(seller));
};

// A business applies to sell. The account can be used only after the store approves it.
exports.register = async (req, res) => {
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
  else if (await Seller.findByEmail(values.email)) errors.email = 'A seller account with this email already exists. Sign in instead.';
  if (values.phone.replace(/\D/g, '').length < 10) errors.phone = 'Enter a 10-digit mobile number';
  if (values.address.length < 10) errors.address = 'Enter your business address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  await Seller.create(values, bcrypt.hashSync(password, 12));
  res.status(201).json({ ok: true });
};

exports.logout = async (req, res) => {
  delete req.session.sellerId;
  res.json({ ok: true });
};

exports.me = async (req, res) => res.json(await profile(req.seller));

exports.changePassword = async (req, res) => {
  const body = req.body || {};
  if (!bcrypt.compareSync(String(body.current || ''), req.seller.password_hash)) return res.status(422).json({ error: 'Current password is incorrect' });
  if (String(body.next || '').length < 8) return res.status(422).json({ error: 'New password must be at least 8 characters' });
  await Seller.setPassword(req.seller.id, bcrypt.hashSync(String(body.next), 12));
  res.json({ ok: true });
};

exports.dashboard = async (req, res) => {
  res.json({
    ...await Seller.counts(req.seller.id), money: await Seller.money(req.seller.id), commission: await rateOf(req.seller),
    currency: (await Setting.all()).currency, recentOrders: (await Order.listForSeller(req.seller.id)).slice(0, 5),
  });
};

// ---- Products ----

// Only ever finds a product that belongs to the signed-in seller
const own = async (req) => {
  const product = await Product.findById(Number(req.params.id));
  return product && product.seller_id === req.seller.id ? product : null;
};

// The seller's products in both shops
// The seller's own products, in either shop. ?q searches them; with ?page (and ?limit) one page of them.
exports.products = async (req, res) => res.json(await Product.search({ seller: req.seller.id }, readList(req.query)));

exports.product = async (req, res) => {
  const product = await own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
};

// A new product waits for the store to approve it before shoppers can see it. The seller
// chooses the shop it is sold in (`store`: agro or hills).
exports.createProduct = async (req, res) => {
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : 'agro';
  const { values, errors } = await readProduct(body, store);
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const photos = readPhotos(body, [], added);
  discard(added.filter((name) => !photos.includes(name)));
  // Featuring a product on the home page is the store's decision
  res.status(201).json(await Product.create({ ...values, store, featured: 0, seller_id: req.seller.id, approval: 'pending' }, photos));
};

// What shoppers read about a product, and the shop it is in. Changing any of it sends the product
// back for approval; stock and "visible in the store" can be changed freely.
const DESCRIBED = ['store', 'name', 'category_id', 'unit', 'description', 'price', 'mrp', 'brand', 'tax_rate', 'hsn', 'weight'];

exports.updateProduct = async (req, res) => {
  const product = await own(req);
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : product ? product.store : 'agro';
  const { values, errors } = await readProduct(body, store, product ? product.id : null);
  values.store = store;
  const photos = product ? readPhotos(body, product.images, added) : [];
  if (photos.length > MAX_PHOTOS) errors.images = `A product can have up to ${MAX_PHOTOS} photos`;
  if (!product || Object.keys(errors).length) {
    discard(added);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.status(422).json({ error: 'Please check the form', errors });
  }

  // A size's name, price or MRP is described too; its stock is not
  const sizesOf = (list) => JSON.stringify((list || []).map(({ label, price, mrp, weight }) => [label, price, mrp, weight]));
  const next = Product.withSizeTotals(values);
  const changed = DESCRIBED.some((field) => (next[field] ?? null) !== (product[field] ?? null)) || sizesOf(next.variants) !== sizesOf(product.variants)
    || photos.join('|') !== product.images.join('|');
  await Product.update(product.id, { ...values, featured: product.featured }, photos);
  if (changed && product.approval !== 'pending') await Product.setApproval(product.id, 'pending', '');
  discard([...product.images, ...added].filter((name) => !photos.includes(name)));
  res.json(await Product.findById(product.id));
};

exports.removeProduct = async (req, res) => {
  const product = await own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  await Product.remove(product.id);
  discard(product.images);
  res.json({ ok: true });
};

// ---- Orders ----

const SELLER_STATUSES = ['processing', 'shipped', 'delivered', 'cancelled'];

// The seller's orders: ?status (how far the seller has got with them) and ?q (a search) pick
// some. With ?page (and ?limit) the answer is one page: { rows, total, all, counts, page, limit },
// `counts` saying how many of all their orders are at each status.
exports.orders = async (req, res) => {
  const list = readList(req.query);
  const status = SELLER_STATUSES.includes(req.query.status) ? req.query.status : null;
  const every = await Order.listForSeller(req.seller.id);
  const found = list.q ? await Order.listForSeller(req.seller.id, list.q) : every;
  const rows = status ? found.filter((order) => order.status === status) : found;
  if (!list.paged) return res.json(rows);
  const counts = { all: every.length };
  for (const name of SELLER_STATUSES) counts[name] = every.filter((order) => order.status === name).length;
  res.json({ ...pageOfRows(rows, list), all: status ? counts[status] : counts.all, counts });
};

// The seller moves their own items of an order on: shipped, then delivered
exports.setOrderStatus = async (req, res) => {
  const status = (req.body || {}).status;
  if (!['processing', 'shipped', 'delivered'].includes(status)) return res.status(422).json({ error: 'Choose a valid status' });
  const order = (await Order.listForSeller(req.seller.id)).find((o) => o.id === Number(req.params.id));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.status === 'cancelled') return res.status(422).json({ error: 'This order was cancelled' });
  await Order.setSellerItemsStatus(order.id, req.seller.id, status);
  res.json((await Order.listForSeller(req.seller.id)).find((o) => o.id === order.id));
};

// ---- Earnings ----

exports.earnings = async (req, res) => {
  res.json({ money: await Seller.money(req.seller.id), commission: await rateOf(req.seller), payouts: await Seller.payouts(req.seller.id), currency: (await Setting.all()).currency });
};
