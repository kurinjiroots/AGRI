// Accounts (admin panel): suppliers and their bills, sales outside the website (counter and
// wholesale), expenses, and the shop's profit and loss. Each shop has its own (req.store).
const Accounts = require('../../models/accountsModel');
const Setting = require('../../models/settingModel');
const Stock = require('../../models/stockModel');
const { rateFor, taxOn } = require('../../services/taxService');
const { saleInvoice } = require('../../services/invoiceService');
const { toMinor, text } = require('../../utils/helpers');
const { ownStock, readQty, qtyText, readDay, who } = require('./stockController');

const problem = (res, errors) => res.status(422).json({ error: 'Please check the form', errors });
const readRate = (value) => {
  const typed = String(value ?? '').trim();
  if (typed === '') return 0;
  return /^\d+(\.\d{1,2})?$/.test(typed) && Number(typed) <= 100 ? Number(typed) : null;
};
// A payment: { day, amount, method, note }, or null with the reason in `errors`
function readPayment(body, errors, field = 'amount', { required = true, most = null } = {}) {
  const typed = String(body[field] ?? '').trim();
  if (!typed && !required) return null;
  const amount = toMinor(typed);
  if (!amount) { errors[field] = 'Enter the amount paid'; return null; }
  if (most !== null && amount > most) { errors[field] = `That is more than the ${(most / 100).toFixed(2)} still owed`; return null; }
  const method = Accounts.METHODS[body.method] ? body.method : 'cash';
  return { day: readDay(body.paid_day || body.day), amount, method, note: text(body.payment_note ?? body.note, 200) };
}

// ---- Suppliers ----
exports.suppliers = async (req, res) => res.json(await Accounts.suppliersOf(req.store));

async function saveSupplier(req, res, supplier) {
  const body = req.body || {};
  const values = { store: req.store, name: text(body.name, 100), phone: text(body.phone, 20), gstin: text(body.gstin, 15).toUpperCase(), address: text(body.address, 300), note: text(body.note, 300) };
  const errors = {};
  if (!values.name) errors.name = 'Enter the supplier’s name';
  if (values.gstin && !/^[0-9A-Z]{15}$/.test(values.gstin)) errors.gstin = 'A GSTIN has 15 letters and digits';
  if (Object.keys(errors).length) return problem(res, errors);
  res.status(supplier ? 200 : 201).json(await Accounts.saveSupplier(supplier ? supplier.id : null, values));
}
exports.createSupplier = (req, res) => saveSupplier(req, res, null);
exports.updateSupplier = async (req, res) => {
  const supplier = await Accounts.findSupplier(req.params.id);
  if (!supplier || supplier.store !== req.store) return res.status(404).json({ error: 'Supplier not found' });
  return saveSupplier(req, res, supplier);
};

// ---- Purchases (suppliers' bills) ----
exports.purchases = async (req, res) => res.json(await Accounts.purchases(req.store, req.query));

exports.purchase = async (req, res) => {
  const purchase = await Accounts.findPurchase(req.params.id);
  if (!purchase || purchase.store !== req.store) return res.status(404).json({ error: 'Bill not found' });
  res.json(purchase);
};

// The lines of a bill: [{ ref, qty, rate, gst_rate }] -> priced lines, or errors by line
async function readPurchaseLines(rows, store, errors) {
  const lines = [];
  for (const [i, row] of (Array.isArray(rows) ? rows : []).entries()) {
    if (!row || (!row.ref && !String(row.qty ?? '').trim() && !String(row.rate ?? '').trim())) continue;
    const target = await ownStock(row.ref, store);
    if (!target) { errors[`lines.${i}`] = 'Choose what came in'; continue; }
    const qty = readQty(row.qty, target.unit);
    const rate = toMinor(row.rate);
    const gstRate = readRate(row.gst_rate);
    if (qty === null) errors[`lines.${i}`] = target.unit === Stock.KG ? 'Enter the kg, e.g. 25 or 12.5' : 'Enter how many';
    else if (!rate) errors[`lines.${i}`] = target.unit === Stock.KG ? 'Enter the rate per kg before GST' : 'Enter the rate each before GST';
    else if (gstRate === null) errors[`lines.${i}`] = 'Enter the GST rate, e.g. 5';
    else {
      const amount = Stock.valueOf(qty, rate, target.unit);
      lines.push({ ref: target.ref, name: target.name, label: target.label, unit: target.unit, qty, rate, gst_rate: gstRate, amount, gst: taxOn(amount, gstRate, false) });
    }
  }
  if (!lines.length && !Object.keys(errors).some((k) => k.startsWith('lines.'))) errors.lines = 'Add what came in on this bill';
  return lines;
}

