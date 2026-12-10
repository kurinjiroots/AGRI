const Admin = require('../models/adminModel');
const Customer = require('../models/customerModel');
const Seller = require('../models/sellerModel');

const SHOP_NAMES = { agro: 'Agro', hills: 'Kurinji Roots' };

// Sets req.admin, or answers 401 when no admin is signed in. `req.shopOnly`: the login is one shop's
// own (adminModel), so it must never see or change the other shop's records.
async function requireAdmin(req, res, next) {
  const admin = req.session.adminId && await Admin.findById(req.session.adminId);
  if (!admin) return res.status(401).json({ error: 'Please sign in' });
  req.admin = admin;
  req.shopOnly = !Admin.isMain(admin);
  next();
}

// After requireAdmin, for everything about a shop: a shop's own login works on its shop only
function adminShop(req, res, next) {
  const shops = Admin.shopsOf(req.admin);
  if (!shops.includes(req.store)) return res.status(403).json({ error: `This login is for the ${shops.map((store) => SHOP_NAMES[store]).join(' and ')} shop only`, shops });
  next();
}

// For what only the main login may do (sellers, who sell in either shop, and the shops' logins)
function mainAdmin(req, res, next) {
  if (req.shopOnly) return res.status(403).json({ error: 'Only the main admin login can do this' });
  next();
}

// Whether a record (an order, product, customer…) may be opened by this login: always for the main
// login, which can open either shop's; for a shop's own login only its shop's. Records from before
// they said their shop are Agro's.
const adminMay = (req, record) => !!record && (!req.shopOnly || (record.store || 'agro') === req.store);

// Sets req.seller, or answers 401 when no seller is signed in or their account was switched off
async function requireSeller(req, res, next) {
  const seller = req.session.sellerId && await Seller.findById(req.session.sellerId);
  if (!seller || !seller.active || seller.approval !== 'approved') return res.status(401).json({ error: 'Please sign in' });
  req.seller = seller;
  next();
}

// Sets req.customer to the signed-in customer, or leaves it undefined for guests. An account is
// only signed in to its own shop: another shop's account counts as no one.
async function loadCustomer(req, res, next) {
  const id = req.session.customerId;
  const customer = id ? await Customer.findById(id) : undefined;
  req.customer = customer && customer.store === req.store ? customer : undefined;
  next();
}

// For actions only a signed-in customer may take, such as paying. Use after loadCustomer.
function requireCustomer(req, res, next) {
  if (!req.customer) return res.status(401).json({ error: 'Please sign in to pay for your order', signInRequired: true });
  next();
}

module.exports = { requireAdmin, adminShop, mainAdmin, adminMay, requireSeller, loadCustomer, requireCustomer };
