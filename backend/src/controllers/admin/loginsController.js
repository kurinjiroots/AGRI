// Admin › Logins (main admin login only): who can sign in to each shop. The two shops are run as
// separate businesses, so each can have
//   - admin logins of its own, which see and change only that shop in the admin panel
//     (adminModel; the main login sees both and switches between them), and
//   - seller-panel logins of its own for the shop's own products (house logins, sellerModel),
//     which see only that shop's own products, orders and pickup points (the main house login
//     works on both).
// Outside sellers stay under Sellers, where the main login chooses the shops each sells in.
// An app that runs one shop (SHOP, config/sites.js) adds logins of that shop only.
const bcrypt = require('bcryptjs');
const Admin = require('../../models/adminModel');
const Seller = require('../../models/sellerModel');
const Setting = require('../../models/settingModel');
const { SHOPS } = require('../../config/sites');
const { text, EMAIL } = require('../../utils/helpers');

const PANELS = ['admin', 'seller'];

const shownAdmin = (admin, me) => ({ id: admin.id, email: admin.email, stores: admin.stores, main: admin.main, you: admin.id === me, created_at: admin.created_at });
const shownSeller = (seller) => ({ id: seller.id, email: seller.email, name: seller.name, stores: seller.stores, main: seller.main, active: !!seller.active, created_at: seller.created_at });

// { admins: [...], sellers: [...] }: every admin login and every house login, the main ones first
exports.list = async (req, res) => {
  res.json({
    stores: SHOPS,
    admins: (await Admin.list()).map((admin) => shownAdmin(admin, req.admin.id)),
    sellers: (await Seller.houses()).map(shownSeller),
  });
};

function readPassword(value, errors) {
  const password = String(value || '');
  if (password.length < 8) errors.password = 'Give it a password of at least 8 characters';
  else if (password.length > 200) errors.password = 'Password is too long';
  return password;
}

// POST { panel: admin|seller, store, email, password }: a new login of one shop's own
exports.create = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const panel = PANELS.includes(body.panel) ? body.panel : null;
  const store = SHOPS.includes(body.store) ? body.store : null;
  const email = text(body.email, 160).toLowerCase();
  if (!panel) errors.panel = 'Choose the admin panel or the seller panel';
  if (!store) errors.store = 'Choose the shop';
  if (!EMAIL.test(email)) errors.email = 'Enter a valid email address';
  else if (panel === 'admin' && await Admin.findByEmail(email)) errors.email = 'An admin login already uses this email';
  else if (panel === 'seller' && await Seller.findByEmail(email)) errors.email = 'A seller-panel login already uses this email';
  const password = readPassword(body.password, errors);
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });

  const hash = bcrypt.hashSync(password, 12);
  if (panel === 'admin') await Admin.create(email, hash, [store]);
  else {
    const name = (await Setting.get('store_name', store)) || (store === 'agro' ? 'Kurinji Roots Agro' : 'Kurinji Roots');
    await Seller.create({ name, contact_name: '', email, commission_rate: 0, approval: 'approved', house: true, stores: [store] }, hash);
  }
  console.log(`[logins] ${req.admin.email} added a ${panel} login for ${store}: ${email}`);
  return exports.list(req, res);
};

// The login :id of :panel, when it is one this page may change: a shop's own (or, for a new
// password, the main seller-panel login). null when there is no such login.
async function loginOf(panel, id) {
  if (panel === 'admin') {
    const admin = await Admin.findById(id);
    return admin && { record: admin, main: Admin.isMain(admin) };
  }
  if (panel === 'seller') {
    const seller = await Seller.findById(id);
    return seller && seller.house ? { record: seller, main: !Seller.isShopHouse(seller) } : null;
  }
  return null;
}

// PUT /:panel/:id/password { password }: a new password for a shop's login (or the main
// seller-panel login). The main admin login changes its own under Change password.
exports.setPassword = async (req, res) => {
  const found = await loginOf(req.params.panel, Number(req.params.id));
  if (!found) return res.status(404).json({ error: 'Login not found' });
  if (req.params.panel === 'admin' && found.main) return res.status(422).json({ error: 'A main admin login changes its own password, under Change password' });
  const errors = {};
  const password = readPassword((req.body || {}).password, errors);
  if (Object.keys(errors).length) return res.status(422).json({ error: errors.password, errors });
  const hash = bcrypt.hashSync(password, 12);
  if (req.params.panel === 'admin') await Admin.setPassword(found.record.id, hash);
  else await Seller.setPassword(found.record.id, hash);
  console.log(`[logins] ${req.admin.email} set a new password for the ${req.params.panel} login ${found.record.email}`);
  res.json({ ok: true });
};

// DELETE /:panel/:id: a shop's own login goes (its shop's products and orders stay; whoever was
// signed in with it is signed out). The main logins stay.
exports.remove = async (req, res) => {
  const found = await loginOf(req.params.panel, Number(req.params.id));
  if (!found) return res.status(404).json({ error: 'Login not found' });
  if (found.main) return res.status(422).json({ error: 'The main login cannot be removed here' });
  const done = req.params.panel === 'admin' ? await Admin.removeShopLogin(found.record.id) : await Seller.removeShopHouse(found.record.id);
  if (!done) return res.status(404).json({ error: 'Login not found' });
  console.log(`[logins] ${req.admin.email} removed the ${req.params.panel} login ${found.record.email}`);
  return exports.list(req, res);
};
