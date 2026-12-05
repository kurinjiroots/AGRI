// What delivery costs, and whether an order can be delivered at all.
// Two ways, chosen under Settings › Shipping in the admin panel:
//   flat        the fixed fee from the settings, everywhere
//   shiprocket  Shiprocket's live rate to the customer's pincode; pincodes no courier serves are refused
// "Free delivery over" applies either way, and so does free delivery within the PIN code a
// parcel is sent from (sentWithin).
//
// With live rates, an order travels as one parcel per pickup point (pickupModel): each product
// ships from the point chosen for it, or its owner's main one; the shop's own products from the
// shop's points (set with the house account in the seller panel), a seller's from that seller's. Every parcel is priced by
// Shiprocket for its own route and weight, from its pickup PIN code to the customer's, and the
// order's delivery charge is what its parcels cost together. A parcel with no pickup PIN code (an
// owner who has not added a pickup point yet) is never given a made-up price: it cannot be
// delivered until one is added (asked for on 3 Dec 2026: "all need to check with Shiprocket").
const shiprocket = require('./shiprocketService');
const Seller = require('../models/sellerModel');
const Pickup = require('../models/pickupModel');

const PINCODE = /^\d{6}$/;

// The weight of a cart, in grams: each product's own weight, or the store's usual one
const weightOf = (lines, settings) => lines.reduce((sum, line) => sum + (line.product.weight || settings.default_weight) * line.qty, 0);

const usesShiprocket = (settings) => settings.delivery_mode === 'shiprocket';

// A pickup point as a parcel's origin. `point` is the point's own name ("Ooty factory"), `name`
// the shop's or seller's; `location` is the shop's name for it in Shiprocket.
const originOf = (point, sellerId, name) => ({
  key: `pickup-${point.id}`, pickup_id: point.id, seller_id: sellerId, name, point: point.name, location: point.location || '',
  pincode: point.pincode, city: point.city || '', state: point.state || '',
});

// Where the shop's own products are sent from when the shop has no pickup point at all: the
// settings' pickup address (empty until one is set)
const shopOrigin = (settings) => ({
  key: 'shop', pickup_id: null, seller_id: null, name: settings.store_name, point: '', location: settings.pickup_location || '',
  pincode: settings.pickup_pincode || '', city: settings.pickup_city || '', state: settings.pickup_state || '',
});

// Where one product is sent from. `product` needs seller_id, store and pickup_id; `cache` keeps
// the points and sellers already looked up.
async function fromOf(product, settings, cache) {
  const sellerId = product.seller_id || null;
  if (sellerId) {
    if (!cache.sellers.has(sellerId)) cache.sellers.set(sellerId, await Seller.findById(sellerId));
    const seller = cache.sellers.get(sellerId);
    const point = await Pickup.forProduct(product, cache.points);
    if (seller && point && PINCODE.test(point.pincode)) return originOf(point, seller.id, seller.name);
    // A seller without a pickup point yet: no PIN code to work delivery out from, so their
    // products cannot be delivered until they add one (never priced from somewhere else)
    return { key: `seller-${sellerId}`, pickup_id: null, seller_id: sellerId, name: seller ? seller.name : '', point: '', location: '', pincode: '', city: '', state: '' };
  }
  const point = await Pickup.forProduct(product, cache.points);
  return point ? originOf(point, null, settings.store_name) : shopOrigin(settings);
}

// The cart's lines grouped by the pickup point they are sent from: [{ from, lines }], the shop's
// own first, then the sellers'
async function parcelsOf(lines, settings) {
  const groups = new Map();
  const cache = { points: new Map(), sellers: new Map() };
  for (const line of lines) {
    const from = await fromOf(line.product, settings, cache);
    if (!groups.has(from.key)) groups.set(from.key, { from, lines: [] });
    groups.get(from.key).lines.push(line);
  }
  const rank = (from) => (from.seller_id ? 1 : 0);
  return [...groups.values()].sort((a, b) => rank(a.from) - rank(b.from));
}

// Delivery within the PIN code a parcel is sent from is free, in both shops and whatever the
// order comes to (asked for on 5 Dec 2026: "free delivery for shipping to same pincode")
const sentWithin = (from, to) => PINCODE.test(from.pincode || '') && from.pincode === to;

// With the fixed fee: free when everything in the order is sent from the customer's own PIN code
async function allSentWithin(lines, settings, to) {
  if (!PINCODE.test(to)) return false;
  try {
    return (await parcelsOf(lines, settings)).every(({ from }) => sentWithin(from, to));
  } catch {
    return false;
  }
}

// A parcel sent within the customer's own PIN code: free, and delivered even where no courier
// goes (the shop can take it itself). Couriers are still asked, for when it arrives and what
// sending it would have cost.
async function localRate(from, to, grams) {
  let live = { serviceable: false };
  try { live = await shiprocket.serviceability(from.pincode, to, grams); } catch { /* not needed to deliver it */ }
  if (live.serviceable) return { ...live, charge: 0, cost: live.charge };
  return { serviceable: true, charge: 0, cost: 0, courier: '', etd: '', days: null, options: 0, city: from.city, state: from.state };
}

