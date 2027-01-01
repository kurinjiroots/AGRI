// Messages to customers, the store and sellers, by email and WhatsApp, when something happens: a
// customer registers (the store hears of it too); an order is paid, shipped, delivered or cancelled; a shopper sends a bulk
// enquiry; the admin adds a seller; and the offers the admin sends (admin › Offers). Each message goes out in the background, so the
// request that caused it never waits for it or fails because of it. Every attempt is logged
// (notificationModel); the admin turns each message on or off in Settings › Notifications.
// Emails come from two mailboxes (mailService.js): `mailbox` in EVENTS says which. Order emails
// come from the orders one; registration welcomes and offers from the offers one.
//
// A channel that is not set up (no mailbox, no WhatsApp number in backend/.env) is simply skipped.
// WhatsApp only delivers messages a business starts from templates Meta has approved: TEMPLATES
// below are the ones to create in WhatsApp Manager, worded exactly so (see DEPLOY.md).
const crypto = require('crypto');
const { col, now } = require('../config/db');
const { URLS, STORES } = require('../config/sites');
const Setting = require('../models/settingModel');
const Order = require('../models/orderModel');
const Seller = require('../models/sellerModel');
const Customer = require('../models/customerModel');
const Log = require('../models/notificationModel');
const Campaign = require('../models/campaignModel');
const mail = require('./mailService');
const whatsapp = require('./whatsappService');
const L = require('./emailLayout');
const coupons = require('./couponService');
const partners = require('./partnerService');

// ---- What is sent, and when ----

const EVENTS = [
  { key: 'customer_welcome', label: 'Welcome', when: 'A customer creates an account (WhatsApp only to those who agreed to messages)', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'offers' },
  { key: 'email_confirm', label: 'Confirm email address', when: 'A customer creates an account, or asks for a new link from their account: a link to confirm their email (ordering never waits for it)', to: 'Customer', channels: ['email'], mailbox: 'orders' },
  { key: 'order_confirmed', label: 'Order confirmed', when: 'An order is paid', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'orders' },
  { key: 'order_shipped', label: 'Order shipped', when: 'The order is on its way, with its tracking numbers', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'orders' },
  { key: 'order_delivered', label: 'Order delivered', when: 'The order is marked delivered', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'orders' },
  { key: 'order_cancelled', label: 'Order cancelled', when: 'A paid order is cancelled', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'orders' },
  // Reminders of a cart or wishlist left behind (reminderService), to customers who did not stop them.
  // `startsOff`: off in each shop until the admin turns it on.
  { key: 'cart_reminder', label: 'Cart reminder', when: 'A signed-in customer left items in their cart without ordering: sent once, the hours set below after the cart last changed, and again only after it changes', to: 'Customer', channels: ['email'], mailbox: 'offers', startsOff: true },
  { key: 'wishlist_reminder', label: 'Wishlist reminder', when: 'A signed-in customer has items in their wishlist: sent once, the days set below after it last changed, and again only after it changes', to: 'Customer', channels: ['email'], mailbox: 'offers', startsOff: true },
  // A request to rate what was bought, the days set below after an order is delivered (reminderService.askForReviews)
  { key: 'review_request', label: 'Review request', when: 'The days set below after an order is delivered: asks the customer to rate what they bought and have not reviewed yet, once per order (not to customers who stopped reminders)', to: 'Customer', channels: ['email', 'whatsapp'], mailbox: 'orders', startsOff: true },
  { key: 'store_new_order', label: 'New order', when: 'An order is paid: sent to the alert address below', to: 'Store', channels: ['email'], mailbox: 'orders' },
  { key: 'store_new_customer', label: 'New customer', when: 'A customer creates an account, with their email or with Google: sent to the alert address below', to: 'Store', channels: ['email'], mailbox: 'orders' },
  { key: 'store_new_enquiry', label: 'New bulk enquiry', when: 'A shopper asks for a price on a larger quantity from a product’s page: sent to the alert address below', to: 'Store', channels: ['email'], mailbox: 'orders' },
  { key: 'enquiry_received', label: 'Bulk enquiry received', when: 'A shopper sends a bulk enquiry and gives their email: what they asked for, and that the shop will get back to them', to: 'Customer', channels: ['email'], mailbox: 'orders' },
  { key: 'seller_new_order', label: 'New order for a seller', when: 'An order with a seller’s products is paid', to: 'Seller', channels: ['email'], mailbox: 'orders' },
  { key: 'seller_welcome', label: 'Seller account', when: 'The admin adds a seller', to: 'Seller', channels: ['email'], mailbox: 'offers' },
];

// The WhatsApp templates, to be created in WhatsApp Manager › Message templates with these names,
// categories and bodies (language: English). A template may not start or end with a {{n}}.
const TEMPLATES = [
  { event: 'customer_welcome', name: 'welcome_customer', category: 'Utility', sample: ['Ravi', 'Kurinji Roots', 'https://kurinjiroots.com'],
    body: 'Hi {{1}}, welcome to {{2}}! Your account is ready. You can shop, track your orders and keep your addresses here: {{3}} We are glad to have you with us.' },
  { event: 'order_confirmed', name: 'order_confirmed', category: 'Utility', sample: ['Ravi', 'AR12345PM001', 'Kurinji Roots', '₹1,250.00', 'https://kurinjiroots.com/order/abc'],
    body: 'Hi {{1}}, thank you for your order {{2}} at {{3}}. Amount paid: {{4}}. We will message you again when it is on its way. See your order here: {{5}} Thank you for shopping with us.' },
  { event: 'order_shipped', name: 'order_shipped', category: 'Utility', sample: ['Ravi', 'AR12345PM001', 'Kurinji Roots', 'Delhivery', '1234567890', 'https://kurinjiroots.com/order/abc'],
    body: 'Hi {{1}}, good news! Your order {{2}} from {{3}} is on its way with {{4}}. Tracking number: {{5}}. Follow it here: {{6}} Thank you for shopping with us.' },
  { event: 'order_delivered', name: 'order_delivered', category: 'Utility', sample: ['Ravi', 'AR12345PM001', 'Kurinji Roots', 'https://kurinjiroots.com/order/abc'],
    body: 'Hi {{1}}, your order {{2}} from {{3}} has been delivered. We hope you enjoy it. Tell us what you think here: {{4}} Thank you for shopping with us.' },
  { event: 'review_request', name: 'review_request', category: 'Utility', sample: ['Ravi', 'AR12345PM001', 'Kurinji Roots', 'https://kurinjiroots.com/account?tab=reviews'],
    body: 'Hi {{1}}, how did you like your order {{2}} from {{3}}? Please take a minute to rate what you bought: {{4}} Your review helps other customers choose. Thank you!' },
  { event: 'order_cancelled', name: 'order_cancelled', category: 'Utility', sample: ['Ravi', 'AR12345PM001', 'Kurinji Roots', '8682995445'],
    body: 'Hi {{1}}, your order {{2}} from {{3}} has been cancelled. If you have any questions, call or WhatsApp us on {{4}}. We hope to see you again soon.' },
  { event: 'offer', name: 'offer_message', category: 'Marketing', sample: ['Ravi', 'Our Diwali sale is on', 'Kurinji Roots', 'Get 20% off all spices this week. Use code DIWALI20 at checkout.', 'https://kurinjiroots.com'],
    body: 'Hi {{1}}! {{2}} at {{3}}. {{4}} Shop now: {{5}} Happy shopping!' },
];
const templateFor = (event) => TEMPLATES.find((t) => t.event === event).name;

