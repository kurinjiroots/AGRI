const Customer = require('../../models/customerModel');
const Address = require('../../models/addressModel');
const Order = require('../../models/orderModel');
const { readList } = require('../../utils/listQuery');

// The customers of the shop being managed (req.store). ?q searches them; with ?page (and ?limit) the
// answer is one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => res.json(await Customer.search(readList(req.query), req.store));

// The customer with their address book and every order they have placed
exports.show = async (req, res) => {
  const customer = await Customer.findForAdmin(Number(req.params.id));
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json({ ...customer, addresses: await Address.listAllByCustomer(customer.id), orders: await Order.listAllByCustomer(customer.id) });
};
