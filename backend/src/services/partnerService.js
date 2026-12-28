// The delivery partners a shop books directly, on its own account with each, beside Shiprocket
// (asked for on 12 Dec 2026: "Delivery courior also add", Delhivery; DTDC was added the same day
// and taken out again: "remove dtdc"; Shadowfax on 23 Dec 2026: "shadowfax360"). Each is a service
// of the same shape (delhiveryService, shadowfaxService): of(store, account) answers it for one shop, with
//   serviceability(from, to, grams)  the delivery charge, as Shiprocket's serviceability answers
//   quote({ from, to, grams })        the same for a parcel on an order's page, with what it is based on
//   book(order, items, parcel)        books a parcel: { awb, courier }
//   locations()                       its pickup locations in the shop's account, to choose one
//   label(awb)                        its label to print: { type, data }
//   track(awb)                        where it is: { status, url, events }
//   check()                           whether its login works
// and isTest(), madeUp(), hasLogin(), canTrack(), configError(), account, own, login (the names of
// its login settings in .env) and names (every setting it reads from .env). A partner whose module
// has LOCATIONS false collects from the pickup point's address, with no pickup locations to choose.
// A shop can charge delivery by one of them (Settings › Shipping, delivery_mode: its key), or by
// the cheaper of them for each parcel (delivery_mode 'cheapest': cheapest below), and book any of
// them from an order's page once its login is set.
const Setting = require('../models/settingModel');

const PARTNERS = {
  delhivery: require('./delhiveryService'),
  shadowfax: require('./shadowfaxService'),
};
const KEYS = Object.keys(PARTNERS);
const isPartner = (key) => KEYS.includes(key);
const nameOf = (key) => (PARTNERS[key] ? PARTNERS[key].NAME : '');
const of = (key, store, account) => PARTNERS[key].of(store, account);
// Does the partner have pickup locations to choose from (Delhivery), or collect from the pickup point's address?
const hasLocations = (key) => !!PARTNERS[key] && PARTNERS[key].LOCATIONS !== false;
// Can the partner be asked to cancel a booking from here (Delhivery)? Otherwise (Shadowfax) it is
// cancelled in the partner's own panel, and the parcel only freed here
const cancels = (key) => !!PARTNERS[key] && PARTNERS[key].CANCELS === true;

// The way of charging delivery by whichever partner asks less for each parcel
const CHEAPEST = 'cheapest';
// A delivery_mode charged by the partners: one of them, or the cheaper of them
const isMode = (mode) => mode === CHEAPEST || isPartner(mode);
// "Delhivery and Shadowfax"
const allNames = () => KEYS.map(nameOf).join(' and ');

// Can the shop's parcels be booked with this partner? Once the shop has its login, or charges
// delivery by it, or by the cheaper of the partners (in test, without a login, booking only pretends)
async function ready(key, store) {
  const service = of(key, store);
  if (service.hasLogin()) return true;
  const mode = await Setting.get('delivery_mode', store);
  return (mode === key || mode === CHEAPEST) && !(await service.configError());
}

// The partners the shop's parcels can be booked with now
async function readyFor(store) {
  const list = [];
  for (const key of KEYS) if (await ready(key, store)) list.push(key);
  return list;
}

// What each partner ready for the shop asks for one parcel, the cheapest first:
// [{ key, name, serviceable, charge, …its quote or serviceability }]. A partner that could not be
// asked is listed with its `error`. `ask(service)` asks one (its serviceability, or its quote).
async function compare(store, ask) {
  const keys = await readyFor(store);
  const answers = await Promise.all(keys.map(async (key) => {
    try {
      return { ...(await ask(of(key, store))), key, name: nameOf(key) };
    } catch (err) {
      return { key, name: nameOf(key), serviceable: false, error: err.message };
    }
  }));
  const rank = (answer) => (answer.serviceable ? answer.charge : Infinity);
  return answers.sort((a, b) => rank(a) - rank(b));
}

// The cheaper of the partners ready for the shop, as a service that prices a parcel as one partner
// does (serviceability): the cheapest partner's answer, with `partner` (its key), `options` (how
// many serve the route) and `compared` (what each asked: [{ partner, name, serviceable, charge }]).
// None ready, or none could be asked: an error, so checkout falls back to the fixed fee. `pins`: the
// PIN code a partner collects the parcel from, when not the parcel's own ({ <key>: pincode }: the
// shop's pickup point for that partner).
function cheapest(store, pins = {}) {
  return {
    key: CHEAPEST, name: `The cheaper of ${allNames()}`, store,
    configError: async () => ((await readyFor(store)).length ? null : `No delivery partner is set up: add ${KEYS.map((key) => of(key, store).login.join(' and ')).join(' or ')} to the server's settings`),
    async serviceability(from, to, grams) {
      const answers = await compare(store, (service) => service.serviceability(pins[service.key] || from, to, grams));
      if (!answers.length) throw new Error(`No delivery partner is set up (${allNames()})`);
      if (answers.every((answer) => answer.error)) throw new Error(answers.map((answer) => answer.error).join('; '));
      const compared = answers.map((answer) => ({ partner: answer.key, name: answer.name, serviceable: !!answer.serviceable, charge: answer.serviceable ? answer.charge : null, from: pins[answer.key] || String(from) }));
      const [best] = answers;
      // None delivers there, as far as is known: while one of them could not be asked, the fixed fee
      // is charged instead (the error), so the shop keeps selling
      if (!best.serviceable && answers.some((answer) => answer.error)) throw new Error(answers.filter((answer) => answer.error).map((answer) => answer.error).join('; '));
      if (!best.serviceable) return { serviceable: false, compared };
      const { key, name, error, ...rate } = best; // eslint-disable-line no-unused-vars
      return { ...rate, partner: key, options: answers.filter((answer) => answer.serviceable).length, compared };
    },
  };
}

module.exports = { PARTNERS, KEYS, CHEAPEST, isPartner, isMode, nameOf, allNames, of, hasLocations, cancels, ready, readyFor, compare, cheapest };