// ---- The admin's choices (kept outside the shop settings, which shoppers can read) ----

// Each shop turns its own messages on and off. Agro's are kept under the name both shops shared
// before; a shop that has not chosen yet starts from that list.
const OFF_KEY = 'notify_off';
const offKey = (store) => (store === 'agro' ? OFF_KEY : `${OFF_KEY}:${store}`);
const alertKey = (store) => `notify_alert_email:${store}`;
// The messages that start off (`startsOff`) and that the admin turned on, kept the same way
const ON_KEY = 'notify_on';
const onKey = (store) => (store === 'agro' ? ON_KEY : `${ON_KEY}:${store}`);
// When reminders go: hours after a cart last changed, days after a wishlist last changed, days
// after an order is delivered (its review request)
const timingKey = (store) => `reminder_timing:${store}`;
const TIMING = { cart_hours: 24, wishlist_days: 7, review_days: 1 };
const TIMING_LIMITS = { cart_hours: [1, 168], wishlist_days: [1, 60], review_days: [1, 30] };
// The timing as kept (JSON), each value within its limits, else its default
function timingOf(saved) {
  let value = {};
  try {
    value = JSON.parse(saved || '{}') || {};
  } catch {
    value = {};
  }
  return Object.fromEntries(Object.entries(TIMING).map(([key, fallback]) => {
    const n = Number(value[key]);
    const [low, high] = TIMING_LIMITS[key];
    return [key, Number.isInteger(n) && n >= low && n <= high ? n : fallback];
  }));
}
const shopKey = (store) => (STORES.includes(store) ? store : 'agro');

// A shop's choices: { store, off: ['order_delivered:whatsapp', …] (the messages turned off), on: the
// ones that start off and were turned on, alert (where its new order, new customer and bulk enquiry
// alerts go; empty: its sales email, else its contact email: alertTo), timing (of the reminders) }
async function preferences(store) {
  const shop = shopKey(store);
  let off = [];
  try {
    const saved = await Setting.get(offKey(shop));
    off = JSON.parse((saved ?? (await Setting.get(OFF_KEY))) || '[]');
  } catch {
    off = [];
  }
  let on = [];
  try {
    on = JSON.parse((await Setting.get(onKey(shop))) || '[]');
  } catch {
    on = [];
  }
  return {
    store: shop, off: Array.isArray(off) ? off.filter((entry) => typeof entry === 'string') : [], on: Array.isArray(on) ? on.filter((entry) => typeof entry === 'string') : [],
    alert: String((await Setting.get(alertKey(shop))) || ''), timing: timingOf(await Setting.get(timingKey(shop))),
  };
}

// `off`: the messages turned off; `on`: those that start off and are turned on; `timing`: of the
// reminders (those not given stay as they are). Each is left as it is unless given.
async function savePreferences(store, { off, on, alert, timing }) {
  const shop = shopKey(store);
  const names = new Set(EVENTS.flatMap((e) => e.channels.map((channel) => `${e.key}:${channel}`)));
  if (off) await Setting.set(offKey(shop), JSON.stringify([...new Set(off)].filter((entry) => names.has(entry))));
  if (on) await Setting.set(onKey(shop), JSON.stringify([...new Set(on)].filter((entry) => names.has(entry))));
  if (alert !== undefined) await Setting.set(alertKey(shop), String(alert).trim().toLowerCase());
  if (timing) await Setting.set(timingKey(shop), JSON.stringify(timingOf(JSON.stringify({ ...timingOf(await Setting.get(timingKey(shop))), ...timing }))));
}

const STARTS_OFF = new Set(EVENTS.filter((e) => e.startsOff).map((e) => e.key));
const isOn = (prefs, event, channel) => (STARTS_OFF.has(event) ? prefs.on.includes(`${event}:${channel}`) : !prefs.off.includes(`${event}:${channel}`));
// Where the shop's own alerts go: the address the admin chose, else its sales email, else its
// contact email
const alertTo = (prefs, shop) => prefs.alert || shop.settings.sales_email || shop.settings.contact_email;

// ---- Helpers ----

function money(minor, currency = 'INR') {
  const value = (Number(minor) || 0) / 100;
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency: currency || 'INR' }).format(value);
  } catch {
    return `${currency} ${value.toFixed(2)}`;
  }
}

const firstName = (name) => String(name || '').trim().split(/\s+/)[0] || 'there';
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
// A day ("2026-12-31") in words: "31 December 2026"
const dayWords = (day) => { const [y, m, d] = String(day).split('-').map(Number); return `${d} ${MONTHS[m - 1]} ${y}`; };
const pause = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// The shop a message is from: its name, address, colours and contact details
async function shopOf(store) {
  const known = STORES.includes(store) ? store : 'agro';
  const settings = await Setting.all(known);
  return {
    store: known, settings, name: settings.store_name, url: URLS[known], colours: L.COLOURS[known],
    contact: { email: settings.contact_email, phone: settings.contact_phone },
  };
}

// Runs `work` after the current request is answered; a failure is only logged on the console
function later(what, work) {
  setImmediate(() => {
    work().catch((err) => console.error(`Notification (${what}) failed:`, err.message));
  });
}

async function record(entry) {
  try {
    await Log.add(entry);
  } catch (err) {
    console.error('Could not log a notification:', err.message);
  }
}

// Sends one email and logs it, from the shop's (entry.store) mailbox `message.sender` names: "orders" (the default) for
// order emails, "offers" for registration welcomes and offers. Answers { ok, logged, error }; never
// throws. When that mailbox is not set up nothing is tried or logged.
async function email(entry, message) {
  // A customer the shop added without an email (an order taken by phone) is told on WhatsApp only
  if (!String(message.to || '').trim()) return { ok: false, error: 'no email address', skipped: true };
  const sender = message.sender === 'offers' ? 'offers' : 'orders';
  const { store } = entry;
  const problem = mail.configError(sender, store);
  if (problem) return { ok: false, error: problem, skipped: true };
  const base = { ...entry, channel: 'email', sender, from: mail.fromOf(sender, store), to: String(message.to || '').toLowerCase(), subject: message.subject };
  try {
    const result = await mail.send({ ...message, sender, store });
    await record({ ...base, status: result.logged ? 'logged' : 'sent', error: '' });
    return { ok: true, logged: !!result.logged };
  } catch (err) {
    await record({ ...base, status: 'failed', error: err.message });
    return { ok: false, error: err.message };
  }
}

// Sends one WhatsApp template message and logs it, as email() does
async function chat(entry, { to, template, params, lang }) {
  const { store } = entry;
  const problem = whatsapp.configError(store);
  if (problem) return { ok: false, error: problem, skipped: true };
  // `params`: what was filled into the template (names, order number, courier, tracking number)
  const base = { ...entry, channel: 'whatsapp', to: whatsapp.toNumber(to) || String(to || ''), template, params: (params || []).map(String) };
  try {
    const result = await whatsapp.sendTemplate({ to, template, params, lang, store });
    await record({ ...base, status: result.logged ? 'logged' : 'sent', error: '' });
    return { ok: true, logged: !!result.logged };
  } catch (err) {
    await record({ ...base, status: 'failed', error: err.message });
    return { ok: false, error: err.message };
  }
}

