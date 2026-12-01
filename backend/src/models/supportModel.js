// Customer support requests. Each one is a conversation between a customer and the store,
// raised in one of the shops (`store`: agro or hills).
const { db } = require('../config/db');

const TOPICS = ['Order', 'Delivery', 'Payment', 'Product', 'Account', 'Other'];
// open: waiting for the store. answered: the store replied. closed: finished.
const STATUSES = ['open', 'answered', 'closed'];

// A request with the customer it belongs to, how many messages it has and its latest one
const SELECT = `
  SELECT t.*, c.name AS customer_name, c.email AS customer_email, c.phone AS customer_phone,
    (SELECT token FROM orders o WHERE o.id = t.order_id) AS order_token,
    (SELECT order_no FROM orders o WHERE o.id = t.order_id) AS order_no,
    (SELECT COUNT(*) FROM support_messages m WHERE m.ticket_id = t.id) AS message_count,
    (SELECT body FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_message,
    (SELECT author FROM support_messages m WHERE m.ticket_id = t.id ORDER BY m.id DESC LIMIT 1) AS last_author
  FROM support_tickets t JOIN customers c ON c.id = t.customer_id`;

const withMessages = (ticket) => ticket && {
  ...ticket,
  messages: db.prepare('SELECT id, author, body, created_at FROM support_messages WHERE ticket_id = ? ORDER BY id').all(ticket.id),
};

// A customer's requests in one shop
const listByCustomer = (customerId, store) => db.prepare(`${SELECT} WHERE t.customer_id = ? AND t.store = ? ORDER BY t.updated_at DESC, t.id DESC`).all(customerId, store);

// Only ever finds a request that belongs to that customer
const findForCustomer = (id, customerId) => withMessages(db.prepare(`${SELECT} WHERE t.id = ? AND t.customer_id = ?`).get(id, customerId));

// One shop's requests. Those waiting for the store come first.
const listForAdmin = (status, store) => db.prepare(`${SELECT} WHERE t.store = ?${status ? ' AND t.status = ?' : ''}
  ORDER BY CASE t.status WHEN 'open' THEN 0 WHEN 'answered' THEN 1 ELSE 2 END, t.updated_at DESC, t.id DESC`).all(store, ...(status ? [status] : []));

const findForAdmin = (id) => withMessages(db.prepare(`${SELECT} WHERE t.id = ?`).get(id));

const countOpen = (store) => db.prepare("SELECT COUNT(*) AS n FROM support_tickets WHERE status = 'open' AND store = ?").get(store).n;

const create = db.transaction(({ store = 'agro', customerId, orderId, topic, subject, body }) => {
  const id = db.prepare('INSERT INTO support_tickets (customer_id, order_id, topic, subject, store) VALUES (?, ?, ?, ?, ?)')
    .run(customerId, orderId, topic, subject, store).lastInsertRowid;
  db.prepare("INSERT INTO support_messages (ticket_id, author, body) VALUES (?, 'customer', ?)").run(id, body);
  return id;
});

const setStatus = (id, status) => db.prepare("UPDATE support_tickets SET status = ?, updated_at = datetime('now') WHERE id = ?").run(status, id);

// `author` is 'customer' or 'admin'. A customer's message puts the request back in the
// store's queue (also when it was closed); the store's reply marks it answered.
const addMessage = db.transaction((id, author, body) => {
  db.prepare('INSERT INTO support_messages (ticket_id, author, body) VALUES (?, ?, ?)').run(id, author, body);
  setStatus(id, author === 'admin' ? 'answered' : 'open');
});

module.exports = { TOPICS, STATUSES, listByCustomer, findForCustomer, listForAdmin, findForAdmin, countOpen, create, setStatus, addMessage };
