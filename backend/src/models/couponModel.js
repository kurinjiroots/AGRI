// Discount codes for checkout. Each is for one shop or for both (`store`: agro, hills or both):
//   { id, code, store, type: 'percent' | 'amount', value, min_order, max_discount, starts_at,
//     ends_at, usage_limit, once_per_customer, active, used, created_at }
// `value` is a percentage, or an amount in paise; min_order and max_discount are in paise (0 / null
// for none); the dates are days, "YYYY-MM-DD" (null for open-ended); `used` counts paid orders.
const { col, nextId, now, PUBLIC } = require('../config/db');

const K = () => col('coupons');
const forStore = (store) => ({ store: { $in: [store, 'both'] } });

// Every code, or those that work in one shop
const list = (store) => K().find(store ? forStore(store) : {}, PUBLIC).sort({ id: -1 }).toArray();
const findById = (id) => K().findOne({ id }, PUBLIC);
const findByCode = (code, store) => K().findOne({ code: String(code || '').trim().toUpperCase(), ...forStore(store) }, PUBLIC);
// Codes are unique across both shops
const codeTaken = async (code, exceptId) => !!(await K().findOne({ code, ...(exceptId ? { id: { $ne: exceptId } } : {}) }));

async function create(values) {
  const id = await nextId('coupons');
  await K().insertOne({ id, ...values, used: 0, created_at: now() });
  return findById(id);
}
async function update(id, values) {
  await K().updateOne({ id }, { $set: values });
  return findById(id);
}
const remove = (id) => K().deleteOne({ id });

// A paid order used the code
const countUse = (code) => K().updateOne({ code }, { $inc: { used: 1 } });
// Paid orders in which this customer has used the code
const usesBy = (code, customerId) => col('orders').countDocuments({ coupon_code: code, customer_id: customerId, payment_status: 'paid' });

module.exports = { list, findById, findByCode, codeTaken, create, update, remove, countUse, usesBy };
