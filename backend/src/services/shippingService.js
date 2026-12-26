// What delivery costs, and whether an order can be delivered at all.
// The way is chosen for each shop under Settings › Shipping in the admin panel:
//   flat        the fixed fee from the settings, everywhere
//   shiprocket  Shiprocket's live rate to the customer's pincode, from the shop's couriers (pincodes
//               none of them serves are refused)
//   delhivery   the same with Delhivery, booked directly (partnerService)
//   shadowfax   the same with Shadowfax, booked directly
//   cheapest    the cheaper of Delhivery and Shadowfax for each parcel (partnerService.cheapest): the
//               parcel remembers which (`partner`), and its order's page books that one first
// "Free delivery over" applies either way, and so does free delivery within the PIN code a
// parcel is sent from (sentWithin). Products the store takes out of free delivery (excludedFrom)
// are charged for either way.
//
// With live rates, an order travels as one parcel per pickup point (pickupModel): each product
// ships from the point chosen for it, or its owner's main one; the shop's own products from the
// shop's points (set with the house account in the seller panel), a seller's from that seller's. Every parcel is priced by
// Shiprocket for its own route and weight, from its pickup PIN code to the customer's, and the
// order's delivery charge is what its parcels cost together. A parcel with no pickup PIN code (an
// owner who has not added a pickup point yet) is never given a made-up price: it cannot be
// delivered until one is added (asked for on 3 Dec 2026: "all need to check with Shiprocket").
const shiprocket = require('./shiprocketService');
const partners = require('./partnerService');
const Seller = require('../models/sellerModel');
const Pickup = require('../models/pickupModel');

const PINCODE = /^\d{6}$/;

// The weight of a cart, in grams: each product's own weight, or the store's usual one
const weightOf = (lines, settings) => lines.reduce((sum, line) => sum + (line.product.weight || settings.default_weight) * line.qty, 0);

// Live rates: the courier's charge to the customer's PIN code, from Shiprocket or from a delivery
// partner booked directly (partnerService: Delhivery's or Shadowfax's own charges, or the cheaper
// of them), whichever the shop charges by (Settings › Shipping)
// `pins`: the PIN code each courier collects the parcel from, when not the parcel's own ({ <courier>:
// pincode }: the shop's pickup point for that courier, Settings › Shipping › courier_points).
const usesLiveRates = (settings) => settings.delivery_mode === 'shiprocket' || partners.isMode(settings.delivery_mode);
function carrierOf(settings, pins = {}) {
  if (settings.delivery_mode === partners.CHEAPEST) return partners.cheapest(settings.store, pins);
  const key = partners.isPartner(settings.delivery_mode) ? settings.delivery_mode : 'shiprocket';
  const service = key === 'shiprocket' ? shiprocket.of(settings.store) : partners.of(key, settings.store);
  return pins[key] ? { ...service, serviceability: (from, to, grams) => service.serviceability(pins[key], to, grams) } : service;
}

// The pickup point each courier collects the shop's own parcels from, when the shop has chosen one
// for it (Settings › Shipping, courier_points): { <courier>: the point, as originOf }
async function courierPoints(settings) {
  const chosen = settings.courier_points || {};
  if (!Object.keys(chosen).length) return {};
  const points = await Pickup.list(Pickup.shopOf(settings.store));
  const out = {};
  for (const [key, id] of Object.entries(chosen)) {
    const point = points.find((p) => p.id === id);
    if (point && PINCODE.test(point.pincode || '')) out[key] = originOf(point, null, settings.store_name);
  }
  return out;
}
// For a parcel sent from `from`: the PIN code each courier collects it from, when not `from`'s own (the
// shop's parcels only: a seller's courier collects from the seller)
const pinsFor = (from, points) => (from.seller_id ? {} : Object.fromEntries(Object.entries(points).map(([key, point]) => [key, point.pincode])));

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

