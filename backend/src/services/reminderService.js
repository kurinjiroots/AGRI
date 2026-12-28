// Reminders of what a signed-in customer left in their cart or wishlist. Both are kept with the
// account (customerModel.keepSaved), each with when it last changed. The admin turns each reminder
// on and sets when it goes (Settings › Notifications: "Cart reminder", hours after the cart last
// changed; "Wishlist reminder", days after the wishlist last changed). Each goes once, and again
// only after the cart or wishlist changes; never to a customer who stopped them (the link in each
// reminder, or their account), and only with what is still for sale. The admin also sees every
// cart and wishlist (admin › Carts & wishlists, and each customer's page) and can send one by hand.
// Also the request to rate what was bought, the days set after an order is delivered ("Review
// request"), so that reviews, and the stars Google shows by the shop's products, keep coming.
const { col, now } = require('../config/db');
const Product = require('../models/productModel');
const notify = require('./notifyService');
const mail = require('./mailService');
const { SHOPS } = require('../config/sites');

// A cart that changed longer ago than this is not reminded of by itself (so turning reminders on
// does not write to everyone who ever left a cart), nor a wishlist this long after its reminder was due
const CART_DAYS = 7;
const WISHLIST_EXTRA_DAYS = 30;
// No wishlist reminder within a day of another reminder to the same customer
const QUIET_HOURS = 24;

// A time `hours` ago, as times are kept ("2026-12-31 23:59:59", UTC)
const hoursAgo = (hours) => new Date(Date.now() - hours * 3600000).toISOString().slice(0, 19).replace('T', ' ');

const FIELDS = { _id: 0, id: 1, store: 1, name: 1, email: 1, phone: 1, reminders_off: 1, saved_cart: 1, saved_wishlist: 1, cart_saved_at: 1, wishlist_saved_at: 1, cart_reminded_at: 1, wishlist_reminded_at: 1 };
const hasCart = (customer) => !!customer.saved_cart && Object.keys(customer.saved_cart).length > 0;
const hasWishlist = (customer) => Array.isArray(customer.saved_wishlist) && customer.saved_wishlist.length > 0;
// A cart line's key: "<product id>" or "<product id>:<size id>"
const lineOf = (key) => { const [id, size] = String(key).split(':').map(Number); return { id, size: Number.isInteger(size) ? size : null }; };
const productIds = (customers) => customers.flatMap((c) => [...Object.keys(c.saved_cart || {}).map((key) => lineOf(key).id), ...(c.saved_wishlist || [])]);

// The products of these ids in the shop: those on sale (`sold`), and every one it has (`known`),
// to name the ones that no longer are
async function productsOf(ids, store) {
  const unique = [...new Set(ids.filter(Number.isInteger))];
  if (!unique.length) return { sold: new Map(), known: new Map() };
  const [sold, known] = await Promise.all([
    col('products').find({ $and: [{ id: { $in: unique }, store }, await Product.onSale()] }, { projection: { _id: 0 } }).toArray(),
    col('products').find({ id: { $in: unique }, store }, { projection: { _id: 0, id: 1, name: 1, unit: 1, image: 1, slug: 1, price: 1 } }).toArray(),
  ]);
  return { sold: new Map(sold.map((p) => [p.id, p])), known: new Map(known.map((p) => [p.id, p])) };
}

// A customer's cart, line by line: { key, product_id, variant_id, name, unit, image, slug, price,
// quantity (what can be bought: no more than the stock), wanted, available, why (not_sold or
// out_of_stock, when it is not available) }
function cartOf(cart, products) {
  return Object.entries(cart || {}).map(([key, wanted]) => {
    const { id, size } = lineOf(key);
    const found = products.sold.get(id);
    // A product with sizes is bought in one of them (a size no longer sold is not for sale)
    const product = found && Product.inSize(found, size);
    if (!product) {
      const known = products.known.get(id) || { name: 'A product no longer in the shop' };
      return { key, product_id: id, variant_id: size, name: known.name, unit: '', image: known.image || null, slug: known.slug || '', price: 0, quantity: 0, wanted, available: false, why: 'not_sold' };
    }
    const quantity = Math.max(0, Math.min(wanted, product.stock || 0));
    return {
      key, product_id: id, variant_id: product.variant_id ?? null, name: product.name, unit: product.unit || '', image: product.image || null, slug: product.slug || '',
      price: product.price, quantity, wanted, available: quantity > 0, why: quantity > 0 ? null : 'out_of_stock',
    };
  });
}

