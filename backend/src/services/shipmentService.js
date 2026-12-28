// How an order's parcels are sent, for the admin panel and the seller panel alike.
//
// The shop's own items (seller_id null) travel as one parcel per pickup point they are sent from,
// booked through Shiprocket (on the shop's wallet), delivered by the shop itself, or sent with a
// courier the shop booked itself: the admin panel and the shop's own account in the seller panel
// both do this. Each seller sends their own items, one parcel per pickup point of theirs, by their
// own delivery or a courier they booked themselves (never on the shop's Shiprocket wallet).
//
// An order keeps every parcel on its way in `shipments`: the shop's first ({ key: 'pickup-<id>' or
// 'shop', … }), then the sellers' ({ key: 'seller-<id>-<point>', seller_id, … }). The customer is
// given all of them: on their order page and in the "order shipped" email and WhatsApp message.
//
// The actions throw a Refused error (status, message and maybe field errors) when they cannot be done.
const Order = require('../models/orderModel');
const Setting = require('../models/settingModel');
const Product = require('../models/productModel');
const Pickup = require('../models/pickupModel');
const shiprocket = require('./shiprocketService');
const partners = require('./partnerService');
const shipping = require('./shippingService');
const { text } = require('../utils/helpers');
const { now } = require('../config/db');

class Refused extends Error {
  constructor(status, message, errors) {
    super(message);
    this.status = status;
    if (errors) this.errors = errors;
  }
}

// The fields a parcel's shipment keeps. `shiprocket_account` is the Shiprocket account the parcel
// was entered in (the shop's own or 'shared': shiprocketService), so it is booked and tracked
// with that one; a parcel entered before shops could have accounts of their own has none (shared).
const FIELDS = ['method', 'partner_account', 'partner_location', 'pickup_note', 'collect_point', 'pickup_at', 'shiprocket_account', 'shiprocket_order_id', 'shiprocket_shipment_id', 'awb', 'courier', 'courier_id', 'charge', 'tracking_url', 'note', 'sent_at'];
const saved = (shipment = {}) => ({
  shiprocket_account: shipment.shiprocket_account || '',
  // The account a parcel booked with a delivery partner directly was booked in (partnerService)
  partner_account: shipment.partner_account || '',
  // The partner's pickup location it was booked from (chosen on the order's page, or the shop's usual one)
  partner_location: shipment.partner_location || '',
  // What the partner said of collecting it, for the admin (Delhivery's pickup request), when not booked for it
  pickup_note: shipment.pickup_note || '',
  // The pickup point the courier collects it from, when not its products' own (the courier's pickup
  // point: Settings › Shipping, or chosen on the order's page)
  collect_point: shipment.collect_point || '',
  // When the courier is to collect it, India's time ("2026-12-24 11:00"), when it said
  pickup_at: shipment.pickup_at || '',
  shiprocket_order_id: shipment.shiprocket_order_id || '', shiprocket_shipment_id: shipment.shiprocket_shipment_id || '', awb: shipment.awb || '', courier: shipment.courier || '',
  method: shipment.method || (shipment.shiprocket_shipment_id ? 'shiprocket' : null),
  tracking_url: shipment.tracking_url || '', note: shipment.note || '', sent_at: shipment.sent_at || null,
  // What the courier last said of it, when asked (trackingService), and when it delivered it
  // (India's time as the courier gives it), for a parcel booked with a delivery partner directly
  courier_status: shipment.courier_status || '', tracked_at: shipment.tracked_at || null, delivered_at: shipment.delivered_at || null,
  // The courier chosen on the order's page and what Shiprocket quoted for it (none when Shiprocket chose)
  courier_id: shipment.courier_id || null, charge: shipment.charge ?? null,
});

// The packed weight and box of one of the shop's parcels, entered on the order's page before it is
// booked (asked for on 28 Dec 2026: "Befor creating booking for parcel i need to adjust weight of
// courier because packing weight is different from product weight and box dimension also need to
// add", and "calcuate delivery price based on that size and corrected weight"). Kept on the order
// as packing.<key>: { weight (grams; null: its products' weight), length, breadth, height (cm; all
// three or none) }. The courier rates are worked out from it, and the courier is booked with it.
const MAX_PACKED = 100000; // grams: 100 kg
const MAX_SIDE = 300; // cm
const SIDES = ['length', 'breadth', 'height'];
// One parcel's packing as kept: { weight, dims ({ length, breadth, height } or null), saved (as the
// order's page shows it) }, or null when none was entered
function packingOf(order, key) {
  const kept = (order.packing || {})[key];
  if (!kept || typeof kept !== 'object') return null;
  const dims = SIDES.every((side) => Number(kept[side]) > 0) ? Object.fromEntries(SIDES.map((side) => [side, Number(kept[side])])) : null;
  const weight = Number(kept.weight) > 0 ? Math.round(Number(kept.weight)) : null;
  if (!weight && !dims) return null;
  return { weight, dims, saved: { weight, length: dims ? dims.length : null, breadth: dims ? dims.breadth : null, height: dims ? dims.height : null } };
}
// What a parcel weighs for a courier's price: the heavier of its weight and its box's volumetric
// weight (shiprocket.chargeableWeight: L × B × H ÷ 5000), in grams. Delhivery and Shadowfax round it
// up to their own 500 g slabs.
const billedGrams = (grams, dims) => Math.max(grams, shiprocket.chargeableWeight(grams, dims).volumetric);
// The packing typed on the order's page ({ weight (grams), length, breadth, height (cm) }), checked:
// null when nothing is given (its products' weight again)
function readPacking(body) {
  const blank = (value) => value === undefined || value === null || String(value).trim() === '';
  const errors = {};
  let weight = null;
  if (!blank(body.weight)) {
    weight = Number(body.weight);
    if (!Number.isFinite(weight) || weight < 10 || weight > MAX_PACKED) errors.weight = 'Enter the packed weight, from 0.01 to 100 kg';
    else weight = Math.round(weight);
  }
  const given = SIDES.filter((side) => !blank(body[side]));
  const box = { length: null, breadth: null, height: null };
  if (given.length && given.length < SIDES.length) errors.box = 'Enter all three sides of the box (length, breadth and height in cm), or none';
  for (const side of given.length === SIDES.length ? given : []) {
    const cm = Number(body[side]);
    if (!Number.isFinite(cm) || cm < 1 || cm > MAX_SIDE) errors.box = `Each side of the box is from 1 to ${MAX_SIDE} cm`;
    else box[side] = Math.round(cm * 10) / 10;
  }
  if (Object.keys(errors).length) throw new Refused(422, 'Please check the packed weight and box', errors);
  return weight === null && !given.length ? null : { weight, ...box };
}