// Products the store has taken out of free delivery (admin › Products › a product › Free
// delivery off: heavy rolls, say). Their delivery is always charged: over the free-delivery
// amount, and within the PIN code they are sent from too. They do not count towards the
// free-delivery amount either (asked for on 5 Dec 2026).
const excludedFrom = (product) => !!product.no_free_delivery;
// What a cart line comes to after its share of a discount code (a product page has no discount)
const valueOf = (line) => (line.total ?? line.product.price * line.qty) - (line.discount || 0);
const namesOf = (lines) => [...new Set(lines.map((line) => line.product.name))];

// A parcel sent within the customer's own PIN code: free, and delivered even where no courier
// goes (the shop can take it itself). Couriers are still asked, for when it arrives and what
// sending it would have cost.
async function localRate(from, to, grams, settings, pins = {}) {
  let live = { serviceable: false };
  try { live = await carrierOf(settings, pins).serviceability(from.pincode, to, grams); } catch { /* not needed to deliver it */ }
  if (live.serviceable) return { ...live, charge: 0, cost: live.charge };
  return { serviceable: true, charge: 0, cost: 0, courier: '', etd: '', days: null, options: 0, city: from.city, state: from.state };
}

// What a courier charges for part of a parcel (the products that are never delivered free),
// or the fixed fee where no courier goes (the shop takes it itself)
async function partRate(from, to, grams, settings, pins = {}) {
  try {
    const live = await carrierOf(settings, pins).serviceability(from.pincode, to, grams);
    if (live.serviceable) return live.charge;
  } catch { /* the fixed fee, as below */ }
  return settings.shipping_fee;
}

// What one parcel holds, for showing: "2 × Wild Hill Honey (500 g)"
const contents = (lines) => lines.map((line) => ({ name: line.product.name, unit: line.product.unit || '', qty: line.qty, weight: (line.product.weight || 0) * line.qty }));

// Why a customer's orders are delivered free whatever they come to: 'everyone' (the shop's free
// delivery on every order, Settings › Shipping) or 'customer' (given to them on their page in the
// admin, customerModel.setFreeDelivery); null when neither. Products always charged still are.
const freeFor = (settings, customer) => (settings.free_delivery_all ? 'everyone' : customer && customer.free_delivery ? 'customer' : null);

