// Bulk enquiries sent from a product's page (models/enquiryModel.js). Anyone can send one; the
// shop gets back to them by phone or email.
const Enquiry = require('../models/enquiryModel');
const Product = require('../models/productModel');
const notify = require('../services/notifyService');
const { text, EMAIL } = require('../utils/helpers');

const MESSAGE_MAX = 1000;

exports.create = async (req, res) => {
  const body = req.body || {};
  // A field people never see (the form hides it): only robots fill it in. They are thanked and
  // nothing is kept.
  if (text(body.website, 200)) return res.status(201).json({ ok: true });

  const product = await Product.findPublicBySlug(text(body.product, 200), req.store);
  if (!product) return res.status(404).json({ error: 'This product is no longer available' });

  const values = {
    name: text(body.name, 120), business: text(body.business, 120), phone: text(body.phone, 20),
    email: text(body.email, 160).toLowerCase(), city: text(body.city, 80), quantity: text(body.quantity, 60),
    message: text(body.message, MESSAGE_MAX + 1),
  };
  const errors = {};
  if (values.name.length < 2) errors.name = 'Enter your name';
  const digits = values.phone.replace(/\D/g, '');
  if (digits.length < 10 || digits.length > 13) errors.phone = 'Enter a 10-digit mobile number';
  if (values.email && !EMAIL.test(values.email)) errors.email = 'Enter a valid email address, or leave it empty';
  if (!values.quantity) errors.quantity = 'How much do you need? For example 25 kg or 100 packs';
  if (values.message.length > MESSAGE_MAX) errors.message = `Keep it under ${MESSAGE_MAX} characters`;
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the highlighted fields', errors });

  // The pack size they were looking at, if the product has sizes
  const size = (product.variants || []).find((v) => v.id === Number(body.variant));
  const enquiry = await Enquiry.create({
    store: req.store, product_id: product.id, product_name: product.name, product_slug: product.slug,
    size: size ? size.label : (product.unit || ''), seller_name: product.seller_name || '',
    customer_id: req.customer ? req.customer.id : null, ...values,
  });
  notify.bulkEnquiry(enquiry);
  res.status(201).json({ ok: true, id: enquiry.id });
};
