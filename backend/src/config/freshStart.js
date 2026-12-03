// The store's fresh start, asked for on 3 Dec 2026 before opening: everything made while the sites
// were being tried out goes, in both shops and on every copy of the store (the live server and a
// computer it is developed on). That is every product (with its photos), order, customer and
// address, review and support request, seller (with their payouts), category, discount code and
// admin account. Only the home banners and the settings (store details, tax, delivery) stay.
//
// The store is then run by one admin account, admin@kurinjiroots.com, and one seller-panel login for
// its own products (the house account), sales@kurinjiroots.com. Both start with the password the
// admin named in .env had, as no password is kept in this code; they are changed after the start.
// Order numbers, and so invoice numbers, start again from 1. Customer, seller and admin numbers
// carry on, so a sign-in cookie from before can never stand for a new account.
//
// Runs from bootstrap.js, once. A new install, with no admin yet, has nothing to clear.
const { col } = require('./db');
const Admin = require('../models/adminModel');
const Seller = require('../models/sellerModel');
const Setting = require('../models/settingModel');
const { removeImage } = require('../middleware/upload');

const ADMIN_EMAIL = 'admin@kurinjiroots.com';
const SELLER_EMAIL = 'sales@kurinjiroots.com';
const CLEARED = ['products', 'orders', 'customers', 'addresses', 'reviews', 'support_tickets', 'sellers', 'seller_payouts', 'categories', 'coupons', 'admins'];

// `envEmail` is the admin named in .env. Answers how many of each were deleted, or null when there
// was no store to clear.
async function freshStart(envEmail) {
  const admins = await col('admins').find({}).sort({ id: 1 }).toArray();
  if (!admins.length) return null;
  // The password carried over: the .env admin's as it is now, else the first admin's
  const keep = admins.find((a) => a.email === envEmail) || admins[0];

  const products = await col('products').find({}, { projection: { images: 1 } }).toArray();
  products.forEach((p) => (p.images || []).forEach(removeImage));
  const gone = {};
  for (const name of CLEARED) gone[name] = (await col(name).deleteMany({})).deletedCount;
  await col('counters').deleteMany({ _id: { $in: ['orders', 'order_items'] } });

  await Admin.create(ADMIN_EMAIL, keep.password_hash);
  // The .env admin is not made again on the next start (bootstrap.js), while .env still names it
  if (envEmail && envEmail !== ADMIN_EMAIL) await Setting.set('admin_replaced', envEmail);
  const name = (await Setting.get('store_name', 'hills')) || 'Kurinji Roots';
  await Seller.create({ name, contact_name: '', email: SELLER_EMAIL, commission_rate: 0, approval: 'approved', house: true }, keep.password_hash);
  return gone;
}

module.exports = { freshStart, ADMIN_EMAIL, SELLER_EMAIL };