// What every email from a shop shares: who it is from and where replies go
const fromShop = (shop, replyTo) => ({ fromName: shop.name, replyTo: replyTo || shop.contact.email });

// Each event is told once per order, however often the status is set (claimed on the order)
async function claim(orderId, event) {
  const field = `notified.${event}`;
  const result = await col('orders').updateOne({ id: orderId, [field]: { $exists: false } }, { $set: { [field]: now() } });
  return result.modifiedCount === 1;
}

// ---- Orders ----

const orderUrl = (order, shop) => `${shop.url}/order/${order.token}`;
const placeLine = (order) => [order.city, order.state].filter(Boolean).join(', ') + (order.pincode ? ` ${order.pincode}` : '');
const addressLines = (order) => [order.customer_name, order.address, placeLine(order), order.phone ? `Phone ${order.phone}` : ''];
// The tracking numbers and couriers of an order's parcels. `direct`: the shop delivers some of it
// itself (no courier, no tracking number), with its `notes` for the customer; `links`: the
// tracking pages of couriers the shop booked itself, and Delhivery's [{ courier, url }].
function tracking(order) {
  const shipments = order.shipments || [];
  const own = shipments.filter((s) => s.method === 'direct');
  const couriers = [...new Set([...shipments.filter((s) => s.method !== 'direct').map((s) => s.courier), own.length ? '' : order.courier].filter(Boolean))];
  return {
    // `direct`: the shop delivers some of it itself; `sellerDirect`: a seller does, for their items
    awbs: Order.awbsOf(order), courier: couriers.join(', '), direct: own.some((s) => !s.seller_id), sellerDirect: own.some((s) => !!s.seller_id), notes: own.map((s) => s.note).filter(Boolean),
    links: shipments.filter((s) => (s.method === 'other' || partners.isPartner(s.method)) && s.tracking_url).map((s) => ({ courier: s.courier, url: s.tracking_url })),
    // Each tracking number with its courier (an order from before parcels were kept apart has one)
    labelled: shipments.some((s) => s.awb) ? shipments.filter((s) => s.awb).map((s) => ({ awb: s.awb, courier: s.courier || '' }))
      : order.awb ? [{ awb: order.awb, courier: order.courier || '' }] : [],
  };
}
// How the order travels, in words: "with Delhivery", "with our own delivery team", or both
function travelsWith({ courier, direct, sellerDirect }) {
  const byHand = [direct && 'our own delivery team', sellerDirect && 'the seller’s own delivery'].filter(Boolean).join(' and ');
  if (courier && byHand) return ` with ${courier}, and partly with ${byHand}`;
  if (byHand) return ` with ${byHand}`;
  return courier ? ` with ${courier}` : '';
}
const wantsWhatsApp = (order) => order.whatsapp_updates !== false && !!whatsapp.toNumber(order.phone);

// Each line with its product's main photo (`photo`), as a full address on the shop's site, or
// null when the product has none (or is gone)
async function withPhotos(lines, shop) {
  const ids = [...new Set(lines.map((line) => line.product_id).filter(Boolean))];
  const products = ids.length ? await col('products').find({ id: { $in: ids } }, { projection: { _id: 0, id: 1, image: 1 } }).toArray() : [];
  const images = new Map(products.filter((p) => p.image).map((p) => [p.id, p.image]));
  return lines.map((line) => ({ ...line, photo: images.has(line.product_id) ? `${shop.url}/uploads/${encodeURIComponent(images.get(line.product_id))}` : null }));
}

// The order's lines, each with its photo, and the totals, as rows
function orderRows(order, lines, { prices = true, title = 'Your order' } = {}) {
  const currency = order.currency || 'INR';
  const items = L.rows(lines.map((line) => ({
    image: line.photo ?? null,
    left: line.name,
    sub: [line.unit, `Qty ${line.quantity}`, line.status === 'cancelled' ? 'Cancelled' : ''].filter(Boolean).join(' · '),
    right: prices ? money(line.price * line.quantity, currency) : '',
  })), { title });
  if (!prices) return [items];
  const sums = L.rows([
    { left: 'Items', right: money(order.subtotal, currency) },
    ...(order.discount ? [{ left: `Discount${order.coupon_code ? ` (${order.coupon_code})` : ''}`, right: `− ${money(order.discount, currency)}` }] : []),
    { left: 'Delivery', right: order.shipping ? money(order.shipping, currency) : 'Free' },
    ...(order.tax && !order.tax_inclusive ? [{ left: order.tax_label || 'Tax', right: money(order.tax, currency) }] : []),
    { left: 'Total', right: money(order.total, currency), strong: true },
    ...(order.tax && order.tax_inclusive ? [{ left: `Includes ${order.tax_label || 'tax'}`, right: money(order.tax, currency) }] : []),
  ]);
  return [items, sums];
}

async function confirmToCustomer(order, lines, shop, prefs) {
  const entry = { store: shop.store, event: 'order_confirmed', order_id: order.id, customer_id: order.customer_id || null };
  const first = firstName(order.customer_name);
  if (isOn(prefs, 'order_confirmed', 'email')) {
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: `We have your order ${order.order_no}.`,
      parts: [
        L.heading(`Thank you, ${first}!`),
        L.para(`We have received your payment for order ${order.order_no} and are getting it ready. We will write again when it is on its way.`),
        L.button('View your order', orderUrl(order, shop), shop.colours.primary),
        ...orderRows(order, lines),
        L.block('Delivering to', addressLines(order)),
        L.small('Questions about your order? Just reply to this email.'),
      ],
    });
    await email(entry, { to: order.email, subject: `Your order ${order.order_no} is confirmed`, html, text, ...fromShop(shop) });
  }
  if (isOn(prefs, 'order_confirmed', 'whatsapp') && wantsWhatsApp(order)) {
    await chat(entry, { to: order.phone, template: templateFor('order_confirmed'), params: [first, order.order_no, shop.name, money(order.total, order.currency), orderUrl(order, shop)] });
  }
}

async function alertStore(order, lines, shop, prefs) {
  if (!isOn(prefs, 'store_new_order', 'email')) return;
  const to = alertTo(prefs, shop);
  if (!to) return;
  const sellers = lines.some((line) => line.seller_name);
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, preheader: `${order.customer_name} paid ${money(order.total, order.currency)}.`,
    parts: [
      L.heading(`New order ${order.order_no}`),
      L.para(`${order.customer_name} has paid ${money(order.total, order.currency)} for order ${order.order_no} in the ${shop.name} shop.${sellers ? ' Some items are sellers’ own: they have been told too.' : ''}`),
      L.button('Open it in the admin panel', `${URLS.admin}/orders/${order.id}?shop=${shop.store}`, shop.colours.primary),
      ...orderRows({ ...order }, lines.map((line) => ({ ...line, unit: [line.unit, line.seller_name ? `Seller: ${line.seller_name}` : ''].filter(Boolean).join(' · ') })), { title: 'Items' }),
      L.block('Customer', [order.customer_name, order.email, order.phone]),
      L.block('Deliver to', addressLines(order)),
      ...(order.notes ? [L.block('Their note', [order.notes])] : []),
    ],
  });
  await email({ store: shop.store, event: 'store_new_order', order_id: order.id }, {
    to, subject: `New order ${order.order_no}: ${money(order.total, order.currency)}`, html, text, fromName: shop.name, replyTo: order.email,
  });
}

