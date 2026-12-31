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
const Category = require('../models/categoryModel');
const { CODES, hsnFor } = require('../utils/hsn');
const shiprocket = require('../services/shiprocketService');
const notify = require('../services/notifyService');
const { isGstin, isFssai } = require('../services/invoiceService');
const Shipments = require('../services/shipmentService');
const { removeImage, MAX_PHOTOS } = require('../middleware/upload');
const { readProduct, readPhotos, keepSharePicture } = require('./admin/productController');
const { isStore } = require('../config/sites');
const { text, EMAIL } = require('../utils/helpers');
const { timeIn } = require('../config/db');
const { readList, pageOfRows, wholePeriod, daysIn, addDays, everyDay, periodOf } = require('../utils/listQuery');

const uploaded = (req) => (req.files || []).map((file) => file.filename);
const discard = (filenames) => filenames.forEach(removeImage);

// The shop a seller's figures are shown in the settings of (currency, commission): the first they sell in
const shopOfSeller = (seller) => Seller.storesOf(seller)[0] || 'agro';
// The commission the store keeps from this seller, in percent: their own rate, or their shop's usual one
const rateOf = async (seller) => (seller.commission_rate === null ? (await Setting.all(shopOfSeller(seller))).commission_rate : seller.commission_rate);
// `stores`: the shops the seller sells in, set by the store (both for the house account)
const profile = async (seller) => ({ ...Seller.toPublic(seller), stores: Seller.storesOf(seller), commission: await rateOf(seller) });

// "Kurinji Roots" / "Agro", for messages
const SHOP_NAMES = { hills: 'Kurinji Roots', agro: 'Agro' };
const notTheirs = (seller) => `You sell in the ${Seller.storesOf(seller).map((store) => SHOP_NAMES[store]).join(' and ')} shop only. Ask the store if you want to sell in another.`;
// Every product is sent from a pickup point, and its delivery is worked out from that point's PIN
// code to the customer's: a product cannot be saved until its owner has one (in that shop, for the
// house account)
const noPickup = (seller, store) => (seller.house
  ? `Add a pickup point for the ${SHOP_NAMES[store]} shop on the Dashboard first: delivery is worked out from its PIN code`
  : 'Add your pickup point on the Dashboard first: delivery is worked out from its PIN code');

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
// looks after the shop's points, which each shop has its own of: with ?store=hills|agro that shop's,
// else both shops' (each with its `store`, for the product form).
exports.pickups = async (req, res) => {
  if (req.seller.house) {
    const store = req.query.store;
    if (store !== undefined && !(isStore(store) && Seller.storesOf(req.seller).includes(store))) return res.status(404).json({ error: 'No such shop' });
    const stores = store ? [store] : Seller.storesOf(req.seller);
    const points = [];
    for (const each of stores) points.push(...await Pickup.list(Pickup.shopOf(each)));
    return res.json({ points, editable: true, ...(store ? { store } : {}) });
  }
  res.json({ points: await Pickup.list(Pickup.sellerOf(req.seller.id)), editable: true });
};

// Whose points a change is to: the seller's own, or for the house account the shop's in
// ?store=hills|agro (with their name in Shiprocket, `location`, which couriers are booked with).
// null when the house account has not said which shop.
const pickupsChanged = (req) => {
  if (!req.seller.house) return { owner: Pickup.sellerOf(req.seller.id), shop: false };
  return isStore(req.query.store) && Seller.storesOf(req.seller).includes(req.query.store) ? { owner: Pickup.shopOf(req.query.store), shop: true } : null;
};

// POST /api/seller/pickups, PUT /api/seller/pickups/:id { name, address, pincode, city, state, is_default }
// (and `location` for the shop's)
exports.savePickup = async (req, res) => {
  const which = pickupsChanged(req);
  if (!which) return res.status(422).json({ error: 'Choose the shop the pickup point is for' });
  const { owner } = which;
  const id = req.params.id ? Number(req.params.id) : null;
  if (id && !(await Pickup.findOwned(id, owner))) return res.status(404).json({ error: 'Pickup point not found' });
  if (!id && (await Pickup.list(owner)).length >= 20) return res.status(422).json({ error: 'You can have up to 20 pickup points' });
  const { values, errors } = Pickup.read(req.body || {}, { shop: which.shop });
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the pickup point', errors });
  res.status(id ? 200 : 201).json(await Pickup.save(owner, id, values));
};

