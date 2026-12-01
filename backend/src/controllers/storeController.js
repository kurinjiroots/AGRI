// Storefront: store info, catalogue and cart pricing, all for the shop the request is for (req.store)
const Setting = require('../models/settingModel');
const Category = require('../models/categoryModel');
const Banner = require('../models/bannerModel');
const Product = require('../models/productModel');
const payments = require('../services/paymentService');
const orderService = require('../services/orderService');
const shipping = require('../services/shippingService');
const { text } = require('../utils/helpers');

exports.store = async (req, res) => {
  res.json({ store: req.store, settings: await Setting.all(req.store), categories: await Category.all(req.store), brands: await Product.brands(req.store), banners: await Banner.listActive(req.store), paymentProvider: payments.PROVIDER, paymentTest: payments.testMode() });
};

// ?ids=3,7,12 -> [3, 7, 12]; undefined when the parameter is not sent
function readIds(value) {
  if (value === undefined) return undefined;
  return [...new Set(String(value).split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 100);
}

exports.products = async (req, res) => {
  res.json(await Product.listPublic({
    store: req.store,
    ids: readIds(req.query.ids),
    category: req.query.category ? String(req.query.category) : '',
    q: text(req.query.q, 80),
    brand: text(req.query.brand, 80),
    featured: !!req.query.featured,
    sort: req.query.sort,
  }));
};

exports.product = async (req, res) => {
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
};

exports.priceCart = async (req, res) => {
  const body = req.body || {};
  res.json(await orderService.priceCart(body.items, text(body.pincode, 10), req.store));
};

// "Can you deliver to my pincode?" for one product, from its page: ?pincode=643212&product=12&qty=1
exports.checkPincode = async (req, res) => {
  const pincode = text(req.query.pincode, 10).replace(/\s+/g, '');
  if (!shipping.PINCODE.test(pincode)) return res.status(422).json({ error: 'Enter a valid 6-digit PIN code' });
  const settings = await Setting.all(req.store);
  const product = await Product.findActiveById(Number(req.query.product), req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const qty = Math.max(1, Math.min(parseInt(req.query.qty, 10) || 1, 100));
  const lines = [{ product, qty }];
  res.json({ ...(await shipping.quote({ subtotal: product.price * qty, lines, pincode }, settings)), pincode, live: shipping.usesShiprocket(settings) });
};