// The shop's own items of an order (sellers send theirs), one group per pickup point they are sent
// from (each item's point as it was when ordered; one deleted since goes to the main point), each
// with its shipment so far: [{ key, pickup_id, point, location, pincode, city, items, weight (as
// packed, when that was entered: packingOf), product_weight (its products'), dims (its box), packed,
// method, shiprocket_order_id, shiprocket_shipment_id, awb, courier, tracking_url, note, sent_at }].
// `method` is how the parcel goes (null until chosen): 'shiprocket' (booked through Shiprocket),
// a delivery partner's key, 'delhivery' (booked with it directly, on the shop's own
// account with it: bookDirect), 'direct' (the shop
// delivers it itself: no tracking number, `note` for the customer) or 'other' (another courier the
// shop booked itself: `courier`, `awb` and maybe `tracking_url`, typed in).
async function shopShipments(order, items, settings) {
  const own = items.filter((item) => !item.seller_id && item.status !== 'cancelled');
  const points = await Pickup.list(Pickup.shopOf(order.store));
  const groups = new Map();
  for (const item of own) {
    const point = points.find((p) => p.id === item.pickup_id) || points[0] || null;
    const key = point ? `pickup-${point.id}` : 'shop';
    if (!groups.has(key)) {
      groups.set(key, {
        key, pickup_id: point ? point.id : null, point: point ? point.name : '', location: (point && point.location) || settings.pickup_location || 'Primary',
        pincode: point ? point.pincode : settings.pickup_pincode || '', city: point ? point.city : settings.pickup_city || '', items: [],
      });
    }
    groups.get(key).items.push(item);
  }
  const list = [...groups.values()];
  // An order shipped before shipments were kept per pickup point has its one shipment on the order
  const kept = (order.shipments || []).filter((x) => !x.seller_id);
  const before = kept.length ? kept : order.shiprocket_shipment_id && list.length ? [{ key: list[0].key, shiprocket_order_id: order.shiprocket_order_id, shiprocket_shipment_id: order.shiprocket_shipment_id, awb: order.awb, courier: order.courier }] : [];
  const sellerItems = items.some((item) => item.seller_id);
  for (const group of list) {
    // The weight worked out at checkout for this parcel, else the order's when it is the only one,
    // else its lines' own weights (weightOf)
    const quoted = (order.parcels || []).find((parcel) => parcel.from && !parcel.from.seller_id && (parcel.from.pickup_id ?? null) === group.pickup_id);
    let weight = quoted ? quoted.weight : list.length === 1 && !sellerItems ? order.weight : 0;
    if (!weight) weight = await weightOf(group.items, settings);
    // As packed, when its weight or box was entered on the order's page
    const packed = packingOf(order, group.key);
    Object.assign(group, { weight: (packed && packed.weight) || weight, product_weight: weight, dims: packed ? packed.dims : null, packed: packed ? packed.saved : null }, saved(before.find((x) => x.key === group.key)));
  }
  return list;
}

// The weight of one of an order's lines, for one: the one it was ordered with (kept on the line;
// null when the product had none), else (an order placed before lines kept it) the product's now,
// the size bought. Null when there is none, so the store's usual weight is used.
async function lineWeight(item) {
  if (item.weight !== undefined) return item.weight || null;
  const found = item.product_id ? await Product.findById(item.product_id) : null;
  const sized = found ? Product.inSize(found, item.variant_id) || found : null;
  return (sized && sized.weight) || null;
}

// The weight of some of an order's lines, the store's usual weight for one without
async function weightOf(items, settings) {
  let weight = 0;
  for (const item of items) weight += ((await lineWeight(item)) || settings.default_weight) * item.quantity;
  return weight;
}

// One seller's items of an order, one group per pickup point of theirs they are sent from (the
// seller's main point for an item without one, or whose point was deleted since), each with its
// shipment so far, as shopShipments. Sellers send without Shiprocket: `method` is 'direct' or 'other'.
async function sellerShipments(order, items, sellerId) {
  const own = items.filter((item) => item.seller_id === sellerId && item.status !== 'cancelled');
  const points = await Pickup.list(Pickup.sellerOf(sellerId));
  const groups = new Map();
  for (const item of own) {
    const point = points.find((p) => p.id === item.pickup_id) || points[0] || null;
    const key = `seller-${sellerId}-${point ? point.id : 'main'}`;
    if (!groups.has(key)) groups.set(key, { key, seller_id: sellerId, pickup_id: point ? point.id : null, point: point ? point.name : '', pincode: point ? point.pincode : '', city: point ? point.city : '', items: [] });
    groups.get(key).items.push(item);
  }
  const kept = (order.shipments || []).filter((x) => x.seller_id === sellerId);
  const settings = await Setting.all(order.store);
  const list = [...groups.values()];
  for (const group of list) Object.assign(group, { weight: await weightOf(group.items, settings) }, saved(kept.find((x) => x.key === group.key)));
  return list;
}

// The parcels of whoever sends them: the shop's (owner null) or one seller's
const parcelsOf = async (order, owner, items) => {
  const lines = items || await Order.items(order.id);
  return owner === null ? shopShipments(order, lines, await Setting.all(order.store)) : sellerShipments(order, lines, owner);
};

// A parcel on its way: booked with a courier (a tracking number), or being delivered by hand
const sent = (group) => !!group.awb || group.method === 'direct';
// Sent without Shiprocket: by hand, or with a courier booked directly
const manual = (group) => group.method === 'direct' || group.method === 'other';
// On its way without Shiprocket: by hand, with a courier booked directly, or booked with a delivery partner from here
const offShiprocket = (group) => manual(group) || partners.isPartner(group.method);
const goneWith = (group) => `This parcel is already on its way ${group.method === 'direct' ? 'with your own delivery' : `with ${partners.nameOf(group.method) || group.courier}`}`;

// Keeps the shipments of `groups` (all of one owner's parcels: the shop's, or one seller's) with
// `fields` given to the one for `key`, and every other owner's as they were. The shop's go first.
async function saveShipment(order, groups, key, fields) {
  const owner = groups.length ? groups[0].seller_id ?? null : null;
  const mine = groups.map((g) => ({
    key: g.key, ...(owner !== null ? { seller_id: owner } : {}), pickup_id: g.pickup_id, point: g.point,
    ...Object.fromEntries(FIELDS.map((name) => [name, g[name]])),
    ...(g.key === key ? fields : {}),
  })).filter((x) => x.shiprocket_shipment_id || manual(x) || partners.isPartner(x.method));
  // An order from before shipments were kept per pickup point keeps nothing else of the shop's
  const others = (order.shipments || []).filter((x) => (x.seller_id ?? null) !== owner);
  const shipments = owner === null ? [...mine, ...others] : [...others.filter((x) => !x.seller_id), ...others.filter((x) => x.seller_id), ...mine];
  await Order.setShipments(order.id, shipments);
  order.shipments = shipments;
  return shipments;
}

const shippable = (order) => order.payment_status === 'paid' && order.status !== 'cancelled';
// Nothing is sent before the shop has approved the order (it is then ready for shipment)
const NOT_APPROVED = 'Approve the order first: its parcels can be sent once it is ready for shipment';
const mustShip = (order) => {
  if (!shippable(order)) throw new Refused(422, 'Only a paid order that is not cancelled can be shipped');
  if (!Order.approved(order)) throw new Refused(422, NOT_APPROVED);
};
// Booking through Shiprocket, only while the shop uses it (Settings › Shipping)
const SHIPROCKET_OFF = 'Shiprocket is turned off for this shop (Settings › Shipping)';
async function mustUseShiprocket(order) {
  if (!(await Setting.shiprocketOn(order.store))) throw new Refused(422, SHIPROCKET_OFF);
}

