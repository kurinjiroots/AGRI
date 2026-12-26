const Customer = require('../../models/customerModel');
const Address = require('../../models/addressModel');
const Order = require('../../models/orderModel');
const reminders = require('../../services/reminderService');
const { readList } = require('../../utils/listQuery');
const { adminMay } = require('../../middleware/auth');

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
