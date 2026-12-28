// Orders the courier has delivered are marked delivered here too (asked for on 26 Dec 2026: "If
// delivery and shadowfox deliverd marked by them it need to reflect my site and that order also
// need to mark as delivered in our system").
//
// Every so often (watch) each shipped order's parcels booked with a delivery partner directly
// (Delhivery, Shadowfax: partnerService) or through Shiprocket are tracked (Shiprocket's since 27
// Dec 2026: "Product delivered but still my admin panel not reflected and not changed status"). A parcel the courier says it delivered keeps
// when (`delivered_at`, India's time as the courier gives it: "2026-12-26 15:42"); each parcel asked
// about keeps the courier's own words for where it is (`courier_status`) and when it was asked
// (`tracked_at`). Once every parcel of an order is delivered, the order is marked delivered as by
// hand (orderModel.setStatus): the customer is told by email and WhatsApp, and their order page
// shows it. `auto_delivered_at` says it was done so, and `delivered_by` by whose word.
//
// Left to the admin: an order with a parcel sent any other way (the shop's own delivery, a courier
// it booked itself) or with lines a seller sends, a parcel booked while delivery was in
// test, and an order the admin moved back from delivered ("Not delivered yet"): it stays as they set it.
const { col, now } = require('../config/db');
const { SHOPS } = require('../config/sites');
const Order = require('../models/orderModel');
const partners = require('./partnerService');
const shiprocket = require('./shiprocketService');

// Parcels shipped longer ago than this are no longer asked about
const DAYS = 45;
// Between two asks, so neither courier is asked too often at once
const GAP_MS = 400;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

const viaShiprocket = (s) => s.method === 'shiprocket';
// The parcels the shop sent of an order with a delivery partner booked directly or through
// Shiprocket, with a real tracking number (not one made up while delivery was in test)
const trackedParcels = (order) => (order.shipments || []).filter((s) => !s.seller_id && s.awb
  && (viaShiprocket(s) ? !shiprocket.isTestAwb(s.awb) : partners.isPartner(s.method) && !partners.PARTNERS[s.method].isTestAwb(s.awb)));

// Whether the order is delivered once those are: every parcel the shop sent of it went one of those
// ways, and no seller sends any of it
function wholeTracked(order) {
  const shopParcels = (order.shipments || []).filter((s) => !s.seller_id);
  const sellers = (order.items || []).some((item) => item.seller_id && item.status !== 'cancelled');
  return shopParcels.length > 0 && !sellers && trackedParcels(order).length === shopParcels.length;
}

// Who to ask about a parcel: the partner it was booked with, or the Shiprocket account it was
// entered in (shared for one from before shops had accounts of their own), as the order page does
const trackerOf = (parcel, store) => (viaShiprocket(parcel)
  ? shiprocket.of(store, parcel.shiprocket_account || shiprocket.SHARED)
  : partners.of(parcel.method, store, parcel.partner_account || 'shared'));
// Who delivered it, for the order page: "Delhivery", or "Delhivery Air via Shiprocket"
const deliveredBy = (parcel) => (viaShiprocket(parcel) ? (parcel.courier ? `${parcel.courier} via Shiprocket` : 'Shiprocket') : partners.nameOf(parcel.method));

// Tracks the parcels not yet delivered of `store`'s shipped orders, and marks delivered each order
// whose parcels all are. Answers { asked, delivered: the order numbers marked delivered }.
async function checkStore(store, { gap = GAP_MS } = {}) {
  const since = new Date(Date.now() - DAYS * 86400000).toISOString().slice(0, 19).replace('T', ' ');
  const orders = await col('orders').find({
    store, status: 'shipped', payment_status: 'paid', auto_delivered_at: { $exists: false },
    $or: [{ shipped_at: { $gte: since } }, { shipped_at: null }], 'shipments.method': { $in: [...partners.KEYS, 'shiprocket'] },
  }, { projection: { _id: 0, id: 1, order_no: 1, store: 1, shipments: 1, 'items.seller_id': 1, 'items.status': 1 } }).sort({ id: 1 }).limit(300).toArray();
  let asked = 0;
  const delivered = [];
  for (const order of orders) {
    for (const parcel of trackedParcels(order)) {
      if (parcel.delivered_at) continue;
      if (asked && gap) await sleep(gap);
      asked += 1;
      let found;
      try {
        found = await trackerOf(parcel, order.store).track(parcel.awb);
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
    const parcels = trackedParcels(order);
    if (!wholeTracked(order) || !parcels.every((p) => p.delivered_at)) continue;
    const by = [...new Set(parcels.map(deliveredBy))].join(' and ');
    // Marked once, and only while it is still shipped
    const claimed = await col('orders').updateOne({ id: order.id, status: 'shipped', auto_delivered_at: { $exists: false } }, { $set: { auto_delivered_at: now(), delivered_by: by } });
    if (!claimed.modifiedCount) continue;
    await Order.setStatus(await Order.findById(order.id), 'delivered');
    delivered.push(order.order_no);
    console.log(`Order ${order.order_no} marked delivered: ${by} delivered it`);
  }
  return { asked, delivered };
}

// Runs checkStore for every shop every `seconds` while the server runs (one round at a time), the
// first a minute after it starts
function watch(seconds = 1800) {
  let running = false;
  const round = async () => {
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
  };
  setTimeout(round, 60 * 1000).unref();
  const timer = setInterval(round, seconds * 1000);
  timer.unref();
  return timer;
}

module.exports = { checkStore, watch, trackedParcels, wholeTracked, DAYS };