// Its products ship from the main point from then on
exports.removePickup = async (req, res) => {
  const which = pickupsChanged(req);
  if (!which) return res.status(422).json({ error: 'Choose the shop the pickup point is for' });
  const { owner } = which;
  if (!(await Pickup.findOwned(Number(req.params.id), owner))) return res.status(404).json({ error: 'Pickup point not found' });
  const kept = await Pickup.keepLast(owner);
  if (kept) return res.status(422).json({ error: kept });
  res.json({ ok: true, moved: await Pickup.remove(owner, Number(req.params.id)) });
};

// GET /api/seller/shipping/pickups?store=hills|agro: the pickup addresses saved in that shop's
// Shiprocket account (each shop can have its own), to fill one of the shop's points in from (house
// account only: sellers' parcels are not booked through Shiprocket). Agro's when no shop is named.
exports.shiprocketPickups = async (req, res) => {
  const store = req.query.store === undefined ? shopOfSeller(req.seller) : req.query.store;
  if (!isStore(store) || !Seller.storesOf(req.seller).includes(store)) return res.status(404).json({ error: 'No such shop' });
  if (!(await Setting.shiprocketOn(store))) return res.status(422).json({ error: 'Shiprocket is turned off for this shop (Settings › Shipping)' });
  const ship = shiprocket.of(store);
  const missing = await ship.configError();
  if (missing) return res.status(422).json({ error: missing });
  try {
    res.json(await ship.pickupLocations());
  } catch (err) {
    res.status(502).json({ error: err.message });
  }
};

// ---- My profile ----

// PUT /api/seller/me { name, contact_name, phone, address, gstin, fssai }: what the seller changes of
// their own account. Their email (they sign in with it), shops and commission stay with the store.
exports.updateProfile = async (req, res) => {
  const body = req.body || {};
  const values = {
    name: text(body.name, 120),
    contact_name: text(body.contact_name, 120),
    phone: text(body.phone, 40),
    address: text(body.address, 300),
    gstin: text(body.gstin, 20).toUpperCase().replace(/\s+/g, ''),
    fssai: String(body.fssai ?? '').replace(/\D/g, '').slice(0, 14),
  };
  const errors = {};
  if (values.name.length < 2) errors.name = 'Enter the business name';
  if (values.phone && values.phone.replace(/\D/g, '').length < 7) errors.phone = 'Enter a valid phone number';
  if (values.gstin && !isGstin(values.gstin)) errors.gstin = 'A GSTIN has 15 characters, like 33ABCDE1234F1Z5';
  if (values.fssai && !isFssai(values.fssai)) errors.fssai = 'An FSSAI licence number has 14 digits';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  await Seller.updateProfile(req.seller.id, values);
  res.json(await profile(await Seller.findById(req.seller.id)));
};

// PUT /api/seller/password { current, next }
exports.changePassword = async (req, res) => {
  const body = req.body || {};
  const next = String(body.next || '');
  if (!bcrypt.compareSync(String(body.current || ''), req.seller.password_hash)) return res.status(422).json({ error: 'Current password is incorrect', errors: { current: 'This is not your current password' } });
  if (next.length < 8) return res.status(422).json({ error: 'New password must be at least 8 characters', errors: { next: 'At least 8 characters' } });
  if (next.length > 200) return res.status(422).json({ error: 'Password is too long', errors: { next: 'Password is too long' } });
  await Seller.setPassword(req.seller.id, bcrypt.hashSync(next, 12));
  res.json({ ok: true });
};

// ---- A forgotten password ----