// Quotes delivery for a cart. Answers:
//   { charge, serviceable: true, … }             the price (0 when free), with courier and etd when live
//   { charge: null, pending: true }               live rates are on, but there is no pincode yet
//   { charge: null, serviceable: false, message }  nobody delivers to that pincode
// Every answer also says how free delivery works (free_over, free, and free_goods: what counts
// towards it), the weight in grams, and `excluded`: the names of the products in the cart that
// are never delivered free, when there are any.
// With live rates and a pincode it adds `parcels`: for each place the order is sent from,
// { from: { name, pincode, city, state, seller_id }, items, weight, charge, cost, courier, etd,
// days, options, serviceable, and with the cheaper of the partners `partner` (the cheaper one's key)
// and `compared` (what each asked) }, and `to`: { pincode, city, state }. A parcel's `charge` is what
// the customer pays for it, `cost` what the courier charges; the order's `charge` is the parcels'
// charges added up, and `etd` / `days` its latest arrival.
// A parcel that would be free (over the free-delivery amount, or sent within the customer's own
// PIN code: `local`) is charged only for the products in it that are never delivered free.
// If the courier cannot be reached the fixed fee is used, so the store keeps selling.
// `settings` are the shop's (Setting.all(store)): its delivery charges, and its Shiprocket account.
// `freeFor` (freeFor below): the order is delivered free whatever it comes to, as over the
// free-delivery amount; the answer says why (`free_for`).
async function quote({ subtotal, lines, pincode, freeFor: given = null }, settings) {
  const out = lines.filter((line) => excludedFrom(line.product));
  const freeGoods = Math.max(0, subtotal - out.reduce((sum, line) => sum + valueOf(line), 0));
  const free = subtotal === 0 || !!given || (settings.free_shipping_over > 0 && freeGoods >= settings.free_shipping_over);
  const weight = weightOf(lines, settings);
  const rule = { free, free_over: settings.free_shipping_over || 0, free_goods: freeGoods, weight, ...(given ? { free_for: given } : {}), ...(out.length ? { excluded: namesOf(out) } : {}) };
  const to = String(pincode || '').trim();
  // The fixed fee: one per order, unless it is free (over the free-delivery amount, or everything
  // sent from the customer's own PIN code) and nothing in it is excluded from free delivery
  const fixed = async () => {
    const flat = { ...rule, serviceable: true };
    if (!lines.length) return { ...flat, charge: 0 };
    if (out.length) return { ...flat, charge: settings.shipping_fee };
    if (free) return { ...flat, charge: 0 };
    return (await allSentWithin(lines, settings, to)) ? { ...flat, charge: 0, local: true } : { ...flat, charge: settings.shipping_fee };
  };
  if (!usesLiveRates(settings) || !lines.length) return fixed();

  if (!to) return { ...rule, charge: null, pending: true };
  if (!PINCODE.test(to)) return { ...rule, charge: null, serviceable: false, pincode: to, message: 'Enter a valid 6-digit PIN code' };

  try {
    const parcels = [];
    const points = await courierPoints(settings);
    for (const { from, lines: held } of await parcelsOf(lines, settings)) {
      const grams = weightOf(held, settings);
      const local = sentWithin(from, to);
      const pins = pinsFor(from, points);
      // No pickup PIN code to price this parcel from: it cannot be delivered yet (`unset`)
      const live = !PINCODE.test(from.pincode || '') ? { serviceable: false, unset: true }
        : local ? await localRate(from, to, grams, settings, pins) : await carrierOf(settings, pins).serviceability(from.pincode, to, grams);
      const parcel = {
        from: { name: from.name, point: from.point, pickup_id: from.pickup_id, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
        items: contents(held), weight: grams, serviceable: live.serviceable,
        ...(live.serviceable ? { cost: live.cost ?? live.charge, courier: live.courier, etd: live.etd, days: live.days, options: live.options ?? 1 } : {}),
        ...(live.partner ? { partner: live.partner } : {}),
        ...(live.compared ? { compared: live.compared } : {}),
        ...(local ? { local: true } : {}),
        ...(live.unset ? { unset: true } : {}),
        _city: live.city, _state: live.state,
      };
      if (live.serviceable) {
        const kept = held.filter((line) => excludedFrom(line.product));
        if (kept.length) parcel.excluded = namesOf(kept);
        // Free, but for what is in it that never is: the whole parcel's rate when that is all of
        // it, otherwise the rate for those products' own weight
        parcel.charge = !(free || local) ? live.charge
          : !kept.length ? 0
            : kept.length === held.length ? (parcel.cost || settings.shipping_fee)
              : await partRate(from, to, weightOf(kept, settings), settings, pins);
      }
      parcels.push(parcel);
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
    const charge = parcels.reduce((sum, p) => sum + p.charge, 0);
    const cost = parcels.reduce((sum, p) => sum + p.cost, 0);
    return {
      ...rule, charge, cost, serviceable: true, pincode: to, to: destination, parcels,
      ...(parcels.every((p) => p.local) && !out.length ? { local: true } : {}),
      courier: parcels.length === 1 ? parcels[0].courier : '', etd: last.etd, days: last.days,
    };
  } catch (err) {
    console.error('Courier rate check failed, using the fixed delivery fee:', err.message);
    return { ...(await fixed()), pincode: to, fallback: true };
  }
}

module.exports = { quote, freeFor, weightOf, usesLiveRates, carrierOf, courierPoints, parcelsOf, fromOf, excludedFrom, PINCODE };