// Where a courier (`key`: shiprocket, delhivery, shadowfax) collects one of the shop's parcels: the
// pickup point chosen for it on the order's page (`chosenId`), else the shop's pickup point for that
// courier (Settings › Shipping, courier_points), else the parcel's own. `points`: the shop's pickup
// points. { pickup_id, point, location (its name in Shiprocket), pincode, city, state, address,
// elsewhere (not the parcel's own point) }
function collectFrom(points, settings, key, group, chosenId = null) {
  const wanted = Number(chosenId) || (settings.courier_points || {})[key] || group.pickup_id;
  const point = points.find((p) => p.id === wanted && shipping.PINCODE.test(p.pincode || '')) || points.find((p) => p.id === group.pickup_id);
  if (!point) return { pickup_id: group.pickup_id, point: group.point, location: group.location, pincode: group.pincode, city: group.city, state: settings.pickup_state || '', address: settings.store_address || '', elsewhere: false };
  return { pickup_id: point.id, point: point.name, location: point.location || settings.pickup_location || 'Primary', pincode: point.pincode, city: point.city || '', state: point.state || '', address: point.address || '', elsewhere: point.id !== group.pickup_id };
}
const shopPoints = (order) => Pickup.list(Pickup.shopOf(order.store));
// A pickup point chosen on the order's page (its id): one of the shop's, else refused. Null when none is.
async function chosenPoint(order, value) {
  if (value === undefined || value === null || value === '') return null;
  const point = (await shopPoints(order)).find((p) => p.id === Number(value));
  if (!point) throw new Refused(422, 'Choose one of the shop\'s pickup points');
  if (!shipping.PINCODE.test(point.pincode || '')) throw new Refused(422, `The pickup point ${point.name} has no PIN code`);
  return point.id;
}

// The Shiprocket service for one of the shop's parcels: the account it was entered in, or (not yet
// entered) the order's shop's own account now
const shiprocketFor = (order, group) => shiprocket.of(order.store, group && group.shiprocket_shipment_id ? group.shiprocket_account || shiprocket.SHARED : undefined);

// Enters one of the shop's parcels (a group of shopShipments) in Shiprocket and keeps its ids, and
// the account it is in. The first parcel keeps the order number; the others add -2, -3… `at`: where
// Shiprocket collects it (collectFrom), else the parcel's own pickup point.
async function enter(order, groups, group, settings, at = null) {
  const index = groups.indexOf(group);
  const ship = shiprocket.of(order.store);
  const made = await ship.createOrder(order, group.items, { weightGrams: group.weight || settings.default_weight, dims: group.dims || null, pickupLocation: at ? at.location : group.location, ref: index ? `-${index + 1}` : '' });
  Object.assign(group, { shiprocket_account: ship.account, shiprocket_order_id: made.orderId, shiprocket_shipment_id: made.shipmentId, awb: '', courier: '', collect_point: at && at.elsewhere ? at.point : '' });
  await saveShipment(order, groups, group.key, {});
}

// What the goods in a parcel were paid for
const valueOf = (items) => items.reduce((sum, item) => sum + item.price * item.quantity - (item.discount || 0), 0);

// Shiprocket's own errors are passed on as a 502
async function viaShiprocket(work) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) throw err;
    console.error('Shiprocket:', err.message);
    throw new Refused(502, err.message);
  }
}

// Step 1: enter one of the shop's parcels in Shiprocket. Nothing is charged yet. One shipment per
// pickup point the shop's items are sent from, each picked up from that point's address in
// Shiprocket. `key` says which (the first not yet entered when left out); `pickupId` the pickup point
// Shiprocket collects it from (else Shiprocket's own: Settings › Shipping, else the parcel's).
async function createShipment(order, key, pickupId = null) {
  mustShip(order);
  await mustUseShiprocket(order);
  const chosenId = await chosenPoint(order, pickupId);
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  if (!groups.length) throw new Refused(422, 'Every item in this order is sent by its seller, so there is nothing for the shop to ship');
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => !g.shiprocket_shipment_id);
  if (!group) throw new Refused(key ? 404 : 422, key ? 'Nothing in this order is sent from that pickup point' : 'This order is already in Shiprocket');
  if (offShiprocket(group)) throw new Refused(422, goneWith(group));
  if (group.shiprocket_shipment_id) throw new Refused(422, groups.length > 1 ? 'This parcel is already in Shiprocket' : 'This order is already in Shiprocket');
  const at = collectFrom(await shopPoints(order), settings, 'shiprocket', group, chosenId);
  await viaShiprocket(() => enter(order, groups, group, settings, at));
}

