// Orders the courier has delivered are marked delivered here too (asked for on 26 Dec 2026: "If
// delivery and shadowfox deliverd marked by them it need to reflect my site and that order also
// need to mark as delivered in our system").
//
// Every so often (watch) each shipped order's parcels booked with a delivery partner directly
// (Delhivery, Shadowfax: partnerService) are tracked. A parcel the courier says it delivered keeps
// when (`delivered_at`, India's time as the courier gives it: "2026-12-26 15:42"); each parcel asked
// about keeps the courier's own words for where it is (`courier_status`) and when it was asked
// (`tracked_at`). Once every parcel of an order is delivered, the order is marked delivered as by
// hand (orderModel.setStatus): the customer is told by email and WhatsApp, and their order page
// shows it. `auto_delivered_at` says it was done so, and `delivered_by` by whose word.
//
// Left to the admin: an order with a parcel sent any other way (the shop's own delivery, a courier
// it booked itself, Shiprocket) or with lines a seller sends, a parcel booked while delivery was in
// test, and an order the admin moved back from delivered ("Not delivered yet"): it stays as they set it.
const { col, now } = require('../config/db');
const { SHOPS } = require('../config/sites');
const Order = require('../models/orderModel');
const partners = require('./partnerService');

// Parcels shipped longer ago than this are no longer asked about
const DAYS = 45;
// Between two asks, so neither courier is asked too often at once
const GAP_MS = 400;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// The parcels the shop sent of an order with a delivery partner booked directly, with a real
// tracking number (not one made up while delivery was in test)
const partnerParcels = (order) => (order.shipments || []).filter((s) => !s.seller_id && partners.isPartner(s.method) && s.awb && !partners.PARTNERS[s.method].isTestAwb(s.awb));

// Whether the order is delivered once those are: every parcel the shop sent of it went with a
// partner, and no seller sends any of it
function wholeByPartners(order) {
  const shopParcels = (order.shipments || []).filter((s) => !s.seller_id);
  const sellers = (order.items || []).some((item) => item.seller_id && item.status !== 'cancelled');
  return shopParcels.length > 0 && !sellers && partnerParcels(order).length === shopParcels.length;
}

// Tracks the parcels not yet delivered of `store`'s shipped orders, and marks delivered each order
// whose parcels all are. Answers { asked, delivered: the order numbers marked delivered }.
async function checkStore(store, { gap = GAP_MS } = {}) {
  const since = new Date(Date.now() - DAYS * 86400000).toISOString().slice(0, 19).replace('T', ' ');
  const orders = await col('orders').find({
    store, status: 'shipped', payment_status: 'paid', auto_delivered_at: { $exists: false },
    $or: [{ shipped_at: { $gte: since } }, { shipped_at: null }], 'shipments.method': { $in: partners.KEYS },
  }, { projection: { _id: 0, id: 1, order_no: 1, store: 1, shipments: 1, 'items.seller_id': 1, 'items.status': 1 } }).sort({ id: 1 }).limit(300).toArray();
  let asked = 0;
  const delivered = [];
  for (const order of orders) {
    for (const parcel of partnerParcels(order)) {
      if (parcel.delivered_at) continue;
      if (asked && gap) await sleep(gap);
      asked += 1;
      let found;
      try {
        found = await partners.of(parcel.method, order.store, parcel.partner_account || 'shared').track(parcel.awb);
      } catch (err) {
        console.error(`Could not track parcel ${parcel.awb} of order ${order.order_no}: ${err.message}`);
        continue;
      }
      const set = { 'shipments.$.courier_status': String(found.status || ''), 'shipments.$.tracked_at': now() };
      if (found.delivered) {
        parcel.delivered_at = found.delivered_at || now().slice(0, 16);
        set['shipments.$.delivered_at'] = parcel.delivered_at;
      }
      await col('orders').updateOne({ id: order.id, 'shipments.awb': parcel.awb }, { $set: set });
    }
    const parcels = partnerParcels(order);
    if (!wholeByPartners(order) || !parcels.every((p) => p.delivered_at)) continue;
    const by = [...new Set(parcels.map((p) => partners.nameOf(p.method)))].join(' and ');
    // Marked once, and only while it is still shipped
    const claimed = await col('orders').updateOne({ id: order.id, status: 'shipped', auto_delivered_at: { $exists: false } }, { $set: { auto_delivered_at: now(), delivered_by: by } });
    if (!claimed.modifiedCount) continue;
    await Order.setStatus(await Order.findById(order.id), 'delivered');
    delivered.push(order.order_no);
    console.log(`Order ${order.order_no} marked delivered: ${by} delivered it`);
  }
  return { asked, delivered };
}

// Runs checkStore for every shop every `seconds` while the server runs (one round at a time)
function watch(seconds = 1800) {
  let running = false;
  const timer = setInterval(async () => {
    if (running) return;
    running = true;
    for (const store of SHOPS) {
      try {
        await checkStore(store);
      } catch (err) {
        console.error(`Could not check the ${store} shop's parcels with the couriers:`, err.message);
      }
    }
    running = false;
  }, seconds * 1000);
  timer.unref();
  return timer;
}

module.exports = { checkStore, watch, partnerParcels, wholeByPartners, DAYS };