// Who may sign in: a seller the store approved and has not switched off
const maySignIn = (seller) => !!seller && !!seller.active && seller.approval === 'approved';

// POST /api/seller/forgot-password { email }: emails the seller a link to set a new password (not
// more than once a minute). The answer is the same whether or not the email has a seller account,
// so it tells no one who sells here.
exports.forgotPassword = async (req, res) => {
  const email = text((req.body || {}).email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(422).json({ error: 'Enter the email you sign in with', errors: { email: 'Enter the email you sign in with' } });
  const seller = await Seller.findByEmail(email);
  const justSent = seller && seller.reset_token_at && seller.reset_token_at > timeIn(-1);
  if (maySignIn(seller) && !justSent) notify.sellerPasswordReset(seller, await Seller.newResetToken(seller.id), Seller.RESET_MINUTES);
  res.json({ ok: true, minutes: Seller.RESET_MINUTES });
};

// POST /api/seller/reset-password/check { token }: whether the link still works, and for whom
exports.checkReset = async (req, res) => {
  const seller = await Seller.findByResetToken((req.body || {}).token);
  if (!seller) return res.status(410).json({ error: 'This link has expired or has already been used. Ask for a new one.' });
  res.json({ ok: true, email: seller.email });
};

// POST /api/seller/reset-password { token, password }: the new password; the seller is signed in
// with it (unless the store has switched the account off)
exports.resetPassword = async (req, res) => {
  const body = req.body || {};
  const password = String(body.password || '');
  if (password.length < 8) return res.status(422).json({ error: 'A password needs at least 8 characters', errors: { password: 'At least 8 characters' } });
  if (password.length > 200) return res.status(422).json({ error: 'Password is too long', errors: { password: 'Password is too long' } });
  const seller = await Seller.resetPassword(body.token, bcrypt.hashSync(password, 12));
  if (!seller) return res.status(410).json({ error: 'This link has expired or has already been used. Ask for a new one.' });
  if (!maySignIn(seller)) return res.json({ ok: true, seller: null });
  req.session.sellerId = seller.id;
  res.json({ ok: true, seller: await profile(seller) });
};

// The last `length` days (CHART_DAYS unless said), oldest first, with what the seller sold on each (zeros on days without)
const CHART_DAYS = 30;
const dayKey = (date) => date.toISOString().slice(0, 10);
async function salesChart(sellerId, shops, length = CHART_DAYS) {
  const byDay = new Map((await Order.sellerDailySales(sellerId, length, shops)).map((row) => [row.day, row]));
  const today = new Date();
  const days = [];
  for (let back = length - 1; back >= 0; back--) {
    const day = dayKey(new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back)));
    const row = byDay.get(day);
    days.push({ day, orders: row ? row.orders : 0, revenue: row ? row.revenue : 0 });
  }
  return days;
}
// The same for days of one's own ({ from, to }): a year at most, the last of them for a longer period
async function salesChartIn(sellerId, shops, range) {
  const shown = daysIn(range) > 366 ? { from: addDays(range.to, -365), to: range.to } : range;
  const byDay = new Map((await Order.sellerDailySales(sellerId, shown, shops)).map((row) => [row.day, row]));
  return everyDay(shown).map((day) => ({ day, orders: byDay.get(day)?.orders || 0, revenue: byDay.get(day)?.revenue || 0 }));
}

// The house account's figures are the shop's own items (in both shops, or a shop's own house
// login's shop); its money is in the admin panel
exports.dashboard = async (req, res) => {
  const owner = Seller.ownerOf(req.seller);
  const shops = Seller.ordersIn(req.seller);
  const [counts, { currency }, chart, orders, stock] = await Promise.all([
    Seller.counts(req.seller), Setting.all(shopOfSeller(req.seller)), salesChart(owner, shops),
    Order.listForSeller(owner, '', shops), Product.stockOf(owner, Seller.storesOf(req.seller)),
  ]);
  // `stock`: products in the store, how many are running low or sold out, and the lowest
  const common = { ...counts, currency, chart, recentOrders: orders.slice(0, 5), stock };
  if (req.seller.house) return res.json({ ...common, house: true });
  res.json({ ...common, money: await Seller.money(req.seller.id), commission: await rateOf(req.seller) });
};

