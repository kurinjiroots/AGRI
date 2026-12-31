// The columns of each list when it is downloaded (ExportMenu.jsx, utils/report.js): what the
// list shows and the details behind it. Columns marked excelOnly are in the Excel workbook only,
// so the PDF stays readable. Amounts are in paise; days and times are shown in India time.
import { STATUS_LABELS } from '../utils/format.js';
import { storeLabel } from '../site.js';

const statusText = (status) => STATUS_LABELS[status] || String(status || '').replace(/_/g, ' ');
const place = (row) => [row.city, row.state].filter(Boolean).join(', ');
// "2 × Wild Hill Honey (500 g), 1 × Cardamom"
const itemsText = (lines) => (lines || []).map((l) => `${l.quantity ?? l.qty} × ${l.name}${l.unit || l.label ? ` (${l.unit || l.label})` : ''}`).join(', ');
const trackingText = (order) => (order.shipments || []).filter((s) => s.awb || s.method === 'direct')
  .map((s) => (s.method === 'direct' ? 'Own delivery' : `${s.courier || 'Courier'} ${s.awb}`)).join(', ') || (order.awb ? `${order.courier || 'Courier'} ${order.awb}` : '');

// ---- Orders ----

export const ORDER_COLUMNS = [
  { label: 'Order', value: (o) => o.order_no },
  { label: 'Placed', value: (o) => o.created_at, type: 'datetime', excelOnly: true },
  { label: 'Paid on', value: (o) => o.paid_at, type: 'datetime' },
  { label: 'Shop', value: (o) => storeLabel(o.store || 'agro'), excelOnly: true },
  { label: 'Customer', value: (o) => o.customer_name },
  { label: 'Phone', value: (o) => o.phone },
  { label: 'Email', value: (o) => o.email, excelOnly: true },
  { label: 'Town', value: place },
  { label: 'PIN code', value: (o) => o.pincode, excelOnly: true },
  { label: 'Status', value: (o) => statusText(o.status) },
  { label: 'Payment', value: (o) => `${o.payment_status === 'paid' ? 'Paid' : 'Not paid'}${o.payment_mode === 'test' ? ' (test)' : ''}` },
  { label: 'Items', value: (o) => o.subtotal, type: 'money', total: true },
  { label: 'Discount', value: (o) => o.discount || 0, type: 'money', total: true, excelOnly: true },
  { label: 'Coupon', value: (o) => o.coupon_code, excelOnly: true },
  { label: 'Delivery', value: (o) => o.shipping || 0, type: 'money', total: true },
  { label: 'Tax', value: (o) => o.tax || 0, type: 'money', total: true, excelOnly: true },
  { label: 'Total', value: (o) => o.total, type: 'money', total: true },
  { label: 'Courier and tracking', value: trackingText, excelOnly: true },
];

// One row per line of each order: what was sold
export const ORDER_LINE_COLUMNS = [
  { label: 'Order', value: (l) => l.order.order_no },
  { label: 'Paid on', value: (l) => l.order.paid_at, type: 'date' },
  { label: 'Customer', value: (l) => l.order.customer_name, excelOnly: true },
  { label: 'Product', value: (l) => l.name },
  { label: 'Size', value: (l) => l.unit },
  { label: 'SKU', value: (l) => l.sku, excelOnly: true },
  { label: 'Sold by', value: (l) => l.seller_name || 'The shop' },
  { label: 'Qty', value: (l) => l.quantity, type: 'number', total: true },
  { label: 'Price', value: (l) => l.price, type: 'money' },
  { label: 'Amount', value: (l) => l.price * l.quantity, type: 'money', total: true },
  { label: 'Commission', value: (l) => (l.seller_id ? l.commission || 0 : null), type: 'money', total: true, excelOnly: true },
  { label: 'Status', value: (l) => statusText(l.status || l.order.status) },
];

// The orders, and their lines on a second sheet
export const orderReport = (orders, title, subtitle) => ({
  title, subtitle, filename: title,
  sections: [
    { name: 'Orders', columns: ORDER_COLUMNS, rows: orders },
    { name: 'Items sold', note: 'Each product in the orders above', columns: ORDER_LINE_COLUMNS, rows: orders.flatMap((order) => (order.items || []).map((line) => ({ ...line, order }))) },
  ],
});

// ---- Customers ----

