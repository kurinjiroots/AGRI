const { db } = require('../config/db');

const findById = (id) => db.prepare('SELECT * FROM customers WHERE id = ?').get(id);
const findByEmail = (email) => db.prepare('SELECT * FROM customers WHERE email = ?').get(email);

function create({ name, email, passwordHash }) {
  const info = db.prepare('INSERT INTO customers (name, email, password_hash) VALUES (?, ?, ?)').run(name, email, passwordHash);
  return findById(info.lastInsertRowid);
}

// Addresses are kept separately, in the address book (addressModel)
function updateProfile(id, { name, phone }) {
  db.prepare('UPDATE customers SET name = ?, phone = ? WHERE id = ?').run(name, phone, id);
  return findById(id);
}

function setPassword(id, passwordHash) {
  db.prepare('UPDATE customers SET password_hash = ? WHERE id = ?').run(passwordHash, id);
}

// ---- Admin ----

// `city` is the city of the customer's default delivery address
const ADMIN_SELECT = `
  SELECT c.id, c.name, c.email, c.phone, c.created_at,
         (SELECT a.city FROM addresses a WHERE a.customer_id = c.id ORDER BY a.is_default_delivery DESC, a.id DESC LIMIT 1) AS city,
         (SELECT COUNT(*) FROM orders o WHERE o.customer_id = c.id) AS order_count,
         (SELECT COALESCE(SUM(o.total), 0) FROM orders o
          WHERE o.customer_id = c.id AND o.payment_status = 'paid' AND o.status != 'cancelled') AS total_spent
  FROM customers c`;

const count = () => db.prepare('SELECT COUNT(*) AS n FROM customers').get().n;
// Customers who registered in the last `days` days
const countNew = (days) => db.prepare("SELECT COUNT(*) AS n FROM customers WHERE date(created_at) > date('now', ?)").get(`-${days} days`).n;

const listForAdmin = () => db.prepare(`${ADMIN_SELECT} ORDER BY c.id DESC LIMIT 1000`).all();
const findForAdmin = (id) => db.prepare(`${ADMIN_SELECT} WHERE c.id = ?`).get(id);

// The fields that are safe to send to the browser
const toPublic = ({ id, name, email, phone }) => ({ id, name, email, phone });

module.exports = { findById, findByEmail, create, updateProfile, setPassword, count, countNew, listForAdmin, findForAdmin, toPublic };
