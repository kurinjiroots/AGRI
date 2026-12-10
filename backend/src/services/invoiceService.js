// The tax invoice of an order, as Indian GST asks for it. Whoever sells the goods issues the invoice:
// the store for its own products, a seller for theirs. So an order with goods from more than one
// supplier has one invoice ("sheet") per supplier: the store's first, then each seller's. Each sheet
// carries its supplier's details (name, address, GSTIN, FSSAI, state), its lines with their taxable
// value and tax, the tax by rate and HSN (CGST + SGST inside the supplier's state, IGST to another
// state) and its total. The delivery charge is on the first sheet. The sheets add up to the order.
//
// The suppliers' details are kept on the order when it is first shipped (freeze), so an invoice
// that has been issued does not change when an address or GSTIN is edited later. Amounts are in
// minor units (paise).
const { col } = require('../config/db');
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
// A GSTIN: 2-digit state code, the 10-character PAN, an entity number, Z and a check character
const GSTIN = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;
const isGstin = (value) => GSTIN.test(String(value || ''));
// An FSSAI licence or registration number: 14 digits
const isFssai = (value) => /^\d{14}$/.test(String(value || ''));

// The store, as the supplier of its own products, from the settings of the shop the order is from
async function storeSupplier(store) {
  const s = await Setting.all(store || 'agro');
  return {
    seller_id: null, name: s.legal_name || s.store_name, trade_name: s.store_name, address: s.store_address || '',
    gstin: s.gstin || '', fssai: s.fssai || '', state: s.store_state || s.pickup_state || '', phone: s.contact_phone || '', email: s.contact_email || '',
  };
}

function sellerSupplier(seller) {
  const place = [[seller.pickup_city, seller.pickup_state].filter(Boolean).join(', '), seller.pickup_pincode].filter(Boolean).join(' ');
  return {
    seller_id: seller.id, name: seller.name, trade_name: seller.name, address: [seller.address, place].filter(Boolean).join('\n'),
    gstin: seller.gstin || '', fssai: seller.fssai || '', state: seller.pickup_state || '', phone: seller.phone || '', email: '',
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

// Keeps the suppliers' details on the order, once (when it is first shipped), and what its shop's
// invoice numbers start with then (each shop its own series)
async function freeze(orderId) {
  const order = await col('orders').findOne({ id: orderId });
  if (!order || order.invoice_suppliers) return;
  const prefix = (await Setting.get('invoice_prefix', order.store || 'agro')) || PREFIX;
  await col('orders').updateOne({ id: orderId, invoice_suppliers: null }, { $set: { invoice_suppliers: await currentSuppliers(order, order.items || []), invoice_prefix: prefix } });
}

// The invoice prefix of an invoice issued before each shop had its own
const PREFIX = 'INV';

// The number and date of the invoice: issued once a paid order has been shipped, not before.
// Returns { number, date }, or null while there is none.
function numberOf(order) {
  const shipped = order.status === 'shipped' || order.status === 'delivered';
  if (!shipped || order.payment_status !== 'paid') return null;
  const date = order.shipped_at || order.paid_at || order.created_at;
  return { number: `${order.invoice_prefix || PREFIX}-${date.slice(0, 4)}-${String(order.id).padStart(5, '0')}`, date };
}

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
    // Inside the supplier's own state: CGST + SGST; to another state: IGST. Not GST (or not known): one tax.
    const split = !taxed ? 'none' : !gst || !supplierCode || !place.code ? 'single' : supplierCode === place.code ? 'cgst_sgst' : 'igst';
    // The tax by HSN code and rate
    const byRate = new Map();
    for (const line of lines) {
      const id = `${line.hsn || ''}|${line.tax_rate || 0}`;
      const row = byRate.get(id) || { hsn: line.hsn || '', rate: line.tax_rate || 0, taxable: 0, tax: 0 };
      row.taxable += line.taxable;
      row.tax += line.tax;
      byRate.set(id, row);
    }
    const taxes = [...byRate.values()].map((row) => {
      const half = Math.floor(row.tax / 2);
      return { ...row, cgst: split === 'cgst_sgst' ? half : 0, sgst: split === 'cgst_sgst' ? row.tax - half : 0, igst: split === 'igst' ? row.tax : 0 };
    });
    const sum = (list, field) => list.reduce((total, item) => total + item[field], 0);
    const delivery = index === 0 ? order.shipping || 0 : 0;
    return {
      number: base ? (index === 0 ? base.number : `${base.number}-${index + 1}`) : null,
      supplier: { ...supplier, state_code: supplierCode },
      kind: !taxed ? (isGstin(supplier.gstin) ? 'bill_of_supply' : 'invoice') : isGstin(supplier.gstin) ? 'tax_invoice' : 'invoice',
      split, lines, taxes,
      gross: sum(lines, 'gross'), discount: sum(lines, 'discount'), taxable: sum(lines, 'taxable'), tax: sum(lines, 'tax'),
      cgst: sum(taxes, 'cgst'), sgst: sum(taxes, 'sgst'), igst: sum(taxes, 'igst'),
      delivery, total: sum(lines, 'amount') + delivery,
    };
  });
}

// The whole invoice of an order: { number, date, place_of_supply, reverse_charge, sheets }, or null
// while there is none. `items` are the order's lines (orderModel.items).
async function invoiceFor(order, items) {
  const base = numberOf(order);
  if (!base) return null;
  const suppliers = order.invoice_suppliers || await currentSuppliers(order, items);
  return { ...base, place_of_supply: { state: order.state || '', code: stateCode(order.state) }, reverse_charge: false, sheets: build(order, items, suppliers, base) };
}

module.exports = { invoiceFor, numberOf, build, freeze, currentSuppliers, stateCode, isGstin, isFssai };