export const CUSTOMER_COLUMNS = [
  { label: 'Customer', value: (c) => c.name },
  { label: 'Email', value: (c) => c.email },
  { label: 'Email confirmed', value: (c) => (c.email_confirmed ? 'Yes' : 'No') },
  { label: 'Phone', value: (c) => c.phone },
  { label: 'Town', value: (c) => c.city },
  { label: 'Joined', value: (c) => c.created_at, type: 'date' },
  { label: 'Orders', value: (c) => c.order_count, type: 'number', total: true },
  { label: 'Total paid', value: (c) => c.total_spent, type: 'money', total: true },
];

// ---- Products: one row per size ----

const productStatus = (p) => (p.approval === 'pending' ? 'Waiting for approval' : p.approval === 'rejected' ? 'Rejected' : p.active ? 'On sale' : 'Switched off');
export const productSizes = (products) => products.flatMap((p) => (p.variants && p.variants.length ? p.variants.map((v) => ({ product: p, size: v })) : [{ product: p, size: p }]));

export const PRODUCT_COLUMNS = [
  { label: 'Product', value: (r) => r.product.name },
  { label: 'Size', value: (r) => r.size.label || r.size.unit || r.product.unit },
  { label: 'SKU', value: (r) => r.size.sku },
  { label: 'Barcode', value: (r) => r.size.barcode, excelOnly: true },
  { label: 'Category', value: (r) => [r.product.top_category_name, r.product.parent_category_name, r.product.category_name].filter(Boolean).join(' › ') },
  { label: 'Brand', value: (r) => r.product.brand, excelOnly: true },
  { label: 'Sold by', value: (r) => r.product.seller_name || 'The shop' },
  { label: 'Price', value: (r) => r.size.price, type: 'money' },
  { label: 'MRP', value: (r) => r.size.mrp || null, type: 'money', excelOnly: true },
  { label: 'GST %', value: (r) => r.product.tax_rate, type: 'number', excelOnly: true },
  { label: 'Stock', value: (r) => r.size.stock, type: 'number', total: true },
  { label: 'Weight (g)', value: (r) => r.size.weight || null, type: 'number', excelOnly: true },
  { label: 'Status', value: (r) => productStatus(r.product) },
];

// ---- Categories ----

const LEVEL_NAMES = ['Category', 'Group', 'Sub-category'];
export const CATEGORY_COLUMNS = [
  { label: 'Name', value: (c) => c.path || c.name },
  { label: 'Level', value: (c) => LEVEL_NAMES[c.depth] || '' },
  { label: 'Products', value: (c) => c.total_products ?? c.product_count, type: 'number' },
  { label: 'In the shop', value: (c) => (c.active !== 0 && c.active !== false ? (c.off_above ? `Hidden ("${c.off_above}" is off)` : 'On') : 'Off') },
];

// ---- Reviews ----

const REVIEW_STATUS = { pending: 'Waiting for approval', published: 'Published', hidden: 'Hidden' };
export const REVIEW_COLUMNS = [
  { label: 'Date', value: (r) => r.created_at, type: 'date' },
  { label: 'Product', value: (r) => r.product_name },
  { label: 'Stars', value: (r) => r.rating, type: 'number' },
  { label: 'Title', value: (r) => r.title },
  { label: 'Review', value: (r) => r.body },
  { label: 'By', value: (r) => r.name },
  { label: 'Status', value: (r) => REVIEW_STATUS[r.status] || r.status },
];

// ---- Sellers ----

const sellerStatus = (s) => (s.house ? 'The shop’s own account' : s.approval === 'pending' ? 'Waiting for approval' : s.approval === 'rejected' ? 'Rejected' : s.active ? 'Selling' : 'Switched off');
export const sellerColumns = (usualRate) => [
  { label: 'Seller', value: (s) => s.name },
  { label: 'Contact', value: (s) => s.contact_name, excelOnly: true },
  { label: 'Email', value: (s) => s.email },
  { label: 'Phone', value: (s) => s.phone },
  { label: 'GSTIN', value: (s) => s.gstin, excelOnly: true },
  { label: 'Sells in', value: (s) => (s.stores || []).map(storeLabel).join(', '), excelOnly: true },
  { label: 'Products', value: (s) => s.products, type: 'number' },
  // What they sold on the days chosen on the page, split up (s.split)
  { label: 'Orders', value: (s) => (s.house ? null : s.split?.orders), type: 'number', total: true, excelOnly: true },
  { label: 'Sales', value: (s) => (s.house ? null : s.split?.sales), type: 'money', total: true },
  { label: 'GST in sales', value: (s) => (s.house ? null : s.split?.gst), type: 'money', total: true },
  { label: 'Commission rate', value: (s) => (s.house ? null : s.commission_rate ?? usualRate), type: 'percent', excelOnly: true },
  { label: 'Commission', value: (s) => (s.house ? null : s.split?.commission), type: 'money', total: true },
  { label: 'GST on commission', value: (s) => (s.house ? null : s.split?.commission_gst), type: 'money', total: true },
  { label: 'Seller’s share', value: (s) => (s.house ? null : s.split?.net), type: 'money', total: true },
  // And what the store owes them now, whatever the days
  { label: 'Owed now', value: (s) => (s.house ? null : s.money?.due), type: 'money', total: true },
  { label: 'Status', value: sellerStatus },
];

