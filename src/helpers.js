function toMinor(value) {
  // "12.50" -> 1250. Returns null for anything that is not a non-negative number.
  const text = String(value ?? '').replace(/,/g, '').trim();
  if (text === '') return null;
  const n = Number(text);
  return Number.isFinite(n) && n >= 0 ? Math.round(n * 100) : null;
}

function slugify(text) {
  return String(text).toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

// Address the customer's browser uses to reach the site, for payment return links.
function baseUrl(req) {
  if (process.env.BASE_URL) return process.env.BASE_URL.replace(/\/+$/, '');
  return req.get('origin') || `${req.protocol}://${req.get('host')}`;
}

const ORDER_STATUSES = ['awaiting_payment', 'processing', 'shipped', 'delivered', 'cancelled'];

module.exports = { toMinor, slugify, text, baseUrl, ORDER_STATUSES };
