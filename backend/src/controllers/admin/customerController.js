const Customer = require('../../models/customerModel');
const Address = require('../../models/addressModel');
const Order = require('../../models/orderModel');

exports.list = (req, res) => res.json(Customer.listForAdmin());

// The customer with their address book and every order they have placed
exports.show = (req, res) => {
  const customer = Customer.findForAdmin(Number(req.params.id));
  if (!customer) return res.status(404).json({ error: 'Customer not found' });
  res.json({ ...customer, addresses: Address.listByCustomer(customer.id), orders: Order.listAllByCustomer(customer.id) });
};
