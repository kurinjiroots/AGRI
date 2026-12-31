// Admin › Settings › Notifications (which emails and WhatsApp messages go out, and tests) and
// admin › Offers (an offer written by the admin, sent to the customers who asked for offers, or by
// email to all customers but those who said no)
const Campaign = require('../../models/campaignModel');
const Coupon = require('../../models/couponModel');
const Log = require('../../models/notificationModel');
const Customer = require('../../models/customerModel');
const notify = require('../../services/notifyService');
const mail = require('../../services/mailService');
const whatsapp = require('../../services/whatsappService');
const { text, EMAIL } = require('../../utils/helpers');
const { readList } = require('../../utils/listQuery');

// ---- Settings › Notifications ----

// The shop being managed: its mailboxes, WhatsApp number, which messages it sends, where its
// alerts go, and when its reminders go (`timing`, each within `timing_limits`)
exports.show = async (req, res) => {
  const prefs = await notify.preferences(req.store);
  res.json({
    store: req.store, email: mail.status(req.store), whatsapp: whatsapp.status(req.store),
    events: notify.EVENTS.map((event) => ({ ...event, on: Object.fromEntries(event.channels.map((channel) => [channel, notify.isOn(prefs, event.key, channel)])) })),
    alert: prefs.alert, templates: notify.TEMPLATES, timing: prefs.timing, timing_limits: notify.TIMING_LIMITS,
  });
};

// The shop's recent messages, a page at a time: ?page, ?limit, ?q (searched), ?status, ?channel
exports.log = async (req, res) => {
  res.json(await Log.page(readList(req.query), { status: req.query.status, channel: req.query.channel, store: req.store }));
};

// { on: { order_shipped: { email: true, whatsapp: false }, … }, alert, timing: { cart_hours,
// wishlist_days } } for the shop being managed. A message that starts off stays off unless it is
// turned on here.
exports.save = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const alert = text(body.alert, 160).toLowerCase();
  if (alert && !EMAIL.test(alert)) errors.alert = 'Enter an email address, or leave it empty';
  let timing;
  if (body.timing && typeof body.timing === 'object') {
    timing = {};
    // Those not given stay as they are
    for (const [key, [low, high]] of Object.entries(notify.TIMING_LIMITS)) {
      if (body.timing[key] === undefined) continue;
      const n = Number(body.timing[key]);
      if (Number.isInteger(n) && n >= low && n <= high) timing[key] = n;
      else errors[key] = `Enter a whole number from ${low} to ${high}`;
    }
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  const on = body.on || {};
  const chosen = (event, channel, value) => on[event.key] && on[event.key][channel] === value;
  const off = notify.EVENTS.filter((event) => !event.startsOff).flatMap((event) => event.channels.filter((channel) => chosen(event, channel, false)).map((channel) => `${event.key}:${channel}`));
  const turnedOn = notify.EVENTS.filter((event) => event.startsOff).flatMap((event) => event.channels.filter((channel) => chosen(event, channel, true)).map((channel) => `${event.key}:${channel}`));
  await notify.savePreferences(req.store, { off, on: turnedOn, alert, timing });
  return exports.show(req, res);
};

const tested = (result, what) => (result.ok
  ? { ok: true, message: result.logged ? `${what} logged only: the server is in log mode, so nothing was sent.` : `${what} sent. Check that it arrived.` }
  : { ok: false, error: result.error });

// `sender`: which mailbox sends the test, orders (the default) or offers
exports.testEmail = async (req, res) => {
  const body = req.body || {};
  const to = text(body.to, 160).toLowerCase() || req.admin.email;
  const sender = body.sender === 'offers' ? 'offers' : 'orders';
  if (!EMAIL.test(to)) return res.status(422).json({ error: 'Enter an email address', errors: { to: 'Enter an email address' } });
  const result = await notify.testEmail(to, req.store, sender);
  res.status(result.ok ? 200 : 502).json(tested(result, `Test email from ${mail.fromOf(sender, req.store) || 'the mailbox'} to ${to}`));
};

exports.testWhatsApp = async (req, res) => {
  const phone = text((req.body || {}).phone, 40);
  if (!whatsapp.toNumber(phone)) return res.status(422).json({ error: 'Enter a 10-digit mobile number', errors: { phone: 'Enter a 10-digit mobile number' } });
  const result = await notify.testWhatsApp(phone, req.store);
  res.status(result.ok ? 200 : 502).json(tested(result, `Test WhatsApp message to ${phone}`));
};

// ---- Offers ----

// The offers sent in the shop being managed, and how many customers would get one now
exports.offers = async (req, res) => {
  res.json({
    offers: await Campaign.list(req.store), audience: await notify.audienceCounts(req.store),
    // Offers are emailed from the registration and offers mailbox
    channels: { email: { ...mail.status(req.store), ...mail.status(req.store).senders.offers }, whatsapp: whatsapp.status(req.store) },
  });
};