// Each item of a seller's split (SellerSplit.jsx): `taxInclusive` says whether the GST is in the price
export const splitColumns = (taxInclusive) => [
  { label: 'Paid on', value: (l) => l.paid_at, type: 'date' },
  { label: 'Order', value: (l) => l.order_no },
  { label: 'Item', value: (l) => l.name },
  { label: 'Size', value: (l) => l.unit, excelOnly: true },
  { label: 'Qty', value: (l) => l.quantity, type: 'number', total: true },
  { label: 'Sales', value: (l) => l.sales, type: 'money', total: true },
  { label: taxInclusive ? 'GST in it' : 'GST on top', value: (l) => l.gst, type: 'money', total: true },
  { label: 'Commission', value: (l) => l.commission, type: 'money', total: true },
  { label: 'GST on commission', value: (l) => l.commission_gst, type: 'money', total: true },
  { label: 'Seller’s share', value: (l) => l.net, type: 'money', total: true },
  { label: 'Status', value: (l) => STATUS_LABELS[l.status] || l.status, excelOnly: true },
];

export const PAYOUT_COLUMNS = [
  { label: 'Date', value: (p) => p.created_at, type: 'date' },
  { label: 'Note', value: (p) => p.note },
  { label: 'Amount', value: (p) => p.amount, type: 'money', total: true },
];

// ---- Support and messages ----

const SUPPORT_STATUS = { open: 'Needs reply', answered: 'Answered', closed: 'Closed' };
export const SUPPORT_COLUMNS = [
  { label: 'Request', value: (t) => `#${t.id} · ${t.subject}` },
  { label: 'Customer', value: (t) => t.customer_name },
  { label: 'Email', value: (t) => t.customer_email, excelOnly: true },
  { label: 'Topic', value: (t) => t.topic },
  { label: 'Order', value: (t) => t.order_no },
  { label: 'Status', value: (t) => SUPPORT_STATUS[t.status] || t.status },
  { label: 'Last update', value: (t) => t.updated_at, type: 'datetime' },
  { label: 'Last message', value: (t) => t.last_message, excelOnly: true },
];

// ---- Bulk enquiries ----

export const ENQUIRY_STATUS = { new: 'New', contacted: 'Contacted', closed: 'Closed' };
export const ENQUIRY_COLUMNS = [
  { label: 'Enquiry', value: (e) => `#${e.id}` },
  { label: 'Sent', value: (e) => e.created_at, type: 'datetime' },
  { label: 'Product', value: (e) => [e.product_name, e.size].filter(Boolean).join(' · ') },
  { label: 'Quantity', value: (e) => e.quantity },
  { label: 'Name', value: (e) => e.name },
  { label: 'Business', value: (e) => e.business, excelOnly: true },
  { label: 'Phone', value: (e) => e.phone },
  { label: 'Email', value: (e) => e.email, excelOnly: true },
  { label: 'Town / city', value: (e) => e.city, excelOnly: true },
  { label: 'Message', value: (e) => e.message, excelOnly: true },
  { label: 'Status', value: (e) => ENQUIRY_STATUS[e.status] || e.status },
  { label: 'Note', value: (e) => e.note, excelOnly: true },
];