// A customer's wishlist, newest first: { product_id, name, unit, image, slug, price (its lowest, for
// one with sizes), available, why }
function wishlistOf(ids, products) {
  return (ids || []).map((id) => {
    const product = products.sold.get(id);
    if (!product) {
      const known = products.known.get(id) || { name: 'A product no longer in the shop' };
      return { product_id: id, name: known.name, unit: '', image: known.image || null, slug: known.slug || '', price: 0, available: false, why: 'not_sold' };
    }
    const sized = (product.variants || []).length > 0;
    return {
      product_id: id, name: product.name, unit: sized ? '' : product.unit || '', image: product.image || null, slug: product.slug || '', price: product.price,
      from: sized, available: (product.stock || 0) > 0, why: (product.stock || 0) > 0 ? null : 'out_of_stock',
    };
  });
}

const cartValue = (lines) => lines.reduce((sum, line) => sum + (line.available ? line.price * line.quantity : 0), 0);

// ---- For the admin ----

// One customer's cart and wishlist, as their page in the admin shows them
async function savedOf(customer) {
  const full = await col('customers').findOne({ id: customer.id }, { projection: FIELDS });
  if (!full) return null;
  const products = await productsOf(productIds([full]), full.store);
  const lines = cartOf(full.saved_cart, products);
  return {
    reminders: !full.reminders_off,
    cart: { lines, value: cartValue(lines), saved_at: hasCart(full) ? full.cart_saved_at || null : null, reminded_at: full.cart_reminded_at || null },
    wishlist: { items: wishlistOf(full.saved_wishlist, products), saved_at: hasWishlist(full) ? full.wishlist_saved_at || null : null, reminded_at: full.wishlist_reminded_at || null },
  };
}

// The shop's customers with something in their cart or wishlist, the latest changed first (up to
// `limit`): { id, name, email, phone, reminders, cart: { lines, items, available, value, saved_at,
// reminded_at }, wishlist: { count, available, saved_at, reminded_at }, changed_at }
async function listSaved(store, limit = 500) {
  const people = await col('customers').find({ store, $or: [{ saved_cart: { $exists: true, $nin: [null, {}] } }, { 'saved_wishlist.0': { $exists: true } }] }, { projection: FIELDS }).toArray();
  const products = await productsOf(productIds(people), store);
  return people.map((c) => {
    const lines = hasCart(c) ? cartOf(c.saved_cart, products) : [];
    const wished = hasWishlist(c) ? wishlistOf(c.saved_wishlist, products) : [];
    const cartAt = lines.length ? c.cart_saved_at || null : null;
    const wishedAt = wished.length ? c.wishlist_saved_at || null : null;
    return {
      id: c.id, name: c.name, email: c.email, phone: c.phone || '', reminders: !c.reminders_off,
      cart: { lines: lines.length, items: lines.reduce((sum, line) => sum + line.wanted, 0), available: lines.filter((line) => line.available).length, value: cartValue(lines), saved_at: cartAt, reminded_at: c.cart_reminded_at || null },
      wishlist: { count: wished.length, available: wished.filter((item) => item.available).length, saved_at: wishedAt, reminded_at: c.wishlist_reminded_at || null },
      changed_at: [cartAt, wishedAt].filter(Boolean).sort().pop() || null,
    };
  }).sort((a, b) => String(b.changed_at || '').localeCompare(String(a.changed_at || ''))).slice(0, limit);
}

// ---- Sending ----

const REMINDED = { cart: 'cart_reminded_at', wishlist: 'wishlist_reminded_at' };
const CHANGED = { cart: 'cart_saved_at', wishlist: 'wishlist_saved_at' };
// What a reminder lists: only what is still for sale (the cart at what can be bought)
const shownOf = (what, customer, products) => (what === 'cart' ? cartOf(customer.saved_cart, products) : wishlistOf(customer.saved_wishlist, products)).filter((item) => item.available);