exports.createPurchase = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const supplier = await Accounts.findSupplier(body.supplier_id);
  if (!supplier || supplier.store !== req.store) errors.supplier_id = 'Choose the supplier';
  const lines = await readPurchaseLines(body.lines, req.store, errors);
  const otherTyped = String(body.other ?? '').trim();
  const other = otherTyped === '' ? 0 : toMinor(otherTyped);
  if (other === null) errors.other = 'Enter the other charges, e.g. 150, or leave it empty';
  const total = lines.reduce((t, l) => t + l.amount + l.gst, 0) + (other || 0);
  const paidNow = readPayment(body, errors, 'paid_now', { required: false, most: total });
  if (Object.keys(errors).length) return problem(res, errors);
  const purchase = await Accounts.createPurchase({ store: req.store, day: readDay(body.day), supplier, bill_no: text(body.bill_no, 40), lines, other, note: text(body.note, 300), paidNow }, who(req));
  res.status(201).json(purchase);
};

// The bill number and note can be corrected; what came in cannot (delete the bill and enter it again)
exports.updatePurchase = async (req, res) => {
  const purchase = await Accounts.findPurchase(req.params.id);
  if (!purchase || purchase.store !== req.store) return res.status(404).json({ error: 'Bill not found' });
  const body = req.body || {};
  res.json(await Accounts.updatePurchase(purchase.id, { bill_no: text(body.bill_no, 40), note: text(body.note, 300) }));
};

exports.deletePurchase = async (req, res) => {
  const purchase = await Accounts.findPurchase(req.params.id);
  if (!purchase || purchase.store !== req.store) return res.status(404).json({ error: 'Bill not found' });
  // Only while everything on it is still in stock, so the records stay true
  for (const line of purchase.lines) {
    const target = await Stock.resolve(line.ref);
    if (target && target.stock < line.qty) {
      return res.status(409).json({ error: `Some of the ${target.name}${target.label ? ` (${target.label})` : ''} on this bill has been used or sold (${qtyText(target.stock, target.unit, 'packs')} left), so the bill cannot be deleted. Correct the stock count instead.` });
    }
  }
  if (purchase.paid > 0) return res.status(409).json({ error: 'Payments have been made against this bill, so it cannot be deleted.' });
  await Accounts.deletePurchase(purchase, who(req));
  res.json({ ok: true });
};

exports.payPurchase = async (req, res) => {
  const purchase = await Accounts.findPurchase(req.params.id);
  if (!purchase || purchase.store !== req.store) return res.status(404).json({ error: 'Bill not found' });
  const errors = {};
  const payment = readPayment(req.body || {}, errors, 'amount', { most: purchase.total - purchase.paid });
  if (!payment) return problem(res, errors);
  await Accounts.addPurchasePayment(purchase, payment, who(req));
  res.status(201).json(await Accounts.findPurchase(purchase.id));
};

// ---- Sales outside the website ----
exports.sales = async (req, res) => res.json(await Accounts.sales(req.store, req.query));

exports.sale = async (req, res) => {
  const sale = await Accounts.findSale(req.params.id);
  if (!sale || sale.store !== req.store) return res.status(404).json({ error: 'Sale not found' });
  res.json(sale);
};

// The sale's invoice, to print or save as a PDF (invoiceService.saleInvoice)
exports.saleInvoice = async (req, res) => {
  const sale = await Accounts.findSale(req.params.id);
  if (!sale || sale.store !== req.store) return res.status(404).json({ error: 'Sale not found' });
  res.json(await saleInvoice(sale));
};

