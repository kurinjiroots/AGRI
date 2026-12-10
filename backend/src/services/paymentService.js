// Card payment providers. Each one exposes:
//   create(order, items, baseUrl, mode) -> { ref, url }   start a hosted payment page
//   check(order, mode)                  -> { paid, note } ask the provider whether the order is
//                                                          paid; `note` says why not, for the admin
//   cancel(order, mode)  (Razorpay only)                  close the payment page
// `mode` is 'test' or 'live': which of the gateway's keys to use (Razorpay's; the others have one),
// and after it `account`: whose keys (Razorpay's; see below).
// Payment status is always confirmed by asking the provider directly, never from data the
// browser or a webhook sends us.
const Setting = require('../models/settingModel');
const { isStore } = require('../config/sites');

const PROVIDER = (process.env.PAYMENT_PROVIDER || 'mock').trim().toLowerCase();

// Razorpay's two key pairs, from the Razorpay dashboard (Account & Settings › API keys):
//   RAZORPAY_TEST_KEY_ID, RAZORPAY_TEST_KEY_SECRET   test keys (rzp_test_…): no real money moves
//   RAZORPAY_LIVE_KEY_ID, RAZORPAY_LIVE_KEY_SECRET   live keys (rzp_live_…): real payments
// The admin chooses which are used (Settings › Online orders). A pair under the older names
// RAZORPAY_KEY_ID and RAZORPAY_KEY_SECRET (or RAZOR_PAY_…) counts as test or live keys by what its
// key id starts with, unless that mode has its own pair.
//
// Each shop can have a Razorpay account of its own (asked for on 10 Dec 2026: "need to maintain
// separate payment gateway and shipping for agro"): its keys under the same names with the shop in
// front, AGRO_RAZORPAY_TEST_KEY_ID, AGRO_RAZORPAY_TEST_KEY_SECRET, AGRO_RAZORPAY_LIVE_KEY_ID and
// AGRO_RAZORPAY_LIVE_KEY_SECRET for the Agro shop (HILLS_… for Kurinji Roots). Once a shop has any
// key of its own it only ever uses its own, so its money never goes to the other account; a shop
// with none uses the keys above. Whose keys a payment is made with is its `account`: the shop's
// ('agro', 'hills') or 'shared' (the keys above). An order remembers it, and is checked with them.
const env = (...names) => names.map((name) => String(process.env[name] || '').trim()).find(Boolean) || '';
const olderPair = () => ({
  id: env('RAZORPAY_KEY_ID', 'RAZOR_PAY_KEY_ID', 'RAZOR_PAY_KEY'),
  secret: env('RAZORPAY_KEY_SECRET', 'RAZOR_PAY_KEY_SECRET', 'RAZOR_PAY_SECRET'),
  names: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
});
const modeOfKey = (id) => (id.startsWith('rzp_live_') ? 'live' : 'test');
const MODES = ['test', 'live'];
const SHARED = 'shared';
// The names of a mode's two keys: the shared ones, or a shop's own (AGRO_RAZORPAY_…)
const namesOf = (mode, account = SHARED) => {
  const prefix = account === SHARED ? '' : `${account.toUpperCase()}_`;
  return [`${prefix}RAZORPAY_${mode.toUpperCase()}_KEY_ID`, `${prefix}RAZORPAY_${mode.toUpperCase()}_KEY_SECRET`];
};
// Whose keys a shop's payments are made with: its own once it has any, else the shared ones
const accountOf = (store) => (isStore(store) && MODES.some((mode) => namesOf(mode, store).some((name) => env(name))) ? store : SHARED);
function razorpayKeys(mode, account = SHARED) {
  const names = namesOf(mode, account);
  const own = { id: env(names[0]), secret: env(names[1]), names };
  if (own.id || own.secret || account !== SHARED) return own;
  const older = olderPair();
  return older.id && modeOfKey(older.id) === mode ? older : own;
}
// What is wrong with a mode's keys, or null when they are there and of the right kind
function razorpayKeyError(mode, account) {
  const { id, secret, names } = razorpayKeys(mode, account);
  const kind = mode === 'live' ? 'live keys (rzp_live_…)' : 'test keys (rzp_test_…)';
  if (!id) return `the ${kind} are not set: ${names[0]} and ${names[1]}`;
  if (!id.startsWith(`rzp_${mode}_`)) return `${names[0]} is not one of Razorpay's ${kind}`;
  if (!secret) return `${names[1]} (the Key Secret that goes with ${names[0]}) is not set`;
  return null;
}
// The key id with the middle hidden, so the admin can tell which keys are in use
const maskKey = (id) => (id ? `${id.slice(0, id.indexOf('_', 4) + 1)}…${id.slice(-4)}` : '');