// Sends a reminder now, from the admin (each customer's page, and Carts & wishlists), whatever the
// switches and timing say: { ok, logged, message } or { ok: false, status, error }. It counts as the
// reminder of the cart or wishlist as it is, so the automatic one does not follow it.
async function sendNow(customerId, what, store) {
  const customer = await col('customers').findOne({ id: customerId, store }, { projection: FIELDS });
  if (!customer) return { ok: false, status: 404, error: 'Customer not found' };
  if (customer.reminders_off) return { ok: false, status: 409, error: `${customer.name} asked not to get these reminders.` };
  if (!mail.EMAIL.test(customer.email || '')) return { ok: false, status: 409, error: `${customer.name} has no email address to send it to.` };
  const items = shownOf(what, customer, await productsOf(productIds([customer]), store));
  if (!items.length) return { ok: false, status: 409, error: what === 'cart' ? 'Nothing in their cart is for sale now.' : 'Nothing in their wishlist is for sale now.' };
  const result = await notify.sendReminder(what, customer, items);
  if (!result.ok) return { ok: false, status: 502, error: result.error || 'The email could not be sent' };
  await col('customers').updateOne({ id: customer.id }, { $set: { [REMINDED[what]]: now() } });
  return { ok: true, logged: !!result.logged, message: result.logged ? `Logged only: the server is in log mode, so nothing was sent to ${customer.email}.` : `Reminder sent to ${customer.email}.` };
}

// The customers of a shop due a reminder (`what`): something in it, changed between `from` and
// `until`, not reminded since, and reminders not stopped
async function dueFor(what, store, { from, until }) {
  const listed = what === 'cart' ? { saved_cart: { $exists: true, $nin: [null, {}] } } : { 'saved_wishlist.0': { $exists: true } };
  const found = await col('customers').find({ store, reminders_off: { $ne: true }, ...listed, [CHANGED[what]]: { $gte: from, $lte: until } }, { projection: FIELDS }).toArray();
  return found.filter((c) => !c[REMINDED[what]] || c[REMINDED[what]] < c[CHANGED[what]]);
}

// Sends the reminders now due in one shop (each one turned on there): { cart, wishlist } sent
async function remindDue(store) {
  const prefs = await notify.preferences(store);
  const sent = { cart: 0, wishlist: 0 };
  const gap = mail.status(store).mode === 'log' ? 0 : 400;
  for (const what of ['cart', 'wishlist']) {
    if (!notify.isOn(prefs, `${what}_reminder`, 'email')) continue;
    const window = what === 'cart'
      ? { from: hoursAgo(CART_DAYS * 24), until: hoursAgo(prefs.timing.cart_hours) }
      : { from: hoursAgo((prefs.timing.wishlist_days + WISHLIST_EXTRA_DAYS) * 24), until: hoursAgo(prefs.timing.wishlist_days * 24) };
    const due = await dueFor(what, store, window);
    if (!due.length) continue;
    const products = await productsOf(productIds(due), store);
    const quiet = hoursAgo(QUIET_HOURS);
    for (const customer of due) {
      if (!mail.EMAIL.test(customer.email || '')) continue;
      if (what === 'wishlist' && [customer.cart_reminded_at, customer.wishlist_reminded_at].some((at) => at && at > quiet)) continue;
      // Ordered since the cart last changed (paid): not reminded of it
      if (what === 'cart' && await col('orders').findOne({ customer_id: customer.id, payment_status: 'paid', created_at: { $gte: customer.cart_saved_at } }, { projection: { _id: 1 } })) continue;
      const items = shownOf(what, customer, products);
      if (!items.length) continue;
      // Claimed first, so it goes once even if two rounds overlap
      const before = customer[REMINDED[what]] ?? null;
      const claimed = await col('customers').updateOne({ id: customer.id, [CHANGED[what]]: customer[CHANGED[what]], [REMINDED[what]]: before === null ? { $in: [null] } : before }, { $set: { [REMINDED[what]]: now() } });
      if (!claimed.modifiedCount) continue;
      const result = await notify.sendReminder(what, customer, items);
      // The mailbox is not set up: tried again in a later round
      if (result.skipped) {
        await col('customers').updateOne({ id: customer.id }, before === null ? { $unset: { [REMINDED[what]]: '' } } : { $set: { [REMINDED[what]]: before } });
        continue;
      }
      if (result.ok) sent[what] += 1;
      if (gap) await new Promise((resolve) => { setTimeout(resolve, gap); });
    }
  }
  return sent;
}

