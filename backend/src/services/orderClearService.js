// Clearing a shop's orders (asked for on 12 Dec 2026: "Clear all orders in both panels"), run on the
// server by scripts/clear-orders.js, never from the panels. Every order of the shop goes from its
// admin and seller panels, or only those started with test money (paymentService.modeOf).
//
// Each order goes as when products are removed (productRemovalService): a paid order that was not
// cancelled puts its goods back in stock (a cancelled one already did) and a paid one undoes its use
// of a discount code; its stock moves and notifications go; a support request about it stays,
// without the order. Customers, products, sellers and their payouts stay. Once the database holds no
// order at all, order numbers (and so invoice numbers) start again from 1, as at the store's fresh
// start (config/freshStart.js).
const { col } = require('../config/db');
const Order = require('../models/orderModel');
const payments = require('./paymentService');

// The orders of `stores`: Agro's include those from before orders said their shop
const whereShops = (stores) => (stores.includes('agro') ? { $or: [{ store: { $in: stores } }, { store: null }, { store: '' }] } : { store: { $in: stores } });

// The orders that would go, oldest first: every one of the shops', or with `testOnly` those started
// with test money
async function chosen(stores, { testOnly = false } = {}) {
  const orders = await col('orders').find(whereShops(stores), { projection: { _id: 0 } }).sort({ id: 1 }).toArray();
  return testOnly ? orders.filter((order) => payments.modeOf(order) === 'test') : orders;
}

// What clearing `orders` takes, to be seen before: how many, how many with real money (and paid,
// and for how much, in paise), and when the first and last were placed
function summary(orders) {
  const live = orders.filter((order) => payments.modeOf(order) === 'live');
  const livePaid = live.filter((order) => order.payment_status === 'paid');
  return {
    orders: orders.length, test: orders.length - live.length, live: live.length,
    live_paid: livePaid.length, live_paid_total: livePaid.reduce((sum, order) => sum + (order.total || 0), 0),
    first: orders.length ? orders[0].created_at : null, last: orders.length ? orders[orders.length - 1].created_at : null,
  };
}

// Deletes `orders` (as chosen() gave them). Answers { orders: how many went, restarted: order
// numbers start again from 1 }.
async function clear(orders) {
  for (const order of orders) {
    const paid = order.payment_status === 'paid';
    if (paid && order.status !== 'cancelled') await Order.adjustStock(order.id, +1);
    if (paid && order.coupon_code) await col('coupons').updateOne({ code: order.coupon_code, used: { $gt: 0 } }, { $inc: { used: -1 } });
  }
  const ids = orders.map((order) => order.id);
  let deleted = 0;
  if (ids.length) {
    await col('stock_moves').deleteMany({ ref_type: 'order', ref_id: { $in: ids } });
    await col('notifications').deleteMany({ order_id: { $in: ids } });
    await col('support_tickets').updateMany({ order_id: { $in: ids } }, { $set: { order_id: null } });
    deleted = (await col('orders').deleteMany({ id: { $in: ids } })).deletedCount;
  }
  const restarted = (await col('orders').countDocuments({})) === 0;
  if (restarted) await col('counters').deleteMany({ _id: { $in: ['orders', 'order_items'] } });
  return { orders: deleted, restarted };
}

module.exports = { chosen, summary, clear };
