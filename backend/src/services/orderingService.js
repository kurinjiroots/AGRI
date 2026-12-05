// Who can place orders on the website now (admin › Settings › Online orders):
//   A test customer (their email is in the admin's list) always can, in either shop, so the
//   checkout can be tried on the real site before it opens to everyone: with test payments
//   while payments are in test, with real money once they are live.
//   Everyone else only while online orders are switched on and payments are live. With test
//   payments anyone who knows the gateway's published test cards could "pay" for real goods.
// The exception is PAYMENT_PROVIDER=mock (pretend payments, for trying the shop on a computer):
// there everyone can order while online orders are on.
const Setting = require('../models/settingModel');
const payments = require('./paymentService');

const openToEveryone = ({ ordersOpen, paymentMode, provider }) => !!ordersOpen && (paymentMode === 'live' || provider === 'mock');

// Can shoppers who are not test customers order now?
const forEveryone = async () => openToEveryone({ ordersOpen: await Setting.ordersOpen(), paymentMode: await payments.mode(), provider: payments.PROVIDER });

// Can this customer order now? `customer` needs only its email (none for a visitor).
async function canOrder(customer) {
  if (customer && (await Setting.isTestCustomer(customer.email))) return true;
  return forEveryone();
}

module.exports = { openToEveryone, forEveryone, canOrder };