// ---- Review requests ----

// An order delivered longer ago than this before its request was due is not asked about (so turning
// review requests on does not write to everyone who ever ordered)
const REVIEW_EXTRA_DAYS = 14;

// What in a delivered order its customer can rate: each product in it (not cancelled) still on sale
// that they have not reviewed yet, in the order's own order: [{ id, name, slug, image }]
async function toReview(order) {
  const ids = [...new Set((order.items || []).filter((line) => line.status !== 'cancelled').map((line) => line.product_id).filter(Number.isInteger))];
  if (!ids.length || !order.customer_id) return [];
  const [products, reviewed] = await Promise.all([
    col('products').find({ $and: [{ id: { $in: ids }, store: order.store }, await Product.onSale()] }, { projection: { _id: 0, id: 1, name: 1, slug: 1, image: 1 } }).toArray(),
    col('reviews').find({ customer_id: order.customer_id, product_id: { $in: ids } }, { projection: { _id: 0, product_id: 1 } }).toArray(),
  ]);
  const done = new Set(reviewed.map((review) => review.product_id));
  const byId = new Map(products.map((product) => [product.id, product]));
  return ids.filter((id) => byId.has(id) && !done.has(id)).map((id) => byId.get(id));
}

// Asks the customers of one shop's orders delivered the days set ago (`notified.order_delivered`:
// when the order was told delivered) to rate what they bought, once per order, while the request
// is turned on there; never a customer who stopped reminders. Answers how many were asked.
async function askForReviews(store) {
  const prefs = await notify.preferences(store);
  if (!['email', 'whatsapp'].some((channel) => notify.isOn(prefs, 'review_request', channel))) return 0;
  const days = prefs.timing.review_days;
  const due = await col('orders').find({
    store, status: 'delivered', payment_status: 'paid', 'notified.review_request': { $exists: false },
    'notified.order_delivered': { $gte: hoursAgo((days + REVIEW_EXTRA_DAYS) * 24), $lte: hoursAgo(days * 24) },
  }, { projection: { _id: 0 } }).toArray();
  const gap = mail.status(store).mode === 'log' ? 0 : 400;
  let asked = 0;
  for (const order of due) {
    const customer = order.customer_id ? await col('customers').findOne({ id: order.customer_id }, { projection: FIELDS }) : null;
    if (!customer || customer.reminders_off) continue;
    const products = await toReview(order);
    if (!products.length) continue;
    // Claimed first, so it goes once even if two rounds overlap
    const claimed = await col('orders').updateOne({ id: order.id, 'notified.review_request': { $exists: false } }, { $set: { 'notified.review_request': now() } });
    if (!claimed.modifiedCount) continue;
    const result = await notify.sendReviewRequest(order, customer, products, prefs);
    // Nothing set up to send it with (no mailbox, no WhatsApp): tried again in a later round
    if (result.skipped) {
      await col('orders').updateOne({ id: order.id }, { $unset: { 'notified.review_request': '' } });
      continue;
    }
    if (result.ok) asked += 1;
    if (gap) await new Promise((resolve) => { setTimeout(resolve, gap); });
  }
  return asked;
}

// Every shop this server runs, every `seconds` while it runs (one round at a time)
function watch(seconds = 600) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    for (const store of SHOPS) {
      try {
        const sent = await remindDue(store);
        if (sent.cart || sent.wishlist) console.log(`Reminders (${store}): ${sent.cart} cart, ${sent.wishlist} wishlist`);
        const asked = await askForReviews(store);
        if (asked) console.log(`Review requests (${store}): ${asked}`);
      } catch (err) {
        console.error(`Could not send the ${store} shop's reminders:`, err.message);
      }
    }
    running = false;
  }, seconds * 1000);
  timer.unref();
}

module.exports = { savedOf, listSaved, sendNow, remindDue, askForReviews, toReview, watch, cartOf, wishlistOf, CART_DAYS, REVIEW_EXTRA_DAYS };
