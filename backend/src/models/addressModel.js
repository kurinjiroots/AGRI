// A customer's address book. Each entry holds a delivery address and its billing address. An entry
// the customer removes is kept, marked `removed_at`, and no longer shown to them or used for new
// orders (orders keep their own copy of the address anyway).
const { col, nextId, now } = require('../config/db');
const Pincodes = require('../utils/pincodes');

// The fields of one postal address. The billing copy uses the same names with "billing_" in front.
const PARTS = ['name', 'phone', 'address', 'address2', 'landmark', 'district', 'city', 'state', 'pincode'];
const COLUMNS = ['label', ...PARTS, 'billing_same', ...PARTS.map((part) => `billing_${part}`)];

const A = () => col('addresses');
// The entries still in the address book (not removed)
const CURRENT = { removed_at: null };
// `is_default` is the customer's default entry
const shown = (entry) => {
  if (!entry) return entry;
  const { _id, ...rest } = entry; // eslint-disable-line no-unused-vars
  return { ...rest, is_default: rest.is_default_delivery };
};

const listByCustomer = async (customerId) => (await A().find({ customer_id: customerId, ...CURRENT }).sort({ is_default_delivery: -1, id: -1 }).toArray()).map(shown);

// Every entry, the removed ones too (the admin's view of a customer), newest first
const listAllByCustomer = async (customerId) => (await A().find({ customer_id: customerId }).sort({ removed_at: 1, is_default_delivery: -1, id: -1 }).toArray()).map(shown);

// Only ever finds an entry that belongs to that customer, and is still in their address book
const findForCustomer = async (id, customerId) => shown(await A().findOne({ id, customer_id: customerId, ...CURRENT }));

// Makes sure exactly one entry is the default (when the customer has any at all)
async function settleDefault(customerId) {
  if (await A().countDocuments({ customer_id: customerId, is_default_delivery: 1, ...CURRENT })) return;
  const [newest] = await A().find({ customer_id: customerId, ...CURRENT }).sort({ id: -1 }).limit(1).toArray();
  if (newest) await A().updateOne({ id: newest.id }, { $set: { is_default_delivery: 1 } });
}

// Saves a new entry, or changes the one with `id`. Marking it as the default takes that
// role away from the entry that had it.
async function save(customerId, id, v) {
  if (v.is_default) await A().updateMany({ customer_id: customerId, ...CURRENT }, { $set: { is_default_delivery: 0 } });
  const values = Object.fromEntries(COLUMNS.map((column) => [column, column === 'billing_same' ? (v.billing_same ? 1 : 0) : (v[column] ?? '')]));
  values.is_default_delivery = v.is_default ? 1 : 0;
  if (id) {
    await A().updateOne({ id, customer_id: customerId, ...CURRENT }, { $set: values });
  } else {
    id = await nextId('addresses');
    await A().insertOne({ id, customer_id: customerId, ...values, is_default_billing: 0, created_at: now(), removed_at: null });
  }
  await settleDefault(customerId);
  return findForCustomer(id, customerId);
}

// Takes an entry out of the address book: it is kept, marked removed, and stops being the default
async function remove(id, customerId) {
  await A().updateOne({ id, customer_id: customerId, ...CURRENT }, { $set: { removed_at: now(), is_default_delivery: 0 } });
  await settleDefault(customerId);
}

// "District: The Nilgiris": the district typed, or for an address saved before addresses had one, its
// PIN code's (utils/pincodes.js). None where the district is the town itself (Chennai, Chennai).
const bare = (name) => String(name || '').trim().toLowerCase().replace(/^the\s+/, '');
function districtLine(a, prefix) {
  const district = String(a[`${prefix}district`] || '').trim() || Pincodes.placeOf(a[`${prefix}pincode`])?.district || '';
  return district && bare(district) !== bare(a[`${prefix}city`]) ? `District: ${district}` : '';
}

// One postal address as an order keeps it: flat, area, landmark and district become the lines of
// one field, which the invoice, the order pages and the courier booking all show
const forOrder = (a, prefix = '') => ({
  name: a[`${prefix}name`],
  phone: a[`${prefix}phone`],
  address: [a[`${prefix}address`], a[`${prefix}address2`], a[`${prefix}landmark`] && `Landmark: ${a[`${prefix}landmark`]}`, districtLine(a, prefix)].filter(Boolean).join('\n'),
  city: a[`${prefix}city`],
  state: a[`${prefix}state`],
  pincode: a[`${prefix}pincode`],
});

// The delivery and billing addresses an order placed with this entry gets
const deliveryForOrder = (a) => forOrder(a);
const billingForOrder = (a) => (a.billing_same ? forOrder(a) : forOrder(a, 'billing_'));

module.exports = { PARTS, CURRENT, listByCustomer, listAllByCustomer, findForCustomer, save, remove, deliveryForOrder, billingForOrder };
