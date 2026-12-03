// Product reviews: shoppers read them, buyers write them, the store hides any that break its rules
const Product = require('../models/productModel');
const Review = require('../models/reviewModel');
const { text } = require('../utils/helpers');
const { readList } = require('../utils/listQuery');

// GET /api/products/:slug/reviews: the stars, the reviews, and for a signed-in shopper their own
// review and whether they may write one (only after buying the product)
exports.list = async (req, res) => {
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const [summary, reviews] = await Promise.all([Review.summary(product.id), Review.forProduct(product.id)]);
  const customer = req.customer;
  res.json({
    summary, reviews,
    mine: customer ? await Review.findMine(product.id, customer.id) : null,
    can_review: customer ? await Review.hasBought(product.id, customer.id) : false,
    signed_in: !!customer,
  });
};

// POST /api/products/:slug/reviews { rating, title, body }: writes or changes the shopper's review
exports.save = async (req, res) => {
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (!await Review.hasBought(product.id, req.customer.id)) {
    return res.status(403).json({ error: 'Only customers who bought this product can review it' });
  }
  const body = req.body || {};
  const rating = Number(body.rating);
  const values = { rating, title: text(body.title, 100), body: text(body.body, 2000) };
  const errors = {};
  if (!(Number.isInteger(rating) && rating >= 1 && rating <= 5)) errors.rating = 'Choose from 1 to 5 stars';
  if (values.body && values.body.length < 10) errors.body = 'Write a little more, or leave it empty';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check your review', errors });
  res.status(201).json(await Review.save({ product, customer: req.customer, ...values }));
};

// GET /api/reviews: the shop's latest reviews, for its home page
exports.latest = async (req, res) => res.json(await Review.latestForStore(req.store, 6));

// ---- The store (admin) ----

exports.adminList = async (req, res) => {
  const status = ['published', 'hidden'].includes(req.query.status) ? req.query.status : '';
  res.json(await Review.search(req.store, status, readList(req.query)));
};

exports.adminSetStatus = async (req, res) => {
  const status = (req.body || {}).status;
  if (!['published', 'hidden'].includes(status)) return res.status(422).json({ error: 'Choose show or hide' });
  const review = await Review.setStatus(Number(req.params.id), status);
  if (!review) return res.status(404).json({ error: 'Review not found' });
  res.json(review);
};