async function alertSellers(order, lines, shop, prefs) {
  if (!isOn(prefs, 'seller_new_order', 'email')) return;
  const bySeller = new Map();
  for (const line of lines) {
    if (!line.seller_id) continue;
    if (!bySeller.has(line.seller_id)) bySeller.set(line.seller_id, []);
    bySeller.get(line.seller_id).push(line);
  }
  for (const [sellerId, own] of bySeller) {
    const seller = await Seller.findById(sellerId);
    if (!seller || !seller.email || seller.house) continue;
    const currency = order.currency || 'INR';
    const worth = own.reduce((sum, line) => sum + line.price * line.quantity, 0);
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: `Order ${order.order_no} has ${own.length} of your products.`,
      parts: [
        L.heading('You have a new order'),
        L.para(`Order ${order.order_no} in the ${shop.name} shop has ${own.length === 1 ? 'one of your products' : `${own.length} of your products`}, worth ${money(worth, currency)}. Please pack ${own.length === 1 ? 'it' : 'them'} and get ready to send.`),
        L.button('Open it in the seller panel', `${URLS.seller}/orders/${order.id}`, shop.colours.primary),
        L.rows(own.map((line) => ({ image: line.photo ?? null, left: line.name, sub: [line.unit, `Qty ${line.quantity}`].filter(Boolean).join(' · '), right: money(line.price * line.quantity, currency) })), { title: 'Your items' }),
        L.block('Send to', addressLines(order)),
      ],
    });
    await email({ store: shop.store, event: 'seller_new_order', order_id: order.id, seller_id: sellerId }, {
      to: seller.email, subject: `New order ${order.order_no} for ${seller.name}`, html, text, ...fromShop(shop),
    });
  }
}

// An order has just been paid: the customer, the store and its sellers are told
function orderPaid(orderId) {
  later('order paid', async () => {
    if (!(await claim(orderId, 'order_confirmed'))) return;
    const order = await Order.findById(orderId);
    if (!order) return;
    const [prefs, shop] = await Promise.all([preferences(order.store), shopOf(order.store)]);
    const lines = await withPhotos(await Order.items(orderId), shop);
    await confirmToCustomer(order, lines, shop, prefs);
    await alertStore(order, lines, shop, prefs);
    await alertSellers(order, lines, shop, prefs);
  });
}

const STATUS_EVENTS = { shipped: 'order_shipped', delivered: 'order_delivered', cancelled: 'order_cancelled' };

// `changed`: the order shipped already, and the tracking number of a parcel changed
// (trackingChanged): the shipped email says so, and no WhatsApp message goes
async function tellStatus(order, event, lines, shop, prefs, { changed = false } = {}) {
  const entry = { store: shop.store, event, order_id: order.id, customer_id: order.customer_id || null };
  const first = firstName(order.customer_name);
  const link = orderUrl(order, shop);
  const sent = tracking(order);
  const { awbs } = sent;
  // Some of it comes by hand, so without a tracking number
  const direct = sent.direct || sent.sellerDirect;
  const manyCouriers = new Set(sent.labelled.map((x) => x.courier)).size > 1;
  const phone = shop.settings.whatsapp || shop.contact.phone;
  const write = {
    order_shipped: () => ({
      subject: changed ? `New tracking number for your order ${order.order_no}` : `Your order ${order.order_no} is on its way`,
      preheader: awbs.length ? `Tracking number ${awbs.join(', ')}` : direct ? 'We are bringing it to you ourselves.' : 'It has left us.',
      parts: [
        L.heading(changed ? 'Your tracking number has changed' : 'Your order is on its way'),
        changed ? L.para(`Hi ${first}, order ${order.order_no} has a new tracking number${travelsWith(sent)}. Please use the one below: the earlier one no longer works.`) : L.para(`Good news, ${first}: order ${order.order_no} has left us${travelsWith(sent)}.${awbs.length > 1 ? ' It travels in several parcels, each with its own tracking number.' : ''}`),
        ...sent.labelled.map((x) => L.box(manyCouriers && x.courier ? `Tracking number · ${x.courier}` : 'Tracking number', x.awb, shop.colours)),
        ...(sent.notes.length ? [L.block('From our delivery team', sent.notes)] : []),
        ...sent.links.map((x) => L.button(`Track with ${x.courier}`, x.url, shop.colours.primary)),
        L.button(sent.links.length ? 'View your order' : 'Track your order', link, shop.colours.primary),
        ...orderRows(order, lines.filter((line) => line.status !== 'cancelled'), { prices: false, title: 'In this order' }),
        L.block('Delivering to', addressLines(order)),
      ],
    }),
    order_delivered: () => ({
      subject: `Your order ${order.order_no} has been delivered`,
      preheader: 'We hope you enjoy it.',
      parts: [
        L.heading('Your order has been delivered'),
        L.para(`Hi ${first}, order ${order.order_no} has been delivered. We hope you enjoy it!`),
        L.para('We would love to hear what you think: you can review what you bought from your order page.'),
        L.button('View your order', link, shop.colours.primary),
        ...orderRows(order, lines.filter((line) => line.status !== 'cancelled'), { prices: false, title: 'In this order' }),
        L.small('Something not right? Just reply to this email and we will help.'),
      ],
    }),
    order_cancelled: () => ({
      subject: `Your order ${order.order_no} has been cancelled`,
      preheader: 'Your order has been cancelled.',
      parts: [
        L.heading('Your order has been cancelled'),
        L.para(`Hi ${first}, order ${order.order_no} (${money(order.total, order.currency)}) has been cancelled.`),
        L.para(`If you have any questions about it, or about your refund, reply to this email or call us${phone ? ` on ${phone}` : ''}.`),
        L.button('View your order', link, shop.colours.primary),
        // The whole order is cancelled: its lines are not each marked so
        ...orderRows(order, lines.map((line) => ({ ...line, status: '' })), { prices: false, title: 'The order' }),
      ],
    }),
  }[event]();
  if (isOn(prefs, event, 'email')) {
    const { html, text } = L.render({ store: shop.store, shop: shop.name, contact: shop.contact, preheader: write.preheader, parts: write.parts });
    await email(entry, { to: order.email, subject: write.subject, html, text, ...fromShop(shop) });
  }
  if (!changed && isOn(prefs, event, 'whatsapp') && wantsWhatsApp(order)) {
    const params = {
      order_shipped: [first, order.order_no, shop.name, travelsWith(sent).replace(/^ with /, '') || 'our courier', awbs.join(', ') || (direct ? 'none needed, we bring it to you' : 'on your order page'), link],
      order_delivered: [first, order.order_no, shop.name, link],
      order_cancelled: [first, order.order_no, shop.name, phone || shop.contact.email],
    }[event];
    await chat(entry, { to: order.phone, template: templateFor(event), params });
  }
}

// An order's status has changed: the customer hears when a paid order is shipped, delivered or
// cancelled (once each)
function orderStatus(orderId, status) {
  const event = STATUS_EVENTS[status];
  if (!event) return;
  later(`order ${status}`, async () => {
    const order = await Order.findById(orderId);
    if (!order || order.payment_status !== 'paid' || order.status !== status) return;
    if (!(await claim(orderId, event))) return;
    const [items, prefs, shop] = await Promise.all([Order.items(orderId), preferences(order.store), shopOf(order.store)]);
    await tellStatus(order, event, await withPhotos(items, shop), shop, prefs);
  });
}