// One offer, with who it went to (`recipients`): each email and WhatsApp message from the log, with
// the customer's name, the address or number, and sent, failed (and why) or logged. The log keeps
// messages for `kept_days`, so an older offer's list is empty.
exports.offer = async (req, res) => {
  const offer = await Campaign.findById(req.params.id);
  if (!offer || offer.store !== req.store) return res.status(404).json({ error: 'Offer not found' });
  const messages = await Log.ofCampaign(offer.id, offer.store);
  const people = new Map((await Customer.briefs([...new Set(messages.map((m) => m.customer_id).filter(Boolean))])).map((c) => [c.id, c]));
  res.json({
    ...offer, kept_days: Log.KEEP_DAYS,
    recipients: messages.map((m) => ({
      customer_id: m.customer_id || null, name: people.get(m.customer_id)?.name || '', to: m.to || '', channel: m.channel, status: m.status, error: m.error || '', at: m.created_at,
    })),
  });
};

// The offer's message with its line breaks kept (the email shows them; WhatsApp puts it on one
// line): spaces inside each line tidied, and at most one empty line between paragraphs
const withLines = (value, max) => String(value ?? '').replace(/\r\n?/g, '\n').split('\n').map((line) => line.replace(/[ \t\u00a0]+/g, ' ').trim()).join('\n')
  .replace(/\n{3,}/g, '\n\n').trim().slice(0, max);

// Reads and checks the offer form. Answers { values } or { errors }.
async function readOffer(body, store) {
  const errors = {};
  const values = {
    title: text(body.title, 80),
    message: withLines(body.message, 600),
    code: text(body.code, 20).toUpperCase().replace(/\s+/g, ''),
    link: text(body.link, 300),
    // "all": every customer, by email (WhatsApp still only to those who asked); else those who asked
    to: body.to === 'all' ? 'all' : 'asked',
    channels: { email: body.email === true, whatsapp: body.whatsapp === true },
  };
  if (values.title.length < 3) errors.title = 'Give the offer a title, e.g. "Diwali sale: 20% off spices"';
  if (values.message.length < 10) errors.message = 'Write a line or two about the offer';
  if (values.code) {
    const coupon = await Coupon.findByCode(values.code, store);
    if (!coupon) errors.code = 'There is no such discount code in this shop: add it under Discount codes first';
  }
  if (values.link && !/^https?:\/\/[^\s]+$/i.test(values.link)) errors.link = 'Enter a full web address starting with https://, or leave it empty';
  if (!values.channels.email && !values.channels.whatsapp) errors.channels = 'Choose email, WhatsApp or both';
  else {
    if (values.channels.email && mail.configError('offers', store)) errors.channels = `Email is not set up: ${mail.configError('offers', store)}`;
    if (values.channels.whatsapp && whatsapp.configError(store)) errors.channels = `WhatsApp is not set up: ${whatsapp.configError(store)}`;
  }
  return Object.keys(errors).length ? { errors } : { values };
}

// Sends the offer to the admin only: to an email address and/or a mobile number
exports.testOffer = async (req, res) => {
  const body = req.body || {};
  const { values, errors } = await readOffer(body, req.store);
  if (errors) return res.status(422).json({ error: 'Please check the offer', errors });
  const to = text(body.test_email, 160).toLowerCase() || req.admin.email;
  const phone = text(body.test_phone, 40);
  if (values.channels.email && !EMAIL.test(to)) return res.status(422).json({ error: 'Enter the email address to send the test to', errors: { test_email: 'Enter an email address' } });
  if (values.channels.whatsapp && !whatsapp.toNumber(phone)) return res.status(422).json({ error: 'Enter the mobile number to send the WhatsApp test to', errors: { test_phone: 'Enter a 10-digit mobile number' } });
  const results = await notify.offerTest(values, req.store, { email: to, phone });
  res.json({ results });
};

// Sends the offer to the shop's customers it is for (`to`: those who asked for offers, or all but
// those who said no). It goes out in the background: GET /offers/:id follows it.
exports.sendOffer = async (req, res) => {
  const { values, errors } = await readOffer(req.body || {}, req.store);
  if (errors) return res.status(422).json({ error: 'Please check the offer', errors });
  const audience = await notify.audienceCounts(req.store);
  const all = values.to === 'all';
  const reach = (values.channels.email ? (all ? audience.all_email : audience.email) : 0) + (values.channels.whatsapp ? audience.whatsapp : 0);
  if (!reach) {
    return res.status(422).json({ error: all ? 'No customer of this shop can get it: none has an email address, or all of them said no to offers (WhatsApp goes only to those who asked).'
      : 'No customer in this shop has asked for offers yet (with an email address or mobile number for the ways chosen).' });
  }
  res.status(201).json(await notify.sendOffer(values, req.store));
};
