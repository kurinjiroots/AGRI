// Customer support, the customer's side: raise a request and follow the conversation.
// A customer sees the requests they raised in the shop they are in (req.store).
const Order = require('../models/orderModel');
const Support = require('../models/supportModel');
const { text } = require('../utils/helpers');

const SIGN_IN = { error: 'Please sign in' };
const MAX_OPEN = 20;
const MESSAGE_MAX = 2000;

// Returns the message, or sets errors.body
function readMessage(body, errors) {
  const message = text(body.body, MESSAGE_MAX + 1);
  if (message.length < 5) errors.body = 'Write a few words about how we can help';
  else if (message.length > MESSAGE_MAX) errors.body = `Keep the message under ${MESSAGE_MAX} characters`;
  return message;
}

exports.list = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  res.json(await Support.listByCustomer(req.customer.id, req.store));
};

exports.show = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const ticket = await Support.findForCustomer(Number(req.params.id), req.customer.id);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  res.json(ticket);
};

exports.create = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const body = req.body || {};
  const errors = {};
  const topic = Support.TOPICS.includes(body.topic) ? body.topic : '';
  const subject = text(body.subject, 120);
  const message = readMessage(body, errors);
  if (!topic) errors.topic = 'Choose what this is about';
  if (subject.length < 3) errors.subject = 'Enter a short subject';

  // An order can be attached, but only one of the customer's own from this shop
  let orderId = null;
  if (body.order_id) {
    const order = await Order.findById(Number(body.order_id));
    if (order && order.customer_id === req.customer.id && order.store === req.store) orderId = order.id;
    else errors.order_id = 'Choose one of your orders';
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  const waiting = (await Support.listByCustomer(req.customer.id, req.store)).filter((t) => t.status === 'open').length;
  if (waiting >= MAX_OPEN) return res.status(422).json({ error: 'You already have several requests waiting for a reply. Add to one of those instead.' });

  const id = await Support.create({ store: req.store, customerId: req.customer.id, orderId, topic, subject, body: message });
  res.status(201).json(await Support.findForCustomer(id, req.customer.id));
};

exports.reply = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const ticket = await Support.findForCustomer(Number(req.params.id), req.customer.id);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  const errors = {};
  const message = readMessage(req.body || {}, errors);
  if (errors.body) return res.status(422).json({ error: errors.body, errors });
  await Support.addMessage(ticket.id, 'customer', message);
  res.json(await Support.findForCustomer(ticket.id, req.customer.id));
};

// The customer says the matter is settled
exports.close = async (req, res) => {
  if (!req.customer) return res.status(401).json(SIGN_IN);
  const ticket = await Support.findForCustomer(Number(req.params.id), req.customer.id);
  if (!ticket) return res.status(404).json({ error: 'Request not found' });
  await Support.setStatus(ticket.id, 'closed');
  res.json(await Support.findForCustomer(ticket.id, req.customer.id));
};