// What each courier would charge to send this order, worked out from the order itself: one parcel
// per place it is sent from (the shop's pickup address, or a seller's), its weight from the
// lines' own weights (lineWeight; the store's usual weight for a product without one), its
// value from what was paid for the goods, prepaid, to the order's PIN code. Answers { test, to,
// charged (what the customer paid for delivery), partners (the delivery partners that can be booked
// from here: { <key>: { name, test, made_up } }), parcels: [{ from, items, weight, value, card, direct }] },
// one of the shop's parcels as packed when that was entered on the order's page (packingOf): its
// `weight` the packed one, with `product_weight`, `dims` (its box), `packed` and `volumetric`,
// priced at the heavier of its weight and its box's volumetric weight; `in_shiprocket` once it is
// entered there (its weight and box are then changed in Shiprocket);
// `card` as the rate calculator's (shiprocket.rateCard), or `error` when that parcel cannot be
// priced; `direct` what each of those partners charges for one of the shop's parcels: { <key>: quote }.
async function rates(order) {
  if (!shipping.PINCODE.test(order.pincode || '')) throw new Refused(422, 'This order\'s delivery address has no 6-digit PIN code');
  // With the order's shop's own Shiprocket account (while the shop uses it), and its test or live
  // delivery, and the delivery partners it can book directly
  const ship = shiprocket.of(order.store);
  const useShiprocket = await Setting.shiprocketOn(order.store);
  const missing = useShiprocket ? await ship.configError() : null;
  const direct = (await partners.readyFor(order.store)).map((key) => [key, partners.of(key, order.store)]);
  if (!useShiprocket && !direct.length) throw new Refused(422, `Shiprocket is turned off for this shop, and no delivery partner (${partners.allNames()}) is set up yet (Settings › Shipping)`);
  if (missing && !direct.length) throw new Refused(422, missing);
  const settings = await Setting.all(order.store);
  const items = (await Order.items(order.id)).filter((item) => item.status !== 'cancelled');
  if (!items.length) throw new Refused(422, 'This order has no items left to send');

  // Each line with its weight (lineWeight)
  const lines = [];
  for (const item of items) {
    const weight = await lineWeight(item);
    // Sent from the pickup point it was ordered from (the product's own now, for an older order)
    const found = item.pickup_id === undefined && item.product_id ? await Product.findById(item.product_id) : null;
    const pickupId = item.pickup_id !== undefined ? item.pickup_id : found ? found.pickup_id ?? null : null;
    lines.push({ item, qty: item.quantity, product: { name: item.name, unit: item.unit, seller_id: item.seller_id || null, weight, store: order.store, pickup_id: pickupId } });
  }
  // The shop's own parcels as they are booked (shopShipments), to say which can be booked from here,
  // and where each courier collects them (collectFrom: its pickup point, or the one chosen here)
  const groups = await shopShipments(order, items, settings);
  const points = await shopPoints(order);
  const choices = order.ship_choices || {};
  const parcels = [];
  for (const { from, lines: held } of await shipping.parcelsOf(lines, settings)) {
    const grams = shipping.weightOf(held, settings);
    const value = valueOf(held.map((line) => line.item));
    const parcel = {
      from: { name: from.name, point: from.point, pickup_id: from.pickup_id, pincode: from.pincode, city: from.city, state: from.state, seller_id: from.seller_id },
      items: held.map((line) => ({ name: line.item.name, unit: line.item.unit || '', qty: line.qty, weight: (line.product.weight || settings.default_weight) * line.qty, guessed: !line.product.weight })),
      weight: grams, value,
    };
    // One of the shop's: `key` books it with a courier chosen from its card (bookCourier), `booked`
    // says with whom once it is
    let group = null;
    if (!from.seller_id) {
      group = groups.find((g) => g.pickup_id === (from.pickup_id ?? null)) || (groups.length === 1 ? groups[0] : null);
      if (group) {
        parcel.key = group.key;
        parcel.booked = sent(group) ? { method: group.method, awb: group.awb, courier: group.courier, courier_id: group.courier_id, charge: group.charge } : null;
        parcel.in_shiprocket = !!group.shiprocket_shipment_id && !sent(group);
        // As packed, when entered on the order's page: priced at the packed weight and box
        if (group.packed) Object.assign(parcel, { weight: group.packed.weight || grams, product_weight: grams, dims: group.dims, packed: group.packed });
      }
    }
    // What the couriers weigh it at: the heavier of its weight and its box's volumetric weight
    const dims = parcel.dims || null;
    if (dims) parcel.volumetric = shiprocket.chargeableWeight(parcel.weight, dims).volumetric;
    // Where a courier collects one of the shop's parcels: { pickup_id, point, pincode, elsewhere }, null for a seller's
    const at = (key) => {
      if (from.seller_id || !group) return null;
      const choice = choices[group.key] || {};
      return collectFrom(points, settings, key, group, choice.method === key ? choice.pickup_id : null);
    };
    const collected = (point) => (point ? { from: { pickup_id: point.pickup_id, point: point.point, pincode: point.pincode, elsewhere: point.elsewhere } } : {});
    if (!shipping.PINCODE.test(from.pincode || '')) parcel.error = from.seller_id ? 'This seller has no pickup point yet' : 'The shop has no pickup point yet: add one in the seller panel, signed in with the shop’s own account';
    else {
      try {
        const viaPoint = at('shiprocket');
        if (missing) parcel.error = `Shiprocket: ${missing}`;
        else if (useShiprocket) {
          parcel.card = await ship.rateCard({ from: viaPoint ? viaPoint.pincode : from.pincode, to: order.pincode, grams: parcel.weight, dims, cod: false, value });
          if (viaPoint && viaPoint.elsewhere) parcel.card_from = collected(viaPoint).from;
        }
      } catch (err) {
        parcel.error = err.message;
      }
      if (direct.length && !from.seller_id) {
        parcel.direct = {};
        for (const [key, service] of direct) {
          const point = at(key);
          try {
            parcel.direct[key] = { ...(await service.quote({ from: point ? point.pincode : from.pincode, to: order.pincode, grams: billedGrams(parcel.weight, dims), value })), ...collected(point) };
          } catch (err) {
            parcel.direct[key] = { error: err.message, ...collected(point) };
          }
        }
        // The partner that asks least for this parcel, to book first
        const best = Object.entries(parcel.direct).filter(([, quote]) => quote.serviceable).sort(([, a], [, b]) => a.charge - b.charge)[0];
        if (best) parcel.cheapest = best[0];
      }
    }
    parcels.push(parcel);
  }
  // `shiprocket`: the shop uses Shiprocket (each parcel has its `card`); `test`: Shiprocket's rates
  // are made up (no Shiprocket login); `testBooking`: booking only pretends. Each parcel the delivery
  // partners can be booked for has `direct` (what each asks) and `cheapest` (the key of the one that
  // asks least); `by_cheapest`: the shop charges delivery by the cheaper of them.
  return {
    shiprocket: useShiprocket, by_cheapest: settings.delivery_mode === partners.CHEAPEST, test: useShiprocket && !missing && await ship.madeUp(), testBooking: await ship.isTest(), to: { pincode: order.pincode, city: order.city || '', state: order.state || '' }, charged: order.shipping || 0, parcels,
    partners: Object.fromEntries(await Promise.all(direct.map(async ([key, service]) => [key, { name: partners.nameOf(key), test: await service.isTest(), made_up: await service.madeUp() }]))),
  };
}

// Step 2: book a courier for one of the shop's parcels (Shiprocket charges the shop's wallet for
// this) and ask for the pickup. `key` says which (the first entered but not booked when left
// out). `courier_id` books the courier chosen from the order's courier rates (a courier_company_id
// from rateCard), after checking it still serves the route, and enters the parcel in Shiprocket
// first when it is not yet; without it the parcel must be entered already and Shiprocket chooses
// the courier. The shop's items are marked shipped once every parcel of the shop's has its
// tracking number, and the order with them when nothing of a seller's is still to be sent.
// `pickup_id`: the pickup point Shiprocket collects it from (else Shiprocket's own: Settings ›
// Shipping, else the parcel's), for a parcel not yet entered in Shiprocket.
async function bookCourier(order, { key, courier_id: chosen, pickup_id: pickupId } = {}) {
  mustShip(order);
  await mustUseShiprocket(order);
  const chosenId = await chosenPoint(order, pickupId);
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  let courierId = chosen === undefined || chosen === null || chosen === '' ? null : Number(chosen);
  if (courierId !== null && !(Number.isInteger(courierId) && courierId > 0)) throw new Refused(422, 'Choose a courier from the rates');
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => g.shiprocket_shipment_id && !g.awb) || groups.find((g) => !sent(g));
  // Where Shiprocket collects it: where it was entered, else its pickup point (or the one chosen)
  const at = group ? collectFrom(await shopPoints(order), settings, 'shiprocket', group, chosenId) : null;
  const origin = group && group.shiprocket_shipment_id ? (group.collect_point ? at.pincode : group.pincode) : at && at.pincode;
  // No courier named: the shop's couriers and rule pick it, once the shop has set them (Settings ›
  // Shipping › Couriers); otherwise Shiprocket chooses, by the account's courier priority
  if (courierId === null && group && group.shiprocket_shipment_id && !group.awb && !offShiprocket(group)) {
    const choice = await Setting.courierChoice(order.store);
    if (choice.ids.length || choice.rule !== 'cheapest') {
      if (!shipping.PINCODE.test(origin || '') || !shipping.PINCODE.test(order.pincode || '')) throw new Refused(422, 'This parcel needs its pickup and delivery PIN codes to choose your courier');
      const card = await viaShiprocket(() => shiprocketFor(order, group).rateCard({ from: origin, to: order.pincode, grams: group.weight || settings.default_weight, dims: group.dims || null, cod: false, value: valueOf(group.items) }));
      if (!card.chosen) throw new Refused(422, card.serviceable ? 'None of your couriers (Settings › Shipping) serves this route. Choose one from the courier rates.' : 'No courier serves this route');
      courierId = card.chosen;
    }
  }
  if (key && !group) throw new Refused(404, 'Nothing in this order is sent from that pickup point');
  if (group && offShiprocket(group)) throw new Refused(422, goneWith(group));
  if (!group || (!group.shiprocket_shipment_id && courierId === null)) throw new Refused(422, 'Create the shipment in Shiprocket first');
  if (group.awb) throw new Refused(422, groups.length > 1 ? 'A courier is already booked for this parcel' : 'A courier is already booked for this order');
  // The parcel is booked in the Shiprocket account it was entered in (the shop's own when not yet)
  const ship = shiprocketFor(order, group);
  await viaShiprocket(async () => {
    // The chosen courier's price for this parcel now, which also says it still serves the route
    let quote = null;
    if (courierId !== null) {
      if (!shipping.PINCODE.test(origin || '')) throw new Refused(422, 'This parcel\'s pickup point has no PIN code');
      if (!shipping.PINCODE.test(order.pincode || '')) throw new Refused(422, 'This order\'s delivery address has no 6-digit PIN code');
      const card = await ship.rateCard({ from: origin, to: order.pincode, grams: group.weight || settings.default_weight, dims: group.dims || null, cod: false, value: valueOf(group.items) });
      quote = (card.couriers || []).find((c) => c.id === courierId);
      if (!quote) throw new Refused(422, 'That courier does not serve this route now. Check the rates again and choose another.');
      if (!group.shiprocket_shipment_id) await enter(order, groups, group, settings, at);
    }
    const booked = await ship.assignAwb(group.shiprocket_shipment_id, courierId);
    Object.assign(group, { method: 'shiprocket', awb: booked.awb, courier: booked.courier || (quote ? quote.name : ''), courier_id: courierId, charge: quote ? quote.charge : null, pickup_at: booked.pickup_at || '', pickup_note: booked.pickup_note || '', sent_at: now() });
    await saveShipment(order, groups, group.key, {});
    await allSent(order, groups, null);
  });
}

