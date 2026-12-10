// Where parcels are picked up from (asked for on 3 Dec 2026: one seller may send from several
// places). The shop has its own pickup points in each shop (`seller_id: null`, `store`), set in the
// seller panel with the shop's own (house) account; each seller has theirs (`seller_id`, no store),
// set in the seller panel or under Sellers in the admin panel. Each list has one main point (`is_default`).
//
// Every product ships from one of its owner's points (the product's `pickup_id`, chosen in the
// product form; none means the main one), and an order travels as one parcel per point
// (shippingService.parcelsOf), each booked with the courier from its own place.
//
// The main point is also copied to where the rest of the store reads a single pickup address from:
// the shop's settings (pickup_pincode, pickup_location, pickup_city, pickup_state) and the seller's
// record (pickup_pincode, pickup_city, pickup_state). An owner without points has those emptied.
const { col, nextId, now } = require('../config/db');
const Setting = require('./settingModel');
const { text } = require('../utils/helpers');
const { SHOPS } = require('../config/sites');

const P = () => col('pickups');
const PINCODE = /^\d{6}$/;
// The shops this app runs (both, or the one it runs: config/sites.js)
const STORES = SHOPS;

// Whose list: the shop's in one shop ({ sellerId: null, store }) or a seller's ({ sellerId })
const shopOf = (store) => ({ sellerId: null, store });
const sellerOf = (sellerId) => ({ sellerId, store: null });
const filterOf = (owner) => (owner.sellerId ? { seller_id: owner.sellerId } : { seller_id: null, store: owner.store });
// The list a product's points come from
const ownerOfProduct = (product) => (product.seller_id ? sellerOf(product.seller_id) : shopOf(product.store || 'agro'));

const shown = (point) => {
  if (!point) return null;
  const { _id, ...rest } = point; // eslint-disable-line no-unused-vars
  return rest;
};

// The owner's points, the main one first
const list = async (owner) => (await P().find(filterOf(owner)).sort({ is_default: -1, id: 1 }).toArray()).map(shown);
const findOwned = async (id, owner) => shown(await P().findOne({ id: Number(id), ...filterOf(owner) }));
const mainOf = async (owner) => (await list(owner))[0] || null;

// Reads a point from a form: { values, errors }. The shop's points also have the name of the same
// address in its Shiprocket account (`location`), which a courier booking needs.
function read(body, { shop = false } = {}) {
  const values = {
    name: text(body.name, 60),
    address: text(body.address, 200),
    pincode: text(body.pincode, 10).replace(/\s+/g, ''),
    city: text(body.city, 80),
    state: text(body.state, 80),
    location: shop ? text(body.location, 60) || 'Primary' : '',
    is_default: body.is_default === true || body.is_default === '1' || body.is_default === 1,
  };
  const errors = {};
  if (values.name.length < 2) errors.name = 'Give this pickup point a name, e.g. Ooty factory';
  if (!PINCODE.test(values.pincode)) errors.pincode = 'Enter the 6-digit PIN code parcels are picked up from';
  if (values.city.length < 2) errors.city = 'Enter the town or city';
  if (values.state.length < 2) errors.state = 'Enter the state';
  return { values, errors };
}

// Copies the main point to the single pickup address the rest of the store reads
async function mirror(owner) {
  const main = await mainOf(owner);
  if (owner.sellerId) {
    await col('sellers').updateOne({ id: owner.sellerId }, { $set: { pickup_pincode: main ? main.pincode : '', pickup_city: main ? main.city : '', pickup_state: main ? main.state : '' } });
    return;
  }
  await Setting.set('pickup_pincode', main ? main.pincode : '', owner.store);
  await Setting.set('pickup_city', main ? main.city : '', owner.store);
  await Setting.set('pickup_state', main ? main.state : '', owner.store);
  if (main) await Setting.set('pickup_location', main.location || 'Primary', owner.store);
}

// Makes sure exactly one point is the main one (when the owner has any)
async function settleDefault(owner) {
  if (await P().countDocuments({ ...filterOf(owner), is_default: 1 })) return;
  const [first] = await P().find(filterOf(owner)).sort({ id: 1 }).limit(1).toArray();
  if (first) await P().updateOne({ id: first.id }, { $set: { is_default: 1 } });
}