async function api(url, options) {
  const res = await fetch(url, options);
  const body = await res.json().catch(() => ({}));
  if (!res.ok) {
    const detail = (body.error && body.error.message) || body.message || 'request failed';
    throw new Error(`${PROVIDER} API ${res.status}: ${detail}`);
  }
  return body;
}

// The order page re-checks the payment with the provider when it loads.
const returnUrl = (order, baseUrl) => `${baseUrl}/order/${order.token}`;
// How long a Razorpay payment link takes payments: a little longer than an order waits to be paid
const LINK_EXPIRES_MINUTES = 20;

// Why an order is not paid, in the admin's words
const NOT_STARTED = { paid: false, note: 'The customer has not started paying for this order' };
const EXPIRED = 'The payment link expired without being paid. The customer can pay again from their order page.';
const WRONG_AMOUNT = (name) => ({ paid: false, note: `${name} shows a payment, but not for this order's full amount. Look it up in the ${name} dashboard.` });

const providers = {
  // Test mode: a local page with a "pay" button. No real money moves.
  mock: {
    configError: () => null,
    async create(order, items, baseUrl) {
      return { ref: 'mock-pending', url: `${baseUrl}/pay/mock/${order.token}` };
    },
    async check(order) {
      const paid = order.payment_ref === 'mock-paid';
      return { paid, note: paid ? '' : 'The customer has not paid yet (test payments)' };
    },
  },

  stripe: {
    configError: () => (process.env.STRIPE_SECRET_KEY ? null : 'STRIPE_SECRET_KEY is not set in .env'),
    headers: () => ({ Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }),
    async create(order, items, baseUrl) {
      let lines = items.map((i) => ({
        name: i.unit ? `${i.name} (${i.unit})` : i.name,
        amount: i.price,
        quantity: i.quantity,
      }));
      if (order.tax > 0 && !order.tax_inclusive) lines.push({ name: order.tax_label || 'Tax', amount: order.tax, quantity: 1 });
      if (order.shipping > 0) lines.push({ name: 'Delivery', amount: order.shipping, quantity: 1 });
      // Stripe lines cannot be negative: with a discount code the order is one line of its total
      if (order.discount > 0) lines = [{ name: `Order ${order.order_no} (with ${order.coupon_code || 'discount'})`, amount: order.total, quantity: 1 }];

      const params = new URLSearchParams({
        mode: 'payment',
        client_reference_id: order.token,
        customer_email: order.email,
        success_url: returnUrl(order, baseUrl),
        cancel_url: returnUrl(order, baseUrl),
      });
      lines.forEach((line, n) => {
        params.set(`line_items[${n}][quantity]`, line.quantity);
        params.set(`line_items[${n}][price_data][currency]`, order.currency.toLowerCase());
        params.set(`line_items[${n}][price_data][unit_amount]`, line.amount);
        params.set(`line_items[${n}][price_data][product_data][name]`, line.name);
      });

      const session = await api('https://api.stripe.com/v1/checkout/sessions', {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/x-www-form-urlencoded' },
        body: params,
      });
      return { ref: session.id, url: session.url };
    },
    async check(order) {
      if (!order.payment_ref) return NOT_STARTED;
      const session = await api(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order.payment_ref)}`, {
        headers: this.headers(),
      });
      if (session.payment_status === 'paid' && session.amount_total === order.total) return { paid: true, note: '' };
      if (session.payment_status === 'paid') return WRONG_AMOUNT('Stripe');
      return { paid: false, note: session.status === 'expired' ? EXPIRED : `The customer has not paid yet (Stripe shows the payment as "${session.status}")` };
    },
  },

  // Razorpay, through a Payment Link: the customer pays on Razorpay's own page (cards, UPI,
  // net banking, wallets) and is sent back to the order. With the test keys no real money moves.
  razorpay: {
    base: (process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1').replace(/\/+$/, ''),
    modes: true,
    configError: (mode, account) => razorpayKeyError(mode, account),
    headers: (mode, account) => {
      const { id, secret } = razorpayKeys(mode, account);
      return { Authorization: 'Basic ' + Buffer.from(`${id}:${secret}`).toString('base64') };
    },
    async create(order, items, baseUrl, mode, account) {
      const phone = String(order.phone || '').replace(/\D/g, '').slice(-10);
      const link = await api(`${this.base}/payment_links`, {
        method: 'POST',
        headers: { ...this.headers(mode, account), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: order.total,
          currency: order.currency,
          // Must be different for every link, and paying again makes a new link for the same order
          reference_id: `${order.order_no || order.id}-${Date.now().toString(36)}`,
          description: `Order ${order.order_no || order.id}`,
          customer: { name: order.customer_name, email: order.email, ...(phone.length === 10 ? { contact: `+91${phone}` } : {}) },
          // The store shows the order itself; Razorpay need not message the customer about the link
          notify: { sms: false, email: false },
          reminder_enable: false,
          notes: { order_token: order.token },
          callback_url: returnUrl(order, baseUrl),
          callback_method: 'get',
          // The order is cancelled once its time to pay is up (orderService), and its link with it;
          // should that not happen, the link stops taking payments by itself soon after
          // (Razorpay allows no less than 15 minutes)
          expire_by: Math.floor(Date.now() / 1000) + LINK_EXPIRES_MINUTES * 60,
        }),
      });
      return { ref: link.id, url: link.short_url };
    },
    // Stops the order's payment link taking payments. Razorpay refuses (throws) for a link that is
    // already paid, expired or cancelled: check() then says which.
    async cancel(order, mode, account) {
      if (!order.payment_ref) return;
      await api(`${this.base}/payment_links/${encodeURIComponent(order.payment_ref)}/cancel`, { method: 'POST', headers: this.headers(mode, account) });
    },
    async check(order, mode, account) {
      if (!order.payment_ref) return NOT_STARTED;
      const link = await api(`${this.base}/payment_links/${encodeURIComponent(order.payment_ref)}`, { headers: this.headers(mode, account) });
      // Paid in full, for this order's amount and currency
      if (link.status === 'paid' && link.amount === order.total && link.amount_paid >= order.total
        && String(link.currency).toUpperCase() === String(order.currency).toUpperCase()) return { paid: true, note: '' };
      const notes = {
        paid: WRONG_AMOUNT('Razorpay').note,
        partially_paid: 'Only part of the amount has been paid. See this payment in the Razorpay dashboard.',
        expired: EXPIRED,
        cancelled: 'The payment link was cancelled, so nothing was paid. The customer can pay again from their order page.',
      };
      return { paid: false, note: notes[link.status] || 'The customer has not paid yet: Razorpay shows the payment link as unpaid.' };
    },
  },

  moyasar: {
    configError: () => (process.env.MOYASAR_SECRET_KEY ? null : 'MOYASAR_SECRET_KEY is not set in .env'),
    headers: () => ({
      Authorization: 'Basic ' + Buffer.from(`${process.env.MOYASAR_SECRET_KEY}:`).toString('base64'),
    }),
    async create(order, items, baseUrl) {
      const invoice = await api('https://api.moyasar.com/v1/invoices', {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: order.total,
          currency: order.currency,
          description: `Order ${order.order_no || order.id}`,
          success_url: returnUrl(order, baseUrl),
          back_url: returnUrl(order, baseUrl),
          callback_url: `${baseUrl}/webhooks/payment`,
          metadata: { order_token: order.token },
        }),
      });
      return { ref: invoice.id, url: invoice.url };
    },
    async check(order) {
      if (!order.payment_ref) return NOT_STARTED;
      const invoice = await api(`https://api.moyasar.com/v1/invoices/${encodeURIComponent(order.payment_ref)}`, {
        headers: this.headers(),
      });
      if (invoice.status === 'paid' && invoice.amount === order.total) return { paid: true, note: '' };
      if (invoice.status === 'paid') return WRONG_AMOUNT('Moyasar');
      return { paid: false, note: `The customer has not paid yet (Moyasar shows the payment as "${invoice.status}")` };
    },
  },
};

