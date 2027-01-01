// Customer accounts. Each shop has its own (`store`: agro or hills), with its own address book,
// orders, reviews and support requests: someone who shops in both has an account in each, which
// may use the same email. (Until 3 Dec 2026 one account worked in both.)
const crypto = require('crypto');
const { col, nextId, now, timeIn, dayBefore, PUBLIC } = require('../config/db');
const { containing } = require('../utils/helpers');
const { allOf, matchWords, numberOf, pageOf, inPeriod } = require('../utils/listQuery');

const C = () => col('customers');

const findById = (id) => C().findOne({ id }, PUBLIC);
const findByEmail = (email, store) => C().findOne({ email, store }, PUBLIC);
// The account a Google account signs in to (`google_sub`: Google's id for the person, which stays
// the same when they change their Gmail address)
const findByGoogle = (sub, store) => C().findOne({ google_sub: sub, store }, PUBLIC);

// `offers`: they agreed to hear about offers and sales, by email and WhatsApp (admin › Offers).
// `marketing_opt_in_at` is when they last said yes or no: none means they never said either way.
// An offer the admin sends to all customers goes by email to those too, never to one who said no.
// Made with "Continue with Google": `google` is their Google id, there is no password
// (`passwordHash` null) and the email is confirmed, as Google has.
// Made by the shop (`byShop`: who, for an order it took by phone or WhatsApp): no password until
// they set one with "Forgot password", and maybe no email (`email` '').
async function create({ name, email, passwordHash, store, phone = '', offers = false, google = null, byShop = null }) {
  const id = await nextId('customers');
  await C().insertOne({
    id, store, name, email, password_hash: passwordHash, phone, created_at: now(),
    marketing_opt_in: !!offers, marketing_opt_in_at: offers ? now() : null,
    ...(google ? { google_sub: google, google_linked_at: now(), email_confirmed_at: now() } : {}),
    ...(byShop ? { added_by: byShop } : {}),
  });
  return findById(id);
}

// An account made with email and password, first signed in to with Google (the same email, which
// Google has confirmed): Google signs in to it from now on, and its email counts as confirmed
async function linkGoogle(id, sub) {
  await C().updateOne({ id }, { $set: { google_sub: sub, google_linked_at: now() } });
  await C().updateOne({ id, email_confirmed_at: null }, { $set: { email_confirmed_at: now() }, $unset: { email_token: '', email_token_at: '' } });
  return findById(id);
}

// Addresses are kept separately, in the address book (addressModel). `offers` and `reminders` are
// left as they are unless given (true or false).
async function updateProfile(id, { name, phone, offers, reminders }) {
  await C().updateOne({ id }, { $set: { name, phone } });
  if (typeof offers === 'boolean') await setOffers(id, offers);
  if (typeof reminders === 'boolean') await setReminders(id, reminders);
  return findById(id);
}

// Whether they get offers and sales news (from their account, or the unsubscribe link). A "no" is
// kept even from someone who never asked (the unsubscribe link of an offer sent to all customers),
// so no offer reaches them again.
async function setOffers(id, on) {
  const changing = on ? { marketing_opt_in: { $ne: true } } : { $or: [{ marketing_opt_in: { $ne: false } }, { marketing_opt_in_at: null }] };
  await C().updateOne({ id, ...changing }, { $set: { marketing_opt_in: !!on, marketing_opt_in_at: now() } });
}

// Customers who said no to offers (in their account, or with an unsubscribe link)
const SAID_NO = { marketing_opt_in: { $ne: true }, marketing_opt_in_at: { $ne: null } };
// Who an offer goes to (`to`): "all", every customer but those who said no; else those who asked
const offersTo = (to) => (to === 'all' ? { $nor: [SAID_NO] } : { marketing_opt_in: true });

// Whether they get reminders of what they left in their cart or wishlist (services/reminderService.js).
// Everyone does until they stop them, with the link in a reminder or in their account.
async function setReminders(id, on) {
  await C().updateOne({ id, reminders_off: { $ne: !on } }, { $set: { reminders_off: !on, reminders_off_at: now() } });
}

// A new password (from their account): a forgotten-password link sent before stops working
async function setPassword(id, passwordHash) {
  await C().updateOne({ id }, { $set: { password_hash: passwordHash }, $unset: { reset_token: '', reset_token_at: '' } });
}

// ---- Confirming the email address ----
// A link with a random token is emailed to them; only the token's hash is kept, and the link works
// for CONFIRM_MINUTES after it was sent (a new link can be sent from the account). Ordering never
// waits for it: `email_confirmed_at` only says it was confirmed.
const CONFIRM_MINUTES = 15;
const hashOf = (token) => crypto.createHash('sha256').update(String(token)).digest('hex');

// A new link's token (the one sent before stops working)
async function newEmailToken(id) {
  const token = crypto.randomBytes(24).toString('hex');
  await C().updateOne({ id }, { $set: { email_token: hashOf(token), email_token_at: now() } });
  return token;
}

