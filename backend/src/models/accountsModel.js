// The shop's money besides online orders, and its accounts (each shop its own). Amounts are in
// paise. Stock moves through stockModel, so every bill and sale carries what the goods cost.
//
//   suppliers  { id, store, name, phone, gstin, address, note, created_at }
//   purchases  a supplier's bill: what came in, at what rate, with GST and other charges (transport,
//              loading), and what has been paid of it
//              { id, store, day, supplier_id, supplier_name, bill_no, lines, other, amount, gst, total,
//                payments: [{ id, day, amount, method, note, by, at }], paid, note, by, created_at }
//              lines: [{ ref, name, label, unit, qty, rate, gst_rate, amount, gst, landed }] — `rate`
//              before GST, per kg by weight or each; `landed` is what each cost with its share of
//              the other charges (per kg by weight), the cost it went into stock at
//   sales      sold outside the website: at the counter (by phone, WhatsApp…) or wholesale
//              { id, store, no, kind: 'counter' | 'wholesale', day, buyer: { name, phone, gstin,
//                address }, inclusive, lines, amount, gst, total, payments, paid, note, by, created_at }
//              lines: [{ ref, name, label, unit, qty, price, gst_rate, amount, gst, cost }] — `amount`
//              without GST, `cost` what the goods cost (out of stock at their average)
//   expenses   { id, store, day, category, payee, amount, gst, total, method, bill_no, note, by, created_at }
const { col, nextId, now, PUBLIC } = require('../config/db');
const Stock = require('./stockModel');
const { matchWords, readList, pageOf, periodOf, inPeriod } = require('../utils/listQuery');

const SUPPLIERS = () => col('suppliers');
const PURCHASES = () => col('purchases');
const SALES = () => col('sales');
const EXPENSES = () => col('expenses');

// How money is paid or received
const METHODS = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque' };
// What an expense is for. Goods for stock are purchases, not expenses.
const CATEGORIES = {
  rent: 'Rent', salaries: 'Salaries and wages', utilities: 'Electricity and water', packing: 'Packing (not kept as stock)',
  courier: 'Courier and delivery', transport: 'Transport and travel', marketing: 'Marketing and ads', fees: 'Payment gateway and bank charges',
  phone: 'Phone and internet', repairs: 'Repairs and maintenance', professional: 'Accountant and professional fees', office: 'Office and shop supplies', other: 'Other',
};

const sumOf = (list, field) => list.reduce((total, x) => total + (x[field] || 0), 0);

// ---- Suppliers ----
const findSupplier = (id) => SUPPLIERS().findOne({ id: Number(id) }, PUBLIC);
async function suppliersOf(store) {
  const list = await SUPPLIERS().find({ store }, PUBLIC).sort({ name: 1 }).toArray();
  const owed = new Map((await PURCHASES().aggregate([
    { $match: { store } },
    { $group: { _id: '$supplier_id', billed: { $sum: '$total' }, paid: { $sum: '$paid' }, bills: { $sum: 1 } } },
  ]).toArray()).map((r) => [r._id, r]));
  return list.map((s) => {
    const r = owed.get(s.id) || { billed: 0, paid: 0, bills: 0 };
    return { ...s, billed: r.billed, paid: r.paid, due: r.billed - r.paid, bills: r.bills };
  });
}
async function saveSupplier(id, values) {
  if (id) {
    await SUPPLIERS().updateOne({ id }, { $set: values });
    // The bills keep the name it had when they were entered, so a new name shows on them too
    if (values.name) await PURCHASES().updateMany({ supplier_id: id }, { $set: { supplier_name: values.name } });
    return findSupplier(id);
  }
  const created = await nextId('suppliers');
  await SUPPLIERS().insertOne({ id: created, ...values, created_at: now() });
  return findSupplier(created);
}

// ---- Payments (of a bill, or received for a sale) ----
async function addPayment(collection, record, { day, amount, method, note }, by) {
  const payment = { id: await nextId('payments'), day, amount, method, note: note || '', by: by || '', at: now() };
  await collection.updateOne({ id: record.id }, { $push: { payments: payment }, $inc: { paid: amount } });
  return payment;
}
// Who owes what: 'paid', 'part' or 'due'
const paymentState = (r) => (r.paid >= r.total ? 'paid' : r.paid > 0 ? 'part' : 'due');

// ---- Purchases ----
const findPurchase = (id) => PURCHASES().findOne({ id: Number(id) }, PUBLIC);