// One owner's items are on their way once every parcel of theirs is (its tracking number, or
// delivered by hand); the order with them when nothing of anyone else's is still to be sent. That
// is when the customer hears it has shipped, with every courier and tracking number. The shop's
// items move on while the order waits to be sent (ready for shipment); a seller's while all of theirs do.
const toSend = (status) => status === 'ready' || status === 'processing';
async function allSent(order, groups, owner) {
  if (!groups.every(sent)) return;
  if (owner === null) {
    if (toSend(order.status)) await Order.setSellerItemsStatus(order.id, null, 'shipped');
    return;
  }
  const lines = (await Order.items(order.id)).filter((item) => item.seller_id === owner && item.status !== 'cancelled');
  if (lines.length && lines.every((item) => toSend(item.status))) await Order.setSellerItemsStatus(order.id, owner, 'shipped');
}

const AWB = /^[A-Za-z0-9-]{4,40}$/;
// Sent without Shiprocket, for one of `owner`'s parcels (the shop's: null; a seller's: their id).
// `key` says which (the first not yet sent when left out). { method: 'direct' } delivered by hand,
// with an optional { note } for the customer ("Our van brings it on Saturday"); { method: 'other',
// courier, awb, tracking_url } it went with a courier booked directly, whose name and tracking
// number the customer is given (and the courier's tracking page, when given). Sent again, it
// corrects what was typed; the customer is not told twice.
async function sendManually(order, body = {}, owner = null) {
  mustShip(order);
  const method = body.method === 'direct' || body.method === 'other' ? body.method : null;
  if (!method) throw new Refused(422, 'Choose your own delivery or another courier');
  const groups = await parcelsOf(order, owner);
  if (!groups.length) throw new Refused(422, owner === null ? 'Every item in this order is sent by its seller, so there is nothing for the shop to ship' : 'None of your items in this order are still to be sent');
  const group = body.key ? groups.find((g) => g.key === body.key) : groups.find((g) => !sent(g));
  if (!group) throw new Refused(body.key ? 404 : 422, body.key ? 'Nothing in this order is sent from that pickup point' : 'Every parcel of this order is already on its way');
  if (group.method === 'shiprocket' && group.awb) throw new Refused(422, 'This parcel is already booked with a courier through Shiprocket');
  if (partners.isPartner(group.method)) throw new Refused(422, `This parcel is already booked with ${partners.nameOf(group.method)}`);

  const errors = {};
  const fields = { method, note: '', courier: '', awb: '', tracking_url: '' };
  if (method === 'direct') fields.note = text(body.note, 200);
  else {
    fields.courier = text(body.courier, 60);
    fields.awb = String(body.awb ?? '').replace(/\s+/g, '').toUpperCase();
    fields.tracking_url = text(body.tracking_url, 300);
    if (fields.courier.length < 2) errors.courier = 'Enter the courier\'s name';
    if (!AWB.test(fields.awb)) errors.awb = 'Enter the tracking (AWB) number: letters and digits, 4 to 40';
    if (fields.tracking_url && !/^https?:\/\/[^\s]+$/i.test(fields.tracking_url)) errors.tracking_url = 'Enter the address of the courier\'s tracking page, starting with https://';
  }
  if (Object.keys(errors).length) throw new Refused(422, 'Please check the shipment details', errors);

  // The Shiprocket ids stay, so a parcel entered there and then sent another way can be found there
  Object.assign(group, fields, { courier_id: null, charge: null, sent_at: group.sent_at || now() });
  await saveShipment(order, groups, group.key, {});
  await allSent(order, groups, owner);
}

// ---- Delivery partners booked directly (partnerService: Delhivery, Shadowfax) ----

// How the shop's parcels of an order can be sent, for the order's page: `courier_choice` the shop
// has chosen its couriers or rule (booking without choosing one follows them: bookCourier),
// `partners` the delivery partners that can be booked directly: [{ key, name, usual, locations }],
// `cheapest` the shop charges delivery by the cheaper of them (booked with the cheaper one first)
async function sendingFor(store) {
  const choice = await Setting.courierChoice(store);
  const settings = await Setting.all(store);
  // Each partner's `usual` pickup location (Delhivery's delhivery_warehouse), chosen first on the
  // order's page, and whether it has pickup locations to choose at all (Shadowfax collects from the
  // pickup point's address)
  // `points`: the shop's pickup points, to choose where a courier collects a parcel from;
  // `courier_points`: each courier's own (Settings › Shipping), chosen first
  const points = (await Pickup.list(Pickup.shopOf(store))).map((p) => ({ id: p.id, name: p.name, pincode: p.pincode || '', city: p.city || '' }));
  return {
    shiprocket: settings.shiprocket, courier_choice: choice.ids.length > 0 || choice.rule !== 'cheapest', cheapest: settings.delivery_mode === partners.CHEAPEST,
    partners: (await partners.readyFor(store)).map((key) => ({ key, name: partners.nameOf(key), usual: key === 'delhivery' ? settings.delhivery_warehouse : '', locations: partners.hasLocations(key) })),
    points, courier_points: settings.courier_points || {},
  };
}

// A partner's own errors are passed on as a 502
async function viaPartner(name, work) {
  try {
    return await work();
  } catch (err) {
    if (err instanceof Refused) throw err;
    console.error(`${name}:`, err.message);
    throw new Refused(502, err.message);
  }
}