const LOG_STATUS = { sent: 'Sent', logged: 'Logged', failed: 'Failed' };
export const messageLogColumns = (label) => [
  { label: 'When', value: (e) => e.created_at, type: 'datetime' },
  { label: 'Message', value: (e) => `${label(e.event)} · ${e.channel === 'email' ? 'Email' : 'WhatsApp'}` },
  { label: 'Subject', value: (e) => e.subject || e.template },
  { label: 'To', value: (e) => e.to },
  { label: 'Status', value: (e) => LOG_STATUS[e.status] || e.status },
  { label: 'Error', value: (e) => e.error },
];

// ---- The seller panel ----

// A seller's part of their orders (the shop's own items, for the house account)
export const sellerOrderColumns = (house) => [
  { label: 'Order', value: (o) => o.order_no },
  { label: 'Paid on', value: (o) => o.paid_at || o.created_at, type: 'datetime' },
  { label: 'Shop', value: (o) => storeLabel(o.store || 'agro'), excelOnly: true },
  { label: 'Customer', value: (o) => o.customer_name },
  { label: 'Town', value: (o) => [o.city, o.pincode].filter(Boolean).join(' ') },
  { label: 'Items', value: (o) => itemsText(o.items) },
  { label: 'Status', value: (o) => statusText(o.status) },
  { label: 'Items total', value: (o) => o.total, type: 'money', total: true },
  ...(house ? [] : [
    { label: 'Commission', value: (o) => o.commission, type: 'money', total: true },
    { label: 'You earn', value: (o) => o.earning, type: 'money', total: true },
  ]),
];

// ---- Inventory ----

// Loose stock is kept in grams and costs per kg: in the download, kilograms
const KG = 'kg';
const amountOf = (qty, unit) => (unit === KG ? Math.round(qty) / 1000 : qty);
const unitOf = (unit, kind) => (unit === KG ? 'kg' : kind === 'product' ? 'packs' : 'pcs');

export const STOCK_PRODUCT_COLUMNS = [
  { label: 'Product', value: (p) => p.name },
  { label: 'Size', value: (p) => p.label },
  { label: 'In stock', value: (p) => p.stock, type: 'number', total: true },
  { label: 'Cost each', value: (p) => p.cost || null, type: 'money' },
  { label: 'Value', value: (p) => (p.cost ? p.value || 0 : null), type: 'money', total: true },
  { label: 'Sold at', value: (p) => p.price, type: 'money' },
  { label: 'Margin', value: (p) => (p.cost && p.price ? ((p.price - p.cost) / p.price) * 100 : null), type: 'percent' },
  { label: 'On sale', value: (p) => (p.active ? 'Yes' : 'Switched off'), excelOnly: true },
];

export const STOCK_ITEM_COLUMNS = [
  { label: 'Name', value: (i) => i.name },
  { label: 'Kind', value: (i) => (i.kind === 'loose' ? 'Loose stock' : 'Packing material') },
  { label: 'In stock', value: (i) => amountOf(i.stock, i.unit), type: 'number' },
  { label: 'Unit', value: (i) => unitOf(i.unit) },
  { label: 'Average cost', value: (i) => i.cost || null, type: 'money' },
  { label: 'Cost per', value: (i) => (i.cost ? (i.unit === KG ? 'kg' : 'piece') : ''), excelOnly: true },
  { label: 'Value', value: (i) => (i.cost ? i.value || 0 : null), type: 'money', total: true },
  { label: 'Running low', value: (i) => (i.low_at !== null && i.low_at !== undefined && i.stock < i.low_at ? 'Yes' : ''), excelOnly: true },
  { label: 'In use', value: (i) => (i.active ? 'Yes' : 'No'), excelOnly: true },
];

export const PACKING_COLUMNS = [
  { label: 'Day', value: (p) => p.day, type: 'date' },
  { label: 'Packed', value: (p) => `${p.name}${p.label ? ` ${p.label}` : ''}` },
  { label: 'Packs', value: (p) => p.packs, type: 'number', total: true },
  { label: 'From', value: (p) => p.item_name },
  { label: 'Used (kg)', value: (p) => amountOf(p.used, KG), type: 'number', total: true },
  { label: 'Materials', value: (p) => (p.materials || []).map((m) => `${m.qty} ${m.name}`).join(', ') },
  { label: 'Cost each', value: (p) => p.cost_each, type: 'money' },
  { label: 'Note', value: (p) => p.note, excelOnly: true },
];

