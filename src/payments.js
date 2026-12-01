// Card payment providers. Each one exposes:
//   create(order, items, baseUrl) -> { ref, url }   start a hosted payment page
//   verify(order)                 -> boolean        ask the provider whether the order is paid
// Payment status is always confirmed by asking the provider directly, never from data the
// browser or a webhook sends us.

const PROVIDER = (process.env.PAYMENT_PROVIDER || 'mock').toLowerCase();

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

const providers = {
  // Test mode: a local page with a "pay" button. No real money moves.
  mock: {
    configError: () => null,
    async create(order, items, baseUrl) {
      return { ref: 'mock-pending', url: `${baseUrl}/pay/mock/${order.token}` };
    },
    async verify(order) {
      return order.payment_ref === 'mock-paid';
    },
  },

  stripe: {
    configError: () => (process.env.STRIPE_SECRET_KEY ? null : 'STRIPE_SECRET_KEY is not set in .env'),
    headers: () => ({ Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY}` }),
    async create(order, items, baseUrl) {
      const lines = items.map((i) => ({
        name: i.unit ? `${i.name} (${i.unit})` : i.name,
        amount: i.price,
        quantity: i.quantity,
      }));
      if (order.shipping > 0) lines.push({ name: 'Delivery', amount: order.shipping, quantity: 1 });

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
    async verify(order) {
      if (!order.payment_ref) return false;
      const session = await api(`https://api.stripe.com/v1/checkout/sessions/${encodeURIComponent(order.payment_ref)}`, {
        headers: this.headers(),
      });
      return session.payment_status === 'paid' && session.amount_total === order.total;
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
          description: `Order #${order.id}`,
          success_url: returnUrl(order, baseUrl),
          back_url: returnUrl(order, baseUrl),
          callback_url: `${baseUrl}/webhooks/payment`,
          metadata: { order_token: order.token },
        }),
      });
      return { ref: invoice.id, url: invoice.url };
    },
    async verify(order) {
      if (!order.payment_ref) return false;
      const invoice = await api(`https://api.moyasar.com/v1/invoices/${encodeURIComponent(order.payment_ref)}`, {
        headers: this.headers(),
      });
      return invoice.status === 'paid' && invoice.amount === order.total;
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
    data.object && data.object.client_reference_id,
  ];
  return candidates.find((c) => typeof c === 'string' && c.length > 0) || null;
}

module.exports = {
  PROVIDER,
  configError: () => provider.configError(),
  create: (order, items, baseUrl) => provider.create(order, items, baseUrl),
  verify: (order) => provider.verify(order),
  tokenFromWebhook,
};
