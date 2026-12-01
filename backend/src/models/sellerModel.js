// Sellers: other businesses that list their own products in the store, ship their own
// items and are paid what they sold less the store's commission.
const { db } = require('../config/db');

const findById = (id) => db.prepare('SELECT * FROM sellers WHERE id = ?').get(id);
const findByEmail = (email) => db.prepare('SELECT * FROM sellers WHERE email = ?').get(email);

// What a seller, or the admin, may see of a seller: everything but the password
const toPublic = ({ password_hash, ...seller }) => seller; // eslint-disable-line no-unused-vars

// An item counts as sold once its order is paid, unless the order or the item was cancelled
const SOLD = "o.payment_status = 'paid' AND o.status != 'cancelled' AND i.status != 'cancelled'";

// A seller's money, in minor units:
//   sales      what their items sold for
//   commission the store's share of that
//   earned     what is theirs from items already delivered
//   pending    what will be theirs once items on the way are delivered
//   paid       what the store has paid out to them so far
//   due        earned and not yet paid out
function money(sellerId) {
  const row = db.prepare(`
    SELECT COALESCE(SUM(i.price * i.quantity), 0) AS sales,
           COALESCE(SUM(i.commission), 0) AS commission,
           COALESCE(SUM(CASE WHEN i.status = 'delivered' THEN i.price * i.quantity - i.commission ELSE 0 END), 0) AS earned,
           COALESCE(SUM(CASE WHEN i.status != 'delivered' THEN i.price * i.quantity - i.commission ELSE 0 END), 0) AS pending,
           COALESCE(SUM(i.quantity), 0) AS items
    FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.seller_id = ? AND ${SOLD}`).get(sellerId);
  const paid = db.prepare('SELECT COALESCE(SUM(amount), 0) AS n FROM seller_payouts WHERE seller_id = ?').get(sellerId).n;
  return { ...row, paid, due: row.earned - paid };
}

const counts = (sellerId) => ({
  products: db.prepare('SELECT COUNT(*) AS n FROM products WHERE seller_id = ?').get(sellerId).n,
  pendingProducts: db.prepare("SELECT COUNT(*) AS n FROM products WHERE seller_id = ? AND approval = 'pending'").get(sellerId).n,
  // Orders with something of theirs still to send
  toShip: db.prepare(`
    SELECT COUNT(DISTINCT o.id) AS n FROM order_items i JOIN orders o ON o.id = i.order_id
    WHERE i.seller_id = ? AND i.status = 'processing' AND o.payment_status = 'paid' AND o.status != 'cancelled'`).get(sellerId).n,
});

// Every seller with their figures, newest first
const list = () => db.prepare("SELECT * FROM sellers ORDER BY CASE approval WHEN 'pending' THEN 0 ELSE 1 END, id DESC").all()
  .map((seller) => ({ ...toPublic(seller), ...counts(seller.id), money: money(seller.id) }));

function create(v, passwordHash) {
  const id = db.prepare(`
    INSERT INTO sellers (name, contact_name, email, phone, address, gstin, commission_rate, password_hash, approval)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(v.name, v.contact_name, v.email, v.phone, v.address, v.gstin, v.commission_rate ?? null, passwordHash, v.approval || 'approved').lastInsertRowid;
  return findById(id);
}

function update(id, v) {
  db.prepare(`
    UPDATE sellers SET name = ?, contact_name = ?, email = ?, phone = ?, address = ?, gstin = ?, commission_rate = ?, active = ?
    WHERE id = ?`).run(v.name, v.contact_name, v.email, v.phone, v.address, v.gstin, v.commission_rate, v.active, id);
  return findById(id);
}

// The store's answer to a seller who signed up: approved or rejected
const setApproval = (id, approval) => db.prepare('UPDATE sellers SET approval = ? WHERE id = ?').run(approval, id);
const countPending = () => db.prepare("SELECT COUNT(*) AS n FROM sellers WHERE approval = 'pending'").get().n;

const setPassword = (id, passwordHash) => db.prepare('UPDATE sellers SET password_hash = ? WHERE id = ?').run(passwordHash, id);

const payouts = (sellerId) => db.prepare('SELECT * FROM seller_payouts WHERE seller_id = ? ORDER BY id DESC').all(sellerId);
const addPayout = (sellerId, amount, note) => db.prepare('INSERT INTO seller_payouts (seller_id, amount, note) VALUES (?, ?, ?)').run(sellerId, amount, note);

module.exports = { findById, findByEmail, toPublic, money, counts, list, create, update, setPassword, setApproval, countPending, payouts, addPayout };
