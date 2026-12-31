// The store's side of sellers: who may sell, at what commission, and what they are owed. Seller
// accounts are opened only here (there is no signing up on the site).
const bcrypt = require('bcryptjs');
const Seller = require('../../models/sellerModel');
const Product = require('../../models/productModel');
const Setting = require('../../models/settingModel');
const Pickup = require('../../models/pickupModel');
const notify = require('../../services/notifyService');
const { text, toMinor, EMAIL } = require('../../utils/helpers');
const { readList, periodOf } = require('../../utils/listQuery');
const { isGstin, isFssai } = require('../../services/invoiceService');

// Reads the seller form. `existing` is the seller being edited, if any.
async function readSeller(body, existing) {
  const errors = {};
  const typedRate = String(body.commission_rate ?? '').trim();
  const values = {
    name: text(body.name, 120),
    contact_name: text(body.contact_name, 120),
    email: text(body.email, 160).toLowerCase(),
    phone: text(body.phone, 40),
    address: text(body.address, 300),
    gstin: text(body.gstin, 20).toUpperCase().replace(/\s+/g, ''),
    // FSSAI licence number, for a seller of food (printed on their invoices)
    fssai: String(body.fssai ?? '').replace(/\D/g, '').slice(0, 14),
    // Empty means "the store's usual commission"
    commission_rate: typedRate === '' ? null : Number(typedRate),
    active: body.active === false || body.active === '0' ? 0 : 1,
  };
  // The pickup address may be left for the seller to fill in, but what is given must be whole
  const pickup = Seller.readPickup(body, false);
  Object.assign(values, pickup.values);
  Object.assign(errors, pickup.errors);
  // The shops the seller sells in: at least one. Left out (an older form), what was set stays.
  if (body.stores !== undefined) {
    values.stores = Seller.readStores(body.stores);
    if (!values.stores.length) errors.stores = 'Choose the shop, or both shops, this seller sells in';
  }
  if (values.name.length < 2) errors.name = 'Enter the business name';
  if (values.gstin && !isGstin(values.gstin)) errors.gstin = 'A GSTIN has 15 characters, like 33ABCDE1234F1Z5';
  if (values.fssai && !isFssai(values.fssai)) errors.fssai = 'An FSSAI licence number has 14 digits';
  // Left out of the request (an older form): the saved FSSAI number stays
  if (body.fssai === undefined) values.fssai = existing ? existing.fssai || '' : '';
  if (!EMAIL.test(values.email)) errors.email = 'Enter a valid email address';
  else {
    const taken = await Seller.findByEmail(values.email);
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

const detail = async (seller) => ({
  ...Seller.toPublic(seller), stores: Seller.storesOf(seller), ...await Seller.counts(seller), money: await Seller.money(seller.id), payouts: await Seller.payouts(seller.id),
  // The seller's own rate, or the usual one of the (first) shop they sell in: each shop has its own
  commission: seller.commission_rate === null ? (await Setting.all(Seller.storesOf(seller)[0])).commission_rate : seller.commission_rate,
  // The house account's products are the shop's own (see sellerModel), in the shops it works on
  products: await Product.search({ owner: Seller.ownerOf(seller), ...(seller.house ? { stores: Seller.storesOf(seller) } : {}) }, readList({})),
  // Where their parcels are picked up from (the house account's are the shop's, under Settings)
  pickups: seller.house ? [] : await Pickup.list(Pickup.sellerOf(seller.id)),
});

// The pickup address in the seller form is the seller's main pickup point (pickupModel): saved as
// that point, or, left empty, the main point they have stays
async function keepMainPickup(seller, values) {
  if (seller.house) return;
  if (Pickup.PINCODE.test(values.pickup_pincode || '')) await Pickup.setMainFromFields(Pickup.sellerOf(seller.id), values);
  else await Pickup.mirror(Pickup.sellerOf(seller.id));
}

// Every seller, with the usual commission of the shop being managed, the GST added on it, and how
// many are waiting for approval. ?q searches them; with ?page (and ?limit) `sellers` is one page:
// { rows, total, all, page, limit }. Each has `split`: what they sold on the days of ?from and ?to
// (all time without them), split up (sellerModel.splitBySeller).
exports.list = async (req, res) => {
  const settings = await Setting.all(req.store);
  const [sellers, split] = await Promise.all([Seller.search(readList(req.query)), Seller.splitBySeller(periodOf(req.query))]);
  const withSplit = (rows) => rows.map((seller) => ({ ...seller, split: split.get(seller.id) || Seller.NO_SPLIT }));
  res.json({
    sellers: Array.isArray(sellers) ? withSplit(sellers) : { ...sellers, rows: withSplit(sellers.rows) },
    commission: settings.commission_rate, commission_gst_rate: settings.commission_gst_rate, waiting: await Seller.countPending(),
  });
};

// A seller's split for the days asked for (sellerModel.statement), with what it is worked out at:
// their commission rate and the rate of GST added on it (commission_rate, commission_gst_rate: the
// rates of the first shop they sell in), whether that shop's prices include GST, and its currency.
// The seller panel shows the seller theirs.
async function splitOf(seller, period) {
  const settings = await Setting.all(Seller.storesOf(seller)[0]);
  return {
    from: (period && period.from) || null, to: (period && period.to) || null,
    commission_rate: seller.commission_rate === null ? settings.commission_rate : seller.commission_rate,
    commission_gst_rate: settings.commission_gst_rate, tax_inclusive: settings.tax_inclusive, currency: settings.currency,
    ...await Seller.statement(seller.id, period),
  };
}
exports.splitOf = splitOf;

// One seller's split, with each item (?from, ?to)
exports.split = async (req, res) => {
  const seller = await Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  res.json(await splitOf(seller, periodOf(req.query)));
};

exports.show = async (req, res) => {
  const seller = await Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  res.json(await detail(seller));
};

exports.create = async (req, res) => {
  const { values, errors, password } = await readSeller(req.body || {}, null);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  const seller = await Seller.create(values, bcrypt.hashSync(password, 12));
  await keepMainPickup(seller, values);
  const saved = await Seller.findById(seller.id);
  // They hear where to sign in (the password stays with the admin, who tells them)
  notify.sellerWelcome(saved);
  res.status(201).json(Seller.toPublic(saved));
};

exports.update = async (req, res) => {
  const seller = await Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const { values, errors, password } = await readSeller(req.body || {}, seller);
  // A house login's shops are set when it is made (admin › Logins), not here
  if (seller.house) { delete values.stores; delete errors.stores; }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  await Seller.update(seller.id, values);
  await keepMainPickup(seller, values);
  if (password) await Seller.setPassword(seller.id, bcrypt.hashSync(password, 12));
  res.json(await detail(await Seller.findById(seller.id)));
};

// Records money the store has paid to the seller (by bank transfer or otherwise, outside the site)
exports.payout = async (req, res) => {
  const seller = await Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const amount = toMinor((req.body || {}).amount);
  const due = (await Seller.money(seller.id)).due;
  if (!amount) return res.status(422).json({ error: 'Enter the amount paid', errors: { amount: 'Enter the amount paid' } });
  if (amount > due) return res.status(422).json({ error: 'That is more than the seller is owed', errors: { amount: 'That is more than the seller is owed' } });
  await Seller.addPayout(seller.id, amount, text((req.body || {}).note, 200));
  res.status(201).json(await detail(seller));
};

// Approve or reject a seller who signed up on the site (when signing up was open)
exports.setApproval = async (req, res) => {
  const seller = await Seller.findById(Number(req.params.id));
  if (!seller) return res.status(404).json({ error: 'Seller not found' });
  const approval = (req.body || {}).approval;
  if (!['approved', 'rejected'].includes(approval)) return res.status(422).json({ error: 'Choose approve or reject' });
  await Seller.setApproval(seller.id, approval);
  res.json(await detail(await Seller.findById(seller.id)));
};
