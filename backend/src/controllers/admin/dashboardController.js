const Order = require('../../models/orderModel');
const Product = require('../../models/productModel');
const Customer = require('../../models/customerModel');
const Support = require('../../models/supportModel');
const Enquiry = require('../../models/enquiryModel');
const Seller = require('../../models/sellerModel');
const Review = require('../../models/reviewModel');
const Setting = require('../../models/settingModel');
const payments = require('../../services/paymentService');
const ordering = require('../../services/orderingService');
const { wholePeriod, daysIn, addDays, everyDay } = require('../../utils/listQuery');

const DAYS = 30;
const dayKey = (date) => date.toISOString().slice(0, 10);

// Every one of the last `days` days, oldest first, with zeros on days without sales
async function salesSeries(days, store) {
  const byDay = new Map((await Order.dailySales(days, store)).map((row) => [row.day, row]));
  const series = [];
  const today = new Date();
  for (let back = days - 1; back >= 0; back--) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back));
    const row = byDay.get(dayKey(date));
    series.push({ day: dayKey(date), orders: row ? row.orders : 0, revenue: row ? row.revenue : 0 });
  }
  return series;
}

// Each day of days of one's own ({ from, to }), with zeros on days without sales: a year at most,
// the last of them for a longer period
async function salesSeriesIn(range, store) {
  const shown = daysIn(range) > 366 ? { from: addDays(range.to, -365), to: range.to } : range;
  const byDay = new Map((await Order.dailySales(shown, store)).map((row) => [row.day, row]));
  return everyDay(shown).map((day) => ({ day, orders: byDay.get(day)?.orders || 0, revenue: byDay.get(day)?.revenue || 0 }));
}

const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

// Figures for the shop being managed (req.store). Each shop has its own customers; sellers are
// shared, so their figures (which cover both shops) are left out for a shop's own login.
exports.show = async (req, res) => {
  const store = req.store;
  const paid = await Order.paidTotals(null, 0, store);
  const series = await salesSeries(DAYS, store);
  const sellers = req.shopOnly ? [] : await Seller.list();
  const thisWeek = series.slice(-7);
  const lastWeek = series.slice(-14, -7);
  const [toApprove, toFulfil] = await Promise.all([Order.countToApprove(store), Order.countToFulfil(store)]);

  res.json({
    currency: (await Setting.all(store)).currency,
    // All time
    revenue: paid.revenue,
    paidOrders: paid.orders,
    taxCollected: paid.tax,
    averageOrder: paid.orders ? Math.round(paid.revenue / paid.orders) : 0,
    // Placed orders to approve, and approved ones to ship (`ordersWaiting`: both, the menu's count)
    toApprove, toFulfil, ordersWaiting: toApprove + toFulfil,
    supportOpen: await Support.countOpen(store),
    enquiriesNew: await Enquiry.countNew(store),
    pendingProducts: await Product.countPending(store),
    pendingSellers: req.shopOnly ? 0 : await Seller.countPending(),
    pendingReviews: await Review.countPending(store),
    // Today, and what the money received is made of
    today: await Order.todayTotals(store),
    money: {
      ...await Order.moneySplit(null, store),
      // What sellers are owed now (their delivered items, less commission, less what was paid out)…
      owedToSellers: sellers.reduce((total, seller) => total + Math.max(seller.money.due, 0), 0),
      // …what will be owed once items on the way are delivered, and what has been paid out
      pendingToSellers: sellers.reduce((total, seller) => total + seller.money.pending, 0),
      paidToSellers: sellers.reduce((total, seller) => total + seller.money.paid, 0),
    },
    // (The house account is the store's own login, not a seller)
    sellers: sellers.filter((seller) => seller.active && seller.approval === 'approved' && !seller.house).length,
    stock: await Product.stockCounts(store),
    salesByCategory: await Order.salesByCategory(6, null, store),
    topCustomers: await Order.topCustomers(5, null, store),
    products: await Product.countActive(store),
    customers: await Customer.count(req.store),
    // The last 7 days next to the 7 before them, for the "up / down" marks
    week: {
      revenue: sum(thisWeek, 'revenue'), revenueBefore: sum(lastWeek, 'revenue'),
      orders: sum(thisWeek, 'orders'), ordersBefore: sum(lastWeek, 'orders'),
      customers: await Customer.countNew(7, req.store), customersBefore: await Customer.countNew(14, req.store) - await Customer.countNew(7, req.store),
    },
    series,
    statusCounts: Object.fromEntries((await Order.statusCounts(null, store)).map((row) => [row.status, row.n])),
    topProducts: await Order.topProducts(5, null, store),
    lowStock: await Product.lowStock(store),
    recentOrders: await Order.recentPaid(store),
    paymentProvider: payments.PROVIDER,
    paymentTest: await payments.testMode(store),
    paymentConfigError: await payments.configError(store),
    // Off: shoppers cannot order in this shop yet (Settings › Online orders, each shop its own)
    ordersOpen: await Setting.ordersOpen(store),
    // Whether everyone can order in it now (switched on and payments live), and how many test
    // customers can order meanwhile (orderingService)
    ordersForEveryone: await ordering.forEveryone(store),
    testCustomers: (await Setting.testCustomers(store)).length,
    shippingMode: await Setting.shippingMode(store),
  });
};

// The figures that depend on the period chosen at the top of the dashboard.
// ?days=1 (today), 7, 30, 90 or 365; anything else is all time. ?days=custom with ?from and ?to:
// days of one's own (asked for on 31 Dec 2026), compared with as many days just before them.
const PERIODS = [1, 7, 30, 90, 365];
exports.period = async (req, res) => {
  const store = req.store;
  const range = req.query.days === 'custom' ? wholePeriod(req.query) : null;
  if (req.query.days === 'custom' && !range) return res.status(422).json({ error: 'Choose the first and the last day' });
  const days = range || (PERIODS.includes(Number(req.query.days)) ? Number(req.query.days) : null);
  const paid = await Order.paidTotals(days, 0, store);
  // The same length of time just before, to say whether things went up or down
  const before = days ? await Order.paidTotals(days, days, store) : null;
  // The chart shows a day per point: a week at least, three months at most
  const chartDays = range ? Math.min(daysIn(range), 366) : days ? Math.min(Math.max(days, 7), 90) : 90;
  res.json({
    days: range ? 'custom' : days,
    ...(range ? { from: range.from, to: range.to } : {}),
    chartDays,
    revenue: paid.revenue,
    orders: paid.orders,
    tax: paid.tax,
    averageOrder: paid.orders ? Math.round(paid.revenue / paid.orders) : 0,
    before: before && { revenue: before.revenue, orders: before.orders },
    newCustomers: days ? await Customer.countNew(days, req.store) : await Customer.count(req.store),
    series: range ? await salesSeriesIn(range, store) : await salesSeries(chartDays, store),
    statusCounts: Object.fromEntries((await Order.statusCounts(days, store)).map((row) => [row.status, row.n])),
    money: await Order.moneySplit(days, store),
    salesByCategory: await Order.salesByCategory(6, days, store),
    topProducts: await Order.topProducts(5, days, store),
    topCustomers: await Order.topCustomers(5, days, store),
  });
};