// Everything in stock, on three sheets
export const stockReport = (stock) => ({
  title: 'Stock', subtitle: 'What is in stock and what it cost',
  sections: [
    { name: 'Packed products', note: 'The shop’s own products', columns: STOCK_PRODUCT_COLUMNS, rows: stock.products },
    { name: 'Loose stock and materials', columns: STOCK_ITEM_COLUMNS, rows: stock.items },
    { name: 'Packing', columns: PACKING_COLUMNS, rows: stock.packings },
  ],
});

export const moveColumns = (types) => [
  { label: 'Day', value: (m) => m.day, type: 'date' },
  { label: 'What', value: (m) => `${m.name}${m.label ? ` · ${m.label}` : ''}` },
  { label: 'Kind', value: (m) => (types && types[m.type]) || m.type },
  { label: 'In / out', value: (m) => amountOf(m.qty, m.unit), type: 'number' },
  { label: 'Unit', value: (m) => unitOf(m.unit, m.item && m.item.kind) },
  { label: 'Value', value: (m) => m.value || null, type: 'money' },
  { label: 'Left', value: (m) => amountOf(m.balance, m.unit), type: 'number' },
  { label: 'Reference', value: (m) => m.ref_no },
  { label: 'Note', value: (m) => m.note, excelOnly: true },
  { label: 'By', value: (m) => m.by, excelOnly: true },
];

// ---- Purchases, offline sales, expenses ----

const linesOf = (record) => (record.lines || []).map((l) => `${l.unit === KG ? `${amountOf(l.qty, KG)} kg` : l.qty} ${l.name}${l.label ? ` ${l.label}` : ''}`).join(', ');
const paidBy = (record, methods) => [...new Set((record.payments || []).map((p) => (methods && methods[p.method]) || p.method))].join(', ');

export const billColumns = (methods) => [
  { label: 'Day', value: (b) => b.day, type: 'date' },
  { label: 'Supplier', value: (b) => b.supplier_name },
  { label: 'Bill', value: (b) => b.bill_no },
  { label: 'Items', value: linesOf },
  { label: 'Before GST', value: (b) => b.amount, type: 'money', total: true },
  { label: 'GST', value: (b) => b.gst, type: 'money', total: true },
  { label: 'Other charges', value: (b) => b.other || 0, type: 'money', total: true, excelOnly: true },
  { label: 'Total', value: (b) => b.total, type: 'money', total: true },
  { label: 'Paid', value: (b) => b.paid, type: 'money', total: true },
  { label: 'Still to pay', value: (b) => b.total - b.paid, type: 'money', total: true },
  { label: 'Paid by', value: (b) => paidBy(b, methods), excelOnly: true },
  { label: 'Note', value: (b) => b.note, excelOnly: true },
];

export const SUPPLIER_COLUMNS = [
  { label: 'Supplier', value: (s) => s.name },
  { label: 'Phone', value: (s) => s.phone },
  { label: 'GSTIN', value: (s) => s.gstin },
  { label: 'Address', value: (s) => s.address, excelOnly: true },
  { label: 'Bills', value: (s) => s.bills, type: 'number', total: true },
  { label: 'Billed', value: (s) => s.billed, type: 'money', total: true },
  { label: 'Owed', value: (s) => s.due, type: 'money', total: true },
];

const costOf = (sale) => (sale.lines || []).reduce((sum, l) => sum + (l.cost || 0), 0);
export const saleColumns = (methods) => [
  { label: 'Day', value: (s) => s.day, type: 'date' },
  { label: 'Sale', value: (s) => s.no },
  { label: 'Kind', value: (s) => (s.kind === 'wholesale' ? 'Wholesale' : 'Counter') },
  { label: 'Buyer', value: (s) => s.buyer && s.buyer.name },
  { label: 'Phone', value: (s) => s.buyer && s.buyer.phone, excelOnly: true },
  { label: 'GSTIN', value: (s) => s.buyer && s.buyer.gstin, excelOnly: true },
  { label: 'Items', value: linesOf },
  { label: 'Before GST', value: (s) => s.amount, type: 'money', total: true },
  { label: 'GST', value: (s) => s.gst, type: 'money', total: true },
  { label: 'Total', value: (s) => s.total, type: 'money', total: true },
  { label: 'Paid', value: (s) => s.paid, type: 'money', total: true, excelOnly: true },
  { label: 'Still owed', value: (s) => s.total - s.paid, type: 'money', total: true },
  { label: 'Cost of goods', value: costOf, type: 'money', total: true },
  { label: 'Profit', value: (s) => s.amount - costOf(s), type: 'money', total: true },
  { label: 'Paid by', value: (s) => paidBy(s, methods), excelOnly: true },
  { label: 'Note', value: (s) => s.note, excelOnly: true },
];