const provider = providers[PROVIDER];
if (!provider) {
  throw new Error(`Unknown PAYMENT_PROVIDER "${PROVIDER}". Use one of: ${Object.keys(providers).join(', ')}`);
}

// Order token a webhook notification refers to. Only a lookup hint: the order is still
// verified against the provider before it is marked paid.
function tokenFromWebhook(body) {
  if (!body || typeof body !== 'object') return null;
  const data = body.data || {};
  const candidates = [
    body.metadata && body.metadata.order_token,
    data.metadata && data.metadata.order_token,
    // Razorpay: payload.payment_link.entity.notes.order_token
    body.payload && body.payload.payment_link && body.payload.payment_link.entity && body.payload.payment_link.entity.notes && body.payload.payment_link.entity.notes.order_token,
    data.object && data.object.client_reference_id,
  ];
  return candidates.find((c) => typeof c === 'string' && c.length > 0) || null;
}

// A shop's test or live payments now: the admin's choice for Razorpay (Settings › Online orders,
// each shop its own). The mock provider only pretends, so it is always test; Stripe and Moyasar
// have one key each, taken as live.
async function mode(store) {
  if (PROVIDER === 'mock') return 'test';
  return provider.modes ? Setting.paymentMode(store) : 'live';
}

// Whose keys an order's payment was started with. Orders from before shops could have keys of
// their own were all paid with the shared ones.
const accountOfOrder = (order) => (order.payment_account && order.payment_account !== SHARED && isStore(order.payment_account) ? order.payment_account : SHARED);

