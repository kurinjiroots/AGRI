// Meta (Facebook and Instagram) ads. Each shop has its own Meta Pixel (Settings › Meta ads: its
// ID, meta_pixel_id). The shop's pages load the pixel and record what visitors do there
// (frontend/src/utils/metaPixel.js): pages seen, products viewed, added to the cart, checkout,
// purchases. With a Conversions API token on the server (META_CAPI_TOKEN, or a shop's own:
// AGRO_META_CAPI_TOKEN, HILLS_META_CAPI_TOKEN), each paid order is also sent to Meta from here, so
// a purchase still counts where the browser blocked the pixel (ad blockers, Safari). Both carry the
// same event id (purchase-<order no>), so Meta counts it once.
//
// Orders paid with the payment gateway's test keys are never sent: Meta counts events in its
// reports even when they carry a test code.
const crypto = require('crypto');
const Setting = require('../models/settingModel');
const { isStore } = require('../config/sites');
const { col, now } = require('../config/db');

const env = (name) => String(process.env[name] || '').trim();
const API = () => (env('META_API_URL') || 'https://graph.facebook.com').replace(/\/+$/, '');
// Each Graph API version is kept for at least two years (v26.0: July 2026)
const VERSION = () => env('META_API_VERSION') || 'v26.0';

// A Meta Pixel ID: digits only (Events Manager › Data sources › the pixel)
const PIXEL = /^\d{10,20}$/;
// The pixel ID typed in the form: the ID itself, or Meta's whole base code pasted, whose
// fbq('init', '…') holds it. '' for none; null when no ID is found in it.
function pixelId(value) {
  const typed = String(value ?? '').trim();
  if (!typed) return '';
  const id = (typed.match(/fbq\(\s*['"]init['"]\s*,\s*['"](\d+)['"]/) || typed.match(/[?&]id=(\d+)/) || [null, typed.replace(/\s+/g, '')])[1];
  return PIXEL.test(id) ? id : null;
}

// The token's setting: the shared one, or a shop's own (which wins when it is set)
const SHARED = 'shared';
const tokenName = (account = SHARED) => (account === SHARED ? 'META_CAPI_TOKEN' : `${account.toUpperCase()}_META_CAPI_TOKEN`);
const accountOf = (store) => (isStore(store) && env(tokenName(store)) ? store : SHARED);
const tokenFor = (store) => env(tokenName(accountOf(store)));

// For the admin panel: whether purchases are also sent from the server (`capi`), the name of the
// setting the token is in, whether it is the shop's own, and the name a token of its own goes in
function state(store) {
  const account = accountOf(store);
  return { capi: !!tokenFor(store), token: tokenName(account), own: account !== SHARED, ownToken: tokenName(store) };
}

async function call(path, { method = 'GET', token, json, wait = 15000 } = {}) {
  const url = new URL(`${API()}/${VERSION()}/${path}`);
  url.searchParams.set('access_token', token);
  const res = await fetch(url, {
    method, signal: AbortSignal.timeout(wait),
    ...(json ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(json) } : {}),
  });
  let body = null;
  try { body = await res.json(); } catch { body = null; }
  return { status: res.status, body };
}
// Meta's error in an answer ({} for none), and its reason for refusing a call, in words
const errorOf = (answer) => (answer.body && answer.body.error) || {};
const reasonOf = (answer) => errorOf(answer).error_user_msg || errorOf(answer).message || `answer ${answer.status}`;

// "Test connection" in the admin panel: whether the token can send this shop's pixel its events,
// without recording any. It asks Meta for the pixel's name. A token made in Events Manager may only
// send events (Meta answers "Missing Permission" to that: seen 24 Dec 2026), so it then sends the
// pixel an empty list of events: Meta first checks that the token may use the pixel, then says
// the list is empty. { ok, message }
async function check(store) {
  const { meta_pixel_id: pixel } = await Setting.all(store);
  const token = tokenFor(store);
  if (!PIXEL.test(pixel || '')) return { ok: false, message: 'Add the Meta Pixel ID first, and save.' };
  if (!token) return { ok: true, capi: false, message: `The pixel records visits in shoppers' browsers. Purchases are not sent from the server too: ${tokenName(store)} (or ${tokenName()}) is not set.` };
  const refused = (answer) => ({ ok: false, capi: true, message: `Meta did not let the token use pixel ${pixel} (${reasonOf(answer)}). Make the token in Events Manager › this pixel › Settings › Conversions API, and put it in ${tokenName(accountOf(store))}.` });
  let answer;
  try {
    answer = await call(pixel, { token, wait: 10000 });
    if (answer.status === 200 && answer.body && String(answer.body.id) === pixel) {
      return { ok: true, capi: true, message: `Connected to the pixel “${answer.body.name || pixel}”: paid orders are sent to Meta from the server too.` };
    }
    // A token Meta does not know (mistyped, or expired)
    if (errorOf(answer).code === 190) return refused(answer);
    answer = await call(`${pixel}/events`, { method: 'POST', token, json: { data: [] }, wait: 10000 });
  } catch (err) {
    return { ok: false, capi: true, message: `Meta could not be reached: ${err.message}` };
  }
  // Taken, or refused only for the empty list. A token that may not use the pixel gets "Unsupported
  // post request… missing permissions" (subcode 33), or a permission error.
  const error = errorOf(answer);
  const takesEvents = answer.status === 200
    || (error.code === 100 && error.error_subcode !== 33 && !/permission/i.test(`${error.message || ''} ${error.error_user_msg || ''}`));
  if (!takesEvents) return refused(answer);
  return { ok: true, capi: true, message: `Connected to pixel ${pixel}: Meta takes its events from this token, so paid orders are sent to Meta from the server too.` };
}

// What the visitor's browser says at checkout, kept with the order for its purchase event: Meta's
// own cookies (_fbp: the browser; _fbc: the ad it came from), its IP address and the browser, and
// the address of the checkout page (`base`: the shop's address)
function browserOf(req, base) {
  const cookies = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const name = part.slice(0, at).trim();
    if (name !== '_fbp' && name !== '_fbc') continue;
    try { cookies[name] = decodeURIComponent(part.slice(at + 1).trim()); } catch { /* not a cookie Meta set */ }
  }
  const clip = (value, length) => String(value || '').slice(0, length);
  return { fbp: clip(cookies._fbp, 200), fbc: clip(cookies._fbc, 300), ip: clip(req.ip, 64), ua: clip(req.get('user-agent'), 400), url: `${String(base || '').replace(/\/+$/, '')}/checkout`.slice(0, 300) };
}

// SHA-256 of a value as Meta asks for it (trimmed, in small letters), or undefined when empty
const hash = (value) => {
  const plain = String(value ?? '').trim().toLowerCase();
  return plain ? crypto.createHash('sha256').update(plain).digest('hex') : undefined;
};
// A phone number as Meta asks for it: digits with the country code (10-digit Indian numbers get 91)
const phoneOf = (value) => {
  const digits = String(value || '').replace(/\D/g, '').replace(/^0+/, '');
  return digits.length === 10 ? `91${digits}` : digits;
};
// A product's id as the shop's product feed gives it (seo.js productFeed), so Meta matches it to
// the catalogue: its code (SKU), else its id (with its size's)
const contentId = (line) => line.sku || (line.variant_id ? `${line.product_id}-${line.variant_id}` : String(line.product_id));

// The Purchase event of a paid order (`items`: its lines), as the Conversions API takes it. The
// customer's details are sent hashed, as Meta asks.
function purchaseEvent(order, items) {
  const browser = order.meta_browser || {};
  const [first, ...rest] = String(order.customer_name || '').trim().split(/\s+/);
  const letters = (value) => String(value || '').replace(/[^a-z]/gi, '');
  const user = {
    em: hash(order.email), ph: hash(phoneOf(order.phone)), fn: hash(first), ln: hash(rest.join(' ')),
    ct: hash(letters(order.city)), st: hash(letters(order.state)), zp: hash(order.pincode), country: hash('in'),
    external_id: order.customer_id ? hash(`${order.store}:${order.customer_id}`) : undefined,
  };
  const user_data = Object.fromEntries(Object.entries(user).filter(([, value]) => value).map(([key, value]) => [key, [value]]));
  if (browser.ip) user_data.client_ip_address = browser.ip;
  if (browser.ua) user_data.client_user_agent = browser.ua;
  if (browser.fbp) user_data.fbp = browser.fbp;
  if (browser.fbc) user_data.fbc = browser.fbc;
  return {
    event_name: 'Purchase',
    event_time: Math.floor(Date.now() / 1000),
    event_id: `purchase-${order.order_no}`,
    action_source: 'website',
    event_source_url: browser.url,
    user_data,
    custom_data: {
      currency: order.currency || 'INR',
      value: Number(((order.total || 0) / 100).toFixed(2)),
      order_id: order.order_no,
      content_type: 'product',
      content_ids: items.map(contentId),
      contents: items.map((line) => ({ id: contentId(line), quantity: line.quantity, item_price: Number(((line.price || 0) / 100).toFixed(2)) })),
      num_items: items.reduce((sum, line) => sum + (line.quantity || 0), 0),
    },
  };
}

// Sends a paid order to Meta, once (orderModel.markPaid). Nothing happens without a pixel ID or a
// token, for an order placed before the shop had its pixel (nothing of the browser was kept), for
// an order paid with test keys, or a second time. { sent, reason }
async function sendPurchase(orderId) {
  const Order = require('../models/orderModel');
  const order = await Order.findById(orderId);
  if (!order || order.payment_status !== 'paid') return { sent: false, reason: 'not paid' };
  if (order.payment_mode === 'test') return { sent: false, reason: 'a test order' };
  if (!order.meta_browser) return { sent: false, reason: 'placed without the pixel' };
  const settings = await Setting.all(order.store);
  const pixel = settings.meta_pixel_id || '';
  const token = tokenFor(order.store);
  if (!PIXEL.test(pixel) || !token) return { sent: false, reason: 'not set up' };
  const claimed = await col('orders').updateOne({ id: order.id, meta_sent: { $exists: false } }, { $set: { meta_sent: now() } });
  if (!claimed.modifiedCount) return { sent: false, reason: 'already sent' };
  const event = purchaseEvent(order, await Order.items(order.id));
  let answer;
  try {
    answer = await call(`${pixel}/events`, { method: 'POST', token, json: { data: [event] } });
  } catch (err) {
    answer = { status: 0, body: { error: { message: err.message } } };
  }
  if (answer.status === 200) return { sent: true };
  // Tried again the next time it is asked for (another payment check)
  await col('orders').updateOne({ id: order.id }, { $unset: { meta_sent: '' } });
  console.error(`Order ${order.order_no}: Meta did not take its purchase: ${reasonOf(answer)}`);
  return { sent: false, reason: reasonOf(answer) };
}

// The same without holding up whatever marked the order paid
function purchaseLater(orderId) {
  sendPurchase(orderId).catch((err) => console.error(`Order ${orderId}: could not send its purchase to Meta: ${err.message}`));
}

module.exports = { PIXEL, pixelId, state, check, browserOf, purchaseEvent, sendPurchase, purchaseLater, contentId, tokenName };
