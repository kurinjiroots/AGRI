// Discount codes, managed per shop (a code can also work in both shops)
const Coupon = require('../../models/couponModel');
const Customer = require('../../models/customerModel');
const notify = require('../../services/notifyService');
const { toMinor, text } = require('../../utils/helpers');
const { STORES, SHOP } = require('../../config/sites');

const DAY = /^\d{4}-\d{2}-\d{2}$/;
const AUDIENCES = ['all', 'new', 'chosen'];
// The customers picked for a code: ids, as a list or "1,2,3"
const idsOf = (value) => [...new Set((Array.isArray(value) ? value : String(value ?? '').split(',')).map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 500);

// Reads and checks the form. `store` is the shop being managed, the code's shop unless it is for both.
// `shopOnly`: a shop's own admin login, whose codes are always its shop's (as are all codes of an
// app that runs one shop, SHOP).
async function readCoupon(body, store, exceptId = null, shopOnly = false) {
  const errors = {};
  const type = body.type === 'amount' ? 'amount' : 'percent';
  const values = {
    code: text(body.code, 20).toUpperCase().replace(/\s+/g, ''),
    store: shopOnly || SHOP ? store : body.store === 'both' ? 'both' : STORES.includes(body.store) ? body.store : store,
    type,
    value: type === 'percent' ? Number(String(body.value ?? '').trim()) : toMinor(body.value),
    min_order: String(body.min_order ?? '').trim() === '' ? 0 : toMinor(body.min_order),
    max_discount: type === 'percent' && String(body.max_discount ?? '').trim() !== '' ? toMinor(body.max_discount) : null,
    starts_at: DAY.test(String(body.starts_at || '')) ? String(body.starts_at) : null,
    ends_at: DAY.test(String(body.ends_at || '')) ? String(body.ends_at) : null,
    usage_limit: String(body.usage_limit ?? '').trim() === '' ? null : Number(body.usage_limit),
    once_per_customer: body.once_per_customer === true || body.once_per_customer === '1',
    audience: AUDIENCES.includes(body.audience) ? body.audience : 'all',
    customer_ids: [],
    active: !(body.active === false || body.active === '0'),
  };
  // Only customers who exist, and of the shops the code works in
  if (values.audience === 'chosen') {
    const shops = values.store === 'both' ? STORES : [values.store];
    values.customer_ids = (await Customer.briefs(idsOf(body.customer_ids))).filter((c) => shops.includes(c.store)).map((c) => c.id);
    if (!values.customer_ids.length) errors.customer_ids = 'Choose the customers who may use it';
  }
  if (!/^[A-Z0-9_-]{3,20}$/.test(values.code)) errors.code = 'Use 3 to 20 letters or digits, e.g. WELCOME10';
  else if (await Coupon.codeTaken(values.code, exceptId)) errors.code = 'This code is already used';
  if (type === 'percent' && !(values.value > 0 && values.value <= 100)) errors.value = 'Enter a percentage from 1 to 100';
  if (type === 'amount' && !(values.value > 0)) errors.value = 'Enter the amount it takes off';
  if (values.min_order === null) errors.min_order = 'Enter a valid amount, or leave it empty';
  if (type === 'percent' && String(body.max_discount ?? '').trim() !== '' && !(values.max_discount > 0)) errors.max_discount = 'Enter a valid amount, or leave it empty';
  if (values.usage_limit !== null && !(Number.isInteger(values.usage_limit) && values.usage_limit > 0)) errors.usage_limit = 'Enter a whole number, or leave it empty';
  if (values.starts_at && values.ends_at && values.ends_at < values.starts_at) errors.ends_at = 'The last day cannot be before the first';
  return { values, errors };
}

// The code :id, when this login may change it, else null with the answer sent: a shop's own login
// changes its shop's codes only, not those for both shops
async function couponFor(req, res) {
  const coupon = await Coupon.findById(Number(req.params.id));
  const theirs = coupon && (!req.shopOnly || coupon.store === req.store || coupon.store === 'both');
  if (!theirs) {
    res.status(404).json({ error: 'Code not found' });
    return null;
  }
  if (req.shopOnly && coupon.store === 'both') {
    res.status(403).json({ error: 'This code works in both shops: only the main admin login can change it' });
    return null;
  }
  return coupon;
}

// Each code, those for chosen customers with who they are ({ id, name, email, phone, offers })
exports.list = async (req, res) => {
  const coupons = await Coupon.list(req.store);
  const people = new Map((await Customer.briefs([...new Set(coupons.flatMap((c) => c.customer_ids || []))])).map((c) => [c.id, c]));
  res.json(coupons.map((c) => ({ ...c, audience: c.audience || 'all', customers: (c.customer_ids || []).map((id) => people.get(id)).filter(Boolean) })));
};

// Emails a code for chosen customers to them, in the background: to those who asked for offers
// (the others see it in their cart once signed in). Answers { sending: [names], skipped: [names] }.
exports.send = async (req, res) => {
  const coupon = await couponFor(req, res);
  if (!coupon) return;
  if (coupon.audience !== 'chosen') return res.status(422).json({ error: 'Only a code for chosen customers is sent to them' });
  const people = await Customer.briefs(coupon.customer_ids || []);
  const sending = people.filter((p) => p.offers && p.email);
  notify.sendCoupon(coupon, sending);
  res.json({ sending: sending.map((p) => p.name || p.email), skipped: people.filter((p) => !sending.includes(p)).map((p) => p.name || p.email) });
};

exports.create = async (req, res) => {
  const { values, errors } = await readCoupon(req.body || {}, req.store, null, !!req.shopOnly);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.status(201).json(await Coupon.create(values));
};

exports.update = async (req, res) => {
  const coupon = await couponFor(req, res);
  if (!coupon) return;
  const { values, errors } = await readCoupon(req.body || {}, req.store, coupon.id, !!req.shopOnly);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.json(await Coupon.update(coupon.id, values));
};

exports.remove = async (req, res) => {
  const coupon = await couponFor(req, res);
  if (!coupon) return;
  await Coupon.remove(coupon.id);
  res.json({ ok: true });
};
