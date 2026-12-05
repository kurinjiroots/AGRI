// Customer accounts: register, sign in, and the signed-in customer's own orders. Each shop has its
// own accounts (req.store): signing up in one makes no account in the other.
const bcrypt = require('bcryptjs');
const Address = require('../models/addressModel');
const Customer = require('../models/customerModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const notify = require('../services/notifyService');
const { text, EMAIL } = require('../utils/helpers');

// A mobile number is optional; one that is given must look like one
const badPhone = (phone) => !!phone && phone.replace(/\D/g, '').length < 10;

// The customer as they see themselves. `tester`: one of the admin's test customers, who can
// order even while online orders are closed to everyone else (orderingService).
const publicCustomer = async (customer) => ({ ...Customer.toPublic(customer), tester: await Setting.isTestCustomer(customer.email) });

exports.me = async (req, res) => {
  res.json({ customer: req.customer ? await publicCustomer(req.customer) : null });
};

exports.register = async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  const email = text(body.email, 160).toLowerCase();
  const password = String(body.password || '');
  const phone = text(body.phone, 40);
  // They tick a box to hear about offers and sales (never ticked for them)
  const offers = body.offers === true;

  const errors = {};
  if (name.length < 2) errors.name = 'Enter your full name';
  if (!EMAIL.test(email)) errors.email = 'Enter a valid email address';
  if (password.length < 8) errors.password = 'Password must be at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  if (badPhone(phone)) errors.phone = 'Enter a 10-digit mobile number, or leave it empty';
  if (!errors.email && await Customer.findByEmail(email, req.store)) {
    errors.email = 'An account with this email already exists in this shop. Sign in instead.';
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  const customer = await Customer.create({ name, email, passwordHash: await bcrypt.hash(password, 12), store: req.store, phone, offers });
  req.session.customerId = customer.id;
  notify.customerWelcome(customer);
  res.status(201).json({ customer: await publicCustomer(customer) });
};

exports.login = async (req, res) => {
  const body = req.body || {};
  const customer = await Customer.findByEmail(text(body.email, 160).toLowerCase(), req.store);
  if (!customer || !(await bcrypt.compare(String(body.password || ''), customer.password_hash))) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  req.session.customerId = customer.id;
  res.json({ customer: await publicCustomer(customer) });
};

exports.logout = async (req, res) => {
  delete req.session.customerId;
  res.json({ ok: true });
};

const SIGN_IN = { error: 'Please sign in' };

// Name, phone and whether they get offers. The email identifies the account and cannot be changed here.
exports.updateProfile = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const body = req.body || {};
  const values = { name: text(body.name, 120), phone: text(body.phone, 40), ...(typeof body.offers === 'boolean' ? { offers: body.offers } : {}) };

  const errors = {};
  if (values.name.length < 2) errors.name = 'Enter your full name';
  if (values.phone && values.phone.replace(/\D/g, '').length < 7) errors.phone = 'Enter a valid phone number';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  res.json({ customer: await publicCustomer(await Customer.updateProfile(req.customer.id, values)) });
};

// ---- Address book ----

const MAX_ADDRESSES = 20;

// Reads one postal address from the form. The billing copy uses the same field names with
// "billing_" in front. Returns the values and any problems, both keyed by the form's field names.
function readPart(body, prefix) {
  const key = (name) => prefix + name;
  const values = {
    [key('name')]: text(body[key('name')], 120),
    [key('phone')]: text(body[key('phone')], 40),
    [key('address')]: text(body[key('address')], 200), // flat, house no., building
    [key('address2')]: text(body[key('address2')], 200), // area, street, village
    [key('landmark')]: text(body[key('landmark')], 120),
    [key('city')]: text(body[key('city')], 80),
    [key('state')]: text(body[key('state')], 80),
    [key('pincode')]: text(body[key('pincode')], 10).replace(/\s+/g, ''),
  };
  const errors = {};
  if (values[key('name')].length < 2) errors[key('name')] = 'Enter the full name';
  if (values[key('phone')].replace(/\D/g, '').length < 10) errors[key('phone')] = 'Enter a 10-digit mobile number';
  if (!/^\d{6}$/.test(values[key('pincode')])) errors[key('pincode')] = 'Enter the 6-digit PIN code';
  if (values[key('address')].length < 2) errors[key('address')] = 'Enter the flat, house number or building';
  if (values[key('address2')].length < 3) errors[key('address2')] = 'Enter the area, street or village';
  if (values[key('city')].length < 2) errors[key('city')] = 'Enter the town or city';
  if (values[key('state')].length < 2) errors[key('state')] = 'Choose the state';
  return { values, errors };
}