exports.createSale = async (req, res) => {
  const body = req.body || {};
  const errors = {};
  const kind = body.kind === 'wholesale' ? 'wholesale' : 'counter';
  const settings = await Setting.all(req.store);
  const inclusive = body.inclusive === undefined ? settings.tax_inclusive : !(body.inclusive === false || body.inclusive === '0');
  const buyer = { name: text(body.buyer_name, 100), phone: text(body.buyer_phone, 20), gstin: text(body.buyer_gstin, 15).toUpperCase(), address: text(body.buyer_address, 300) };
  if (kind === 'wholesale' && !buyer.name) errors.buyer_name = 'Enter who bought it';
  if (buyer.gstin && !/^[0-9A-Z]{15}$/.test(buyer.gstin)) errors.buyer_gstin = 'A GSTIN has 15 letters and digits';
  const lines = [];
  const taking = new Map(); // what the lines take of each thing together, against its stock
  for (const [i, row] of (Array.isArray(body.lines) ? body.lines : []).entries()) {
    if (!row || (!row.ref && !String(row.qty ?? '').trim())) continue;
    const target = await ownStock(row.ref, req.store);
    // Loose stock is sold by the kg wholesale; packing materials are not sold
    if (!target || target.kind === 'material' || (target.kind === 'loose' && kind !== 'wholesale')) { errors[`lines.${i}`] = 'Choose what was sold'; continue; }
    const qty = readQty(row.qty, target.unit);
    const price = toMinor(row.price);
    const gstRate = String(row.gst_rate ?? '').trim() === '' && target.product ? rateFor(target.product, settings) : readRate(row.gst_rate);
    const key = JSON.stringify(target.ref);
    const together = (taking.get(key) || 0) + (qty || 0);
    if (qty === null) errors[`lines.${i}`] = target.unit === Stock.KG ? 'Enter the kg, e.g. 5' : 'Enter how many';
    else if (together > target.stock) errors[`lines.${i}`] = `Only ${qtyText(target.stock, target.unit, 'packs')} of ${target.name}${target.label ? ` (${target.label})` : ''} in stock`;
    else if (!price) errors[`lines.${i}`] = target.unit === Stock.KG ? 'Enter the price per kg' : 'Enter the price each';
    else if (gstRate === null) errors[`lines.${i}`] = 'Enter the GST rate, e.g. 5';
    else {
      taking.set(key, together);
      const gross = Stock.valueOf(qty, price, target.unit);
      const gst = taxOn(gross, gstRate, inclusive);
      lines.push({ ref: target.ref, name: target.name, label: target.label, unit: target.unit, qty, price, gst_rate: gstRate, amount: inclusive ? gross - gst : gross, gst });
    }
  }
  if (!lines.length && !Object.keys(errors).some((k) => k.startsWith('lines.'))) errors.lines = 'Add what was sold';
  const total = lines.reduce((t, l) => t + l.amount + l.gst, 0);
  // A counter sale is paid there and then unless it says otherwise; wholesale as typed
  const paidTyped = String(body.paid_now ?? '').trim();
  const paidNow = kind === 'counter' && paidTyped === '' && body.on_credit !== true
    ? { day: readDay(body.day), amount: total, method: Accounts.METHODS[body.method] ? body.method : 'cash', note: '' }
    : readPayment(body, errors, 'paid_now', { required: false, most: total });
  if (Object.keys(errors).length) return problem(res, errors);
  const sale = await Accounts.createSale({ store: req.store, kind, day: readDay(body.day), buyer, inclusive, lines, note: text(body.note, 300), paidNow }, who(req));
  res.status(201).json(sale);
};

exports.deleteSale = async (req, res) => {
  const sale = await Accounts.findSale(req.params.id);
  if (!sale || sale.store !== req.store) return res.status(404).json({ error: 'Sale not found' });
  await Accounts.deleteSale(sale, who(req));
  res.json({ ok: true });
};