// The mode an order's payment was started in, so it is checked with the same keys even after
// the admin switches. Orders from before the switch existed were paid with the older key pair.
function modeOf(order) {
  if (order.payment_mode === 'test' || order.payment_mode === 'live') return order.payment_mode;
  const older = olderPair();
  return older.id ? modeOfKey(older.id) : 'test';
}

// How a shop's gateway is set up, for the admin: the mode in use and, for a gateway with both
// kinds of keys, whose keys the shop uses (`account`: its own or 'shared', `own` true for its
// own) and whether each pair is there ({ key: masked key id, names, error }).
async function status(store) {
  const now = await mode(store);
  const account = provider.modes ? accountOf(store) : SHARED;
  const out = { provider: PROVIDER, mode: now, test: now === 'test', modes: !!provider.modes, account, own: account !== SHARED, configError: provider.configError(now, account) };
  if (provider.modes) {
    for (const each of MODES) out[`${each}Keys`] = { key: maskKey(razorpayKeys(each, account).id), names: namesOf(each, account), error: provider.configError(each, account) };
    // The names a shop's own keys go under, for the admin to add them
    if (isStore(store)) out.ownNames = MODES.flatMap((each) => namesOf(each, store));
  }
  return out;
}

module.exports = {
  PROVIDER,
  MODES,
  SHARED,
  mode,
  modeOf,
  accountOf,
  status,
  // What stops the shop's payments from working in `which` mode (the one in use when left out),
  // or null
  configError: async (store, which) => provider.configError(which || (await mode(store)), provider.modes ? accountOf(store) : SHARED),
  // True while no real money can move in the shop: the mock provider, or test payments
  testMode: async (store) => (await mode(store)) === 'test',
  // Starts a payment for the order in its shop's mode, with its shop's keys; answers
  // { ref, url, mode, account }, the order to keep the last two
  create: async (order, items, baseUrl) => {
    const now = await mode(order.store);
    const account = provider.modes ? accountOf(order.store) : SHARED;
    return { ...(await provider.create(order, items, baseUrl, now, account)), mode: now, account };
  },
  check: (order) => provider.check(order, modeOf(order), accountOfOrder(order)),
  verify: async (order) => (await provider.check(order, modeOf(order), accountOfOrder(order))).paid,
  // Closes the order's payment page so it takes no more payments, where the provider can (Razorpay's
  // link). Throws when the provider refuses, as it does for a link already paid or closed.
  cancel: async (order) => (provider.cancel ? provider.cancel(order, modeOf(order), accountOfOrder(order)) : undefined),
  tokenFromWebhook,
};