// Saves a new point, or changes the owner's point `id`. Making it the main one takes that role from
// the one that had it. Answers the saved point.
async function save(owner, id, v) {
  if (v.is_default) await P().updateMany(filterOf(owner), { $set: { is_default: 0 } });
  const values = { name: v.name, address: v.address || '', pincode: v.pincode, city: v.city, state: v.state, location: v.location || '', is_default: v.is_default ? 1 : 0 };
  if (id) {
    await P().updateOne({ id: Number(id), ...filterOf(owner) }, { $set: values });
  } else {
    id = await nextId('pickups');
    await P().insertOne({ id, seller_id: owner.sellerId || null, store: owner.sellerId ? null : owner.store, ...values, created_at: now() });
  }
  await settleDefault(owner);
  await mirror(owner);
  return findOwned(id, owner);
}

// Deletes the owner's point `id`. Its products ship from the main point from then on. Answers how
// many products that moved.
async function remove(owner, id) {
  await P().deleteOne({ id: Number(id), ...filterOf(owner) });
  const moved = (await col('products').updateMany({ pickup_id: Number(id) }, { $set: { pickup_id: null } })).modifiedCount;
  await settleDefault(owner);
  await mirror(owner);
  return moved;
}

// Every product needs a pickup point to be sent from, as its delivery is worked out from that
// point's PIN code to the customer's (asked for on 3 Dec 2026)
const hasAny = async (owner) => (await P().countDocuments(filterOf(owner))) > 0;

// Why the owner's point cannot be deleted, or null: the last one stays while the owner has products
async function keepLast(owner) {
  if ((await P().countDocuments(filterOf(owner))) > 1) return null;
  const products = await col('products').countDocuments(filterOf(owner));
  return products ? 'Keep at least one pickup point while there are products: their delivery is worked out from its PIN code. Add the new place first, then delete this one.' : null;
}

// A pickup point chosen in a product form: null for the main one, the point's id when it is one of
// the owner's, or an error
async function readChoice(value, owner) {
  if (value === undefined || value === null || String(value).trim() === '') return { pickupId: null };
  const point = await findOwned(Number(value), owner);
  return point ? { pickupId: point.id } : { error: 'Choose one of the pickup points listed' };
}

// The point a product ships from: the one chosen for it, else its owner's main point, else null
// (an owner without points). `cache` (a Map) saves looking the same list up twice.
async function forProduct(product, cache = new Map()) {
  const owner = ownerOfProduct(product);
  const key = owner.sellerId ? `seller-${owner.sellerId}` : `shop-${owner.store}`;
  if (!cache.has(key)) cache.set(key, await list(owner));
  const points = cache.get(key);
  return points.find((p) => p.id === Number(product.pickup_id)) || points[0] || null;
}

// The single pickup address an older form still sends (the seller's own, or a seller saved under
// Sellers) becomes the main point: changed if there is one, made if not. Empty fields change nothing.
async function setMainFromFields(owner, fields) {
  if (!PINCODE.test(fields.pickup_pincode || '')) return null;
  const main = await mainOf(owner);
  const location = owner.sellerId ? '' : fields.pickup_location || (main && main.location) || 'Primary';
  const values = { name: main ? main.name : 'Main', address: main ? main.address : '', location, pincode: fields.pickup_pincode, city: fields.pickup_city || '', state: fields.pickup_state || '', is_default: true };
  return save(owner, main ? main.id : null, values);
}

// Pickup addresses from before the points: the shop's (each shop's settings) and each seller's
// become a "Main" point. Runs at every start; makes nothing once every address has its point.
async function fromSingleAddresses() {
  let made = 0;
  for (const store of STORES) {
    const s = await Setting.all(store);
    if (PINCODE.test(s.pickup_pincode || '') && !(await P().countDocuments(filterOf(shopOf(store))))) {
      await save(shopOf(store), null, { name: 'Main', pincode: s.pickup_pincode, city: s.pickup_city || '', state: s.pickup_state || '', location: s.pickup_location || 'Primary', is_default: true });
      made += 1;
    }
  }
  for (const seller of await col('sellers').find({ pickup_pincode: PINCODE }, { projection: { id: 1, pickup_pincode: 1, pickup_city: 1, pickup_state: 1 } }).toArray()) {
    if (await P().countDocuments({ seller_id: seller.id })) continue;
    await save(sellerOf(seller.id), null, { name: 'Main', pincode: seller.pickup_pincode, city: seller.pickup_city || '', state: seller.pickup_state || '', is_default: true });
    made += 1;
  }
  return made;
}

module.exports = { PINCODE, shopOf, sellerOf, ownerOfProduct, list, findOwned, mainOf, read, save, remove, hasAny, keepLast, readChoice, forProduct, setMainFromFields, fromSingleAddresses, mirror };