// A bill from a supplier. Its goods come into stock at what they cost with their share of the
// other charges (GST not: the shop claims it back). `paidNow`: paid when it is entered.
async function createPurchase({ store, day, supplier, bill_no, lines, other, note, paidNow }, by) {
  const id = await nextId('purchases');
  const amount = sumOf(lines, 'amount');
  const gst = sumOf(lines, 'gst');
  // The other charges shared out by what each line cost (the last line takes what rounding leaves)
  let left = other;
  const priced = lines.map((line, i) => {
    const share = i === lines.length - 1 ? left : Math.round((other * line.amount) / (amount || 1));
    left -= share;
    const landed = Math.round(line.unit === Stock.KG ? ((line.amount + share) * 1000) / line.qty : (line.amount + share) / line.qty);
    return { ...line, landed };
  });
  const total = amount + gst + other;
  await PURCHASES().insertOne({
    id, store, day, supplier_id: supplier.id, supplier_name: supplier.name, bill_no: bill_no || '', lines: priced, other,
    amount, gst, total, payments: [], paid: 0, note: note || '', by: by || '', created_at: now(),
  });
  for (const line of priced) {
    await Stock.move({ store, type: 'purchase', ref: line.ref, qty: line.qty, cost: line.landed, day, ref_type: 'purchase', ref_id: id, ref_no: bill_no || `Bill ${id}`, note: supplier.name, by });
  }
  if (paidNow && paidNow.amount > 0) await addPayment(PURCHASES(), { id }, paidNow, by);
  return findPurchase(id);
}

// The bill number and note (what came in stays as it is)
async function updatePurchase(id, values) {
  await PURCHASES().updateOne({ id }, { $set: values });
  return findPurchase(id);
}

// Takes a bill back out: its goods leave stock at what they came in at. The controller checks
// they are all still there.
async function deletePurchase(purchase, by) {
  for (const line of purchase.lines) {
    await Stock.move({ store: purchase.store, type: 'purchase_undo', ref: line.ref, qty: -line.qty, cost: line.landed, reverse: true, ref_type: 'purchase', ref_id: purchase.id, ref_no: purchase.bill_no || `Bill ${purchase.id}`, note: `Bill from ${purchase.supplier_name} deleted`, by });
  }
  await PURCHASES().deleteOne({ id: purchase.id });
}

// One page of a shop's bills, newest first. `state`: due (anything left to pay) or paid; ?from and
// ?to: the days of the bills.
async function purchases(store, query = {}) {
  const list = readList(query);
  const where = { ...await matchWords(list.q, ['supplier_name', 'bill_no', 'note', 'lines.name']), ...inPeriod(periodOf(query), 'day') };
  if (query.supplier) where.supplier_id = Number(query.supplier);
  if (query.state === 'due') where.$expr = { $lt: ['$paid', '$total'] };
  if (query.state === 'paid') where.$expr = { $gte: ['$paid', '$total'] };
  return pageOf(PURCHASES(), { scope: { store }, where, sort: { day: -1, id: -1 }, list });
}

// ---- Offline sales ----
const findSale = (id) => SALES().findOne({ id: Number(id) }, PUBLIC);

// A sale outside the website. Its goods leave stock at their average cost, which each line keeps.
async function createSale({ store, kind, day, buyer, inclusive, lines, note, paidNow }, by) {
  const id = await nextId('sales');
  const no = `${kind === 'wholesale' ? 'WS' : 'CS'}-${String(id).padStart(4, '0')}`;
  const kept = [];
  for (const line of lines) {
    const moved = await Stock.move({ store, type: kind, ref: line.ref, qty: -line.qty, day, ref_type: 'sale', ref_id: id, ref_no: no, note: buyer.name || '', by });
    kept.push({ ...line, cost: moved ? -moved.value : 0 });
  }
  const amount = sumOf(kept, 'amount');
  const gst = sumOf(kept, 'gst');
  await SALES().insertOne({
    id, store, no, kind, day, buyer, inclusive: !!inclusive, lines: kept, amount, gst, total: amount + gst,
    payments: [], paid: 0, note: note || '', by: by || '', created_at: now(),
  });
  if (paidNow && paidNow.amount > 0) await addPayment(SALES(), { id }, paidNow, by);
  return findSale(id);
}

// Takes a sale back: its goods return to stock at what they cost when sold
async function deleteSale(sale, by) {
  for (const line of sale.lines) {
    const each = line.qty ? Math.round(line.unit === Stock.KG ? (line.cost * 1000) / line.qty : line.cost / line.qty) : 0;
    await Stock.move({ store: sale.store, type: 'sale_undo', ref: line.ref, qty: line.qty, cost: each, ref_type: 'sale', ref_id: sale.id, ref_no: sale.no, note: 'Sale deleted', by });
  }
  await SALES().deleteOne({ id: sale.id });
}

