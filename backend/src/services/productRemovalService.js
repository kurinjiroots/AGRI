// Deleting switched-off products for good, with every order that has any of them: for clearing
// test products and test orders out of a shop. Only products that are switched off can go (a
// product on sale is switched off first), and the admin sees what goes before it goes (preview).
//
// With each order go its payment record, invoice and parcels (all kept on the order), the stock
// movements it made, and the log of the emails and messages sent about it. Stock the order took
// out of products that stay is put back, and a discount code it used is counted as unused again.
// Support requests about the order stay, no longer linked to it. Each product's reviews go with it.
// Parcels booked with the courier and payments taken are not cancelled there.
const { col } = require('../config/db');
const Order = require('../models/orderModel');

const SWITCHED_OFF = { active: { $nin: [1, true] } };
const LISTED = { _id: 0, id: 1, name: 1, unit: 1, image: 1, seller_id: 1, variants: 1, sku: 1 };

// The switched-off products of a shop, each with how many orders have it: [{ id, name, unit,
// image, sizes, sku, seller_name, orders }]
async function switchedOff(store) {
  const products = await col('products').find({ store, ...SWITCHED_OFF }, { projection: LISTED }).sort({ name: 1 }).toArray();
  const ids = products.map((p) => p.id);
  const [counts, sellers] = await Promise.all([
    ids.length ? col('orders').aggregate([
      { $match: { store, 'items.product_id': { $in: ids } } },
      { $project: { _id: 0, ids: { $setIntersection: ['$items.product_id', ids] } } },
      { $unwind: '$ids' },
      { $group: { _id: '$ids', n: { $sum: 1 } } },
    ]).toArray() : [],
    col('sellers').find({ id: { $in: [...new Set(products.map((p) => p.seller_id).filter(Boolean))] } }, { projection: { _id: 0, id: 1, name: 1 } }).toArray(),
  ]);
  const ordered = new Map(counts.map((c) => [c._id, c.n]));
  const sellerName = new Map(sellers.map((s) => [s.id, s.name]));
  return products.map((p) => ({
    id: p.id, name: p.name, unit: p.unit || '', image: p.image || null, sku: p.sku || '', sizes: (p.variants || []).length,
    seller_name: p.seller_id ? sellerName.get(p.seller_id) || '' : '', orders: ordered.get(p.id) || 0,
  }));
}

// The orders that have any of these products: [{ id, order_no, created_at, customer_name, email,
// total, currency, payment_status, status, lines: [{ name, label, quantity, going }] }], newest first.
// `going` says the line's product is one of those being deleted (the others stay).
async function ordersWith(store, ids) {
  if (!ids.length) return [];
  const orders = await col('orders').find({ store, 'items.product_id': { $in: ids } }, {
    projection: { _id: 0, id: 1, order_no: 1, created_at: 1, customer_name: 1, email: 1, total: 1, currency: 1, payment_status: 1, status: 1, items: 1 },
  }).sort({ id: -1 }).toArray();
  return orders.map(({ items, ...order }) => ({
    ...order,
    lines: (items || []).map((line) => ({ name: line.name, label: line.unit || '', quantity: line.quantity, going: ids.includes(line.product_id) })),
  }));
}

// What deleting would take: the shop's switched-off products, and the orders that have the ones
// chosen (`ids`; all of them when not given)
async function preview(store, ids) {
  const products = await switchedOff(store);
  const chosen = ids ? products.filter((p) => ids.includes(p.id)).map((p) => p.id) : products.map((p) => p.id);
  return { products, chosen, orders: await ordersWith(store, chosen) };
}

// Deletes those of `ids` that are switched-off products of the shop, with their orders (see the
// top of the file). Answers { products, orders }: how many of each were deleted.
async function remove(store, ids) {
  const products = await col('products').find({ store, id: { $in: ids }, ...SWITCHED_OFF }, { projection: { _id: 0, id: 1 } }).toArray();
  const productIds = products.map((p) => p.id);
  if (!productIds.length) return { products: 0, orders: 0 };
  const orders = await col('orders').find({ store, 'items.product_id': { $in: productIds } }, { projection: { _id: 0, id: 1, payment_status: 1, status: 1, coupon_code: 1 } }).toArray();
  for (const order of orders) {
    const paid = order.payment_status === 'paid';
    // A paid order that was not cancelled has its goods out of stock: they go back
    if (paid && order.status !== 'cancelled') await Order.adjustStock(order.id, +1);
    // A paid order counted a use of its discount code
    if (paid && order.coupon_code) await col('coupons').updateOne({ code: order.coupon_code, used: { $gt: 0 } }, { $inc: { used: -1 } });
  }
  const orderIds = orders.map((o) => o.id);
  if (orderIds.length) {
    await col('stock_moves').deleteMany({ ref_type: 'order', ref_id: { $in: orderIds } });
    await col('notifications').deleteMany({ order_id: { $in: orderIds } });
    await col('support_tickets').updateMany({ order_id: { $in: orderIds } }, { $set: { order_id: null } });
    await col('orders').deleteMany({ id: { $in: orderIds } });
  }
  await col('reviews').deleteMany({ product_id: { $in: productIds } });
  await col('products').deleteMany({ id: { $in: productIds }, ...SWITCHED_OFF });
  return { products: productIds.length, orders: orderIds.length };
}

module.exports = { preview, remove };
