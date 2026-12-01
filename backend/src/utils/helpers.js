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

// Slug for `name` that `isTaken(slug)` says is free: "seeds", "seeds-2", "seeds-3", ...
function uniqueSlug(name, isTaken) {
  const base = slugify(name);
  let slug = base;
  for (let n = 2; isTaken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// (Payment return links: see storeUrl in config/sites.js)

const ORDER_STATUSES = ['awaiting_payment', 'processing', 'shipped', 'delivered', 'cancelled'];

module.exports = { toMinor, slugify, uniqueSlug, text, EMAIL, ORDER_STATUSES };