// Books one of the shop's parcels with a delivery partner directly (`partner`: its key), on the
// shop's own account with it (the partner charges for it by the shop's contract), from the parcel's
// pickup point to the order's address. `key` says which parcel (the first not yet sent when left
// out). The parcel keeps what the partner charges for it (its rate card's, or its own quote) and
// the partner's tracking page; the shop's items are marked shipped once every parcel of the shop's
// is on its way, as with Shiprocket.
// `location`: the partner's pickup location chosen on the order's page ({ name, pincode }: the name
// as registered with the partner, and its PIN code when known, which the charge is worked out from),
// for a partner that has pickup locations (Delhivery; Shadowfax collects from the pickup point).
// `partner` 'cheapest' asks every partner ready for the shop what it charges for the parcel now and
// books the one that asks least (with `location` when that one has pickup locations).
// `pickup_id`: the pickup point the partner collects it from (else the partner's own: Settings ›
// Shipping, else the parcel's); with 'cheapest' each partner's own.
async function bookDirect(order, { key, partner, location = null, pickup_id: pickupId = null } = {}) {
  mustShip(order);
  const chosenId = partner === partners.CHEAPEST ? null : await chosenPoint(order, pickupId);
  if (partner === partners.CHEAPEST) partner = await cheapestFor(order, key);
  if (!partners.isPartner(partner)) throw new Refused(422, `Choose ${partners.KEYS.map(partners.nameOf).join(' or ')}`);
  if (!partners.hasLocations(partner)) location = null;
  const chosen = readLocation(location);
  const name = partners.nameOf(partner);
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  if (!groups.length) throw new Refused(422, 'Every item in this order is sent by its seller, so there is nothing for the shop to ship');
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => !sent(g));
  if (!group) throw new Refused(key ? 404 : 422, key ? 'Nothing in this order is sent from that pickup point' : 'Every parcel of this order is already on its way');
  if (offShiprocket(group)) throw new Refused(422, goneWith(group));
  if (group.awb) throw new Refused(422, 'This parcel is already booked with a courier through Shiprocket');
  const service = partners.of(partner, order.store);
  if (!(await partners.ready(partner, order.store))) throw new Refused(422, `${name} is not set up for this shop: add ${service.login.join(' and ')} to the server's settings`);
  const missing = await service.configError();
  if (missing) throw new Refused(422, missing);
  // Where the partner collects it: its pickup point (chosen here, the partner's own, else the
  // parcel's), with the shop's name and phone
  const at = collectFrom(await shopPoints(order), settings, partner, group, chosenId);
  if (!shipping.PINCODE.test(at.pincode || '')) throw new Refused(422, 'This parcel\'s pickup point has no PIN code');
  if (!shipping.PINCODE.test(order.pincode || '')) throw new Refused(422, 'This order\'s delivery address has no 6-digit PIN code');
  const from = {
    id: at.pickup_id, name: at.point || settings.store_name, contact: settings.legal_name || settings.store_name, phone: settings.contact_phone,
    address: at.address || settings.store_address || '', pincode: at.pincode,
    city: at.city || group.city || settings.pickup_city || '', state: at.state || settings.pickup_state || '',
  };
  if (!from.address) throw new Refused(422, `Add the street address of this pickup point first (seller panel, signed in with the shop’s own account): ${name} collects from it`);
  const grams = group.weight || settings.default_weight;
  const value = valueOf(group.items);
  await viaPartner(name, async () => {
    // Collected from the chosen location: the charge is from its PIN code, when known
    const origin = (chosen && chosen.pincode) || at.pincode;
    const quote = await service.quote({ from: origin, to: order.pincode, grams: billedGrams(grams, group.dims), value });
    if (!quote.serviceable) throw new Refused(422, `${name} does not deliver from ${origin} to ${order.pincode}`);
    const index = groups.indexOf(group);
    const booked = await service.book(order, group.items, { ref: index ? `-${index + 1}` : '', weightGrams: grams, dims: group.dims || null, from, location: chosen ? chosen.name : '', locationPincode: chosen ? chosen.pincode : '' });
    const module = partners.PARTNERS[partner];
    Object.assign(group, {
      method: partner, partner_account: service.account, partner_location: booked.location || (chosen && chosen.name) || '', pickup_note: booked.pickup_note || '', pickup_at: booked.pickup_at || '', collect_point: at.elsewhere ? at.point : '', awb: booked.awb, courier: booked.courier || name, courier_id: null, charge: quote.charge ?? null, note: '',
      tracking_url: module.isTestAwb(booked.awb) ? '' : module.trackingPage(booked.awb), sent_at: now(),
    });
    await saveShipment(order, groups, group.key, {});
    await allSent(order, groups, null);
  });
}

// The delivery partner that asks least to send one of the shop's parcels of the order now (`key`:
// which parcel, the first not yet sent when left out), from the parcel's pickup point: its key
async function cheapestFor(order, key) {
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  if (!groups.length) throw new Refused(422, 'Every item in this order is sent by its seller, so there is nothing for the shop to ship');
  const group = key ? groups.find((g) => g.key === key) : groups.find((g) => !sent(g));
  if (!group) throw new Refused(key ? 404 : 422, key ? 'Nothing in this order is sent from that pickup point' : 'Every parcel of this order is already on its way');
  if (sent(group)) throw new Refused(422, 'This parcel is already on its way');
  if (!shipping.PINCODE.test(group.pincode || '')) throw new Refused(422, 'This parcel\'s pickup point has no PIN code');
  if (!shipping.PINCODE.test(order.pincode || '')) throw new Refused(422, 'This order\'s delivery address has no 6-digit PIN code');
  const grams = group.weight || settings.default_weight;
  // Each partner from its own pickup point (Settings › Shipping), else the parcel's
  const points = await shopPoints(order);
  const answers = await partners.compare(order.store, (service) => service.quote({ from: collectFrom(points, settings, service.key, group).pincode, to: order.pincode, grams: billedGrams(grams, group.dims), value: valueOf(group.items) }));
  if (!answers.length) throw new Refused(422, `No delivery partner (${partners.allNames()}) is set up for this shop (Settings › Shipping)`);
  if (!answers[0].serviceable) {
    const why = answers.map((answer) => answer.error || answer.message || `${answer.name} does not deliver from ${group.pincode} to ${order.pincode}`).join('; ');
    throw new Refused(422, `None of ${answers.map((answer) => answer.name).join(' and ')} can send this parcel: ${why}`);
  }
  return answers[0].key;
}

// A partner's pickup location chosen on the order's page: { name, pincode }, null when none is
function readLocation(location) {
  const chosen = location && typeof location === 'object' ? { name: String(location.name || '').trim(), pincode: String(location.pincode || '').trim() } : null;
  if (chosen && (!chosen.name || chosen.name.length > 100 || /[\n\r]/.test(chosen.name))) throw new Refused(422, 'Choose the pickup location, or type its name as your Delhivery account lists it');
  if (chosen && chosen.pincode && !shipping.PINCODE.test(chosen.pincode)) throw new Refused(422, 'The pickup location\'s PIN code has 6 digits');
  return chosen;
}

// ---- The courier chosen before the order is approved, booked once it is (asked for on 23 Dec
// 2026: "Approval before need to choose courier also after approve automatically booking need to
// create and pickup also need to schedule") ----

// The ways a parcel can be booked from here: the cheaper of the delivery partners, Shiprocket (a
// courier from the rates, or the shop's couriers' rule), or one delivery partner
const bookable = (method) => method === partners.CHEAPEST || method === 'shiprocket' || partners.isPartner(method);

