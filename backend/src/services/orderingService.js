// Who can place orders in a shop now (admin › Settings › Online orders, each shop its own):
//   A test customer (their email is in the shop's list) always can, so the
//   checkout can be tried on the real site before it opens to everyone: with test payments
//   while payments are in test, with real money once they are live.
//   Everyone else only while online orders are switched on and payments are live. With test
//   payments anyone who knows the gateway's published test cards could "pay" for real goods.
// The exception is PAYMENT_PROVIDER=mock (pretend payments, for trying the shop on a computer):
// there everyone can order while online orders are on.
const Setting = require('../models/settingModel');
const payments = require('./paymentService');

const openToEveryone = ({ ordersOpen, paymentMode, provider }) => !!ordersOpen && (paymentMode === 'live' || provider === 'mock');

// Can shoppers who are not test customers order in the shop now?
const forEveryone = async (store) => openToEveryone({ ordersOpen: await Setting.ordersOpen(store), paymentMode: await payments.mode(store), provider: payments.PROVIDER });

// Can this customer order in the shop now? `customer` needs only its email (none for a visitor).
async function canOrder(customer, store) {
  if (customer && (await Setting.isTestCustomer(customer.email, store))) return true;
  return forEveryone(store);
}

module.exports = { openToEveryone, forEveryone, canOrder };
