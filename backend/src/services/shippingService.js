// What delivery costs, and whether an order can be delivered at all.
// Two ways, chosen under Settings › Shipping in the admin panel:
//   flat        the fixed fee from the settings, everywhere
//   shiprocket  Shiprocket's live rate to the customer's pincode; pincodes no courier serves are refused
// "Free delivery over" applies either way.
//
// With live rates, an order travels as one parcel per place it is sent from: the shop's own
// products from the shop's pickup address (Settings › Shipping), each seller's products from that
// seller's pickup address. Every parcel is priced by Shiprocket for its own route and weight, and
// the order's delivery charge is what its parcels cost together. A seller without a pickup PIN
// code yet has their products sent from the shop's address.
const shiprocket = require('./shiprocketService');
const Seller = require('../models/sellerModel');

const PINCODE = /^\d{6}$/;

// The weight of a cart, in grams: each product's own weight, or the store's usual one
const weightOf = (lines, settings) => lines.reduce((sum, line) => sum + (line.product.weight || settings.default_weight) * line.qty, 0);

const usesShiprocket = (settings) => settings.delivery_mode === 'shiprocket';

// Where the shop's own products are sent from
const shopOrigin = (settings) => ({ key: 'shop', seller_id: null, name: settings.store_name, pincode: settings.pickup_pincode || '', city: settings.pickup_city || '', state: settings.pickup_state || '' });

// The cart's lines grouped by where they are sent from: [{ from, lines }], the shop's first
async function parcelsOf(lines, settings) {
  const groups = new Map();
  const sellers = new Map();
  for (const line of lines) {
    const sellerId = line.product.seller_id || null;
    let from = shopOrigin(settings);
    if (sellerId) {
      if (!sellers.has(sellerId)) sellers.set(sellerId, await Seller.findById(sellerId));
      const seller = sellers.get(sellerId);
      if (seller && PINCODE.test(seller.pickup_pincode || '')) {
        from = { key: `seller-${seller.id}`, seller_id: seller.id, name: seller.name, pincode: seller.pickup_pincode, city: seller.pickup_city || '', state: seller.pickup_state || '' };
      }
    }
    if (!groups.has(from.key)) groups.set(from.key, { from, lines: [] });
    groups.get(from.key).lines.push(line);
  }
  return [...groups.values()].sort((a, b) => (a.from.key === 'shop' ? -1 : b.from.key === 'shop' ? 1 : 0));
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
// If Shiprocket cannot be reached the fixed fee is used, so the store keeps selling.
async function quote({ subtotal, lines, pincode }, settings) {
  const free = subtotal === 0 || (settings.free_shipping_over > 0 && subtotal >= settings.free_shipping_over);
  const weight = weightOf(lines, settings);
  const rule = { free, free_over: settings.free_shipping_over || 0, weight };
  const flat = { ...rule, charge: free ? 0 : settings.shipping_fee, serviceable: true };
  if (!usesShiprocket(settings) || !lines.length) return flat;

  const to = String(pincode || '').trim();
  if (!to) return { ...rule, charge: null, pending: true };
  if (!PINCODE.test(to)) return { ...rule, charge: null, serviceable: false, pincode: to, message: 'Enter a valid 6-digit PIN code' };
  if (!PINCODE.test(settings.pickup_pincode)) return { ...flat, pincode: to, fallback: true };

  try {
    const parcels = [];
    for (const { from, lines: held } of await parcelsOf(lines, settings)) {
      const grams = weightOf(held, settings);
      const live = await shiprocket.serviceability(from.pincode, to, grams);
      parcels.push({
        from: { name: from.name, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
        items: contents(held), weight: grams, serviceable: live.serviceable,
        ...(live.serviceable ? { charge: live.charge, courier: live.courier, etd: live.etd, days: live.days, options: live.options || 1 } : {}),
        _city: live.city, _state: live.state,
      });
    }
    const where = parcels.find((p) => p._city) || {};
    const destination = { pincode: to, city: where._city || '', state: where._state || '' };
    for (const parcel of parcels) { delete parcel._city; delete parcel._state; }

    const refused = parcels.filter((p) => !p.serviceable);
    if (refused.length) {
      // Only part of the order cannot go there: say which products, and from where
      const what = refused.length === parcels.length ? '' : ` ${refused.flatMap((p) => p.items.map((i) => i.name)).join(', ')} (sent from ${refused.map((p) => p.from.city || p.from.pincode).join(', ')})`;
      return { ...rule, charge: null, serviceable: false, pincode: to, to: destination, parcels, message: `Sorry, we cannot deliver${what} to ${to} yet` };
    }
    // The order arrives when its last parcel does
    const last = parcels.reduce((a, b) => ((b.days || 0) > (a.days || 0) ? b : a));
    const cost = parcels.reduce((sum, p) => sum + p.charge, 0);
    return {
      ...rule, charge: free ? 0 : cost, cost, serviceable: true, pincode: to, to: destination, parcels,
      courier: parcels.length === 1 ? parcels[0].courier : '', etd: last.etd, days: last.days,
    };
  } catch (err) {
    console.error('Shiprocket rate check failed, using the fixed delivery fee:', err.message);
    return { ...flat, pincode: to, fallback: true };
  }
}

module.exports = { quote, weightOf, usesShiprocket, parcelsOf, PINCODE };
