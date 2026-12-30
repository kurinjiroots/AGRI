// Customer accounts: register, sign in, and the signed-in customer's own orders. Each shop has its
// own accounts (req.store): signing up in one makes no account in the other.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const Address = require('../models/addressModel');
const Customer = require('../models/customerModel');
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const notify = require('../services/notifyService');
const google = require('../services/googleService');
const { text, EMAIL } = require('../utils/helpers');
const { timeIn } = require('../config/db');
const { isStore } = require('../config/sites');

const SIGN_IN = { error: 'Please sign in' };

// A mobile number is optional; one that is given must look like one
const badPhone = (phone) => !!phone && phone.replace(/\D/g, '').length < 10;

// The customer as they see themselves. `tester`: one of the admin's test customers, who can
// order even while online orders are closed to everyone else (orderingService).
const publicCustomer = async (customer) => ({ ...Customer.toPublic(customer), tester: await Setting.isTestCustomer(customer.email, customer.store) });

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
  notify.customerJoined(customer, 'email');
  notify.emailConfirmation(customer, await Customer.newEmailToken(customer.id));
  res.status(201).json({ customer: await publicCustomer(customer) });
};

// ---- Confirming the email address ----
// A link to confirm it is emailed when the account is made, and again when they ask from their
// account. Ordering never waits for it.

// Sends a new link (not more than once a minute)
exports.sendEmailConfirmation = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  if (req.customer.email_confirmed_at) return res.status(422).json({ error: 'Your email address is already confirmed' });
  if (req.customer.email_token_at && req.customer.email_token_at > timeIn(-1)) {
    return res.status(429).json({ error: 'We sent you a link a moment ago. Please check your inbox and spam folder, or try again in a minute.' });
  }
  notify.emailConfirmation(req.customer, await Customer.newEmailToken(req.customer.id));
  res.json({ ok: true, email: req.customer.email });
};

// The link from the email: { token }. Works signed in or not, in the shop the account is in.
exports.confirmEmail = async (req, res) => {
  const customer = await Customer.confirmEmail((req.body || {}).token, req.store);
  if (!customer) return res.status(410).json({ error: 'This link has expired or has already been used.' });
  res.json({ ok: true, email: customer.email, customer: req.customer && req.customer.id === customer.id ? await publicCustomer(customer) : null });
};

exports.login = async (req, res) => {
  const body = req.body || {};
  const customer = await Customer.findByEmail(text(body.email, 160).toLowerCase(), req.store);
  // Made by the shop for an order it took (admin › Offline sales), and no password set yet
  if (customer && !customer.password_hash && !customer.google_sub) {
    return res.status(401).json({ error: 'This account was made for you by the shop. Use "Forgot password" to set a password for it.' });
  }
  // Made with "Continue with Google" and no password set yet
  if (customer && !customer.password_hash) {
    return res.status(401).json({ error: 'This account signs in with Google. Use "Continue with Google", or set a password in your account once you are signed in.' });
  }
  if (!customer || !(await bcrypt.compare(String(body.password || ''), customer.password_hash))) {
    return res.status(401).json({ error: 'Incorrect email or password' });
  }
  req.session.customerId = customer.id;
  res.json({ customer: await publicCustomer(customer) });
};

// ---- A forgotten password ----
// POST /api/account/forgot-password { email }: a link to choose a new password, emailed to the
// account with that email in this shop. The answer is the same whether or not there is one, so no
// one can find out who has an account here; a new link waits a minute after the last. An account
// made with Google can set a password this way too.
exports.forgotPassword = async (req, res) => {
  const email = text((req.body || {}).email, 160).toLowerCase();
  if (!EMAIL.test(email)) return res.status(422).json({ error: 'Enter the email you sign in with', errors: { email: 'Enter the email you sign in with' } });
  const customer = await Customer.findByEmail(email, req.store);
  const justSent = customer && customer.reset_token_at && customer.reset_token_at > timeIn(-1);
  if (customer && !justSent) notify.passwordReset(customer, await Customer.newResetToken(customer.id), Customer.RESET_MINUTES);
  res.json({ ok: true, minutes: Customer.RESET_MINUTES });
};

const LINK_GONE = { error: 'This link has expired or has already been used. Ask for a new one.' };