// Confirms the email of the customer of this shop the token was sent to. Answers the customer, or
// null for a token that is unknown, already used or too old.
async function confirmEmail(token, store) {
  if (!/^[0-9a-f]{48}$/.test(String(token || ''))) return null;
  const confirmed = await C().findOneAndUpdate(
    { email_token: hashOf(token), store, email_token_at: { $gt: timeIn(-CONFIRM_MINUTES) } },
    { $set: { email_confirmed_at: now() }, $unset: { email_token: '', email_token_at: '' } },
    { returnDocument: 'after', projection: { _id: 0 } },
  );
  return confirmed || null;
}

// ---- A forgotten password ----
// A link with a random token is emailed to them; only the token's hash is kept. It works once, for
// RESET_MINUTES after it was sent, in the shop the account is in; a new link, or a password changed
// from their account, stops the one before. Using it confirms their email too: the link reached them.
const RESET_MINUTES = 30;
const TOKEN = /^[0-9a-f]{48}$/;
const resetWhere = (token, store) => ({ reset_token: hashOf(token), store, reset_token_at: { $gt: timeIn(-RESET_MINUTES) } });

// A new link's token (the one sent before stops working)
async function newResetToken(id) {
  const token = crypto.randomBytes(24).toString('hex');
  await C().updateOne({ id }, { $set: { reset_token: hashOf(token), reset_token_at: now() } });
  return token;
}

// The customer of this shop a link that still works was sent to, or null
const findByResetToken = (token, store) => (TOKEN.test(String(token || '')) ? C().findOne(resetWhere(token, store), PUBLIC) : null);

// Sets the new password of the customer the link was sent to, and the link stops working. Answers
// the customer, or null for a link that is unknown, already used or too old.
async function resetPassword(token, store, passwordHash) {
  if (!TOKEN.test(String(token || ''))) return null;
  const customer = await C().findOneAndUpdate(resetWhere(token, store),
    { $set: { password_hash: passwordHash }, $unset: { reset_token: '', reset_token_at: '' } }, { returnDocument: 'after', projection: { _id: 0 } });
  if (!customer) return null;
  if (customer.email_confirmed_at) return customer;
  await C().updateOne({ id: customer.id, email_confirmed_at: null }, { $set: { email_confirmed_at: now() }, $unset: { email_token: '', email_token_at: '' } });
  return findById(customer.id);
}

// ---- Their cart and wishlist, kept with the account ----
// So they come back when the customer signs in again, on this device or another (the browser
// empties them when they sign out). `cart`: { "<product id>" or "<id>:<size id>": quantity };
// `wishlist`: product ids, newest first. Each is null until it is first kept. When each last
// changed is kept too (`cart_saved_at`, `wishlist_saved_at`), for the reminders (reminderService).
async function saved(id) {
  const customer = await C().findOne({ id }, { projection: { _id: 0, saved_cart: 1, saved_wishlist: 1 } });
  return { cart: (customer && customer.saved_cart) ?? null, wishlist: (customer && customer.saved_wishlist) ?? null };
}

// Keeps the cart, the wishlist or both (whichever is given)
async function keepSaved(id, { cart, wishlist }) {
  const values = {
    ...(cart !== undefined ? { saved_cart: cart } : {}),
    ...(wishlist !== undefined ? { saved_wishlist: wishlist } : {}),
  };
  if (Object.keys(values).length) {
    const at = now();
    await C().updateOne({ id }, { $set: { ...values, saved_at: at, ...(cart !== undefined ? { cart_saved_at: at } : {}), ...(wishlist !== undefined ? { wishlist_saved_at: at } : {}) } });
  }
  return saved(id);
}

// Carts and wishlists kept before each had its own time of change take the time either last
// changed (saved_at). Runs at every start; finds nothing once all have theirs.
async function dateSavedParts() {
  let dated = 0;
  for (const [part, field] of [['saved_cart', 'cart_saved_at'], ['saved_wishlist', 'wishlist_saved_at']]) {
    const result = await C().updateMany({ [part]: { $exists: true }, [field]: { $exists: false }, saved_at: { $exists: true } }, [{ $set: { [field]: '$saved_at' } }]);
    dated += result.modifiedCount;
  }
  return dated;
}

// ---- Admin ----

// Each customer with `city` (of their default delivery address), how many orders they placed
// (in their shop) and what they have spent on paid orders that were not cancelled
async function withFigures(customers) {
  if (!customers.length) return [];
  const ids = customers.map((c) => c.id);
  const addresses = await col('addresses').find({ customer_id: { $in: ids }, removed_at: null }, { projection: { _id: 0, customer_id: 1, city: 1, is_default_delivery: 1, id: 1 } })
    .sort({ is_default_delivery: -1, id: -1 }).toArray();
  const city = new Map();
  for (const a of addresses) if (!city.has(a.customer_id)) city.set(a.customer_id, a.city);
  const figures = await col('orders').aggregate([
    { $match: { customer_id: { $in: ids } } },
    { $group: {
      _id: '$customer_id',
      order_count: { $sum: 1 },
      total_spent: { $sum: { $cond: [{ $and: [{ $eq: ['$payment_status', 'paid'] }, { $ne: ['$status', 'cancelled'] }] }, '$total', 0] } },
    } },
  ]).toArray();
  const byCustomer = new Map(figures.map((f) => [f._id, f]));
  return customers.map(({ id, store, name, email, phone, created_at: createdAt, marketing_opt_in: offers, email_confirmed_at: confirmedAt, google_sub: google, free_delivery: freeDelivery }) => ({
    id, store, name, email, phone, created_at: createdAt, offers: !!offers, email_confirmed: !!confirmedAt, google: !!google, free_delivery: !!freeDelivery, city: city.get(id) ?? null,
    order_count: byCustomer.get(id)?.order_count || 0, total_spent: byCustomer.get(id)?.total_spent || 0,
  }));
}

