// Customer support requests. Each one is a conversation between a customer and the store,
// raised in one of the shops (`store`: agro or hills). Its messages are kept with it.
const { col, nextId, now } = require('../config/db');

const TOPICS = ['Order', 'Delivery', 'Payment', 'Product', 'Account', 'Other'];
// open: waiting for the store. answered: the store replied. closed: finished.
const STATUSES = ['open', 'answered', 'closed'];

const T = () => col('support_tickets');

// Requests with the customer each belongs to, the order it is about, how many messages it has
// and its latest one. `withMessages` keeps the whole conversation (for one request).
async function shown(tickets, withMessages = false) {
  if (!tickets.length) return [];
  const customers = new Map((await col('customers').find({ id: { $in: [...new Set(tickets.map((t) => t.customer_id))] } }, { projection: { id: 1, name: 1, email: 1, phone: 1 } }).toArray()).map((c) => [c.id, c]));
  const orderIds = [...new Set(tickets.map((t) => t.order_id).filter(Boolean))];
  const orders = new Map((orderIds.length ? await col('orders').find({ id: { $in: orderIds } }, { projection: { id: 1, token: 1, order_no: 1 } }).toArray() : []).map((o) => [o.id, o]));
  return tickets.map(({ _id, messages = [], ...ticket }) => { // eslint-disable-line no-unused-vars
    const customer = customers.get(ticket.customer_id) || {};
    const order = orders.get(ticket.order_id);
    const last = messages[messages.length - 1];
    return {
      ...ticket,
      customer_name: customer.name ?? null, customer_email: customer.email ?? null, customer_phone: customer.phone ?? null,
      order_token: order ? order.token : null, order_no: order ? order.order_no : null,
      message_count: messages.length, last_message: last ? last.body : null, last_author: last ? last.author : null,
      ...(withMessages && { messages: messages.map(({ id, author, body, created_at: createdAt }) => ({ id, author, body, created_at: createdAt })) }),
    };
  });
}
const one = async (ticket) => (ticket ? (await shown([ticket], true))[0] : null);

const NEWEST = { updated_at: -1, id: -1 };

// A customer's requests in one shop
const listByCustomer = async (customerId, store) => shown(await T().find({ customer_id: customerId, store }).sort(NEWEST).toArray());

// Only ever finds a request that belongs to that customer
const findForCustomer = async (id, customerId) => one(await T().findOne({ id, customer_id: customerId }));

// One shop's requests. Those waiting for the store come first.
async function listForAdmin(status, store) {
  const tickets = await shown(await T().find({ store, ...(status ? { status } : {}) }).sort(NEWEST).toArray());
  const rank = (t) => Math.max(STATUSES.indexOf(t.status), 0);
  // Stable sort: within a status they stay newest first
  return tickets.sort((a, b) => rank(a) - rank(b));
}

const findForAdmin = async (id) => one(await T().findOne({ id }));

const countOpen = (store) => T().countDocuments({ status: 'open', store });

async function create({ store = 'agro', customerId, orderId, topic, subject, body }) {
  const id = await nextId('support_tickets');
  const at = now();
  await T().insertOne({
    id, store, customer_id: customerId, order_id: orderId || null, topic, subject, status: 'open', created_at: at, updated_at: at,
    messages: [{ id: await nextId('support_messages'), author: 'customer', body, created_at: at }],
  });
  return id;
}

const setStatus = (id, status) => T().updateOne({ id }, { $set: { status, updated_at: now() } });

// `author` is 'customer' or 'admin'. A customer's message puts the request back in the
// store's queue (also when it was closed); the store's reply marks it answered.
async function addMessage(id, author, body) {
  const at = now();
  await T().updateOne({ id }, {
    $push: { messages: { id: await nextId('support_messages'), author, body, created_at: at } },
    $set: { status: author === 'admin' ? 'answered' : 'open', updated_at: at },
  });
}

module.exports = { TOPICS, STATUSES, listByCustomer, findForCustomer, listForAdmin, findForAdmin, countOpen, create, setStatus, addMessage };
