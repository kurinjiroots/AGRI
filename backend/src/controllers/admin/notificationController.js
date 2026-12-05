// Admin › Settings › Notifications (which emails and WhatsApp messages go out, and tests) and
// admin › Offers (an offer written by the admin, sent to the customers who asked for offers)
const Campaign = require('../../models/campaignModel');
const Coupon = require('../../models/couponModel');
const Log = require('../../models/notificationModel');
const notify = require('../../services/notifyService');
const mail = require('../../services/mailService');
const whatsapp = require('../../services/whatsappService');
const { text, EMAIL } = require('../../utils/helpers');
const { readList } = require('../../utils/listQuery');
const { STORES } = require('../../config/sites');

// ---- Settings › Notifications ----

exports.show = async (req, res) => {
  const prefs = await notify.preferences();
  res.json({
    email: mail.status(), whatsapp: whatsapp.status(),
    events: notify.EVENTS.map((event) => ({ ...event, on: Object.fromEntries(event.channels.map((channel) => [channel, !prefs.off.includes(`${event.key}:${channel}`)])) })),
    alerts: prefs.alerts, templates: notify.TEMPLATES,
  });
};

// Recent messages, a page at a time: ?page, ?limit, ?q (searched), ?status, ?channel
exports.log = async (req, res) => {
  res.json(await Log.page(readList(req.query), { status: req.query.status, channel: req.query.channel }));
};

// { on: { order_shipped: { email: true, whatsapp: false }, … }, alerts: { agro, hills } }
exports.save = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const alerts = {};
  for (const store of STORES) {
    const value = text(body.alerts && body.alerts[store], 160).toLowerCase();
    if (value && !EMAIL.test(value)) errors[`alert_${store}`] = 'Enter an email address, or leave it empty';
    alerts[store] = value;
  }
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the form', errors });
  const on = body.on || {};
  const off = notify.EVENTS.flatMap((event) => event.channels.filter((channel) => on[event.key] && on[event.key][channel] === false).map((channel) => `${event.key}:${channel}`));
  await notify.savePreferences({ off, alerts });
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
  res.status(result.ok ? 200 : 502).json(tested(result, `Test email from ${mail.fromOf(sender) || 'the mailbox'} to ${to}`));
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
    channels: { email: { ...mail.status(), ...mail.status().senders.offers }, whatsapp: whatsapp.status() },
  });
};

exports.offer = async (req, res) => {
  const offer = await Campaign.findById(req.params.id);
  if (!offer || offer.store !== req.store) return res.status(404).json({ error: 'Offer not found' });
  res.json(offer);
};

// Reads and checks the offer form. Answers { values } or { errors }.
async function readOffer(body, store) {
  const errors = {};
  const values = {
    title: text(body.title, 80),
    message: text(body.message, 600).replace(/\s+/g, ' '),
    code: text(body.code, 20).toUpperCase().replace(/\s+/g, ''),
    link: text(body.link, 300),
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
    if (values.channels.email && mail.configError('offers')) errors.channels = `Email is not set up: ${mail.configError('offers')}`;
    if (values.channels.whatsapp && whatsapp.configError()) errors.channels = `WhatsApp is not set up: ${whatsapp.configError()}`;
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

// Sends the offer to everyone in the shop who asked for offers. It goes out in the background:
// GET /offers/:id follows it.
exports.sendOffer = async (req, res) => {
  const { values, errors } = await readOffer(req.body || {}, req.store);
  if (errors) return res.status(422).json({ error: 'Please check the offer', errors });
  const audience = await notify.audienceCounts(req.store);
  const reach = (values.channels.email ? audience.email : 0) + (values.channels.whatsapp ? audience.whatsapp : 0);
  if (!reach) return res.status(422).json({ error: 'No customer in this shop has asked for offers yet (with an email address or mobile number for the ways chosen).' });
  res.status(201).json(await notify.sendOffer(values, req.store));
};
