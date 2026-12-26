// Storefront: store info, catalogue and cart pricing, all for the shop the request is for (req.store)
const Setting = require('../models/settingModel');
const Category = require('../models/categoryModel');
const Banner = require('../models/bannerModel');
const Product = require('../models/productModel');
const payments = require('../services/paymentService');
const orderService = require('../services/orderService');
const coupons = require('../services/couponService');
const ordering = require('../services/orderingService');
const shipping = require('../services/shippingService');
const google = require('../services/googleService');
const { text } = require('../utils/helpers');
const Names = require('../utils/productNames');
const Pincodes = require('../utils/pincodes');

exports.store = async (req, res) => {
  const settings = await Setting.all(req.store);
  // Whether shoppers can order: online orders on and payments live (orderingService). A test
  // customer is told separately that they can (the account's `tester`).
  settings.orders_open = await ordering.forEveryone(req.store);
  // The Delhivery pickup locations booked from are the admin's (its order pages), not shoppers'
  delete settings.delhivery_locations;
  res.json({ store: req.store, settings, categories: await Category.allPublic(req.store), brands: await Product.brands(req.store), banners: await Banner.listActive(req.store), paymentProvider: payments.PROVIDER, paymentTest: await payments.testMode(req.store), googleSignIn: google.enabled(req.store) });
};

// ?ids=3,7,12 -> [3, 7, 12]; undefined when the parameter is not sent
function readIds(value) {
  if (value === undefined) return undefined;
  return [...new Set(String(value).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
}

// The products a shop page lists, each without the shop's own business (productModel.forShoppers)
exports.products = async (req, res) => {
  res.json((await Product.listPublic({
    store: req.store,
    ids: readIds(req.query.ids),
    category: req.query.category ? String(req.query.category) : '',
    q: text(req.query.q, 80),
    brand: text(req.query.brand, 80),
    brands: brandsOf(req.query.brands),
    featured: !!req.query.featured,
    sort: req.query.sort,
    limit: req.query.limit,
  })).map(Product.forShoppers));
};

// ?brands=Darmona|Hill Farm -> ['Darmona', 'Hill Farm'] (the brands ticked on the shop page)
const brandsOf = (value) => [...new Set(String(value || '').split('|').map((b) => b.trim().slice(0, 80)).filter(Boolean))].slice(0, 30);

// The brands of a shop page's products, searched as the shopper types in the Brands filter
exports.brands = async (req, res) => {
  res.json(await Product.brandsShown({
    store: req.store,
    category: req.query.category ? String(req.query.category) : '',
    q: text(req.query.q, 80),
    search: text(req.query.search, 80),
  }));
};

// Its page shows its other names under its name: those typed in its form, or else those it is
// given from its description and category (utils/productNames), as Google is given them
exports.product = async (req, res) => {
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json({ ...Product.forShoppers(product), other_names: Names.namesOf(product).join(', ') });
};

// `coupon` is a discount code typed in the cart; whether it applies comes back with the prices.
// `offers` are the codes meant for this shopper, with what each takes off this cart (couponService.offersFor).
exports.priceCart = async (req, res) => {
  const body = req.body || {};
  const customerId = req.customer ? req.customer.id : null;
  const [cart, settings] = await Promise.all([
    orderService.priceCart(body.items, text(body.pincode, 10), req.store, { coupon: text(body.coupon, 40), customerId }),
    Setting.all(req.store),
  ]);
  res.json({ ...orderService.forShoppers(cart), offers: await coupons.offersFor(req.store, customerId, settings.currency, cart.subtotal) });
};

// Where a PIN code is, for the address forms to fill in the town and state:
// { pincode, state, district, town, places } (utils/pincodes.js)
exports.pincode = (req, res) => {
  const pincode = String(req.params.pincode || '');
  if (!shipping.PINCODE.test(pincode)) return res.status(422).json({ error: 'Enter a valid 6-digit PIN code' });
  const place = Pincodes.placeOf(pincode);
  if (!place) return res.status(404).json({ error: 'This PIN code is not on India Post\'s list' });
  // The same for everyone, and India Post's list changes rarely
  res.set('Cache-Control', 'public, max-age=86400');
  res.json(place);
};

// "Can you deliver to my pincode?" for one product, from its page: ?pincode=643212&product=12&qty=1
// (&variant=3 for one of its pack sizes). Answers the delivery quote (services/shippingService.js)
// with how it was worked out: where the product is sent from, its weight, and what is left to
// spend for free delivery.
exports.checkPincode = async (req, res) => {
  const pincode = text(req.query.pincode, 10).replace(/\s+/g, '');
  if (!shipping.PINCODE.test(pincode)) return res.status(422).json({ error: 'Enter a valid 6-digit PIN code' });
  const settings = await Setting.all(req.store);
  const found = await Product.findActiveById(Number(req.query.product), req.store);
  const sizes = found && found.variants && found.variants.length;
  const product = found && (sizes ? Product.inSize(found, req.query.variant ?? found.variants[0].id) : found);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const qty = Math.max(1, Math.min(parseInt(req.query.qty, 10) || 1, 100));
  const lines = [{ product, qty }];
  const subtotal = product.price * qty;
  // Free for everyone, or for the signed-in customer (shippingService.freeFor)
  const quote = await shipping.quote({ subtotal, lines, pincode, freeFor: shipping.freeFor(settings, req.customer) }, settings);
  // Where this product is sent from, its weight, and how far the order is from free delivery
  const [{ from }] = await shipping.parcelsOf(lines, settings);
  res.json({
    ...quote, pincode, live: shipping.usesLiveRates(settings), qty,
    from: { name: from.name, pincode: from.pincode, city: from.city, state: from.state, seller: !!from.seller_id },
    item_weight: product.weight || settings.default_weight, weight_known: !!product.weight,
    // Nothing to add for a product that is never delivered free (`excluded`)
    free_left: quote.free_over > 0 && !quote.free && !quote.free_for && !quote.local && !quote.excluded ? quote.free_over - subtotal : 0,
  });
};
