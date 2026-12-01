// A customer's address book. Each entry holds a delivery address and its billing address.
const { db } = require('../config/db');

// The fields of one postal address. The billing copy uses the same names with "billing_" in front.
const PARTS = ['name', 'phone', 'address', 'address2', 'landmark', 'city', 'state', 'pincode'];
const COLUMNS = ['label', ...PARTS, 'billing_same', ...PARTS.map((part) => `billing_${part}`)];

// `is_default` is the customer's default entry
const SELECT = 'SELECT *, is_default_delivery AS is_default FROM addresses';

const listByCustomer = (customerId) => db.prepare(`${SELECT} WHERE customer_id = ? ORDER BY is_default_delivery DESC, id DESC`).all(customerId);

// Only ever finds an entry that belongs to that customer
const findForCustomer = (id, customerId) => db.prepare(`${SELECT} WHERE id = ? AND customer_id = ?`).get(id, customerId);

// Makes sure exactly one entry is the default (when the customer has any at all)
function settleDefault(customerId) {
  const defaults = db.prepare('SELECT COUNT(*) AS n FROM addresses WHERE customer_id = ? AND is_default_delivery = 1').get(customerId).n;
  if (defaults === 0) {
    db.prepare('UPDATE addresses SET is_default_delivery = 1 WHERE id = (SELECT MAX(id) FROM addresses WHERE customer_id = ?)').run(customerId);
  }
}

// Saves a new entry, or changes the one with `id`. Marking it as the default takes that
// role away from the entry that had it.
const save = db.transaction((customerId, id, v) => {
  if (v.is_default) db.prepare('UPDATE addresses SET is_default_delivery = 0 WHERE customer_id = ?').run(customerId);
  const values = [...COLUMNS.map((column) => (column === 'billing_same' ? (v.billing_same ? 1 : 0) : v[column])), v.is_default ? 1 : 0];
  if (id) {
    db.prepare(`UPDATE addresses SET ${COLUMNS.map((c) => `${c} = ?`).join(', ')}, is_default_delivery = ? WHERE id = ? AND customer_id = ?`)
      .run(...values, id, customerId);
  } else {
    id = db.prepare(`INSERT INTO addresses (${COLUMNS.join(', ')}, is_default_delivery, customer_id) VALUES (${COLUMNS.map(() => '?').join(', ')}, ?, ?)`)
      .run(...values, customerId).lastInsertRowid;
  }
  settleDefault(customerId);
  return findForCustomer(id, customerId);
});

const remove = db.transaction((id, customerId) => {
  db.prepare('DELETE FROM addresses WHERE id = ? AND customer_id = ?').run(id, customerId);
  settleDefault(customerId);
});

// One postal address as an order keeps it: flat, area and landmark become the lines of one field
const forOrder = (a, prefix = '') => ({
  name: a[`${prefix}name`],
  phone: a[`${prefix}phone`],
  address: [a[`${prefix}address`], a[`${prefix}address2`], a[`${prefix}landmark`] && `Landmark: ${a[`${prefix}landmark`]}`].filter(Boolean).join('\n'),
  city: a[`${prefix}city`],
  state: a[`${prefix}state`],
  pincode: a[`${prefix}pincode`],
});

// The delivery and billing addresses an order placed with this entry gets
const deliveryForOrder = (a) => forOrder(a);
const billingForOrder = (a) => (a.billing_same ? forOrder(a) : forOrder(a, 'billing_'));

module.exports = { PARTS, listByCustomer, findForCustomer, save, remove, deliveryForOrder, billingForOrder };