// Reads and validates the address form: a delivery address and its billing address.
// With "billing same as delivery" ticked, whatever was typed for billing is dropped.
function readAddress(body) {
  const delivery = readPart(body, '');
  const billingSame = body.billing_same !== false;
  const billing = billingSame
    ? { values: Object.fromEntries(Address.PARTS.map((part) => [`billing_${part}`, ''])), errors: {} }
    : readPart(body, 'billing_');
  return {
    values: { label: text(body.label, 40), ...delivery.values, billing_same: billingSame, ...billing.values, is_default: body.is_default === true },
    errors: { ...delivery.errors, ...billing.errors },
  };
}

exports.addresses = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  res.json(await Address.listByCustomer(req.customer.id));
};

exports.createAddress = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const { values, errors } = readAddress(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  if ((await Address.listByCustomer(req.customer.id)).length >= MAX_ADDRESSES) {
    return res.status(422).json({ error: `You can save up to ${MAX_ADDRESSES} addresses. Delete one to add another.` });
  }
  res.status(201).json(await Address.save(req.customer.id, null, values));
};

exports.updateAddress = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const existing = await Address.findForCustomer(Number(req.params.id), req.customer.id);
  if (!existing) return res.status(404).json({ error: 'Address not found' });
  const { values, errors } = readAddress(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.json(await Address.save(req.customer.id, existing.id, values));
};

exports.deleteAddress = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const existing = await Address.findForCustomer(Number(req.params.id), req.customer.id);
  if (!existing) return res.status(404).json({ error: 'Address not found' });
  await Address.remove(existing.id, req.customer.id);
  res.json({ ok: true });
};

exports.changePassword = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const body = req.body || {};
  const next = String(body.next || '');

  const errors = {};
  if (!(await bcrypt.compare(String(body.current || ''), req.customer.password_hash))) errors.current = 'Current password is incorrect';
  if (next.length < 8) errors.next = 'New password must be at least 8 characters';
  else if (next.length > 200) errors.next = 'Password is too long';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  await Customer.setPassword(req.customer.id, await bcrypt.hash(next, 12));
  res.json({ ok: true });
};

exports.orders = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  res.json(await Order.listByCustomer(req.customer.id, req.store));
};

// ---- Offers: the unsubscribe link in offer emails (services/notifyService.js) ----

// The page the link opens asks first, then sends { c, t } here: no sign-in needed, the token
// proves the link was ours for that customer
exports.unsubscribe = async (req, res) => {
  const body = req.body || {};
  const id = Number(body.c);
  if (!Number.isInteger(id) || !notify.checkUnsubscribe(id, body.t)) return res.status(400).json({ error: 'This unsubscribe link is not valid. You can turn offers off in your account instead.' });
  const customer = await Customer.findById(id);
  if (!customer) return res.status(404).json({ error: 'That account no longer exists.' });
  await Customer.setOffers(id, false);
  res.json({ ok: true });
};

// Email programs' own "Unsubscribe" button (List-Unsubscribe-Post): a POST to the link itself
exports.unsubscribeOneClick = async (req, res) => {
  const id = Number(req.query.c);
  if (!Number.isInteger(id) || !notify.checkUnsubscribe(id, req.query.t)) return res.status(400).json({ error: 'Not a valid unsubscribe link' });
  await Customer.setOffers(id, false);
  res.json({ ok: true });
};
