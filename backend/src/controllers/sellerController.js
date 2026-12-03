// The seller panel: a seller's own products, the orders that contain them, and their earnings.
// Everything here is limited to the signed-in seller's own things. Seller accounts are opened by
// the store (admin panel). Sellers add and edit their products; the store approves them and
// switches them on and off. The house account manages the shop's own products (sellerModel).
const bcrypt = require('bcryptjs');
const Seller = require('../models/sellerModel');
const Product = require('../models/productModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const Pickup = require('../models/pickupModel');
const { removeImage, MAX_PHOTOS } = require('../middleware/upload');
const { readProduct, readPhotos } = require('./admin/productController');
const { isStore } = require('../config/sites');
const { text } = require('../utils/helpers');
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

exports.logout = async (req, res) => {
  delete req.session.sellerId;
  res.json({ ok: true });
};

exports.me = async (req, res) => res.json(await profile(req.seller));

// PUT /api/seller/pickup { pickup_pincode, pickup_city, pickup_state }: the seller's main pickup
// point (made if they have none). Kept for older pages; the panel now lists every point (below).
exports.setPickup = async (req, res) => {
  const { values, errors } = Seller.readPickup(req.body || {}, true);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the pickup address', errors });
  await Pickup.setMainFromFields(Pickup.sellerOf(req.seller.id), values);
  res.json(await profile(await Seller.findById(req.seller.id)));
};

// ---- Pickup points (pickupModel) ----

// Whose points a product of this seller's in `store` ships from: the shop's in that shop for the
// house account, the seller's own otherwise
const pickupOwner = (req, store) => (req.seller.house ? Pickup.shopOf(store) : Pickup.sellerOf(req.seller.id));

// The points the signed-in seller's products can ship from: { points, editable }. The house account
// gets the shop's points in both shops (each with its `store`); they are set in the admin panel.
exports.pickups = async (req, res) => {
  if (req.seller.house) {
    return res.json({ points: [...await Pickup.list(Pickup.shopOf('hills')), ...await Pickup.list(Pickup.shopOf('agro'))], editable: false });
  }
  res.json({ points: await Pickup.list(Pickup.sellerOf(req.seller.id)), editable: true });
};

// POST /api/seller/pickups, PUT /api/seller/pickups/:id { name, address, pincode, city, state, is_default }
exports.savePickup = async (req, res) => {
  const owner = Pickup.sellerOf(req.seller.id);
  const id = req.params.id ? Number(req.params.id) : null;
  if (id && !(await Pickup.findOwned(id, owner))) return res.status(404).json({ error: 'Pickup point not found' });
  if (!id && (await Pickup.list(owner)).length >= 20) return res.status(422).json({ error: 'You can have up to 20 pickup points' });
  const { values, errors } = Pickup.read(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the pickup point', errors });
  res.status(id ? 200 : 201).json(await Pickup.save(owner, id, values));
};

// Its products ship from the main point from then on
exports.removePickup = async (req, res) => {
  const owner = Pickup.sellerOf(req.seller.id);
  if (!(await Pickup.findOwned(Number(req.params.id), owner))) return res.status(404).json({ error: 'Pickup point not found' });
  res.json({ ok: true, moved: await Pickup.remove(owner, Number(req.params.id)) });
};

exports.changePassword = async (req, res) => {
  const body = req.body || {};
  if (!bcrypt.compareSync(String(body.current || ''), req.seller.password_hash)) return res.status(422).json({ error: 'Current password is incorrect' });
  if (String(body.next || '').length < 8) return res.status(422).json({ error: 'New password must be at least 8 characters' });
  await Seller.setPassword(req.seller.id, bcrypt.hashSync(String(body.next), 12));
  res.json({ ok: true });
};

// The house account sees only its products: the shop's orders and money are in the admin panel
exports.dashboard = async (req, res) => {
  const counts = await Seller.counts(req.seller);
  const { currency } = await Setting.all();
  if (req.seller.house) return res.json({ ...counts, currency, house: true });
  res.json({
    ...counts, money: await Seller.money(req.seller.id), commission: await rateOf(req.seller),
    currency, recentOrders: (await Order.listForSeller(req.seller.id)).slice(0, 5),
  });
};

// For the parts of the panel that are a seller's business only: orders, earnings, pickup address
exports.notHouse = (req, res, next) => {
  if (req.seller.house) return res.status(403).json({ error: 'The shop’s own orders, delivery and money are in the admin panel' });
  next();
};

// ---- Products ----

// Only ever finds a product that belongs to the signed-in seller (for the house account, one of the shop's own)
const own = async (req) => {
  const product = await Product.findById(Number(req.params.id));
  return product && (product.seller_id ?? null) === Seller.ownerOf(req.seller) ? product : null;
};

// The seller's own products, in either shop. ?q searches them; with ?page (and ?limit) one page of them.
// Each says whether it has been `ordered` (then it cannot be deleted).
exports.products = async (req, res) => res.json(await Product.search({ owner: Seller.ownerOf(req.seller) }, readList(req.query)));

exports.product = async (req, res) => {
  const product = await own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json({ ...product, ordered: await Product.isOrdered(product.id) });
};

// A new product waits for the store to approve it before shoppers can see it. The seller
// chooses the shop it is sold in (`store`: agro or hills). Switching it on or off and featuring it
// are the store's decisions: it starts switched on (so approving it puts it on sale) and not featured.
exports.createProduct = async (req, res) => {
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : 'agro';
  const { values, errors } = await readProduct(body, store);
  const choice = await Pickup.readChoice(body.pickup_id, pickupOwner(req, store));
  if (choice.error) errors.pickup_id = choice.error;
  else values.pickup_id = choice.pickupId;
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const photos = readPhotos(body, [], added);
  discard(added.filter((name) => !photos.includes(name)));
  res.status(201).json(await Product.create({ ...values, store, active: 1, featured: 0, seller_id: Seller.ownerOf(req.seller), approval: 'pending' }, photos));
};

// What shoppers read about a product, and the shop it is in. Changing any of it sends the product
// back for approval; stock can be changed freely. On/off and featured stay as the store set them.
const DESCRIBED = ['store', 'name', 'category_id', 'unit', 'description', 'price', 'mrp', 'brand', 'tax_rate', 'hsn', 'weight'];

exports.updateProduct = async (req, res) => {
  const product = await own(req);
  const body = req.body || {};
  const added = uploaded(req);
  const store = isStore(body.store) ? body.store : product ? product.store : 'agro';
  const { values, errors } = await readProduct(body, store, product ? product.id : null);
  values.store = store;
  // Where it ships from: changing only that does not need the store's approval again
  if (body.pickup_id !== undefined) {
    const choice = await Pickup.readChoice(body.pickup_id, pickupOwner(req, store));
    if (choice.error) errors.pickup_id = choice.error;
    else values.pickup_id = choice.pickupId;
  }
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
  await Product.update(product.id, { ...values, featured: product.featured, active: product.active }, photos);
  if (changed && product.approval !== 'pending') await Product.setApproval(product.id, 'pending', '');
  discard([...product.images, ...added].filter((name) => !photos.includes(name)));
  res.json(await Product.findById(product.id));
};

// A product that has been ordered stays, for the order records: it cannot be deleted
exports.removeProduct = async (req, res) => {
  const product = await own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (await Product.isOrdered(product.id)) {
    return res.status(409).json({ error: 'This product has been ordered, so it is kept for the order records and cannot be deleted. Set its stock to 0 to stop selling it, or ask the store to switch it off.' });
  }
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