// POST /api/account/reset-password/check { token }: whether the link still works, and for whom
exports.checkReset = async (req, res) => {
  const customer = await Customer.findByResetToken((req.body || {}).token, req.store);
  if (!customer) return res.status(410).json(LINK_GONE);
  res.json({ ok: true, email: customer.email });
};

// POST /api/account/reset-password { token, password }: the new password; they are signed in with it
exports.resetPassword = async (req, res) => {
  const body = req.body || {};
  const password = String(body.password || '');
  if (password.length < 8) return res.status(422).json({ error: 'A password needs at least 8 characters', errors: { password: 'At least 8 characters' } });
  if (password.length > 200) return res.status(422).json({ error: 'Password is too long', errors: { password: 'Password is too long' } });
  const customer = await Customer.resetPassword(body.token, req.store, await bcrypt.hash(password, 12));
  if (!customer) return res.status(410).json(LINK_GONE);
  req.session.customerId = customer.id;
  res.json({ ok: true, customer: await publicCustomer(customer) });
};

// ---- Continue with Google (services/googleService.js) ----
// The button on the sign-in and register pages opens /api/account/google?page=login|register&next=…
// in the browser; Google sends it back to /api/account/google/callback. A Google account signs in
// to the shop's account it was used with before, else to the account with its email (Google has
// confirmed the address is theirs), else a new account is made with its name and email. Anything
// that goes wrong goes back to the page they came from, with ?google=<why> for it to explain.

const GOOGLE_STATE_MINUTES = 15;

// Only ever a page on this site: "/…", not "//…" nor "/\…" (which browsers read as another site)
const pageHere = (value) => {
  const path = String(value || '');
  return /^\/(?![/\\])[^\\\s]*$/.test(path) && path.length <= 500 ? path : '/account';
};
const googleBack = (res, { page, next }, why) => {
  const query = new URLSearchParams({ google: why, ...(next !== '/account' ? { next } : {}) });
  res.redirect(`/${page}?${query}`);
};
// The callback address as Google must have it registered: this shop's own address
const googleCallback = (req) => `${req.protocol}://${req.get('host')}/api/account/google/callback`;

exports.googleStart = (req, res) => {
  if (!isStore(req.site)) return res.status(404).json({ error: 'Not found' });
  const back = { page: req.query.page === 'register' ? 'register' : 'login', next: pageHere(req.query.next) };
  if (!google.enabled(req.store)) return googleBack(res, back, 'off');
  const redirectUri = googleCallback(req);
  const { url, state, verifier } = google.start(req.store, redirectUri);
  req.session.google = { ...back, state, verifier, redirectUri, at: Date.now() };
  res.redirect(url);
};

const sameText = (a, b) => typeof a === 'string' && typeof b === 'string' && a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));

exports.googleCallback = async (req, res) => {
  if (!isStore(req.site)) return res.status(404).json({ error: 'Not found' });
  // Used once: a second visit to the same address finds nothing kept
  const kept = req.session.google || null;
  delete req.session.google;
  const back = { page: kept && kept.page === 'register' ? 'register' : 'login', next: pageHere(kept && kept.next) };
  if (!kept || !sameText(req.query.state, kept.state) || Date.now() - Number(kept.at) > GOOGLE_STATE_MINUTES * 60000) return googleBack(res, back, 'failed');
  if (req.query.error) return googleBack(res, back, req.query.error === 'access_denied' ? 'cancelled' : 'failed');
  if (typeof req.query.code !== 'string' || !req.query.code) return googleBack(res, back, 'failed');

  let person;
  try {
    person = await google.finish(req.store, { code: req.query.code, verifier: kept.verifier, redirectUri: kept.redirectUri });
  } catch (err) {
    console.error(`Google sign-in (${req.store}): ${err.message}`);
    return googleBack(res, back, 'failed');
  }
  if (!person.emailVerified || !EMAIL.test(person.email) || person.email.length > 160) return googleBack(res, back, 'unverified');

  let customer = await Customer.findByGoogle(person.sub, req.store);
  if (!customer) {
    const sameEmail = await Customer.findByEmail(person.email, req.store);
    if (sameEmail && sameEmail.google_sub) return googleBack(res, back, 'other-google'); // linked to another Google account
    if (sameEmail) {
      customer = await Customer.linkGoogle(sameEmail.id, person.sub);
    } else {
      const name = person.name.length >= 2 ? person.name : person.email.split('@')[0];
      customer = await Customer.create({ name, email: person.email, passwordHash: null, store: req.store, google: person.sub });
      notify.customerJoined(customer, 'google');
    }
  }
  req.session.customerId = customer.id;
  res.redirect(back.next);
};

