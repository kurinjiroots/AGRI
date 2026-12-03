// Card payment providers. Each one exposes:
//   create(order, items, baseUrl) -> { ref, url }   start a hosted payment page
//   check(order)                  -> { paid, note } ask the provider whether the order is paid;
//                                                    `note` says why not, for the admin
// Payment status is always confirmed by asking the provider directly, never from data the
// browser or a webhook sends us.

const PROVIDER = (process.env.PAYMENT_PROVIDER || 'mock').trim().toLowerCase();

// Razorpay's key pair. The names with RAZOR_PAY_ are accepted too, as some .env files use them.
const razorpayKeyId = () => (process.env.RAZORPAY_KEY_ID || process.env.RAZOR_PAY_KEY_ID || process.env.RAZOR_PAY_KEY || '').trim();
const razorpayKeySecret = () => (process.env.RAZORPAY_KEY_SECRET || process.env.RAZOR_PAY_KEY_SECRET || process.env.RAZOR_PAY_SECRET || '').trim();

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
  // net banking, wallets) and is sent back to the order. Keys from the Razorpay dashboard under
  // Account & Settings → API Keys. With test keys (rzp_test_…) no real money moves.
  razorpay: {
    base: (process.env.RAZORPAY_API_URL || 'https://api.razorpay.com/v1').replace(/\/+$/, ''),
    configError: () => {
      if (!razorpayKeyId()) return 'RAZORPAY_KEY_ID is not set in .env';
      if (!razorpayKeySecret()) return 'RAZORPAY_KEY_SECRET (the Key Secret that goes with your Razorpay Key Id) is not set in .env';
      return null;
    },
    testMode: () => razorpayKeyId().startsWith('rzp_test_'),
    headers: () => ({
      Authorization: 'Basic ' + Buffer.from(`${razorpayKeyId()}:${razorpayKeySecret()}`).toString('base64'),
    }),
    async create(order, items, baseUrl) {
      const phone = String(order.phone || '').replace(/\D/g, '').slice(-10);
      const link = await api(`${this.base}/payment_links`, {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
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
        }),
      });
      return { ref: link.id, url: link.short_url };
    },
    async check(order) {
      if (!order.payment_ref) return NOT_STARTED;
      const link = await api(`${this.base}/payment_links/${encodeURIComponent(order.payment_ref)}`, { headers: this.headers() });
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

module.exports = {
  PROVIDER,
  configError: () => provider.configError(),
  // True while no real money can move: the mock provider, or a gateway's test keys
  testMode: () => PROVIDER === 'mock' || (typeof provider.testMode === 'function' && provider.testMode()),
  create: (order, items, baseUrl) => provider.create(order, items, baseUrl),
  check: (order) => provider.check(order),
  verify: async (order) => (await provider.check(order)).paid,
  tokenFromWebhook,
};