// What was spent on each kind of expense (Expenses page, the part above the list)
export const EXPENSE_CATEGORY_COLUMNS = [
  { label: 'What for', value: (c) => c.label },
  { label: 'Expenses', value: (c) => c.count, type: 'number', total: true },
  { label: 'Before GST', value: (c) => c.amount, type: 'money', total: true },
  { label: 'GST', value: (c) => c.gst, type: 'money', total: true },
  { label: 'Spent', value: (c) => c.total, type: 'money', total: true },
  { label: 'Share', value: (c) => c.share, type: 'percent' },
];

export const expenseColumns = (categories, methods) => [
  { label: 'Day', value: (e) => e.day, type: 'date' },
  { label: 'What for', value: (e) => (categories && categories[e.category]) || e.category },
  { label: 'Paid to', value: (e) => e.payee },
  { label: 'Bill', value: (e) => e.bill_no, excelOnly: true },
  { label: 'Amount', value: (e) => e.amount, type: 'money', total: true },
  { label: 'GST', value: (e) => e.gst || 0, type: 'money', total: true },
  { label: 'Total', value: (e) => e.total ?? e.amount + (e.gst || 0), type: 'money', total: true },
  { label: 'How paid', value: (e) => (methods && methods[e.method]) || e.method },
  { label: 'Note', value: (e) => e.note, excelOnly: true },
];

// ---- Statements: label, note and amount, with headings and totals ----

const STATEMENT_COLUMNS = [
  { label: 'Item', value: (r) => r.label },
  { label: 'Note', value: (r) => r.note },
  { label: 'Amount', value: (r) => (r.amount === undefined ? null : r.amount), type: 'money' },
];
const statementStyle = (r) => r.style;
const heading = (label) => ({ label, style: 'heading' });
const line = (label, amount, note, minus = false) => ({ label, note: note || '', amount: minus ? -amount : amount });
const total = (label, amount, note) => ({ label, note: note || '', amount, style: 'strong' });
const statement = (name, rows, note) => ({ name, note, columns: STATEMENT_COLUMNS, rows, rowStyle: statementStyle });
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

// The Accounts page as a statement: profit and loss, GST, money in and out, and what stands now
export function accountsReport(r) {
  return {
    title: 'Accounts', subtitle: `${r.from} to ${r.to}`, filename: `accounts-${r.from}-to-${r.to}`,
    sections: [
      statement('Profit and loss', [
        heading('Income'),
        line("Online sales of the shop's products", r.income.online, `${plural(r.counts.orders, 'paid order')}, before GST, after discounts`),
        line("Commission on sellers' sales", r.income.commission),
        line('Delivery charges paid by customers', r.income.delivery),
        line('Counter sales', r.income.counter, r.counts.counter ? `${plural(r.counts.counter, 'sale')}, before GST` : ''),
        line('Wholesale', r.income.wholesale, r.counts.wholesale ? `${plural(r.counts.wholesale, 'sale')}, before GST` : ''),
        total('Total income', r.income.total),
        heading('What the goods sold cost'),
        line('Sold online', r.cost.online, '', true),
        line('Sold at the counter', r.cost.counter, '', true),
        line('Sold wholesale', r.cost.wholesale, '', true),
        total('Gross profit', r.gross, r.income.total ? `${Math.round((r.gross / r.income.total) * 100)}% of income` : ''),
        heading('Expenses'),
        ...r.expenses.categories.map((c) => line(c.label, c.amount, '', true)),
        line('Couriers booked through Shiprocket', r.expenses.courier, r.expenses.parcels ? plural(r.expenses.parcels, 'parcel') : '', true),
        line('Samples', r.expenses.sample, '', true),
        line('Own use', r.expenses.own_use, '', true),
        line('Damaged or expired', r.expenses.damaged, '', true),
        line('Stock counts corrected', r.expenses.count, '', true),
        total('Total expenses', -r.expenses.total),
        total(r.net < 0 ? 'Net loss' : 'Net profit', r.net),
      ]),
      statement('GST', [
        line('Collected on online sales', r.gst.online),
        line('Added on the commission sellers pay', r.gst.commission),
        line('Collected on offline sales', r.gst.offline),
        total('GST collected', r.gst.output),
        line("Paid on suppliers' bills", r.gst.purchases, '', true),
        line('Paid on expenses', r.gst.expenses, '', true),
        total(r.gst.payable >= 0 ? 'GST to pay' : 'GST credit to carry over', Math.abs(r.gst.payable)),
      ]),
      statement('Money in and out', [
        line('Online payments received', r.money.online, 'Order totals, delivery and GST included'),
        line('Received for offline sales', r.money.sales),
        line('Paid to suppliers', r.money.suppliers, '', true),
        line('Paid for expenses', r.money.expenses, '', true),
        line('Bought for stock in the period', r.bought.total, r.counts.bills ? `${plural(r.counts.bills, 'bill')}, GST and transport included` : ''),
      ]),
      statement('Right now', [
        total('Stock, at what it cost', r.stock.total),
        line('Packed products', r.stock.products),
        line('Loose stock', r.stock.loose),
        line('Packing materials', r.stock.materials),
        line('Owed to suppliers', r.owed.suppliers),
        line('Owed by buyers', r.owed.buyers),
        line('Owed to sellers', r.owed.sellers, 'Both shops'),
      ], 'As things stand today, whatever the period'),
    ],
  };
}