// The figures that depend on the period chosen at the top of the dashboard, for the seller's own
// items (the house account's: the shop's own). ?days=1 (today), 7, 30, 90 or 365; anything else is
// all time. `before` is the same length of time just before, to say whether things went up or down;
// `byShop` only for those who sell in both shops.
const PERIODS = [1, 7, 30, 90, 365];
exports.dashboardPeriod = async (req, res) => {
  const owner = Seller.ownerOf(req.seller);
  const shops = Seller.ordersIn(req.seller);
  // ?days=custom with ?from and ?to: days of one's own, as on the admin dashboard
  const range = req.query.days === 'custom' ? wholePeriod(req.query) : null;
  if (req.query.days === 'custom' && !range) return res.status(422).json({ error: 'Choose the first and the last day' });
  const days = range || (PERIODS.includes(Number(req.query.days)) ? Number(req.query.days) : null);
  // The chart shows a day per point: a week at least, three months at most (days of one's own: each)
  const chartDays = range ? Math.min(daysIn(range), 366) : days ? Math.min(Math.max(days, 7), 90) : 90;
  const [sales, before, series, statusCounts, topProducts] = await Promise.all([
    Order.sellerSales(owner, days, 0, shops),
    days ? Order.sellerSales(owner, days, days, shops) : null,
    range ? salesChartIn(owner, shops, range) : salesChart(owner, shops, chartDays),
    Order.sellerStatusCounts(owner, days, shops),
    Order.sellerTopProducts(owner, 5, days, shops),
  ]);
  res.json({
    days: range ? 'custom' : days, ...(range ? { from: range.from, to: range.to } : {}), chartDays,
    orders: sales.orders, revenue: sales.revenue, items: sales.items, customers: sales.customers,
    averageOrder: sales.orders ? Math.round(sales.revenue / sales.orders) : 0,
    before: before && { orders: before.orders, revenue: before.revenue, items: before.items, customers: before.customers },
    byShop: Seller.storesOf(req.seller).length > 1 ? sales.byShop : [],
    series, statusCounts, topProducts,
  });
};

// For the parts of the panel that are a seller's business only: earnings and the old single pickup
// address (the house account processes the shop's own orders and looks after its pickup points)
exports.notHouse = (req, res, next) => {
  if (req.seller.house) return res.status(403).json({ error: 'The shop’s own money is in the admin panel' });
  next();
};

// For the parts that are the shop's own account's only
exports.houseOnly = (req, res, next) => {
  if (!req.seller.house) return res.status(403).json({ error: 'Only the shop’s own account can do this' });
  next();
};

// ---- Products ----

// Only ever finds a product that belongs to the signed-in seller (for the house account, one of the
// shop's own), in a shop they sell in
const own = async (req) => {
  const product = await Product.findById(Number(req.params.id));
  return product && (product.seller_id ?? null) === Seller.ownerOf(req.seller) && Seller.storesOf(req.seller).includes(product.store) ? product : null;
};

// The seller's own products in the shops they sell in. ?q searches them; with ?page (and ?limit)
// one page of them. Each says whether it has been `ordered` (then it cannot be deleted).
// ---- HSN codes (utils/hsn.js) ----
// Every code the shops' kinds of product have, with what each is for: [{ code, name }]
exports.hsnCodes = (req, res) => res.json(CODES);

// The code of the product being filled in, from its kind: ?store, ?category_id (one of that shop's),
// ?name, ?description (its first lines are enough) and ?tax_rate. { code, name }, both '' when its
// kind does not say (the seller types or picks one).
exports.suggestHsn = async (req, res) => {
  const q = req.query;
  const store = isStore(q.store) ? q.store : shopOfSeller(req.seller);
  const id = Number(q.category_id) || null;
  const names = id && await Category.findInStore(id, store) ? await Category.namesOf(id) : {};
  const found = hsnFor({ name: text(q.name, 150), description: text(q.description, 1000), tax_rate: q.tax_rate ?? null, ...names });
  res.json(found || { code: '', name: '' });
};