exports.logout = async (req, res) => {
  delete req.session.customerId;
  res.json({ ok: true });
};

// Name, phone and whether they get offers. The email identifies the account and cannot be changed here.
exports.updateProfile = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const body = req.body || {};
  const values = { name: text(body.name, 120), phone: text(body.phone, 40), ...(typeof body.offers === 'boolean' ? { offers: body.offers } : {}), ...(typeof body.reminders === 'boolean' ? { reminders: body.reminders } : {}) };

  const errors = {};
  if (values.name.length < 2) errors.name = 'Enter your full name';
  if (values.phone && values.phone.replace(/\D/g, '').length < 7) errors.phone = 'Enter a valid phone number';
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  res.json({ customer: await publicCustomer(await Customer.updateProfile(req.customer.id, values)) });
};

// ---- The cart and wishlist, kept with the account (Customer.saved) ----

// A cart line's key: the product's id, or "<id>:<size id>". A size's id can have 10 digits (it is
// picked at random below 2^31, admin/productController.readSizes), so up to 12 are taken.
const CART_LINE = /^\d{1,12}(:\d{1,12})?$/;

exports.saved = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  res.json(await Customer.saved(req.customer.id));
};

// { cart?, wishlist? }: whichever is given replaces the one kept
exports.save = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const body = req.body || {};
  const values = {};
  if (body.cart !== undefined) {
    const lines = body.cart && typeof body.cart === 'object' && !Array.isArray(body.cart) ? Object.entries(body.cart) : null;
    if (!lines || lines.length > 100 || lines.some(([key, qty]) => !CART_LINE.test(key) || !Number.isInteger(qty) || qty < 1 || qty > 9999)) {
      return res.status(422).json({ error: 'The cart could not be kept' });
    }
    values.cart = Object.fromEntries(lines);
  }
  if (body.wishlist !== undefined) {
    if (!Array.isArray(body.wishlist) || body.wishlist.length > 200 || body.wishlist.some((id) => !Number.isInteger(id) || id < 1)) {
      return res.status(422).json({ error: 'The wishlist could not be kept' });
    }
    values.wishlist = [...new Set(body.wishlist)];
  }
  res.json(await Customer.keepSaved(req.customer.id, values));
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
    [key('district')]: text(body[key('district')], 80),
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

// (the admin panel adds addresses to a customer's book with the same form: admin › Offline sales)
exports.readAddress = readAddress;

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
  // An account made with Google has no password until they set one here
  if (req.customer.password_hash && !(await bcrypt.compare(String(body.current || ''), req.customer.password_hash))) errors.current = 'Current password is incorrect';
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

// ---- The unsubscribe links in offer emails and in reminders (services/notifyService.js) ----

// `what` the link stops: "reminders" (of a cart or wishlist left behind), else offers. Each is
// signed for its own (a link from an offer cannot stop reminders, nor the other way round).
const stopping = (what) => (what === 'reminders' ? 'reminders' : 'offers');
const stop = (id, what) => (what === 'reminders' ? Customer.setReminders(id, false) : Customer.setOffers(id, false));

// The page the link opens asks first, then sends { c, t, what } here: no sign-in needed, the token
// proves the link was ours for that customer
exports.unsubscribe = async (req, res) => {
  const body = req.body || {};
  const id = Number(body.c);
  const what = stopping(body.what);
  if (!Number.isInteger(id) || !notify.checkUnsubscribe(id, body.t, what)) {
    return res.status(400).json({ error: `This unsubscribe link is not valid. You can turn ${what === 'reminders' ? 'reminders' : 'offers'} off in your account instead.` });
  }
  const customer = await Customer.findById(id);
  if (!customer) return res.status(404).json({ error: 'That account no longer exists.' });
  await stop(id, what);
  res.json({ ok: true });
};

// Email programs' own "Unsubscribe" button (List-Unsubscribe-Post): a POST to the link itself
exports.unsubscribeOneClick = async (req, res) => {
  const id = Number(req.query.c);
  const what = stopping(req.query.what);
  if (!Number.isInteger(id) || !notify.checkUnsubscribe(id, req.query.t, what)) return res.status(400).json({ error: 'Not a valid unsubscribe link' });
  await stop(id, what);
  res.json({ ok: true });
};
