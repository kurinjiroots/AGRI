// A customer's address book. Each entry holds a delivery address and its billing address.
const { col, nextId, now } = require('../config/db');

// The fields of one postal address. The billing copy uses the same names with "billing_" in front.
const PARTS = ['name', 'phone', 'address', 'address2', 'landmark', 'city', 'state', 'pincode'];
const COLUMNS = ['label', ...PARTS, 'billing_same', ...PARTS.map((part) => `billing_${part}`)];

const A = () => col('addresses');
// `is_default` is the customer's default entry
const shown = (entry) => {
  if (!entry) return entry;
  const { _id, ...rest } = entry; // eslint-disable-line no-unused-vars
  return { ...rest, is_default: rest.is_default_delivery };
};

const listByCustomer = async (customerId) => (await A().find({ customer_id: customerId }).sort({ is_default_delivery: -1, id: -1 }).toArray()).map(shown);

// Only ever finds an entry that belongs to that customer
const findForCustomer = async (id, customerId) => shown(await A().findOne({ id, customer_id: customerId }));

// Makes sure exactly one entry is the default (when the customer has any at all)
async function settleDefault(customerId) {
  if (await A().countDocuments({ customer_id: customerId, is_default_delivery: 1 })) return;
  const [newest] = await A().find({ customer_id: customerId }).sort({ id: -1 }).limit(1).toArray();
  if (newest) await A().updateOne({ id: newest.id }, { $set: { is_default_delivery: 1 } });
}

// Saves a new entry, or changes the one with `id`. Marking it as the default takes that
// role away from the entry that had it.
async function save(customerId, id, v) {
  if (v.is_default) await A().updateMany({ customer_id: customerId }, { $set: { is_default_delivery: 0 } });
  const values = Object.fromEntries(COLUMNS.map((column) => [column, column === 'billing_same' ? (v.billing_same ? 1 : 0) : (v[column] ?? '')]));
  values.is_default_delivery = v.is_default ? 1 : 0;
  if (id) {
    await A().updateOne({ id, customer_id: customerId }, { $set: values });
  } else {
    id = await nextId('addresses');
    await A().insertOne({ id, customer_id: customerId, ...values, is_default_billing: 0, created_at: now() });
  }
  await settleDefault(customerId);
  return findForCustomer(id, customerId);
}

async function remove(id, customerId) {
  await A().deleteOne({ id, customer_id: customerId });
  await settleDefault(customerId);
}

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
