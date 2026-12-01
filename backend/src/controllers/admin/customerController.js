const Customer = require('../../models/customerModel');
const Address = require('../../models/addressModel');
const Order = require('../../models/orderModel');

exports.list = async (req, res) => res.json(await Customer.listForAdmin());

// The customer with their address book and every order they have placed
exports.show = async (req, res) => {
  const customer = await Customer.findForAdmin(Number(req.params.id));
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json({ ...customer, addresses: await Address.listByCustomer(customer.id), orders: await Order.listAllByCustomer(customer.id) });
};