// The tracking number of a parcel of an order already told it shipped changed (booked again in the
// courier's own panel: shipmentService.changeTracking): the customer is emailed the new one, as the
// "Order shipped" email goes (Settings › Notifications)
function trackingChanged(orderId) {
  later('tracking changed', async () => {
    const order = await Order.findById(orderId);
    if (!order || order.payment_status !== 'paid' || order.status !== 'shipped') return;
    const [items, prefs, shop] = await Promise.all([Order.items(orderId), preferences(order.store), shopOf(order.store)]);
    await tellStatus(order, 'order_shipped', await withPhotos(items, shop), shop, prefs, { changed: true });
  });
}

// ---- Bulk enquiries ----

// A shopper asked for a price on a larger quantity (models/enquiryModel.js): the shop hears who and
// what, at its alert address (as for new orders), and the shopper, when they gave an email, that
// the shop has it
function bulkEnquiry(enquiry) {
  later('bulk enquiry', async () => {
    const [prefs, shop] = await Promise.all([preferences(enquiry.store), shopOf(enquiry.store)]);
    const entry = { store: shop.store, customer_id: enquiry.customer_id || null };
    const product = `${enquiry.product_name}${enquiry.size ? ` (${enquiry.size})` : ''}`;
    const productUrl = `${shop.url}/product/${enquiry.product_slug}`;
    const to = alertTo(prefs, shop);
    if (isOn(prefs, 'store_new_enquiry', 'email') && to) {
      const { html, text } = L.render({
        store: shop.store, shop: shop.name, preheader: `${enquiry.name} asks for ${enquiry.quantity} of ${product}.`,
        parts: [
          L.heading(`Bulk enquiry #${enquiry.id}`),
          L.para(`${enquiry.name}${enquiry.business ? ` (${enquiry.business})` : ''} asks for a price on ${enquiry.quantity} of ${product} in the ${shop.name} shop. Call or write back to them.`),
          L.button('Open it in the admin panel', `${URLS.admin}/enquiries?shop=${shop.store}`, shop.colours.primary),
          L.block('Product', [product, `Quantity: ${enquiry.quantity}`, enquiry.seller_name ? `Seller: ${enquiry.seller_name}` : '', productUrl]),
          L.block('From', [enquiry.name, enquiry.business, `Phone ${enquiry.phone}`, enquiry.email, enquiry.city]),
          ...(enquiry.message ? [L.block('Their message', [enquiry.message])] : []),
        ],
      });
      await email({ ...entry, event: 'store_new_enquiry' }, {
        to, subject: `Bulk enquiry: ${enquiry.quantity} of ${product}`, html, text, fromName: shop.name, replyTo: enquiry.email || shop.contact.email,
      });
    }
    if (isOn(prefs, 'enquiry_received', 'email') && enquiry.email) {
      const { html, text } = L.render({
        store: shop.store, shop: shop.name, contact: shop.contact, preheader: `We have your enquiry for ${enquiry.quantity} of ${product}.`,
        parts: [
          L.heading(`Thank you, ${firstName(enquiry.name)}!`),
          L.para(`We have your enquiry for ${enquiry.quantity} of ${product}. We will call you on ${enquiry.phone} or write back soon with a price.`),
          L.block('Your enquiry', [product, `Quantity: ${enquiry.quantity}`, enquiry.city, enquiry.message]),
          L.button('See the product', productUrl, shop.colours.primary),
          L.small('Anything to add? Just reply to this email.'),
        ],
      });
      await email({ ...entry, event: 'enquiry_received' }, { to: enquiry.email, subject: `Your bulk enquiry for ${enquiry.product_name}`, html, text, ...fromShop(shop) });
    }
  });
}

// ---- Accounts ----

// A customer has just made an account (`how`: 'email', or 'google' when they came with Google): the
// shop hears of it at its alert address, then the customer is welcomed
function customerJoined(customer, how = 'email') {
  later('new customer', async () => {
    const [prefs, shop] = await Promise.all([preferences(customer.store), shopOf(customer.store)]);
    await alertNewCustomer(customer, how, shop, prefs);
    await welcome(customer, shop, prefs);
  });
}

async function alertNewCustomer(customer, how, shop, prefs) {
  if (!isOn(prefs, 'store_new_customer', 'email')) return;
  const to = alertTo(prefs, shop);
  if (!to) return;
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, preheader: `${customer.name} has made an account.`,
    parts: [
      L.heading('New customer'),
      L.para(`${customer.name} has made an account in the ${shop.name} shop${how === 'google' ? ', with Google' : ''}.`),
      L.button('Open it in the admin panel', `${URLS.admin}/customers/${customer.id}?shop=${shop.store}`, shop.colours.primary),
      L.block('Customer', [customer.name, customer.email, customer.phone ? `Phone ${customer.phone}` : '', customer.marketing_opt_in ? 'Asked for offers' : 'Did not ask for offers']),
    ],
  });
  await email({ store: shop.store, event: 'store_new_customer', customer_id: customer.id }, {
    to, subject: `New customer: ${customer.name}`, html, text, fromName: shop.name, replyTo: customer.email,
  });
}

// The welcome: by email, and on WhatsApp when they gave a mobile number and agreed to messages
async function welcome(customer, shop, prefs) {
  const entry = { store: shop.store, event: 'customer_welcome', customer_id: customer.id };
  const first = firstName(customer.name);
  if (isOn(prefs, 'customer_welcome', 'email')) {
    // The shop's code for new customers, when it has one open
    const offer = await coupons.welcomeOffer(shop.store, shop.settings.currency);
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: offer ? `Your welcome gift: ${offer.message}.` : 'Your account is ready.',
      parts: [
        L.heading(`Welcome to ${shop.name}, ${first}!`),
        L.para('Your account is ready. Sign in with this email address to shop, follow your orders and keep your delivery addresses.'),
        ...(offer ? [
          L.para(`As a welcome, here is ${offer.message}:`),
          L.box('Your welcome code', offer.code, shop.colours),
          L.small(`Enter it in your cart or at checkout${offer.ends_at ? `, by ${dayWords(offer.ends_at)}` : ''}.`),
        ] : []),
        L.button('Start shopping', shop.url, shop.colours.primary),
        ...(customer.marketing_opt_in ? [L.small('You asked to hear about our offers and sales: we will only write when there is something worth your while. You can stop them at any time from your account.')] : []),
        L.small('Did not sign up? Just ignore this email.'),
      ],
    });
    await email(entry, { to: customer.email, subject: `Welcome to ${shop.name}`, html, text, ...fromShop(shop), sender: 'offers' });
  }
  if (isOn(prefs, 'customer_welcome', 'whatsapp') && customer.marketing_opt_in && whatsapp.toNumber(customer.phone)) {
    await chat(entry, { to: customer.phone, template: templateFor('customer_welcome'), params: [first, shop.name, shop.url] });
  }
}