exports.paySale = async (req, res) => {
  const sale = await Accounts.findSale(req.params.id);
  if (!sale || sale.store !== req.store) return res.status(404).json({ error: 'Sale not found' });
  const errors = {};
  const payment = readPayment(req.body || {}, errors, 'amount', { most: sale.total - sale.paid });
  if (!payment) return problem(res, errors);
  await Accounts.addSalePayment(sale, payment, who(req));
  res.status(201).json(await Accounts.findSale(sale.id));
};

// ---- Expenses ----
exports.expenses = async (req, res) => res.json(await Accounts.expenses(req.store, req.query));
// What was spent on each kind of expense (?from, ?to)
exports.expenseCategories = async (req, res) => res.json(await Accounts.expensesByCategory(req.store, req.query));

async function saveExpense(req, res, expense) {
  const body = req.body || {};
  const errors = {};
  const amount = toMinor(body.amount);
  const gstTyped = String(body.gst ?? '').trim();
  const gst = gstTyped === '' ? 0 : toMinor(gstTyped);
  const values = {
    store: req.store, day: readDay(body.day), category: Accounts.CATEGORIES[body.category] ? body.category : null,
    payee: text(body.payee, 100), amount, gst, total: (amount || 0) + (gst || 0),
    method: Accounts.METHODS[body.method] ? body.method : 'cash', bill_no: text(body.bill_no, 40), note: text(body.note, 300),
  };
  if (!values.category) errors.category = 'Choose what it was for';
  if (!amount) errors.amount = 'Enter the amount before GST';
  if (gst === null) errors.gst = 'Enter the GST paid, or leave it empty';
  if (Object.keys(errors).length) return problem(res, errors);
  res.status(expense ? 200 : 201).json(await Accounts.saveExpense(expense ? expense.id : null, values, who(req)));
}
exports.createExpense = (req, res) => saveExpense(req, res, null);
exports.updateExpense = async (req, res) => {
  const expense = await Accounts.findExpense(req.params.id);
  if (!expense || expense.store !== req.store) return res.status(404).json({ error: 'Expense not found' });
  return saveExpense(req, res, expense);
};
exports.deleteExpense = async (req, res) => {
  const expense = await Accounts.findExpense(req.params.id);
  if (!expense || expense.store !== req.store) return res.status(404).json({ error: 'Expense not found' });
  await Accounts.deleteExpense(expense.id);
  res.json({ ok: true });
};

// ---- Profit and loss ----
// ?from=YYYY-MM-DD&to=YYYY-MM-DD (India time); this month so far when not given
exports.report = async (req, res) => {
  const day = /^\d{4}-\d{2}-\d{2}$/;
  const today = Stock.today();
  const from = day.test(req.query.from || '') ? req.query.from : `${today.slice(0, 8)}01`;
  const to = day.test(req.query.to || '') ? req.query.to : today;
  if (to < from) return res.status(422).json({ error: 'The last day cannot be before the first' });
  const report = await Accounts.report(req.store, from, to);
  // What sellers are owed now (both shops: their money is not split by shop, so a shop's own
  // login, which sees one shop only, is not shown it)
  const sellers = req.shopOnly ? [] : await require('../../models/sellerModel').list();
  report.owed.sellers = sellers.reduce((total, seller) => total + Math.max(seller.money ? seller.money.due : 0, 0), 0);
  if (req.shopOnly) report.owed.sellers_hidden = true;
  report.currency = (await Setting.all(req.store)).currency;
  res.json(report);
};

// The names the panel shows for payment methods, expense categories and kinds of stock movement,
// and the shop's GST settings (whether its prices include GST, and its usual rate)
exports.options = async (req, res) => {
  const settings = await Setting.all(req.store);
  res.json({
    methods: Accounts.METHODS, categories: Accounts.CATEGORIES, types: Stock.TYPES, currency: settings.currency,
    tax: { enabled: !!settings.tax_enabled, inclusive: !!settings.tax_inclusive, rate: settings.tax_enabled ? Number(settings.tax_rate) || 0 : 0 },
  });
};
