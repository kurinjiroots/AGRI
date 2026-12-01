// The store's side of sellers: who may sell, at what commission, and what they are owed
const bcrypt = require('bcryptjs');
const Seller = require('../../models/sellerModel');
const Product = require('../../models/productModel');
const Setting = require('../../models/settingModel');
const { text, toMinor, EMAIL } = require('../../utils/helpers');

// Reads the seller form. `existing` is the seller being edited, if any.
function readSeller(body, existing) {
  const errors = {};
  const typedRate = String(body.commission_rate ?? '').trim();
  const values = {
    name: text(body.name, 120),
    contact_name: text(body.contact_name, 120),
    email: text(body.email, 160).toLowerCase(),
    phone: text(body.phone, 40),
    address: text(body.address, 300),
    gstin: text(body.gstin, 20).toUpperCase(),
    // Empty means "the store's usual commission"
    commission_rate: typedRate === '' ? null : Number(typedRate),
    active: body.active === false || body.active === '0' ? 0 : 1,
  };
  if (values.name.length < 2) errors.name = 'Enter the business name';
  if (!EMAIL.test(values.email)) errors.email = 'Enter a valid email address';
  else {
    const taken = Seller.findByEmail(values.email);
    if (taken && (!existing || taken.id !== existing.id)) errors.email = 'Another seller already uses this email';
  }
  if (values.commission_rate !== null && !(values.commission_rate >= 0 && values.commission_rate <= 100)) errors.commission_rate = 'Enter a rate between 0 and 100, or leave it empty';

  // A password is needed for a new seller; for an existing one it is only changed when typed
  const password = String(body.password || '');
  if (!existing && password.length < 8) errors.password = 'Give the seller a password of at least 8 characters';
  else if (password && password.length < 8) errors.password = 'A password needs at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  return { values, errors, password };
}

const detail = (seller) => ({
  ...Seller.toPublic(seller), ...Seller.counts(seller.id), money: Seller.money(seller.id), payouts: Seller.payouts(seller.id),
  commission: seller.commission_rate === null ? Setting.all().commission_rate : seller.commission_rate,
  products: Product.listAll().filter((p) => p.seller_id === seller.id),
});

exports.list = (req, res) => res.json({ sellers: Seller.list(), commission: Setting.all().commission_rate });

exports.show = (req, res) => {
  const seller = Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  res.json(detail(seller));
};

exports.create = (req, res) => {
  const { values, errors, password } = readSeller(req.body || {}, null);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  res.status(201).json(Seller.toPublic(Seller.create(values, bcrypt.hashSync(password, 12))));
};

exports.update = (req, res) => {
  const seller = Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const { values, errors, password } = readSeller(req.body || {}, seller);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  Seller.update(seller.id, values);
  if (password) Seller.setPassword(seller.id, bcrypt.hashSync(password, 12));
  res.json(detail(Seller.findById(seller.id)));
};

// Records money the store has paid to the seller (by bank transfer or otherwise, outside the site)
exports.payout = (req, res) => {
  const seller = Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const amount = toMinor((req.body || {}).amount);
  const due = Seller.money(seller.id).due;
  if (!amount) return res.status(422).json({ error: 'Enter the amount paid', errors: { amount: 'Enter the amount paid' } });
  if (amount > due) return res.status(422).json({ error: 'That is more than the seller is owed', errors: { amount: 'That is more than the seller is owed' } });
  Seller.addPayout(seller.id, amount, text((req.body || {}).note, 200));
  res.status(201).json(detail(seller));
};

// Approve or reject a seller who signed up on the site
exports.setApproval = (req, res) => {
  const seller = Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const approval = (req.body || {}).approval;
  if (!['approved', 'rejected'].includes(approval)) return res.status(422).json({ error: 'Choose approve or reject' });
  Seller.setApproval(seller.id, approval);
  res.json(detail(Seller.findById(seller.id)));
};
