// Discount codes, managed per shop (a code can also work in both shops)
const Coupon = require('../../models/couponModel');
const { toMinor, text } = require('../../utils/helpers');
const { STORES } = require('../../config/sites');

const DAY = /^\d{4}-\d{2}-\d{2}$/;

// Reads and checks the form. `store` is the shop being managed, the code's shop unless it is for both.
async function readCoupon(body, store, exceptId = null) {
  const errors = {};
  const type = body.type === 'amount' ? 'amount' : 'percent';
  const values = {
    code: text(body.code, 20).toUpperCase().replace(/\s+/g, ''),
    store: body.store === 'both' ? 'both' : STORES.includes(body.store) ? body.store : store,
    type,
    value: type === 'percent' ? Number(String(body.value ?? '').trim()) : toMinor(body.value),
    min_order: String(body.min_order ?? '').trim() === '' ? 0 : toMinor(body.min_order),
    max_discount: type === 'percent' && String(body.max_discount ?? '').trim() !== '' ? toMinor(body.max_discount) : null,
    starts_at: DAY.test(String(body.starts_at || '')) ? String(body.starts_at) : null,
    ends_at: DAY.test(String(body.ends_at || '')) ? String(body.ends_at) : null,
    usage_limit: String(body.usage_limit ?? '').trim() === '' ? null : Number(body.usage_limit),
    once_per_customer: body.once_per_customer === true || body.once_per_customer === '1',
    active: !(body.active === false || body.active === '0'),
  };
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

exports.list = async (req, res) => res.json(await Coupon.list(req.store));

exports.create = async (req, res) => {
  const { values, errors } = await readCoupon(req.body || {}, req.store);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.status(201).json(await Coupon.create(values));
};

exports.update = async (req, res) => {
  const coupon = await Coupon.findById(Number(req.params.id));
  if (!coupon) return res.status(404).json({ error: 'Code not found' });
  const { values, errors } = await readCoupon(req.body || {}, req.store, coupon.id);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.json(await Coupon.update(coupon.id, values));
};

exports.remove = async (req, res) => {
  const coupon = await Coupon.findById(Number(req.params.id));
  if (!coupon) return res.status(404).json({ error: 'Code not found' });
  await Coupon.remove(coupon.id);
  res.json({ ok: true });
};
