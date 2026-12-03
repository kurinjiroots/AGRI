const Admin = require('../models/adminModel');
const Customer = require('../models/customerModel');
const Seller = require('../models/sellerModel');

// Sets req.admin, or answers 401 when no admin is signed in
async function requireAdmin(req, res, next) {
  const admin = req.session.adminId && await Admin.findById(req.session.adminId);
  if (!admin) return res.status(401).json({ error: 'Please sign in' });
  req.admin = admin;
  next();
}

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

module.exports = { requireAdmin, requireSeller, loadCustomer, requireCustomer };
