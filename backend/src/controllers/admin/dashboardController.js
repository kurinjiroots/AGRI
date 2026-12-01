const Order = require('../../models/orderModel');
const Product = require('../../models/productModel');
const Customer = require('../../models/customerModel');
const Support = require('../../models/supportModel');
const Seller = require('../../models/sellerModel');
const Setting = require('../../models/settingModel');
const payments = require('../../services/paymentService');

const DAYS = 30;
const dayKey = (date) => date.toISOString().slice(0, 10);

// Every one of the last `days` days, oldest first, with zeros on days without sales
function salesSeries(days, store) {
  const byDay = new Map(Order.dailySales(days, store).map((row) => [row.day, row]));
  const series = [];
  const today = new Date();
  for (let back = days - 1; back >= 0; back--) {
    const date = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - back));
    const row = byDay.get(dayKey(date));
    series.push({ day: dayKey(date), orders: row ? row.orders : 0, revenue: row ? row.revenue : 0 });
  }
  return series;
}

const sum = (rows, field) => rows.reduce((total, row) => total + row[field], 0);

// Figures for the shop being managed (req.store). Customers and sellers are shared by both shops.
exports.show = (req, res) => {
  const store = req.store;
  const paid = Order.paidTotals(null, 0, store);
  const series = salesSeries(DAYS, store);
  const sellers = Seller.list();
  const thisWeek = series.slice(-7);
  const lastWeek = series.slice(-14, -7);

  res.json({
    currency: Setting.all().currency,
    // All time
    revenue: paid.revenue,
    paidOrders: paid.orders,
    taxCollected: paid.tax,
    averageOrder: paid.orders ? Math.round(paid.revenue / paid.orders) : 0,
    toFulfil: Order.countToFulfil(store),
    supportOpen: Support.countOpen(store),
    pendingProducts: Product.countPending(store),
    pendingSellers: Seller.countPending(),
    // Today, and what the money received is made of
    today: Order.todayTotals(store),
    money: {
      ...Order.moneySplit(null, store),
      // What sellers are owed now (their delivered items, less commission, less what was paid out)…
      owedToSellers: sellers.reduce((total, seller) => total + Math.max(seller.money.due, 0), 0),
      // …what will be owed once items on the way are delivered, and what has been paid out
      pendingToSellers: sellers.reduce((total, seller) => total + seller.money.pending, 0),
      paidToSellers: sellers.reduce((total, seller) => total + seller.money.paid, 0),
    },
    sellers: sellers.filter((seller) => seller.active && seller.approval === 'approved').length,
    stock: Product.stockCounts(store),
    salesByCategory: Order.salesByCategory(6, null, store),
    topCustomers: Order.topCustomers(5, null, store),
    products: Product.countActive(store),
    customers: Customer.count(),
    // The last 7 days next to the 7 before them, for the "up / down" marks
    week: {
      revenue: sum(thisWeek, 'revenue'), revenueBefore: sum(lastWeek, 'revenue'),
      orders: sum(thisWeek, 'orders'), ordersBefore: sum(lastWeek, 'orders'),
      customers: Customer.countNew(7), customersBefore: Customer.countNew(14) - Customer.countNew(7),
    },
    series,
    statusCounts: Object.fromEntries(Order.statusCounts(null, store).map((row) => [row.status, row.n])),
    topProducts: Order.topProducts(5, null, store),
    lowStock: Product.lowStock(store),
    recentOrders: Order.recentPaid(store),
    paymentProvider: payments.PROVIDER,
    paymentTest: payments.testMode(),
    paymentConfigError: payments.configError(),
  });
};

// The figures that depend on the period chosen at the top of the dashboard.
// ?days=1 (today), 7, 30, 90 or 365; anything else is all time.
const PERIODS = [1, 7, 30, 90, 365];
exports.period = (req, res) => {
  const store = req.store;
  const days = PERIODS.includes(Number(req.query.days)) ? Number(req.query.days) : null;
  const paid = Order.paidTotals(days, 0, store);
  // The same length of time just before, to say whether things went up or down
  const before = days ? Order.paidTotals(days, days, store) : null;
  // The chart shows a day per point: a week at least, three months at most
  const chartDays = days ? Math.min(Math.max(days, 7), 90) : 90;
  res.json({
    days,
    chartDays,
    revenue: paid.revenue,
    orders: paid.orders,
    tax: paid.tax,
    averageOrder: paid.orders ? Math.round(paid.revenue / paid.orders) : 0,
    before: before && { revenue: before.revenue, orders: before.orders },
    newCustomers: days ? Customer.countNew(days) : Customer.count(),
    series: salesSeries(chartDays, store),
    statusCounts: Object.fromEntries(Order.statusCounts(days, store).map((row) => [row.status, row.n])),
    money: Order.moneySplit(days, store),
    salesByCategory: Order.salesByCategory(6, days, store),
    topProducts: Order.topProducts(5, days, store),
    topCustomers: Order.topCustomers(5, days, store),
  });
};