// How one of the shop's parcels is booked once the order is approved: as chosen on the order's page
// (order.ship_choices[key]: { method, courier_id, courier, pickup_id, location }), else as the shop
// charges delivery (the cheaper of the partners, the partner it charges by, Shiprocket by the shop's
// couriers), else not at all (null). `ready`: the partners ready for the shop. `chosen`: chosen on
// the page; `error`: why booking it on approval failed, when it did.
function choiceOf(order, group, settings, ready) {
  const saved = (order.ship_choices || {})[group.key] || {};
  const error = saved.error || '';
  if (bookable(saved.method)) return { method: saved.method, courier_id: saved.courier_id || null, courier: saved.courier || '', pickup_id: saved.pickup_id || null, location: saved.location || null, chosen: true, error };
  const mode = settings.delivery_mode;
  const method = mode === partners.CHEAPEST ? (ready.length > 1 ? partners.CHEAPEST : ready[0] || null)
    : partners.isPartner(mode) ? (ready.includes(mode) ? mode : null)
      : mode === 'shiprocket' && settings.shiprocket ? 'shiprocket' : null;
  if (method) return { method, courier_id: null, courier: '', pickup_id: null, location: null, chosen: false, error };
  return error ? { method: null, chosen: false, error } : null;
}

// The shop's parcels of an order, each not yet on its way with how it is to be booked (`choice`)
async function withChoices(order, groups, settings) {
  const ready = await partners.readyFor(order.store);
  return groups.map((group) => (sent(group) ? group : { ...group, choice: choiceOf(order, group, settings, ready) }));
}

// Chooses how one of the shop's parcels is booked once the order is approved ({ key, method:
// 'cheapest', 'shiprocket' or a partner's key, courier_id and courier (a Shiprocket courier from the
// rates; none: the shop's couriers' rule), pickup_id (the pickup point the courier collects it from),
// location (a partner's pickup location: { name, pincode }) }), or (no method) leaves it to the shop's way
async function choose(order, body = {}) {
  if (!shippable(order)) throw new Refused(422, 'Only a paid order that is not cancelled can be shipped');
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const group = groups.find((g) => g.key === body.key);
  if (!group) throw new Refused(404, 'Nothing in this order is sent from that pickup point');
  if (sent(group)) throw new Refused(422, 'This parcel is already on its way');
  const method = body.method || null;
  if (!method) return Order.setShipChoice(order.id, group.key, null);
  if (!bookable(method)) throw new Refused(422, `Choose ${['the cheapest', ...(settings.shiprocket ? ['Shiprocket'] : []), ...partners.KEYS.map(partners.nameOf)].join(', ')}`);
  if (method === 'shiprocket' && !settings.shiprocket) throw new Refused(422, SHIPROCKET_OFF);
  const ready = await partners.readyFor(order.store);
  if (method === partners.CHEAPEST && ready.length < 2) throw new Refused(422, `The cheaper one can be booked once ${partners.allNames()} are both set up (Settings › Shipping)`);
  if (partners.isPartner(method) && !ready.includes(method)) throw new Refused(422, `${partners.nameOf(method)} is not set up for this shop (Settings › Shipping)`);
  let courierId = null;
  if (method === 'shiprocket' && body.courier_id !== undefined && body.courier_id !== null && body.courier_id !== '') {
    courierId = Number(body.courier_id);
    if (!(Number.isInteger(courierId) && courierId > 0)) throw new Refused(422, 'Choose a courier from the rates');
  }
  const pickupId = method === partners.CHEAPEST ? null : await chosenPoint(order, body.pickup_id);
  const location = partners.isPartner(method) && partners.hasLocations(method) ? readLocation(body.location) : null;
  return Order.setShipChoice(order.id, group.key, { method, courier_id: courierId, courier: courierId ? text(body.courier, 80) : '', pickup_id: pickupId, location, error: '' });
}

// The packed weight and box of one of the shop's parcels ({ key, weight (grams), length, breadth,
// height (cm) }; none of them: its products' weight again), entered before it is booked: the
// courier rates are worked out from it, and the courier is booked with it (packingOf)
async function pack(order, body = {}) {
  if (!shippable(order)) throw new Refused(422, 'Only a paid order that is not cancelled can be shipped');
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const group = groups.find((g) => g.key === body.key);
  if (!group) throw new Refused(404, 'Nothing in this order is sent from that pickup point');
  if (sent(group)) throw new Refused(422, 'This parcel is already on its way: it was booked with the weight it had then');
  if (group.shiprocket_shipment_id) throw new Refused(422, 'This parcel is already in Shiprocket with its weight and box: change them in Shiprocket before booking the courier');
  await Order.setPacking(order.id, group.key, readPacking(body));
}

// Books the shop's parcels of an order just approved as chosen (choiceOf), each with its pickup asked
// for (Shiprocket and Delhivery; Shadowfax collects without being asked). A parcel that cannot be
// booked keeps why, for the order's page, where another way can be chosen: the order stays approved.
// Answers [{ key, method, booked, error }].
async function bookChosen(order) {
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const ready = await partners.readyFor(order.store);
  const done = [];
  for (const group of groups) {
    if (sent(group)) continue;
    const choice = choiceOf(order, group, settings, ready);
    if (!choice || !bookable(choice.method)) continue;
    const saved = (order.ship_choices || {})[group.key] || null;
    try {
      if (choice.method === 'shiprocket') {
        if (!choice.courier_id && !group.shiprocket_shipment_id) await createShipment(await Order.findById(order.id), group.key, choice.pickup_id);
        await bookCourier(await Order.findById(order.id), { key: group.key, courier_id: choice.courier_id, pickup_id: choice.pickup_id });
      } else {
        await bookDirect(await Order.findById(order.id), { key: group.key, partner: choice.method, location: choice.location, pickup_id: choice.pickup_id });
      }
      if (saved && saved.error) await Order.setShipChoice(order.id, group.key, { ...saved, error: '' });
      done.push({ key: group.key, method: choice.method, booked: true });
    } catch (err) {
      if (!(err instanceof Refused)) console.error('Booking on approval failed:', err);
      await Order.setShipChoice(order.id, group.key, { ...(saved || {}), error: String(err.message).slice(0, 300) });
      done.push({ key: group.key, method: choice.method, booked: false, error: err.message });
    }
  }
  return done;
}

// ---- A courier booking cancelled (asked for on 28 Dec 2026: "I have mistakely created this
// booking i have canceled again i need to book") ----

// How the courier booking of one of the shop's parcels can be cancelled from here: 'courier' (the
// courier is asked to cancel it: Shiprocket, Delhivery), 'here' (cancelled in the courier's own
// panel, then freed here: Shadowfax), or null (not booked with a courier from here, or delivered)
function cancelWay(group) {
  if (!group.awb || group.delivered_at || group.seller_id) return null;
  if (group.method === 'shiprocket') return 'courier';
  if (partners.isPartner(group.method)) return partners.cancels(group.method) ? 'courier' : 'here';
  return null;
}