// What one parcel holds, for showing: "2 × Wild Hill Honey (500 g)"
const contents = (lines) => lines.map((line) => ({ name: line.product.name, unit: line.product.unit || '', qty: line.qty, weight: (line.product.weight || 0) * line.qty }));

// Quotes delivery for a cart. Answers:
//   { charge, serviceable: true, … }             the price (0 when free), with courier and etd when live
//   { charge: null, pending: true }               live rates are on, but there is no pincode yet
//   { charge: null, serviceable: false, message }  nobody delivers to that pincode
// Every answer also says how free delivery works (free_over, free) and the weight in grams.
// With live rates and a pincode it adds `parcels`: for each place the order is sent from,
// { from: { name, pincode, city, state, seller_id }, items, weight, charge, courier, etd, days,
// options, serviceable }, and `to`: { pincode, city, state }. `charge` and `etd` / `days` are then
// for the whole order: the parcels' charges added up, and the latest arrival.
// A parcel sent within the customer's own PIN code is free (`local` on the parcel; on the whole
// quote when every parcel is), with `cost` what a courier would have charged for it.
// If Shiprocket cannot be reached the fixed fee is used, so the store keeps selling.
async function quote({ subtotal, lines, pincode }, settings) {
  const free = subtotal === 0 || (settings.free_shipping_over > 0 && subtotal >= settings.free_shipping_over);
  const weight = weightOf(lines, settings);
  const rule = { free, free_over: settings.free_shipping_over || 0, weight };
  const flat = { ...rule, charge: free ? 0 : settings.shipping_fee, serviceable: true };
  const to = String(pincode || '').trim();
  // The fixed fee, unless everything is sent from the customer's own PIN code
  const fixed = async () => (lines.length && await allSentWithin(lines, settings, to) ? { ...flat, charge: 0, local: true } : flat);
  if (!usesShiprocket(settings) || !lines.length) return fixed();

  if (!to) return { ...rule, charge: null, pending: true };
  if (!PINCODE.test(to)) return { ...rule, charge: null, serviceable: false, pincode: to, message: 'Enter a valid 6-digit PIN code' };

  try {
    const parcels = [];
    for (const { from, lines: held } of await parcelsOf(lines, settings)) {
      const grams = weightOf(held, settings);
      const local = sentWithin(from, to);
      // No pickup PIN code to price this parcel from: it cannot be delivered yet (`unset`)
      const live = !PINCODE.test(from.pincode || '') ? { serviceable: false, unset: true }
        : local ? await localRate(from, to, grams) : await shiprocket.serviceability(from.pincode, to, grams);
      parcels.push({
        from: { name: from.name, point: from.point, pickup_id: from.pickup_id, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
        items: contents(held), weight: grams, serviceable: live.serviceable,
        ...(live.serviceable ? { charge: live.charge, cost: live.cost ?? live.charge, courier: live.courier, etd: live.etd, days: live.days, options: live.options ?? 1 } : {}),
        ...(local ? { local: true } : {}),
        ...(live.unset ? { unset: true } : {}),
        _city: live.city, _state: live.state,
      });
    }
    const where = parcels.find((p) => p._city) || {};
    const destination = { pincode: to, city: where._city || '', state: where._state || '' };
    for (const parcel of parcels) { delete parcel._city; delete parcel._state; }

    const unset = parcels.filter((p) => p.unset);
    if (unset.length) {
      const names = unset.flatMap((p) => p.items.map((i) => i.name)).join(', ');
      return { ...rule, charge: null, serviceable: false, pincode: to, to: destination, parcels, unset: true, message: `Sorry, ${names} cannot be delivered yet. Please check again soon.` };
    }
    const refused = parcels.filter((p) => !p.serviceable);
    if (refused.length) {
      // Only part of the order cannot go there: say which products, and from where
      const what = refused.length === parcels.length ? '' : ` ${refused.flatMap((p) => p.items.map((i) => i.name)).join(', ')} (sent from ${refused.map((p) => p.from.city || p.from.pincode).join(', ')})`;
      return { ...rule, charge: null, serviceable: false, pincode: to, to: destination, parcels, message: `Sorry, we cannot deliver${what} to ${to} yet` };
    }
    // The order arrives when its last parcel does
    const last = parcels.reduce((a, b) => ((b.days || 0) > (a.days || 0) ? b : a));
    const charged = parcels.reduce((sum, p) => sum + p.charge, 0);
    const cost = parcels.reduce((sum, p) => sum + p.cost, 0);
    return {
      ...rule, charge: free ? 0 : charged, cost, serviceable: true, pincode: to, to: destination, parcels,
      ...(parcels.every((p) => p.local) ? { local: true } : {}),
      courier: parcels.length === 1 ? parcels[0].courier : '', etd: last.etd, days: last.days,
    };
  } catch (err) {
    console.error('Shiprocket rate check failed, using the fixed delivery fee:', err.message);
    return { ...(await fixed()), pincode: to, fallback: true };
  }
}

module.exports = { quote, weightOf, usesShiprocket, parcelsOf, fromOf, PINCODE };
