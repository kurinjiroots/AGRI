// Whether a discount code can be used on a cart, and what it takes off
const Coupon = require('../models/couponModel');

// Today in India, "YYYY-MM-DD": the codes' start and end days are Indian days
const todayInIndia = () => new Date(Date.now() + 5.5 * 3600 * 1000).toISOString().slice(0, 10);
const rupees = (minor, currency = 'INR') => new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);

// What a code takes off, in words: "15% off (up to ₹200)", "₹100 off"
const whatOff = (coupon, currency) => `${coupon.type === 'percent' ? `${coupon.value}% off` : `${rupees(coupon.value, currency)} off`}${coupon.max_discount && coupon.type === 'percent' ? ` (up to ${rupees(coupon.max_discount, currency)})` : ''}`;
// …and who it is for and on what: "15% off your first order over ₹300"
function describe(coupon, currency) {
  const on = coupon.audience === 'new' ? 'your first order' : 'your order';
  return `${whatOff(coupon, currency)} ${on}${coupon.min_order ? ` over ${rupees(coupon.min_order, currency)}` : ''}`;
}

// What a code takes off a cart whose goods cost `subtotal` (0 under its minimum order)
function amountOff(coupon, subtotal) {
  if (coupon.min_order && subtotal < coupon.min_order) return 0;
  let discount = coupon.type === 'percent' ? Math.round((subtotal * coupon.value) / 100) : coupon.value;
  if (coupon.max_discount) discount = Math.min(discount, coupon.max_discount);
  return Math.max(0, Math.min(discount, subtotal));
}

// Switched on, within its dates and not used up
const isOpen = (coupon, today = todayInIndia()) => !!coupon.active && (!coupon.starts_at || today >= coupon.starts_at)
  && (!coupon.ends_at || today <= coupon.ends_at) && !(coupon.usage_limit && coupon.used >= coupon.usage_limit);

// `subtotal` is what the goods in the cart cost. `customerId` is the signed-in shopper (null when
// nobody is signed in: "once per customer" and "new customers" are then checked at checkout, where
// somebody always is; a code for chosen customers asks them to sign in).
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
  if (coupon.audience === 'chosen') {
    if (!customerId) return no('Sign in to use this code: it is for chosen customers');
    if (!(coupon.customer_ids || []).includes(customerId)) return no('This code is not available on your account');
  }
  if (coupon.audience === 'new' && customerId && !(await Coupon.isNewCustomer(customerId))) return no('This code is for new customers: it works on a first order only');
  if (coupon.min_order && subtotal < coupon.min_order) return no(`Add ${rupees(coupon.min_order - subtotal, currency)} more to use this code (minimum order ${rupees(coupon.min_order, currency)})`);
  if (coupon.once_per_customer && customerId && await Coupon.usesBy(code, customerId)) return no('You have already used this code');
  const discount = amountOff(coupon, subtotal);
  const forWhom = coupon.audience === 'new' ? ', first order' : coupon.audience === 'chosen' ? ', just for you' : '';
  return { ok: true, code, discount, once: !!coupon.once_per_customer, message: `${code}: ${whatOff(coupon, currency)}${forWhom}` };
}

// The codes the cart offers a shopper: [{ code, message, audience, discount, min_order }]. Those for
// new customers (to a shopper not signed in, too: checked at checkout) and those chosen for them.
// Never the codes for everyone: those are given out by the shop. `discount` is what the code takes
// off this cart (0 while it is under the code's minimum order): the shop applies the best one by
// itself for a signed-in shopper.
async function offersFor(store, customerId, currency = 'INR', subtotal = 0) {
  const today = todayInIndia();
  const codes = (await Coupon.forAudience(store, customerId)).filter((c) => isOpen(c, today));
  if (!codes.length) return [];
  const isNew = customerId ? await Coupon.isNewCustomer(customerId) : true;
  const offers = [];
  for (const c of codes) {
    if (c.audience === 'new' && !isNew) continue;
    if (c.once_per_customer && customerId && await Coupon.usesBy(c.code, customerId)) continue;
    offers.push({ code: c.code, audience: c.audience, message: describe(c, currency), discount: amountOff(c, subtotal), min_order: c.min_order || 0 });
  }
  return offers;
}

// The code a new customer's welcome email gives them, if the shop has one open: { code, message, ends_at } or null
async function welcomeOffer(store, currency = 'INR') {
  const code = (await Coupon.forAudience(store, null)).find((c) => isOpen(c));
  return code ? { code: code.code, message: describe(code, currency), ends_at: code.ends_at } : null;
}

module.exports = { evaluate, offersFor, welcomeOffer, describe, isOpen, todayInIndia };
