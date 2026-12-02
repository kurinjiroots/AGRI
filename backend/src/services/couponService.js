// Whether a discount code can be used on a cart, and what it takes off
const Coupon = require('../models/couponModel');

// Today in India, "YYYY-MM-DD": the codes' start and end days are Indian days
const todayInIndia = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const rupees = (minor, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);

// `subtotal` is what the goods in the cart cost. `customerId` is the signed-in shopper (null when
// nobody is signed in: "once per customer" is then checked at checkout, where somebody always is).
// Answers { ok: true, code, discount } or { ok: false, code, message }.
async function evaluate(rawCode, { store, subtotal, customerId = null, currency = 'INR' }) {
  const code = String(rawCode || '').trim().toUpperCase().slice(0, 40);
  const no = (message) => ({ ok: false, code, discount: 0, message });
  if (!code) return no('Enter a code');
  const coupon = await Coupon.findByCode(code, store);
  if (!coupon || !coupon.active) return no('This code is not valid');
  const today = todayInIndia();
  if (coupon.starts_at && today < coupon.starts_at) return no('This code is not active yet');
  if (coupon.ends_at && today > coupon.ends_at) return no('This code has expired');
  if (coupon.usage_limit && coupon.used >= coupon.usage_limit) return no('This code has been fully used');
  if (coupon.min_order && subtotal < coupon.min_order) return no(`Add ${rupees(coupon.min_order - subtotal, currency)} more to use this code (minimum order ${rupees(coupon.min_order, currency)})`);
  if (coupon.once_per_customer && customerId && await Coupon.usesBy(code, customerId)) return no('You have already used this code');

  let discount = coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.max_discount) discount = Math.min(discount, coupon.max_discount);
  discount = Math.max(0, Math.min(discount, subtotal));
  const what = coupon.type === 'percent' ? `${coupon.value}% off` : `${rupees(coupon.value, currency)} off`;
  return { ok: true, code, discount, once: !!coupon.once_per_customer, message: `${code}: ${what}${coupon.max_discount && coupon.type === 'percent' ? ` (up to ${rupees(coupon.max_discount, currency)})` : ''}` };
}

module.exports = { evaluate, todayInIndia };
