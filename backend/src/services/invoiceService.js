// The tax invoice of an order, as Indian GST asks for it. Whoever sells the goods issues the invoice:
// the store for its own products, a seller for theirs. So an order with goods from more than one
// supplier has one invoice ("sheet") per supplier: the store's first, then each seller's. Each sheet
// carries its supplier's details (name, address, GSTIN, FSSAI, state), its lines with their taxable
// value and tax, the tax by rate and HSN (CGST + SGST inside the supplier's state, IGST to another
// state) and its total. The delivery charge is on the first sheet. The sheets add up to the order.
//
// The suppliers' details are kept on the order when it is first shipped (freeze), so an invoice
// that has been issued does not change when an address or GSTIN is edited later; only a GSTIN (and
// FSSAI number) it was issued without is filled in once the supplier has one. Amounts are in minor
// units (paise).
//
// A sale outside the website (accountsModel, sales) has an invoice of its own too: the shop's, with
// the sale's number (saleInvoice).
const { col, now } = require('../config/db');
const Setting = require('../models/settingModel');

// GST state codes (the first two digits of a GSTIN)
const STATE_CODES = {
  'jammu and kashmir': '01', 'himachal pradesh': '02', punjab: '03', chandigarh: '04', uttarakhand: '05', haryana: '06',
  delhi: '07', rajasthan: '08', 'uttar pradesh': '09', bihar: '10', sikkim: '11', 'arunachal pradesh': '12', nagaland: '13',
  manipur: '14', mizoram: '15', tripura: '16', meghalaya: '17', assam: '18', 'west bengal': '19', jharkhand: '20', odisha: '21',
  chhattisgarh: '22', 'madhya pradesh': '23', gujarat: '24', 'dadra and nagar haveli and daman and diu': '26', maharashtra: '27',
  karnataka: '29', goa: '30', lakshadweep: '31', kerala: '32', 'tamil nadu': '33', puducherry: '34',
  'andaman and nicobar islands': '35', telangana: '36', 'andhra pradesh': '37', ladakh: '38',
};
const OTHER_NAMES = { 'new delhi': 'delhi', orissa: 'odisha', pondicherry: 'puducherry', uttaranchal: 'uttarakhand', 'daman and diu': 'dadra and nagar haveli and daman and diu', 'dadra and nagar haveli': 'dadra and nagar haveli and daman and diu' };
const plain = (state) => {
  const name = String(state || '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z ]/g, ' ').replace(/\s+/g, ' ').trim();
  return OTHER_NAMES[name] || name;
};
const stateCode = (state) => STATE_CODES[plain(state)] || '';
// GST state names by their code: "Tamil Nadu" for 33
const STATE_NAMES = Object.fromEntries(Object.entries(STATE_CODES).map(([name, code]) => [code, name.replace(/\b(?!and\b)[a-z]/g, (c) => c.toUpperCase())]));
// A GSTIN: 2-digit state code, the 10-character PAN, an entity number, Z and a check character
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const isGstin = (value) => GSTIN.test(String(value || ''));
// An FSSAI licence or registration number: 14 digits
const isFssai = (value) => /^\d{14}$/.test(String(value || ''));

// The house account that stands for a shop (sellerModel): the shop's own house login, else the main one
async function houseOf(store) {
  const houses = await col('sellers').find({ house: 1 }).sort({ id: 1 }).toArray();
  return houses.find((seller) => Array.isArray(seller.stores) && seller.stores.includes(store))
    || houses.find((seller) => !Array.isArray(seller.stores) || !seller.stores.length) || null;
}

// The store, as the supplier of its own products, from the settings of the shop the order is from.
// What the settings leave empty (the GSTIN, FSSAI number, address, state, phone) comes from the
// shop's house account, where the store's own products are added (sellerModel).
async function storeSupplier(store) {
  const s = await Setting.all(store || 'agro');
  const missing = !s.gstin || !s.fssai || !s.store_address || !(s.store_state || s.pickup_state) || !s.contact_phone;
  const house = missing ? await houseOf(store || 'agro') : null;
  const own = house ? sellerSupplier(house) : {};
  const gstin = s.gstin || (isGstin(own.gstin) ? own.gstin : '');
  return {
    seller_id: null, name: s.legal_name || s.store_name, trade_name: s.store_name, address: s.store_address || own.address || '',
    gstin, fssai: s.fssai || own.fssai || '', state: s.store_state || s.pickup_state || own.state || stateOfGstin(gstin),
    phone: s.contact_phone || own.phone || '', email: s.contact_email || '',
  };
}

// The state a GSTIN is registered in (its first two digits), or ''
const stateOfGstin = (gstin) => (isGstin(gstin) && STATE_NAMES[gstin.slice(0, 2)]) || '';

function sellerSupplier(seller) {
  const place = [[seller.pickup_city, seller.pickup_state].filter(Boolean).join(', '), seller.pickup_pincode].filter(Boolean).join(' ');
  return {
    seller_id: seller.id, name: seller.name, trade_name: seller.name, address: [seller.address, place].filter(Boolean).join('\n'),
    gstin: seller.gstin || '', fssai: seller.fssai || '', state: seller.pickup_state || stateOfGstin(seller.gstin), phone: seller.phone || '', email: '',
  };
}

// The suppliers of an order's lines, as they are now: [store?, ...sellers], each with `seller_id` (null for the store)
async function currentSuppliers(order, items) {
  const sellerIds = [...new Set(items.map((line) => line.seller_id).filter(Boolean))].sort((a, b) => a - b);
  const sellers = sellerIds.length ? await col('sellers').find({ id: { $in: sellerIds } }).toArray() : [];
  const byId = new Map(sellers.map((s) => [s.id, s]));
  return [
    ...(items.some((line) => !line.seller_id) ? [await storeSupplier(order.store)] : []),
    ...sellerIds.map((id) => (byId.has(id) ? sellerSupplier(byId.get(id)) : { seller_id: id, name: 'Seller', trade_name: '', address: '', gstin: '', fssai: '', state: '', phone: '', email: '' })),
  ];
}

// Keeps the suppliers' details on the order, once (when the invoice is first issued: the order is
// approved, or shipped without being approved), what its shop's invoice numbers start with then
// (each shop its own series), and the invoice's date (`invoiced_at`)
async function freeze(orderId) {
  const order = await col('orders').findOne({ id: orderId });
  if (!order || order.invoice_suppliers || order.payment_status !== 'paid') return;
  const prefix = (await Setting.get('invoice_prefix', order.store || 'agro')) || PREFIX;
  await col('orders').updateOne({ id: orderId, invoice_suppliers: null }, {
    $set: { invoice_suppliers: await currentSuppliers(order, order.items || []), invoice_prefix: prefix, invoiced_at: order.approved_at || order.shipped_at || now() },
  });
}

// The invoice prefix of an invoice issued before each shop had its own
const PREFIX = 'INV';

// The number and date of the invoice: issued once a paid order has been approved (asked for on
// 1 Jan 2027: "Invoice can download after order approval without booking delivery also"), or
// shipped, not before, and not for a cancelled order. Returns { number, date }, or null while there
// is none. Its date is the day it was first issued (`invoiced_at`, kept by freeze); an invoice
// issued before 1 Jan 2027, when invoices came with the parcel, keeps its shipping day.
// The customer has it once their delivery is booked (the order is shipped), the shop from approval
const forCustomer = (order) => order.status === 'shipped' || order.status === 'delivered';

function numberOf(order) {
  const approved = !!order.approved_at || ['ready', 'shipped', 'delivered'].includes(order.status);
  if (!approved || order.status === 'cancelled' || order.payment_status !== 'paid') return null;
  const date = order.invoiced_at || (order.invoice_suppliers ? order.shipped_at : order.approved_at || order.shipped_at) || order.paid_at || order.created_at;
  return { number: `${order.invoice_prefix || PREFIX}-${date.slice(0, 4)}-${String(order.id).padStart(5, '0')}`, date };
}

// The tax of invoice lines ({ hsn, tax_rate, taxable, tax }) by HSN code and rate, split as `split` says
function taxesOf(lines, split) {
  const byRate = new Map();
  for (const line of lines) {
    const id = `${line.hsn || ''}|${line.tax_rate || 0}`;
    const row = byRate.get(id) || { hsn: line.hsn || '', rate: line.tax_rate || 0, taxable: 0, tax: 0 };
    row.taxable += line.taxable;
    row.tax += line.tax;
    byRate.set(id, row);
  }
  return [...byRate.values()].map((row) => {
    const half = Math.floor(row.tax / 2);
    return { ...row, cgst: split === 'cgst_sgst' ? half : 0, sgst: split === 'cgst_sgst' ? row.tax - half : 0, igst: split === 'igst' ? row.tax : 0 };
  });
}

// Inside the supplier's own state: CGST + SGST; to another state: IGST. Not GST (or a state not
// known): one tax. Nothing taxed: none.
const splitOf = ({ taxed, gst = true, from, to }) => (!taxed ? 'none' : !gst || !from || !to ? 'single' : from === to ? 'cgst_sgst' : 'igst');
// A GSTIN-registered supplier issues a tax invoice, or a bill of supply for untaxed goods only
const kindOf = (taxed, gstin) => (!taxed ? (isGstin(gstin) ? 'bill_of_supply' : 'invoice') : isGstin(gstin) ? 'tax_invoice' : 'invoice');
const sumOf = (list, field) => list.reduce((total, item) => total + item[field], 0);

// The sheets of an order's invoice, worked out from the order, its lines and its suppliers. Pure:
// used by invoiceFor and by the tests.
function build(order, items, suppliers, base) {
  const gst =String(order.tax_label || 'GST').toUpperCase() === 'GST';
  const place = { state: order.state || '', code: stateCode(order.state) };
  const keyOf = (sellerId) => sellerId || 'store';
  const groups = new Map();
  for (const line of items) {
    const key = keyOf(line.seller_id);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(line);
  }
  const order_ = suppliers.map((s) => keyOf(s.seller_id)).filter((key) => groups.has(key));
  for (const key of groups.keys()) if (!order_.includes(key)) order_.push(key);

  return order_.map((key, index) => {
    const supplier = suppliers.find((s) => keyOf(s.seller_id) === key) || { seller_id: key === 'store' ? null : key, name: '', address: '', gstin: '', fssai: '', state: '' };
    const supplierCode = stateCode(supplier.state) || (isGstin(supplier.gstin) ? supplier.gstin.slice(0, 2) : '');
    const lines = groups.get(key).map((line) => {
      const gross = line.price * line.quantity;
      const discount = line.discount || 0;
      const tax = line.tax || 0;
      const taxable = order.tax_inclusive ? gross - discount - tax : gross - discount;
      return { ...line, gross, discount, taxable, tax, amount: taxable + tax };
    });
    // Each supplier's own goods decide: one selling only untaxed goods issues a bill of supply
    const taxed = lines.some((line) => line.tax > 0);
    const split = splitOf({ taxed, gst, from: supplierCode, to: place.code });
    const taxes = taxesOf(lines, split);
    const delivery = index === 0 ? order.shipping || 0 : 0;
    return {
      number: base ? (index === 0 ? base.number : `${base.number}-${index + 1}`) : null,
      supplier: { ...supplier, state_code: supplierCode },
      kind: kindOf(taxed, supplier.gstin),
      split, lines, taxes,
      gross: sumOf(lines, 'gross'), discount: sumOf(lines, 'discount'), taxable: sumOf(lines, 'taxable'), tax: sumOf(lines, 'tax'),
      cgst: sumOf(taxes, 'cgst'), sgst: sumOf(taxes, 'sgst'), igst: sumOf(taxes, 'igst'),
      delivery, total: sumOf(lines, 'amount') + delivery,
    };
  });
}

// The whole invoice of an order: { number, date, place_of_supply, reverse_charge, sheets }, or null
// while there is none. `items` are the order's lines (orderModel.items).
async function invoiceFor(order, items) {
  const base = numberOf(order);
  if (!base) return null;
  const suppliers = order.invoice_suppliers ? await withGstin(order) : await currentSuppliers(order, items);
  return { ...base, place_of_supply: { state: order.state || '', code: stateCode(order.state) }, reverse_charge: false, sheets: build(order, items, suppliers, base) };
}

// The suppliers an issued invoice was frozen with, a GSTIN (and FSSAI number) any of them was
// issued without filled in once that supplier has one, and kept so
async function withGstin(order) {
  const frozen = order.invoice_suppliers;
  if (frozen.every((supplier) => isGstin(supplier.gstin))) return frozen;
  const now = await currentSuppliers(order, order.items || []);
  let filled = false;
  const suppliers = frozen.map((supplier) => {
    if (isGstin(supplier.gstin)) return supplier;
    const current = now.find((one) => (one.seller_id || null) === (supplier.seller_id || null));
    if (!current || !isGstin(current.gstin)) return supplier;
    filled = true;
    return { ...supplier, gstin: current.gstin, fssai: supplier.fssai || current.fssai || '' };
  });
  if (filled) await col('orders').updateOne({ id: order.id }, { $set: { invoice_suppliers: suppliers } });
  return suppliers;
}

// The invoice of a sale outside the website: the shop's, numbered as the sale (CS-0012, WS-0003).
// Its place of supply is the buyer's state when their GSTIN says it, else the shop's own (a counter
// sale), which decides CGST + SGST or IGST. Each line carries its product's HSN code and SKU.
async function saleInvoice(sale) {
  const supplier = await storeSupplier(sale.store);
  const from = stateCode(supplier.state) || (isGstin(supplier.gstin) ? supplier.gstin.slice(0, 2) : '');
  const buyer = sale.buyer || {};
  const to = (isGstin(buyer.gstin) && STATE_NAMES[buyer.gstin.slice(0, 2)] ? buyer.gstin.slice(0, 2) : '') || from;
  const ids = [...new Set(sale.lines.filter((line) => line.ref && line.ref.kind === 'product').map((line) => Number(line.ref.id)))];
  const products = ids.length ? await col('products').find({ id: { $in: ids } }, { projection: { _id: 0, id: 1, hsn: 1, sku: 1, variants: 1 } }).toArray() : [];
  const byId = new Map(products.map((product) => [product.id, product]));
  const lines = sale.lines.map((line) => {
    const product = line.ref && line.ref.kind === 'product' ? byId.get(Number(line.ref.id)) : null;
    const size = product && line.ref.variant_id ? (product.variants || []).find((one) => one.id === Number(line.ref.variant_id)) : null;
    return {
      name: line.name, label: line.label || '', unit: line.unit, qty: line.qty, price: line.price, hsn: (product && product.hsn) || '',
      sku: (size && size.sku) || (product && product.sku) || '', tax_rate: line.gst_rate || 0, taxable: line.amount, tax: line.gst, amount: line.amount + line.gst,
    };
  });
  const taxed = lines.some((line) => line.tax > 0);
  const split = splitOf({ taxed, from, to });
  const taxes = taxesOf(lines, split);
  return {
    number: sale.no, date: sale.day, sale_kind: sale.kind, kind: kindOf(taxed, supplier.gstin), reverse_charge: false,
    supplier: { ...supplier, state_code: from }, buyer: { name: buyer.name || '', phone: buyer.phone || '', gstin: buyer.gstin || '', address: buyer.address || '' },
    place_of_supply: { state: STATE_NAMES[to] || supplier.state || '', code: to },
    inclusive: !!sale.inclusive, split, lines, taxes,
    taxable: sumOf(lines, 'taxable'), tax: sumOf(lines, 'tax'), cgst: sumOf(taxes, 'cgst'), sgst: sumOf(taxes, 'sgst'), igst: sumOf(taxes, 'igst'),
    total: sumOf(lines, 'amount'), paid: sale.paid || 0, note: sale.note || '',
  };
}

module.exports = { invoiceFor, forCustomer, saleInvoice, numberOf, build, freeze, currentSuppliers, stateCode, isGstin, isFssai };