// A link to confirm the customer's email address (Customer.newEmailToken makes `token`)
function emailConfirmation(customer, token) {
  later('email confirmation', async () => {
    const [prefs, shop] = await Promise.all([preferences(customer.store), shopOf(customer.store)]);
    if (!isOn(prefs, 'email_confirm', 'email')) return;
    const link = `${shop.url}/confirm-email?token=${token}`;
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'One click to confirm your email address.',
      parts: [
        L.heading(`Please confirm your email, ${firstName(customer.name)}`),
        L.para(`Confirm that ${customer.email} is your email address, so your order updates and receipts reach you.`),
        L.button('Confirm my email', link, shop.colours.primary),
        L.small(`The link works for ${Customer.CONFIRM_MINUTES} minutes. If it has run out, send yourself a new one from My account. You can shop and order in the meantime.`),
        L.small('Did not make an account with us? Just ignore this email: nothing happens without the link.'),
      ],
    });
    await email({ store: shop.store, event: 'email_confirm', customer_id: customer.id }, { to: customer.email, subject: `Confirm your email for ${shop.name}`, html, text, ...fromShop(shop), sender: 'orders' });
  });
}

// The admin has added a seller: they hear where to sign in and what to do first
function sellerWelcome(seller) {
  later('seller welcome', async () => {
    const shop = await shopOf((seller.stores && seller.stores[0]) || 'hills');
    const prefs = await preferences(shop.store);
    if (!isOn(prefs, 'seller_welcome', 'email') || !seller.email) return;
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'Your seller account is ready.',
      parts: [
        L.heading(`Welcome, ${seller.contact_name || seller.name}!`),
        L.para(`A seller account has been made for ${seller.name}. In the seller panel you add your products, see your orders and follow what you have earned.`),
        L.box('Sign in with', seller.email, shop.colours),
        L.para('Use the password we gave you. You can change it once you are signed in.'),
        L.button('Open the seller panel', URLS.seller, shop.colours.primary),
        L.small('Before adding products, add your pickup point (the address couriers collect your parcels from) on your Dashboard: delivery charges are worked out from it.'),
      ],
    });
    await email({ store: shop.store, event: 'seller_welcome', seller_id: seller.id }, { to: seller.email, subject: `Your seller account at ${shop.name}`, html, text, ...fromShop(shop), sender: 'offers' });
  });
}

// A seller forgot their password: a link to set a new one. Always sent (it cannot be switched off),
// from the orders mailbox of the first shop they sell in.
function sellerPasswordReset(seller, token, minutes) {
  later('seller password reset', async () => {
    const shop = await shopOf((seller.stores && seller.stores[0]) || STORES[0]);
    const link = `${URLS.seller}/reset-password?token=${token}`;
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'A link to choose a new password.',
      parts: [
        L.heading('Choose a new password'),
        L.para(`We were asked to reset the password of the seller account ${seller.email} at ${shop.name}. Choose a new one with the button below.`),
        L.button('Choose a new password', link, shop.colours.primary),
        L.small(`The link works once, for ${minutes} minutes. If it has run out, ask for a new one from the seller panel's sign-in page.`),
        L.small('Did not ask for this? Just ignore this email: your password stays as it is.'),
      ],
    });
    await email({ store: shop.store, event: 'seller_password_reset', seller_id: seller.id }, { to: seller.email, subject: `Reset your seller password at ${shop.name}`, html, text, ...fromShop(shop), sender: 'orders' });
  });
}

// A customer forgot their password: a link to choose a new one, on the shop their account is in.
// Always sent (it cannot be switched off), from the orders mailbox.
function passwordReset(customer, token, minutes) {
  later('password reset', async () => {
    const shop = await shopOf(customer.store);
    const link = `${shop.url}/reset-password?token=${token}`;
    const { html, text } = L.render({
      store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'A link to choose a new password.',
      parts: [
        L.heading(`Choose a new password, ${firstName(customer.name)}`),
        L.para(`We were asked to reset the password of your ${shop.name} account, ${customer.email}. Choose a new one with the button below.`),
        L.button('Choose a new password', link, shop.colours.primary),
        L.small(`The link works once, for ${minutes} minutes. If it has run out, ask for a new one with "Forgot password?" on the sign-in page.`),
        L.small('Did not ask for this? Just ignore this email: your password stays as it is.'),
      ],
    });
    await email({ store: shop.store, event: 'password_reset', customer_id: customer.id }, { to: customer.email, subject: `Reset your password at ${shop.name}`, html, text, ...fromShop(shop), sender: 'orders' });
  });
}

// The shop set a new password for a customer who could not sign in (admin › Customers › the
// customer): it is emailed to them with where to sign in and to choose their own. Sent straight
// away from the orders mailbox; answers as email() does ({ ok, logged, error }). The log keeps only
// the subject, never the password.
async function passwordSet(customer, password) {
  const shop = await shopOf(customer.store);
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'Your new password to sign in.',
    parts: [
      L.heading(`Your new password, ${firstName(customer.name)}`),
      L.para(`${shop.name} has set a new password for your account, so you can sign in and see your orders.`),
      L.box('Sign in with', customer.email, shop.colours),
      L.box('Password', password, shop.colours),
      L.button('Sign in', `${shop.url}/login`, shop.colours.primary),
      L.small('For your safety, choose a password of your own once you are signed in: My account › Change password.'),
      L.small('Did not ask for this? Reply to this email and let us know.'),
    ],
  });
  return email({ store: shop.store, event: 'password_set', customer_id: customer.id }, { to: customer.email, subject: `Your new password at ${shop.name}`, html, text, ...fromShop(shop), sender: 'orders' });
}

// ---- Offers ----

// Who has asked for offers, or said no to them, is stored on the customer (customerModel.setOffers).
// A link in every offer email stops them, signed so it only works for that customer.
// Reminders of a cart or wishlist left behind have a link of their own (`what`: "reminders"), which
// stops only them.
const secret = () => String(process.env.SESSION_SECRET || 'offers');
const unsubscribeToken = (customerId, what = 'offers') => crypto.createHmac('sha256', secret()).update(`${what === 'reminders' ? 'reminders' : 'unsubscribe'}:${customerId}`).digest('hex').slice(0, 32);
function checkUnsubscribe(customerId, token, what = 'offers') {
  const want = Buffer.from(unsubscribeToken(Number(customerId), what));
  const given = Buffer.from(String(token || ''));
  return want.length === given.length && crypto.timingSafeEqual(want, given);
}
const unsubscribeLinks = (customer, what = 'offers') => {
  const query = `c=${customer.id}&t=${unsubscribeToken(customer.id, what)}${what === 'reminders' ? '&what=reminders' : ''}`;
  const site = URLS[customer.store] || URLS.agro;
  return { page: `${site}/unsubscribe?${query}`, oneClick: `${site}/api/unsubscribe/one-click?${query}` };
};

// The shop's customers an offer is for (`to`): "asked", those who asked for offers; "all", every
// customer but those who said no (customerModel.offersTo). Each is { id, name, email, phone, store,
// asked }: WhatsApp goes only to those who asked, as WhatsApp's rules want. Those who asked, without
// a phone on their account, get the one of their usual delivery address.
async function audience(store, to = 'asked') {
  const found = await col('customers').find({ store, ...Customer.offersTo(to) }, { projection: { _id: 0, id: 1, name: 1, email: 1, phone: 1, store: 1, marketing_opt_in: 1 } }).sort({ id: 1 }).toArray();
  const people = found.map(({ marketing_opt_in: asked, ...person }) => ({ ...person, asked: !!asked }));
  const missing = people.filter((p) => p.asked && !whatsapp.toNumber(p.phone)).map((p) => p.id);
  if (missing.length) {
    const addresses = await col('addresses').find({ customer_id: { $in: missing }, removed_at: null }, { projection: { _id: 0, customer_id: 1, phone: 1 } }).sort({ is_default_delivery: -1, id: -1 }).toArray();
    const phones = new Map();
    for (const a of addresses) if (!phones.has(a.customer_id) && whatsapp.toNumber(a.phone)) phones.set(a.customer_id, a.phone);
    for (const p of people) if (phones.has(p.id)) p.phone = phones.get(p.id);
  }
  return people;
}