// ---- The dashboard's sales for a period ----

export function salesReport(sales, periodWords) {
  return {
    title: 'Sales report', subtitle: `Paid orders ${periodWords}`, filename: 'sales-report',
    sections: [
      statement('Summary', [
        line('Revenue', sales.revenue, `${plural(sales.orders, 'paid order')}`),
        line('Average order', sales.averageOrder),
        line('Tax in these sales', sales.tax),
        ...(sales.money ? [
          line('Products', sales.money.products),
          line('Delivery', sales.money.delivery),
        ] : []),
        { label: periodWords === 'since the store opened' ? 'Customers' : 'New customers', note: String(sales.newCustomers) },
      ]),
      { name: 'Day by day', note: `The last ${sales.chartDays} days`, columns: [
        { label: 'Day', value: (d) => d.day, type: 'date' },
        { label: 'Paid orders', value: (d) => d.orders, type: 'number', total: true },
        { label: 'Revenue', value: (d) => d.revenue, type: 'money', total: true },
      ], rows: sales.series },
      { name: 'Orders by status', columns: [
        { label: 'Status', value: (s) => statusText(s.status) },
        { label: 'Orders', value: (s) => s.n, type: 'number', total: true },
      ], rows: Object.entries(sales.statusCounts || {}).map(([status, n]) => ({ status, n })) },
      { name: 'Sales by category', columns: [
        { label: 'Category', value: (c) => c.name },
        { label: 'Sold', value: (c) => c.quantity, type: 'number', total: true },
        { label: 'Revenue', value: (c) => c.revenue, type: 'money', total: true },
      ], rows: sales.salesByCategory || [] },
      { name: 'Top products', columns: [
        { label: 'Product', value: (p) => p.name },
        { label: 'Sold', value: (p) => p.quantity ?? p.qty, type: 'number' },
        { label: 'Revenue', value: (p) => p.revenue, type: 'money' },
      ], rows: sales.topProducts || [] },
      { name: 'Top customers', columns: [
        { label: 'Customer', value: (c) => c.name },
        { label: 'Email', value: (c) => c.email },
        { label: 'Orders', value: (c) => c.orders, type: 'number' },
        { label: 'Spent', value: (c) => c.spent, type: 'money' },
      ], rows: sales.topCustomers || [] },
    ],
  };
}

// ---- The seller panel's earnings ----

export const earningsReport = (data, name) => ({
  title: 'Earnings', subtitle: name,
  sections: [
    statement('What you earn', [
      line('Sales', data.money.sales),
      line('Store commission', data.money.commission, data.commission !== undefined ? `${data.commission}%` : '', true),
      line('GST on the commission', data.money.commission_gst || 0, data.commission_gst !== undefined ? `${data.commission_gst}%` : '', true),
      line('Earned on delivered items', data.money.earned),
      line('Paid to you so far', data.money.paid, '', true),
      total('Owed to you now', data.money.due),
      line('On the way to you', data.money.pending, 'Yours once those items are delivered'),
    ]),
    { name: 'Payouts', columns: PAYOUT_COLUMNS, rows: data.payouts || [] },
  ],
});