// Cancels the courier booking of one of the shop's parcels ({ key, here_only }), so it can be booked
// again. The courier is asked to cancel it (Shiprocket gives the charge back to the wallet; Delhivery
// charges only for a parcel it collects), unless `here_only`: it was cancelled in the courier's own
// panel already. The parcel is then freed here: its tracking number and charge go (kept in
// order.cancelled_bookings, and no longer counted in the accounts' courier charges); one in
// Shiprocket stays there, for a courier to be booked again. An order marked shipped goes back to
// ready for shipment, and the customer is told the new tracking number once it is booked again.
async function cancelBooking(order, { key, here_only: hereOnly = false } = {}) {
  if (order.status === 'delivered') throw new Refused(422, 'This order is delivered already');
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const group = groups.find((g) => g.key === key);
  if (!group) throw new Refused(404, 'Nothing in this order is sent from that pickup point');
  const way = cancelWay(group);
  if (!way) throw new Refused(422, group.delivered_at ? 'This parcel is delivered already' : 'This parcel has no courier booking to cancel');
  const name = group.method === 'shiprocket' ? 'Shiprocket' : partners.nameOf(group.method);
  if (!hereOnly) {
    if (way === 'here') throw new Refused(422, `${name} cannot be asked to cancel it from here: cancel the booking in ${name}'s own panel, then free the parcel here`);
    try {
      if (group.method === 'shiprocket') await shiprocketFor(order, group).cancelAwb(group.awb);
      else await partners.of(group.method, order.store, group.partner_account || 'shared').cancel(group.awb);
    } catch (err) {
      if (err instanceof Refused) throw err;
      console.error(`${name}:`, err.message);
      // A refusal (422, not 502: a web server in front may put its own page in place of a 5xx
      // answer), for the order's page to offer freeing it here only
      throw new Refused(422, err.message);
    }
  }
  await Order.keepCancelledBooking(order.id, {
    key: group.key, method: group.method, courier: group.courier || name, awb: group.awb, charge: group.charge ?? null, sent_at: group.sent_at || null, cancelled_at: now(), with_courier: !hereOnly,
  });
  Object.assign(group, { awb: '', courier: '', courier_id: null, charge: null, tracking_url: '', pickup_at: '', pickup_note: '', note: '', sent_at: null },
    group.method === 'shiprocket' ? {} : { method: null, partner_account: '', partner_location: '', collect_point: '' });
  await saveShipment(order, groups, group.key, {});
  // Back to ready for shipment, the customer to be told again once it is booked again
  if (order.status === 'shipped') {
    await Order.forgetNotified(order.id, 'order_shipped');
    await Order.setSellerItemsStatus(order.id, null, 'ready');
  }
}

// The tracking number of one of the shop's parcels booked with a delivery partner from here, changed
// to that of a booking made in the partner's own panel instead (asked for on 28 Dec 2026: "For this
// order tracking number need to change AWB 79496910000136 delivery courier", "need to sent email
// with updated awb"): { key, awb, tell }. The old one is kept in order.cancelled_bookings; the
// parcel is tracked, and its label printed, with the new one. `tell`: the customer is emailed the
// new tracking number, once the order is marked shipped.
async function changeTracking(order, { key, awb, tell = true } = {}) {
  if (order.status === 'delivered') throw new Refused(422, 'This order is delivered already');
  const settings = await Setting.all(order.store);
  const groups = await shopShipments(order, await Order.items(order.id), settings);
  const group = groups.find((g) => g.key === key);
  if (!group) throw new Refused(404, 'Nothing in this order is sent from that pickup point');
  if (!group.awb || !partners.isPartner(group.method)) throw new Refused(422, `Only a parcel booked with ${partners.allNames().replace(' and ', ' or ')} from here can be given a new tracking number`);
  const next = String(awb ?? '').replace(/\s+/g, '').toUpperCase();
  if (!AWB.test(next)) throw new Refused(422, 'Please check the tracking number', { awb: 'Enter the tracking (AWB) number: letters and digits, 4 to 40' });
  if (next === group.awb) throw new Refused(422, 'That is its tracking number already', { awb: 'That is its tracking number already' });
  const name = partners.nameOf(group.method);
  const module = partners.PARTNERS[group.method];
  await Order.keepCancelledBooking(order.id, {
    key: group.key, method: group.method, courier: group.courier || name, awb: group.awb, charge: group.charge ?? null, sent_at: group.sent_at || null, cancelled_at: now(), with_courier: false, replaced_by: next,
  });
  Object.assign(group, { awb: next, tracking_url: module.isTestAwb(next) ? '' : module.trackingPage(next), pickup_at: '', pickup_note: `Booked in ${name}'s own panel: collected as asked there` });
  await saveShipment(order, groups, group.key, {});
  if (tell !== false && order.status === 'shipped') require('./notifyService').trackingChanged(order.id);
}

// The partner service a parcel of the order was booked with, by its tracking number: { key, service }, or null
function partnerFor(order, awb) {
  const shipment = ((order && order.shipments) || []).find((x) => x.awb === awb && partners.isPartner(x.method));
  return shipment ? { key: shipment.method, service: partners.of(shipment.method, order.store, shipment.partner_account || 'shared') } : null;
}

// The shipping label of one of the order's parcels booked with a partner directly: { type, data }
async function partnerLabel(order, awb) {
  const found = partnerFor(order, awb);
  if (!found) throw new Refused(404, `No parcel booked with ${partners.allNames().replace(' and ', ' or ')} has that tracking number in this order`);
  if (partners.PARTNERS[found.key].isTestAwb(awb)) throw new Refused(422, 'A parcel booked while delivery was in test has no label');
  return viaPartner(partners.nameOf(found.key), () => found.service.label(awb));
}

// The Shiprocket service to track a tracking number of the order with: the account its parcel was
// entered in (shared for a parcel from before shops had accounts of their own)
function trackerFor(order, awb) {
  const shipment = ((order && order.shipments) || []).find((x) => x.awb === awb);
  return shiprocket.of(order && order.store, (shipment && shipment.shiprocket_account) || shiprocket.SHARED);
}

// Where a parcel is, from the courier: `awb` one of the order's tracking numbers (its first when
// left out). A courier booked directly is not asked: its tracking page is given instead. `owner`
// (a seller's id) keeps to that seller's own parcels.
async function track(order, awb, owner) {
  const shipments = (order && order.shipments) || [];
  const awbs = owner === undefined ? (order ? Order.awbsOf(order) : []) : shipments.filter((x) => (x.seller_id ?? null) === owner).map((x) => x.awb).filter(Boolean);
  const wanted = awb || awbs[0];
  if (!wanted || !awbs.includes(wanted)) throw new Refused(404, 'No tracking number for this order yet');
  const other = Order.manualShipment(order, wanted);
  if (other) return other;
  const direct = partnerFor(order, wanted);
  if (direct) return viaPartner(partners.nameOf(direct.key), () => direct.service.track(wanted));
  return viaShiprocket(() => trackerFor(order, wanted).track(wanted));
}

// The sellers' parcels of an order, for the admin's page: who sends each and how far it has got
async function sellersParcels(order, items) {
  const sellerIds = [...new Set(items.filter((item) => item.seller_id && item.status !== 'cancelled').map((item) => item.seller_id))];
  const list = [];
  for (const sellerId of sellerIds) {
    const name = (items.find((item) => item.seller_id === sellerId) || {}).seller_name || '';
    for (const group of await sellerShipments(order, items, sellerId)) list.push({ ...group, seller_name: name });
  }
  return list;
}

// A parcel as the panels show it, its items as name, unit and quantity; `partner`: booked directly
// with a delivery partner (its label can be printed); `cancel`: how its booking can be cancelled (cancelWay)
const shown = ({ items: held, ...group }) => ({ ...group, partner: partners.isPartner(group.method), cancel: cancelWay(group), items: held.map((item) => ({ name: item.name, unit: item.unit || '', qty: item.quantity })) });

module.exports = {
  Refused, shopShipments, sellerShipments, sellersParcels, parcelsOf, shown, sent, manual,
  createShipment, rates, bookCourier, sendManually, track, trackerFor, bookDirect, partnerLabel, sendingFor, choose, pack, cancelBooking, changeTracking, bookChosen, withChoices,
};