// How many an offer reaches now: the `customers` who asked, by `email` and on `whatsapp`; and by
// email if it goes to all customers (`all_email`), leaving out the `said_no` who stopped offers
async function audienceCounts(store) {
  const [people, everyone, saidNo] = await Promise.all([audience(store), audience(store, 'all'), col('customers').countDocuments({ store, ...Customer.SAID_NO })]);
  const byEmail = (list) => list.filter((p) => mail.EMAIL.test(p.email || '')).length;
  return { customers: people.length, email: byEmail(people), whatsapp: people.filter((p) => whatsapp.toNumber(p.phone)).length, all_email: byEmail(everyone), said_no: saidNo };
}

const offerLink = (offer, shop) => offer.link || shop.url;
// An offer's message on one line, for WhatsApp (a template's values cannot hold line breaks) and the preheader
const oneLine = (message) => String(message).replace(/\s*\n\s*/g, ' ');
const offerText = (offer) => `${oneLine(offer.message)}${offer.code ? ` Use code ${offer.code} at checkout.` : ''}`;

function offerEmail(offer, person, shop) {
  const links = unsubscribeLinks(person);
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, contact: shop.contact, preheader: oneLine(offer.message).slice(0, 120),
    parts: [
      L.heading(offer.title),
      L.para(`Hi ${firstName(person.name)},`),
      // As it was typed: a paragraph after each empty line, and the lines inside each kept
      ...offer.message.split(/\n\s*\n/).map((paragraph) => L.para(paragraph)),
      ...(offer.code ? [L.box('Use this code at checkout', offer.code, shop.colours)] : []),
      L.button('Shop now', offerLink(offer, shop), shop.colours.primary),
    ],
    // One who never asked for offers (an offer to all customers) is told why it came
    footer: [{ text: person.asked === false ? `You get this email because you have an account at ${shop.name}. Don't want offers?` : `You get these emails because you asked ${shop.name} for offers and sales.`, url: links.page, link: 'Unsubscribe' }],
  });
  return {
    to: person.email, subject: offer.title, html, text, ...fromShop(shop), sender: 'offers',
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}
const offerChat = (offer, person, shop) => ({ to: person.phone, template: templateFor('offer'), params: [firstName(person.name), offer.title, shop.name, offerText(offer), offerLink(offer, shop)] });

// ---- Reminders: a cart or wishlist left behind (reminderService) ----

// A reminder email (`what`: cart or wishlist) to a customer, of `items` still for sale: { name, unit,
// price, image, quantity (in the cart) }. Sent from the offers mailbox, with a link that stops reminders.
const REMINDER_ROWS = { cart: 20, wishlist: 6 };
function reminderEmail(what, customer, items, shop) {
  const cart = what === 'cart';
  const links = unsubscribeLinks(customer, 'reminders');
  const currency = shop.settings.currency || 'INR';
  const shown = items.slice(0, REMINDER_ROWS[cart ? 'cart' : 'wishlist']);
  const more = items.length - shown.length;
  // The photo's small copy (services/photoSizes.js): the email shows it small
  const photo = (image) => (image ? `${shop.url}/uploads/w/160/${encodeURIComponent(image)}` : null);
  const first = firstName(customer.name);
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, contact: shop.contact,
    preheader: cart ? `Your cart at ${shop.name} is saved: pick up where you left off.` : `The things you saved at ${shop.name} are still there.`,
    parts: [
      L.heading(cart ? 'You left something in your cart' : 'Still thinking about these?'),
      L.para(cart
        ? `Hi ${first}, the items below are still in your cart at ${shop.name}. Your cart is saved, so you can finish your order whenever you are ready.`
        : `Hi ${first}, you saved these to your wishlist at ${shop.name}. Here they are again, in case you are ready.`),
      L.rows(shown.map((item) => ({
        image: photo(item.image), left: item.name,
        sub: cart ? [item.unit, `Qty ${item.quantity}`].filter(Boolean).join(' · ') : item.unit || '',
        right: money(cart ? item.price * item.quantity : item.price, currency),
      })), { title: cart ? 'In your cart' : 'In your wishlist' }),
      ...(more > 0 ? [L.small(`And ${more} more in your ${cart ? 'cart' : 'wishlist'}.`)] : []),
      ...(cart ? [L.rows([{ left: 'Items total', right: money(items.reduce((sum, item) => sum + item.price * item.quantity, 0), currency), strong: true }])] : []),
      // Through signing in, which brings back the cart kept with their account (straight to it when
      // they are signed in already); the wishlist page asks them to sign in itself
      L.button(cart ? 'Go to my cart' : 'See my wishlist', cart ? `${shop.url}/login?next=%2Fcart` : `${shop.url}/wishlist`, shop.colours.primary),
      L.small('Prices and stock can change until you order. Questions? Just reply to this email.'),
    ],
    footer: [{ text: `You get this because you have an account at ${shop.name} and left items in your ${cart ? 'cart' : 'wishlist'}.`, url: links.page, link: 'Stop these reminders' }],
  });
  return {
    to: customer.email, subject: cart ? `You left something in your cart at ${shop.name}` : `Still thinking about these? Your wishlist at ${shop.name}`,
    html, text, ...fromShop(shop), sender: 'offers',
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// Sends one reminder and logs it (email()): { ok, logged, error, skipped (its mailbox is not set up) }
async function sendReminder(what, customer, items) {
  const shop = await shopOf(customer.store);
  return email({ store: shop.store, event: `${what}_reminder`, customer_id: customer.id }, reminderEmail(what, customer, items, shop));
}

// ---- Review requests: rate what you bought (reminderService.askForReviews) ----

// Where the customer reviews what they bought: the product's review page when there is one, else
// their reviews in their account, which lists everything they bought (both ask them to sign in)
const reviewUrl = (product, shop) => `${shop.url}/review/${encodeURIComponent(product.slug)}`;
const reviewsUrl = (products, shop) => (products.length === 1 ? reviewUrl(products[0], shop) : `${shop.url}/account?tab=reviews`);

// The email asking the customer of a delivered order to rate `products` (what in it they have not
// reviewed yet: { name, slug, image }), each with its own link. From the orders mailbox, with the
// link that stops reminders.
function reviewEmail(order, customer, products, shop) {
  const links = unsubscribeLinks(customer, 'reminders');
  const photo = (image) => (image ? `${shop.url}/uploads/w/160/${encodeURIComponent(image)}` : null);
  const first = firstName(customer.name || order.customer_name);
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, contact: shop.contact,
    preheader: `How did you like your order ${order.order_no}? A few stars help other customers choose.`,
    parts: [
      L.heading('How was your order?'),
      L.para(`Hi ${first}, we hope you are happy with your order ${order.order_no} from ${shop.name}. Could you take a minute to rate what you bought? Your review helps other customers choose, and helps us do better.`),
      L.rows(products.map((product) => ({ image: photo(product.image), left: product.name, right: 'Rate it', url: reviewUrl(product, shop) })), { title: 'Rate what you bought', colour: shop.colours.primary }),
      L.button(products.length === 1 ? 'Write a review' : 'Rate what you bought', reviewsUrl(products, shop), shop.colours.primary),
      L.small('Something not right with your order? Just reply to this email and we will help.'),
    ],
    footer: [{ text: `You get this because you ordered from ${shop.name}.`, url: links.page, link: 'Stop these reminders' }],
  });
  return {
    to: customer.email || order.email, subject: `How was your order from ${shop.name}? Rate what you bought`,
    html, text, ...fromShop(shop),
    headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
  };
}