// One page of a shop's offline sales, newest first. ?from and ?to: the days of the sales.
async function sales(store, query = {}) {
  const list = readList(query);
  const where = { ...await matchWords(list.q, ['no', 'buyer.name', 'buyer.phone', 'note', 'lines.name']), ...inPeriod(periodOf(query), 'day') };
  if (query.kind === 'counter' || query.kind === 'wholesale') where.kind = query.kind;
  if (query.state === 'due') where.$expr = { $lt: ['$paid', '$total'] };
  return pageOf(SALES(), { scope: { store }, where, sort: { day: -1, id: -1 }, list });
}

// ---- Expenses ----
const findExpense = (id) => EXPENSES().findOne({ id: Number(id) }, PUBLIC);
async function saveExpense(id, values, by) {
  if (id) {
    await EXPENSES().updateOne({ id }, { $set: { ...values, updated_at: now() } });
    return findExpense(id);
  }
  const created = await nextId('expenses');
  await EXPENSES().insertOne({ id: created, ...values, by: by || '', created_at: now() });
  return findExpense(created);
}
const deleteExpense = (id) => EXPENSES().deleteOne({ id });
async function expenses(store, query = {}) {
  const list = readList(query);
  const where = { ...await matchWords(list.q, ['payee', 'note', 'bill_no']) };
  if (CATEGORIES[query.category]) where.category = query.category;
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.from || '')) where.day = { ...where.day, $gte: query.from };
  if (/^\d{4}-\d{2}-\d{2}$/.test(query.to || '')) where.day = { ...where.day, $lte: query.to };
  return pageOf(EXPENSES(), { scope: { store }, where, sort: { day: -1, id: -1 }, list });
}
// What was spent on each kind of expense in the days asked for (?from, ?to; asked for on 31 Dec
// 2026: "how much we spent for each category"): { categories: [{ category, label, count, amount,
// gst, total }] (the most spent first), count, amount, gst, total }. `amount` is before GST.
async function expensesByCategory(store, query = {}) {
  const rows = await EXPENSES().aggregate([
    { $match: { store, ...inPeriod(periodOf(query), 'day') } },
    { $group: { _id: '$category', count: { $sum: 1 }, amount: { $sum: '$amount' }, gst: { $sum: { $ifNull: ['$gst', 0] } }, total: { $sum: '$total' } } },
    { $sort: { total: -1, _id: 1 } },
  ]).toArray();
  const categories = rows.map(({ _id, ...sums }) => ({ category: _id, label: CATEGORIES[_id] || _id, ...sums }));
  return { categories, count: sumOf(categories, 'count'), amount: sumOf(categories, 'amount'), gst: sumOf(categories, 'gst'), total: sumOf(categories, 'total') };
}

// ---- The accounts ----
// A day's start and end in India time, as the UTC times the orders keep: "2026-12-01 18:30:00"
const utcOf = (day, time) => new Date(new Date(`${day}T${time}Z`).getTime() - 330 * 60000).toISOString().slice(0, 19).replace('T', ' ');