exports.products = async (req, res) => res.json(await Product.search({ owner: Seller.ownerOf(req.seller), stores: Seller.storesOf(req.seller) }, readList(req.query)));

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
  const store = isStore(body.store) ? body.store : Seller.storesOf(req.seller)[0];
  const { values, errors } = await readProduct(body, store);
  if (!Seller.storesOf(req.seller).includes(store)) errors.store = notTheirs(req.seller);
  const choice = await Pickup.readChoice(body.pickup_id, pickupOwner(req, store));
  if (choice.error) errors.pickup_id = choice.error;
  else values.pickup_id = choice.pickupId;
  if (!(await Pickup.hasAny(pickupOwner(req, store)))) errors.pickup_id = noPickup(req.seller, store);
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const photos = readPhotos(body, [], added);
  discard(added.filter((name) => !photos.includes(name)));
  res.status(201).json(await Product.create({ ...values, store, active: 1, featured: 0, seller_id: Seller.ownerOf(req.seller), approval: 'pending' }, photos, req.seller.name));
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
  if (!Seller.storesOf(req.seller).includes(store)) errors.store = notTheirs(req.seller);
  // Where it ships from: changing only that does not need the store's approval again
  if (body.pickup_id !== undefined) {
    const choice = await Pickup.readChoice(body.pickup_id, pickupOwner(req, store));
    if (choice.error) errors.pickup_id = choice.error;
    else values.pickup_id = choice.pickupId;
  }
  if (!(await Pickup.hasAny(pickupOwner(req, store)))) errors.pickup_id = noPickup(req.seller, store);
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
  // Its title and description in Google and its other names are read too, when the form sent them
  const googleText = ['seo_title', 'seo_description', 'other_names'].some((field) => next[field] !== undefined && next[field] !== (product[field] || ''));
  const changed = DESCRIBED.some((field) => (next[field] ?? null) !== (product[field] ?? null)) || sizesOf(next.variants) !== sizesOf(product.variants)
    || photos.join('|') !== product.images.join('|') || googleText;
  await Product.update(product.id, { ...values, featured: product.featured, active: product.active }, photos, req.seller.name);
  if (changed && product.approval !== 'pending') await Product.setApproval(product.id, 'pending', '');
  discard([...product.images, ...added].filter((name) => !photos.includes(name)));
  res.json(await Product.findById(product.id));
};

// JPEG copies of the main photos of the seller's products, for link previews: those still to make
// ([{ id, image }]), and one made in the panel (productModel: sharePicture)
exports.sharePicturesNeeded = async (req, res) => res.json(await Product.needingSharePicture({ seller_id: Seller.ownerOf(req.seller), store: { $in: Seller.storesOf(req.seller) } }));
exports.saveSharePicture = async (req, res) => keepSharePicture(req, res, await own(req));