// Asks the customer of a delivered order to rate `products`, by each channel turned on (`prefs`),
// and logs it: { ok (sent or logged by one at least), skipped (no channel set up to try) }
async function sendReviewRequest(order, customer, products, prefs) {
  const shop = await shopOf(order.store);
  const entry = { store: shop.store, event: 'review_request', order_id: order.id, customer_id: customer.id };
  const results = [];
  const to = customer.email || order.email;
  if (isOn(prefs, 'review_request', 'email') && mail.EMAIL.test(to || '')) results.push(await email(entry, reviewEmail(order, customer, products, shop)));
  if (isOn(prefs, 'review_request', 'whatsapp') && wantsWhatsApp(order)) {
    results.push(await chat(entry, { to: order.phone, template: templateFor('review_request'), params: [firstName(customer.name || order.customer_name), order.order_no, shop.name, reviewsUrl(products, shop)] }));
  }
  return { ok: results.some((result) => result.ok), skipped: results.length > 0 && results.every((result) => result.skipped) };
}

// Sends an offer to the admin only, to see how it looks: { email, phone } say where.
// Answers [{ channel, to, ok, logged, error }].
async function offerTest(offer, store, { email: to, phone, name }) {
  const shop = await shopOf(store);
  const person = { id: 0, store: shop.store, name: name || 'there', email: to, phone, asked: offer.to !== 'all' };
  const entry = { store: shop.store, event: 'offer_test' };
  const results = [];
  if (offer.channels.email && to) results.push({ channel: 'email', to, ...await email(entry, { ...offerEmail(offer, person, shop), subject: `[Test] ${offer.title}` }) });
  if (offer.channels.whatsapp && phone) results.push({ channel: 'whatsapp', to: phone, ...await chat(entry, offerChat(offer, person, shop)) });
  return results;
}

// Sends an offer to the shop's customers it is for (`offer.to`: audience), one message at a time,
// in the background. Answers the offer as saved; its counts grow as it goes (Campaign.findById).
// Its `audience` is how many customers get a message of it.
async function sendOffer(offer, store) {
  const campaign = await Campaign.create({ ...offer, store });
  later('offer', async () => {
    const shop = await shopOf(store);
    const byEmail = (person) => offer.channels.email && mail.EMAIL.test(person.email || '');
    const onWhatsapp = (person) => offer.channels.whatsapp && person.asked && whatsapp.toNumber(person.phone);
    const people = (await audience(store, offer.to)).filter((person) => byEmail(person) || onWhatsapp(person));
    await Campaign.setAudience(campaign.id, people.length);
    const gap = (channel) => ((channel === 'email' ? mail.status(store).mode : whatsapp.status(store).mode) === 'log' ? 0 : 400);
    for (const person of people) {
      const entry = { store, event: 'offer', campaign_id: campaign.id, customer_id: person.id };
      if (byEmail(person)) {
        const result = await email(entry, offerEmail(offer, person, shop));
        await Campaign.count(campaign.id, 'email', result.ok ? 'sent' : 'failed');
        await pause(gap('email'));
      }
      if (onWhatsapp(person)) {
        const result = await chat(entry, offerChat(offer, person, shop));
        await Campaign.count(campaign.id, 'whatsapp', result.ok ? 'sent' : 'failed');
        await pause(gap('whatsapp'));
      }
    }
    await Campaign.finish(campaign.id);
  });
  return campaign;
}

// A discount code for chosen customers, emailed to them (`people`: customerModel.briefs, those who
// asked for offers), one at a time in the background. Each is in the notifications log.
function sendCoupon(coupon, people) {
  later('discount code', async () => {
    for (const person of people) {
      const shop = await shopOf(person.store);
      const links = unsubscribeLinks(person);
      const message = coupons.describe(coupon, shop.settings.currency);
      const { html, text } = L.render({
        store: shop.store, shop: shop.name, contact: shop.contact, preheader: `${message[0].toUpperCase()}${message.slice(1)}, just for you.`,
        parts: [
          L.heading(`An offer just for you, ${firstName(person.name)}`),
          L.para(`Thank you for shopping with ${shop.name}. Here is ${message}, only for your account:`),
          L.box('Your code', coupon.code, shop.colours),
          L.small(`Sign in with ${person.email} and enter it in your cart or at checkout${coupon.ends_at ? `, by ${dayWords(coupon.ends_at)}` : ''}.${coupon.once_per_customer ? ' It can be used once.' : ''}`),
          L.button('Shop now', shop.url, shop.colours.primary),
        ],
        footer: [{ text: `You get these emails because you asked ${shop.name} for offers and sales.`, url: links.page, link: 'Unsubscribe' }],
      });
      await email({ store: shop.store, event: 'coupon_offer', customer_id: person.id }, {
        to: person.email, subject: `An offer just for you: ${coupon.code}`, html, text, ...fromShop(shop), sender: 'offers',
        headers: { 'List-Unsubscribe': `<${links.oneClick}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' },
      });
      await pause(mail.status(shop.store).mode === 'log' ? 0 : 400);
    }
  });
}

// ---- Tests from the admin panel ----

// A test from one of the two mailboxes (`sender`: orders, or offers for registration and offers)
async function testEmail(to, store, sender = 'orders') {
  const shop = await shopOf(store);
  const what = sender === 'offers' ? 'welcome emails to new customers and sellers, and offers' : 'order confirmations, shipping updates, and new order and new customer alerts';
  const { html, text } = L.render({
    store: shop.store, shop: shop.name, contact: shop.contact, preheader: 'Email is working.',
    parts: [
      L.heading('Email is working'),
      L.para(`This test from the ${shop.name} admin panel arrived, so this mailbox can send the store's ${what}.`),
      L.small(`Sent through ${mail.status(shop.store).host} as ${mail.fromOf(sender, shop.store) || '(not set)'}.`),
    ],
  });
  return email({ store: shop.store, event: 'test' }, { to, subject: `Test email from ${shop.name}`, html, text, ...fromShop(shop), sender });
}

// Meta's own hello_world template, there in every WhatsApp account from the start
const testWhatsApp = (phone, store) => chat({ store, event: 'test' }, { to: phone, template: 'hello_world', params: [], lang: 'en_US' });

// At start-up: offers cut short by a restart are marked stopped, and old log entries go
async function tidy() {
  await Campaign.stopInterrupted();
  await Log.prune();
}

module.exports = {
  EVENTS, TEMPLATES, preferences, savePreferences, orderPaid, orderStatus, trackingChanged, bulkEnquiry, customerJoined, emailConfirmation, passwordReset, passwordSet, sellerWelcome, sellerPasswordReset,
  isOn, reminderEmail, sendReminder, reviewEmail, sendReviewRequest, shopOf, TIMING_LIMITS,
  checkUnsubscribe, unsubscribeToken, audienceCounts, offerTest, offerEmail, offerChat, sendOffer, sendCoupon, testEmail, testWhatsApp, tidy, money,
};
