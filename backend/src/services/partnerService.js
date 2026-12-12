// The delivery partners a shop books directly, on its own account with each, beside Shiprocket
// (asked for on 12 Dec 2026: "Delivery courior also add", Delhivery; DTDC was added the same day
// and taken out again: "remove dtdc"). Each is a service of the same shape (delhiveryService):
// of(store, account) answers it for one shop, with
//   serviceability(from, to, grams)  the delivery charge, as Shiprocket's serviceability answers
//   quote({ from, to, grams })        the same for a parcel on an order's page, with what it is based on
//   book(order, items, parcel)        books a parcel: { awb, courier }
//   locations()                       its pickup locations in the shop's account, to choose one
//   label(awb)                        its label to print: { type, data }
//   track(awb)                        where it is: { status, url, events }
//   check()                           whether its login works
// and isTest(), madeUp(), hasLogin(), canTrack(), configError(), account, own, login (the names of
// its login settings in .env) and names (every setting it reads from .env).
// A shop can charge delivery by one of them (Settings › Shipping, delivery_mode: its key), and book
// any of them from an order's page once its login is set.
const Setting = require('../models/settingModel');

const PARTNERS = {
  delhivery: require('./delhiveryService'),
};
const KEYS = Object.keys(PARTNERS);
const isPartner = (key) => KEYS.includes(key);
const nameOf = (key) => (PARTNERS[key] ? PARTNERS[key].NAME : '');
const of = (key, store, account) => PARTNERS[key].of(store, account);

// Can the shop's parcels be booked with this partner? Once the shop has its login, or charges
// delivery by it (in test, without a login, booking only pretends)
async function ready(key, store) {
  const service = of(key, store);
  if (service.hasLogin()) return true;
  return (await Setting.get('delivery_mode', store)) === key && !(await service.configError());
}

// The partners the shop's parcels can be booked with now
async function readyFor(store) {
  const list = [];
  for (const key of KEYS) if (await ready(key, store)) list.push(key);
  return list;
}

module.exports = { PARTNERS, KEYS, isPartner, nameOf, of, ready, readyFor };