// Profit and loss, GST, and the money in and out of a shop between two days (India time, both
// counted), and what its stock is worth and who owes what now.
async function report(store, from, to) {
  const inPeriod = { store, day: { $gte: from, $lte: to } };

  // Online orders paid in the period and not cancelled: the shop's own products (after their
  // discount, without GST), the commission on sellers' products, and delivery charges
  const orders = await col('orders').find({
    store, payment_status: 'paid', status: { $ne: 'cancelled' }, paid_at: { $gte: utcOf(from, '00:00:00'), $lte: utcOf(to, '23:59:59') },
  }, { projection: { _id: 0, id: 1, items: 1, shipping: 1, total: 1, tax_inclusive: 1 } }).toArray();
  const online = { orders: orders.length, sales: 0, gst: 0, commission: 0, commissionGst: 0, delivery: 0, received: 0, cost: 0 };
  for (const order of orders) {
    online.delivery += order.shipping || 0;
    online.received += order.total || 0;
    for (const line of order.items || []) {
      if (line.status === 'cancelled') continue;
      // A seller's item: the store's commission, and the GST it adds on it (collected from the seller)
      if (line.seller_id) { online.commission += line.commission || 0; online.commissionGst += line.commission_gst || 0; continue; }
      online.sales += line.price * line.quantity - (line.discount || 0) - (order.tax_inclusive === 0 ? 0 : line.tax || 0);
      online.gst += line.tax || 0;
    }
  }
  // What those orders' goods cost (taken out of stock when paid, less any put back)
  if (orders.length) {
    const [row] = await col('stock_moves').aggregate([
      { $match: { ref_type: 'order', ref_id: { $in: orders.map((o) => o.id) } } },
      { $group: { _id: null, value: { $sum: '$value' } } },
    ]).toArray();
    online.cost = -(row?.value || 0);
  }

  // Sold outside the website
  const offline = { counter: { sales: 0, gst: 0, cost: 0, count: 0 }, wholesale: { sales: 0, gst: 0, cost: 0, count: 0 } };
  for (const sale of await SALES().find(inPeriod, PUBLIC).toArray()) {
    const k = offline[sale.kind];
    k.sales += sale.amount;
    k.gst += sale.gst;
    k.cost += sumOf(sale.lines, 'cost');
    k.count += 1;
  }

  // Stock taken out without being sold, and counts corrected
  const moved = await Stock.valueByType(store, from, to);
  const writeOffs = { sample: -(moved.sample || 0), own_use: -(moved.own_use || 0), damaged: -(moved.damaged || 0), count: -(moved.count || 0) };

  // Couriers booked through Shiprocket from the order pages, by when they were booked
  const [courier] = await col('orders').aggregate([
    { $match: { store, 'shipments.charge': { $gt: 0 } } },
    { $unwind: '$shipments' },
    { $match: { 'shipments.charge': { $gt: 0 }, 'shipments.sent_at': { $gte: utcOf(from, '00:00:00'), $lte: utcOf(to, '23:59:59') } } },
    { $group: { _id: null, charge: { $sum: '$shipments.charge' }, parcels: { $sum: 1 } } },
  ]).toArray();

  const spent = await EXPENSES().find(inPeriod, PUBLIC).toArray();
  const byCategory = Object.keys(CATEGORIES).map((key) => ({ key, label: CATEGORIES[key], amount: sumOf(spent.filter((e) => e.category === key), 'amount') })).filter((c) => c.amount);
  const bought = await PURCHASES().find(inPeriod, { projection: { _id: 0, amount: 1, gst: 1, other: 1, total: 1 } }).toArray();

  const income = online.sales + online.commission + online.delivery + offline.counter.sales + offline.wholesale.sales;
  const cost = online.cost + offline.counter.cost + offline.wholesale.cost;
  const expensesTotal = sumOf(byCategory, 'amount') + (courier?.charge || 0) + writeOffs.sample + writeOffs.own_use + writeOffs.damaged + writeOffs.count;
  const outputGst = online.gst + online.commissionGst + offline.counter.gst + offline.wholesale.gst;
  const inputGst = sumOf(bought, 'gst') + sumOf(spent, 'gst');

  // Money that came in and went out in the period
  const paymentsIn = async (collection) => {
    const [row] = await collection.aggregate([{ $match: { store } }, { $unwind: '$payments' }, { $match: { 'payments.day': { $gte: from, $lte: to } } }, { $group: { _id: null, n: { $sum: '$payments.amount' } } }]).toArray();
    return row?.n || 0;
  };

  // Owed now: to suppliers, and by wholesale and counter buyers
  const owed = async (collection) => {
    const [row] = await collection.aggregate([{ $match: { store } }, { $group: { _id: null, n: { $sum: { $subtract: ['$total', '$paid'] } } } }]).toArray();
    return row?.n || 0;
  };

  return {
    from, to,
    income: { online: online.sales, commission: online.commission, delivery: online.delivery, counter: offline.counter.sales, wholesale: offline.wholesale.sales, total: income },
    cost: { online: online.cost, counter: offline.counter.cost, wholesale: offline.wholesale.cost, total: cost },
    gross: income - cost,
    expenses: { categories: byCategory, courier: courier?.charge || 0, parcels: courier?.parcels || 0, ...writeOffs, total: expensesTotal },
    net: income - cost - expensesTotal,
    counts: { orders: online.orders, counter: offline.counter.count, wholesale: offline.wholesale.count, expenses: spent.length, bills: bought.length },
    gst: { online: online.gst, commission: online.commissionGst, offline: offline.counter.gst + offline.wholesale.gst, output: outputGst, purchases: sumOf(bought, 'gst'), expenses: sumOf(spent, 'gst'), input: inputGst, payable: outputGst - inputGst },
    bought: { amount: sumOf(bought, 'amount'), other: sumOf(bought, 'other'), total: sumOf(bought, 'total') },
    money: {
      online: online.received, sales: await paymentsIn(SALES()),
      suppliers: await paymentsIn(PURCHASES()), expenses: sumOf(spent, 'total'),
    },
    stock: await Stock.worth(store),
    owed: { suppliers: await owed(PURCHASES()), buyers: await owed(SALES()) },
  };
}

module.exports = {
  METHODS, CATEGORIES, paymentState,
  findSupplier, suppliersOf, saveSupplier,
  addPurchasePayment: (purchase, payment, by) => addPayment(PURCHASES(), purchase, payment, by),
  addSalePayment: (sale, payment, by) => addPayment(SALES(), sale, payment, by),
  findPurchase, createPurchase, updatePurchase, deletePurchase, purchases,
  findSale, createSale, deleteSale, sales,
  findExpense, saveExpense, deleteExpense, expenses, expensesByCategory,
  report,
};
