const bcrypt = require('bcryptjs');
const Customer = require('../../models/customerModel');
const notify = require('../../services/notifyService');
const Address = require('../../models/addressModel');
const Order = require('../../models/orderModel');
const reminders = require('../../services/reminderService');
const { readList } = require('../../utils/listQuery');
const { adminMay } = require('../../middleware/auth');
const { readAddress } = require('../accountController');
const { text, EMAIL } = require('../../utils/helpers');

const who = (req) => req.admin.name || req.admin.email;

// The customers of the shop being managed (req.store). ?q searches them; with ?page (and ?limit) the
// answer is one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => res.json(await Customer.search(readList(req.query), req.store));

// The customer with their address book, every order they have placed (a shop's own login: only its
// shop's customers, and their orders in that shop), and what is in their cart and wishlist (`saved`)
exports.show = async (req, res) => {
  const customer = await Customer.findForAdmin(Number(req.params.id));
  if (!adminMay(req, customer)) return res.status(404).json({ error: 'Customer not found' });
  const orders = (await Order.listAllByCustomer(customer.id)).filter((order) => !req.shopOnly || (order.store || 'agro') === req.store);
  res.json({ ...customer, addresses: await Address.listAllByCustomer(customer.id), orders, saved: await reminders.savedOf(customer) });
};

// A customer added by the shop, for an order it takes by phone or WhatsApp (admin › Offline sales ›
// New sale › By courier): { name, phone, email }, the email optional. They have no password: with an
// email, "Forgot password" on the shop lets them sign in and see their orders. An email that is
// already a customer's in this shop is refused, naming them, so that one is chosen instead.
exports.create = async (req, res) => {
  const body = req.body || {};
  const name = text(body.name, 120);
  const phone = text(body.phone, 40);
  const email = text(body.email, 160).toLowerCase();
  const errors = {};
  if (name.length < 2) errors.name = 'Enter the customer’s name';
  if (phone.replace(/\D/g, '').length < 10) errors.phone = 'Enter a 10-digit mobile number';
  if (email && !EMAIL.test(email)) errors.email = 'Enter a valid email address, or leave it empty';
  const taken = email && !errors.email ? await Customer.findByEmail(email, req.store) : null;
  if (taken) errors.email = `Already a customer: ${taken.name}. Choose them from the list.`;
  if (Object.keys(errors).length) return res.status(422).json({ error: Object.values(errors)[0], errors, ...(taken ? { customer_id: taken.id } : {}) });
  const customer = await Customer.create({ name, email, phone, passwordHash: null, store: req.store, byShop: who(req) });
  res.status(201).json({ ...(await Customer.findForAdmin(customer.id)), addresses: [] });
};

// PUT /api/admin/customers/:id/password { password, email }: a new password the shop sets for a
// customer who cannot sign in (asked for on 1 Jan 2027: "if customer dont know admin set password for
// customers and sent email with them"). Their old password stops working, and a reset link they had
// with it. With `email` and an email on the account, the password is emailed to them straight away;
// the answer says whether it went: { ok, emailed, logged, email_error }.
exports.setPassword = async (req, res) => {
  const customer = await Customer.findById(Number(req.params.id));
  if (!adminMay(req, customer)) return res.status(404).json({ error: 'Customer not found' });
  const body = req.body || {};
  const password = String(body.password || '');
  if (password.length < 8) return res.status(422).json({ error: 'A password needs at least 8 characters', errors: { password: 'At least 8 characters' } });
  if (password.length > 200) return res.status(422).json({ error: 'Password is too long', errors: { password: 'Password is too long' } });
  await Customer.setPassword(customer.id, await bcrypt.hash(password, 12));
  const wanted = !!body.email && !!customer.email;
  const sent = wanted ? await notify.passwordSet(customer, password) : { ok: false };
  res.json({ ok: true, emailed: !!sent.ok, logged: !!sent.logged, email_error: wanted && !sent.ok ? sent.error || 'The email could not be sent' : '' });
};

// An entry added to a customer's address book by the shop (or :addressId changed), for an order it
// takes for them: the same form and checks as the customer's own
exports.saveAddress = async (req, res) => {
  const customer = await Customer.findById(Number(req.params.id));
  if (!adminMay(req, customer)) return res.status(404).json({ error: 'Customer not found' });
  const existing = req.params.addressId ? await Address.findForCustomer(Number(req.params.addressId), customer.id) : null;
  if (req.params.addressId && !existing) return res.status(404).json({ error: 'Address not found' });
  const { values, errors } = readAddress(req.body || {});
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.status(existing ? 200 : 201).json(await Address.save(customer.id, existing ? existing.id : null, values));
};

// { on: true or false }: free delivery for this customer's orders (customerModel.setFreeDelivery)
exports.freeDelivery = async (req, res) => {
  const on = (req.body || {}).on;
  if (typeof on !== 'boolean') return res.status(422).json({ error: 'Say whether free delivery is on or off' });
  const customer = await Customer.findById(Number(req.params.id));
  if (!adminMay(req, customer)) return res.status(404).json({ error: 'Customer not found' });
  await Customer.setFreeDelivery(customer.id, on);
  res.json({ ok: true, free_delivery: on });
};

// Admin › Carts & wishlists: the shop's customers with something in their cart or wishlist
exports.carts = async (req, res) => res.json(await reminders.listSaved(req.store));

// { what: cart or wishlist }: a reminder of it, emailed to the customer now
exports.remind = async (req, res) => {
  const what = (req.body || {}).what;
  if (what !== 'cart' && what !== 'wishlist') return res.status(422).json({ error: 'Say which reminder: cart or wishlist' });
  const customer = await Customer.findById(Number(req.params.id));
  if (!adminMay(req, customer)) return res.status(404).json({ error: 'Customer not found' });
  const result = await reminders.sendNow(customer.id, what, customer.store);
  if (!result.ok) return res.status(result.status).json({ error: result.error });
  res.json({ ok: true, logged: result.logged, message: result.message, saved: await reminders.savedOf(customer) });
};
