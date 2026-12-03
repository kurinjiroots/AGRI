// Product reviews: shoppers read the approved ones on the product page; buyers write theirs from
// their account (one review page per product they bought); the store approves each one before it
// is shown, and can hide any that break its rules.
const Product = require('../models/productModel');
const Review = require('../models/reviewModel');
const { text } = require('../utils/helpers');
const { readList } = require('../utils/listQuery');

const SIGN_IN = { error: 'Please sign in to review what you bought', signInRequired: true };
const NOT_BOUGHT = 'Only customers who bought this product can review it';

// GET /api/products/:slug/reviews: the stars and the approved reviews
exports.list = async (req, res) => {
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const [summary, reviews] = await Promise.all([Review.summary(product.id), Review.forProduct(product.id)]);
  res.json({ summary, reviews });
};

// GET /api/reviews: the shop's latest reviews, for its home page
exports.latest = async (req, res) => res.json(await Review.latestForStore(req.store, 6));

// ---- The customer's own reviews (/api/account/reviews) ----

// GET /api/account/reviews: what the customer bought in this shop, each with their review
exports.mine = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  res.json(await Review.purchasedBy(req.customer.id, req.store));
};

// GET /api/account/reviews/:slug: the product, the customer's review of it, and whether they may
// write one (only after buying it)
exports.mineFor = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const [review, canReview] = await Promise.all([Review.findMine(product.id, req.customer.id), Review.hasBought(product.id, req.customer.id)]);
  res.json({
    product: { id: product.id, name: product.name, slug: product.slug, image: product.image, unit: product.unit },
    review, can_review: canReview,
  });
};

// POST /api/account/reviews/:slug { rating, title, body }: writes or changes the customer's review.
// It is shown on the website once the store approves it.
exports.save = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const product = await Product.findPublicBySlug(req.params.slug, req.store);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  if (!await Review.hasBought(product.id, req.customer.id)) return res.status(403).json({ error: NOT_BOUGHT });
  const body = req.body || {};
  const rating = Number(body.rating);
  const values = { rating, title: text(body.title, 100), body: text(body.body, 2000) };
  const errors = {};
  if (!(Number.isInteger(rating) && rating >= 1 && rating <= 5)) errors.rating = 'Choose from 1 to 5 stars';
  if (values.body && values.body.length < 10) errors.body = 'Write a little more, or leave it empty';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check your review', errors });
  res.status(201).json(await Review.save({ product, customer: req.customer, ...values }));
};

// ---- The store (admin) ----

// One page of the shop's reviews; `status` limits them. `counts` says how many there are of each.
exports.adminList = async (req, res) => {
  const status = Review.STATUSES.includes(req.query.status) ? req.query.status : '';
  const [page, counts] = await Promise.all([Review.search(req.store, status, readList(req.query)), Review.countByStatus(req.store)]);
  res.json(Array.isArray(page) ? page : { ...page, counts });
};

// PUT /api/admin/reviews/:id { status }: 'published' approves a review (shows it on the website),
// 'hidden' rejects or hides it
exports.adminSetStatus = async (req, res) => {
  const status = (req.body || {}).status;
  if (!['published', 'hidden'].includes(status)) return res.status(422).json({ error: 'Choose approve or hide' });
  const review = await Review.findById(Number(req.params.id));
  if (!review || review.store !== req.store) return res.status(404).json({ error: 'Review not found' });
  res.json(await Review.setStatus(review.id, status));
};