// A product that has been ordered stays, for the order records: it cannot be deleted
exports.removeProduct = async (req, res) => {
  const product = await own(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (await Product.isOrdered(product.id)) {
    return res.status(409).json({ error: 'This product has been ordered, so it is kept for the order records and cannot be deleted. Set its stock to 0 to stop selling it, or ask the store to switch it off.' });
  }
  await Product.remove(product.id);
  discard([...product.images, ...(product.share_image ? [product.share_image] : [])]);
  res.json({ ok: true });
};

// ---- Orders ----

// Placed (waiting for the shop to approve the order), ready for shipment, shipped, delivered, cancelled
const SELLER_STATUSES = ['processing', 'ready', 'shipped', 'delivered', 'cancelled'];

// The seller's orders: ?status (how far the seller has got with them) and ?q (a search) pick
// some. With ?page (and ?limit) the answer is one page: { rows, total, all, counts, page, limit },
// `counts` saying how many of all their orders are at each status, with `processingValue` and
// `readyValue` (what the items waiting for approval, and those ready to ship, sold for) and `currency`.
exports.orders = async (req, res) => {
  const list = readList(req.query);
  const status = SELLER_STATUSES.includes(req.query.status) ? req.query.status : null;
  const owner = Seller.ownerOf(req.seller);
  const shops = Seller.ordersIn(req.seller);
  const every = await Order.listForSeller(owner, '', shops);
  const found = list.q ? await Order.listForSeller(owner, list.q, shops) : every;
  const rows = status ? found.filter((order) => order.status === status) : found;
  if (!list.paged) return res.json(rows);
  const counts = { all: every.length };
  for (const name of SELLER_STATUSES) counts[name] = every.filter((order) => order.status === name).length;
  counts.processingValue = every.filter((order) => order.status === 'processing').reduce((sum, order) => sum + order.total, 0);
  counts.readyValue = every.filter((order) => order.status === 'ready').reduce((sum, order) => sum + order.total, 0);
  counts.currency = (await Setting.all(shopOfSeller(req.seller))).currency;
  res.json({ ...pageOfRows(rows, list), all: status ? counts[status] : counts.all, counts });
};

// One of the seller's orders, as in the list (their own items only: the shop's, for the house
// account), with their parcels (`shipments`: one per pickup point their items are sent from, and how
// each is on its way). The house account also gets what the admin's order page shows for sending
// the shop's parcels: the delivery quoted at checkout (`parcels`), what the customer paid for
// delivery (`shipping`), whether sellers send some of it (`sellers_too`), and test orders.
async function orderView(owner, id, shops = {}) {
  const part = await Order.findForSeller(id, owner, shops);
  if (!part) return null;
  const order = await Order.findById(id);
  const items = await Order.items(id);
  const parcels = await Shipments.parcelsOf(order, owner, items);
  return {
    ...part, shipments: parcels.map(Shipments.shown),
    ...(owner === null ? { parcels: order.parcels || [], shipping: order.shipping || 0, sellers_too: items.some((item) => item.seller_id && item.status !== 'cancelled'), payment_mode: order.payment_mode || null,
      // Booking a delivery partner directly is for the admin panel only
      sending: { ...(await Shipments.sendingFor(order.store)), partners: [] } } : {}),
  };
}

exports.order = async (req, res) => {
  const order = await orderView(Seller.ownerOf(req.seller), Number(req.params.id), Seller.ordersIn(req.seller));
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(order);
};

// Runs one of the shipment service's actions on one of the seller's orders, as the seller (the
// shop, for the house account), then answers with the order as orderView gives it
const shipAct = (work) => async (req, res) => {
  const owner = Seller.ownerOf(req.seller);
  const shops = Seller.ordersIn(req.seller);
  const id = Number(req.params.id);
  if (!(await Order.findForSeller(id, owner, shops))) return res.status(404).json({ error: 'Order not found' });
  try {
    await work(await Order.findById(id), req.body || {}, owner);
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    return res.status(err.status).json({ error: err.message, ...(err.errors ? { errors: err.errors } : {}) });
  }
  res.json(await orderView(owner, id, shops));
};

// Sent without Shiprocket, one of the seller's parcels ({ key }): delivered by hand ({ method:
// 'direct', note }) or with a courier they booked themselves ({ method: 'other', courier, awb,
// tracking_url }), which the customer is given. Their items are marked shipped once every parcel
// of theirs is on its way. Sent again, it corrects what was typed.
exports.sendManually = shipAct((order, body, owner) => Shipments.sendManually(order, body, owner));

// The house account books the shop's parcels through Shiprocket, on the shop's wallet, as the
// admin panel does: entered in Shiprocket ({ key }), then a courier booked ({ key, courier_id }:
// one chosen from the rates; Shiprocket chooses without it)
exports.createShipment = shipAct((order, body) => Shipments.createShipment(order, body.key));
exports.assignAwb = shipAct((order, body) => Shipments.bookCourier(order, body));

// What each courier charges to send the order (house account)
exports.orderRates = async (req, res) => {
  const id = Number(req.params.id);
  if (!(await Order.findForSeller(id, null, Seller.ordersIn(req.seller)))) return res.status(404).json({ error: 'Order not found' });
  try {
    res.json(await Shipments.rates(await Order.findById(id)));
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};

// Where one of the seller's parcels is (?awb=; the shop's, for the house account)
exports.trackShipment = async (req, res) => {
  const owner = Seller.ownerOf(req.seller);
  const id = Number(req.params.id);
  if (!(await Order.findForSeller(id, owner, Seller.ordersIn(req.seller)))) return res.status(404).json({ error: 'Order not found' });
  try {
    res.json(await Shipments.track(await Order.findById(id), req.query.awb, owner));
  } catch (err) {
    if (!(err instanceof Shipments.Refused)) throw err;
    res.status(err.status).json({ error: err.message });
  }
};

// The house account cancels an order, as the admin can: every line, the sellers' too; the shop's
// own items go back into stock. The customer is refunded from the payment provider.
exports.cancelOrder = async (req, res) => {
  const id = Number(req.params.id);
  const shops = Seller.ordersIn(req.seller);
  if (!(await Order.findForSeller(id, null, shops))) return res.status(404).json({ error: 'Order not found' });
  const order = await Order.findById(id);
  if (order.status === 'cancelled') return res.status(422).json({ error: 'This order is already cancelled' });
  await Order.setStatus(order, 'cancelled');
  res.json(await orderView(null, id, shops));
};

// The house account approves a placed order, as the admin can: it is then ready for shipment,
// the sellers' items too, and its parcels can be sent
exports.approveOrder = async (req, res) => {
  const id = Number(req.params.id);
  const shops = Seller.ordersIn(req.seller);
  if (!(await Order.findForSeller(id, null, shops))) return res.status(404).json({ error: 'Order not found' });
  const order = await Order.findById(id);
  if (order.status !== 'processing') return res.status(422).json({ error: order.status === 'cancelled' ? 'This order was cancelled' : 'This order is already approved' });
  await Order.setStatus(order, 'ready');
  res.json(await orderView(null, id, shops));
};

// The seller moves their own items of an order on: shipped, then delivered (or back a step). The
// house account moves the shop's own items; the order as a whole follows its items (orderModel).
// Nothing is sent before the shop has approved the order.
exports.setOrderStatus = async (req, res) => {
  const status = (req.body || {}).status;
  if (!['processing', 'ready', 'shipped', 'delivered'].includes(status)) return res.status(422).json({ error: 'Choose a valid status' });
  const owner = Seller.ownerOf(req.seller);
  const shops = Seller.ordersIn(req.seller);
  const order = await Order.findForSeller(Number(req.params.id), owner, shops);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  if (order.status === 'cancelled') return res.status(422).json({ error: 'This order was cancelled' });
  if (order.order_status === 'processing' && (status === 'shipped' || status === 'delivered')) {
    return res.status(422).json({ error: 'The shop has not approved this order yet: it can be sent once it is ready for shipment' });
  }
  await Order.setSellerItemsStatus(order.id, owner, status);
  res.json(await orderView(owner, order.id, shops));
};

// ---- Earnings ----

// What they sold on the days asked for (?from, ?to; all time without them), split up: the GST in
// their sales, the store's commission, the GST on it, and what is theirs, with each item
exports.split = async (req, res) => res.json(await require('./admin/sellerController').splitOf(req.seller, periodOf(req.query)));

exports.earnings = async (req, res) => {
  res.json({ money: await Seller.money(req.seller.id), commission: await rateOf(req.seller), commission_gst: (await Setting.all(shopOfSeller(req.seller))).commission_gst_rate, payouts: await Seller.payouts(req.seller.id), currency: (await Setting.all(shopOfSeller(req.seller))).currency });
};
