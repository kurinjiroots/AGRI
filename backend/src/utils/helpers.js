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

// Slug for `name` that `isTaken(slug)` (which may look in the database) says is free:
// "seeds", "seeds-2", "seeds-3", ...
async function uniqueSlug(name, isTaken) {
  const base = slugify(name);
  let slug = base;
  for (let n = 2; await isTaken(slug); n++) slug = `${base}-${n}`;
  return slug;
}

// `text` matched whole and ignoring case, as a MongoDB pattern ("Bayer" finds "bayer")
const exactly = (text) => ({ $regex: `^${String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}$`, $options: 'i' });
// `text` found anywhere, ignoring case (as SQL's LIKE '%text%')
const containing = (text) => ({ $regex: String(text).replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' });

const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// (Payment return links: see storeUrl in config/sites.js)

// How an order goes: awaiting payment (an online payment not made yet) → processing ("Order
// placed": paid, waiting for the shop to approve it) → ready ("Ready for shipment": approved) →
// shipped (its parcels are on their way) → delivered. It can be cancelled at any step.
const ORDER_STATUSES = ['awaiting_payment', 'processing', 'ready', 'shipped', 'delivered', 'cancelled'];

module.exports = { toMinor, slugify, uniqueSlug, exactly, containing, text, EMAIL, ORDER_STATUSES };