// One shop's customers
const count = (store) => C().countDocuments({ store });
// One shop's customers who registered in the last `days` days
// Customers who joined in the last `days` days, or on days of one's own ({ from, to }, India time)
const countNew = (days, store) => C().countDocuments({ store, ...(days && typeof days === 'object' ? inPeriod(days, 'created_at', true) : { created_at: { $gt: `${dayBefore(days)} 23:59:59` } }) });

const listForAdmin = async (store) => withFigures(await C().find({ store }, PUBLIC).sort({ id: -1 }).limit(1000).toArray());

// One shop's customer list for the admin, found by name, email, phone or the town of one of their
// addresses (`list`: see utils/listQuery.js), newest first, with their figures
async function search(list, store) {
  const where = await matchWords(list.q, ['name', 'email', 'phone'], async (word) => {
    const living = await col('addresses').distinct('customer_id', { $or: [{ city: containing(word) }, { state: containing(word) }, { pincode: containing(word) }] });
    return [...(living.length ? [{ id: { $in: living } }] : []), ...(numberOf(word) !== null ? [{ id: numberOf(word) }] : [])];
  });
  return pageOf(C(), { where: allOf({ store }, where), project: { password_hash: 0, email_token: 0, reset_token: 0, saved_cart: 0, saved_wishlist: 0 }, list, shape: withFigures });
}
// One customer for the admin, with their figures and whether they have a password (the shop can set
// one for them: admin › Customers › the customer)
async function findForAdmin(id) {
  const customer = await findById(id);
  return customer ? { ...(await withFigures([customer]))[0], has_password: !!customer.password_hash } : null;
}

// The fields that are safe to send to the browser. `google`: signs in with Google; `has_password`:
// can also sign in with a password (one made with Google has none until they set one); `reminders`:
// gets reminders of what they left in their cart or wishlist.
// `free_delivery`: the shop delivers their orders free (setFreeDelivery). `offers_stopped`: they
// said no to offers, so not even an offer to all customers reaches them.
const toPublic = ({ id, store, name, email, phone, marketing_opt_in: offers, marketing_opt_in_at: offersSaid, email_confirmed_at: confirmedAt, google_sub: google, password_hash: passwordHash, reminders_off: remindersOff, free_delivery: freeDelivery }) => ({
  id, store, name, email, phone, offers: !!offers, offers_stopped: !offers && !!offersSaid, email_confirmed: !!confirmedAt, google: !!google, has_password: !!passwordHash, reminders: !remindersOff, free_delivery: !!freeDelivery,
});

// Free delivery given to one customer by the shop (admin › Customers › the customer; asked for on
// 26 Dec 2026: "For free delivery i can set for all customers and particular customers also"):
// their orders in their shop are delivered free, but for products always charged
// (shippingService.freeFor). The whole shop can have it too (Settings › Shipping).
const setFreeDelivery = (id, on) => C().updateOne({ id }, { $set: { free_delivery: !!on } });
// The customers of a shop given free delivery: [{ id, name, email }]
const withFreeDelivery = (store) => C().find({ store, free_delivery: true }, { projection: { _id: 0, id: 1, name: 1, email: 1 } }).sort({ name: 1 }).toArray();

// Accounts from before each shop had its own customers belong to the shop they ordered in last,
// else to Agro, the first shop. Runs at every start; finds nothing once all have a shop.
async function giveEachAShop() {
  const without = await C().find({ store: { $exists: false } }, { projection: { id: 1 } }).toArray();
  for (const { id } of without) {
    const [last] = await col('orders').find({ customer_id: id }, { projection: { store: 1 } }).sort({ id: -1 }).limit(1).toArray();
    await C().updateOne({ id }, { $set: { store: (last && last.store) || 'agro' } });
  }
  return without.length;
}

// A few customers by id, as the admin picks them (e.g. for a discount code): { id, store, name, email, phone, offers }
const briefs = async (ids) => (ids.length ? (await C().find({ id: { $in: ids } }, PUBLIC).sort({ name: 1 }).toArray()).map(toPublic) : []);

module.exports = { setFreeDelivery, withFreeDelivery, briefs, findById, findByEmail, findByGoogle, linkGoogle, create, updateProfile, setOffers, SAID_NO, offersTo, setReminders, dateSavedParts, setPassword, newEmailToken, confirmEmail, CONFIRM_MINUTES, RESET_MINUTES, newResetToken, findByResetToken, resetPassword, saved, keepSaved, count, countNew, listForAdmin, search, findForAdmin, toPublic, giveEachAShop };
