// Copies the shop's data from the old SQLite database (store.db) into MongoDB, once.
//
//   npm run migrate:sqlite --prefix backend                 (reads backend/data/store.db)
//   npm run migrate:sqlite --prefix backend -- path/to/store.db
//
// MONGODB_URI comes from backend/.env, like the server's. Every record keeps its id, so orders,
// customers, sellers and links stay as they were. Photos stay where they are (DATA_DIR/uploads).
// Stop the server first. It refuses to run if the MongoDB database already has products or
// orders, so the data is never copied twice; add --replace to empty it first.
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const Database = require('better-sqlite3');
const { connect, close, col, bumpId } = require('../src/config/db');

const args = process.argv.slice(2);
const replace = args.includes('--replace');
const file = path.resolve(args.find((a) => !a.startsWith('--')) || path.join(__dirname, '..', 'data', 'store.db'));

const hasTable = (sqlite, name) => !!sqlite.prepare("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?").get(name);
const rows = (sqlite, table, order = 'id') => (hasTable(sqlite, table) ? sqlite.prepare(`SELECT * FROM ${table} ORDER BY ${order}`).all() : []);
const groupBy = (list, key) => list.reduce((map, row) => map.set(row[key], [...(map.get(row[key]) || []), row]), new Map());
// Leaves out the given columns
const without = (row, ...names) => Object.fromEntries(Object.entries(row).filter(([name]) => !names.includes(name)));

async function main() {
  const sqlite = new Database(file, { readonly: true, fileMustExist: true });
  await connect();
  console.log(`From ${file}\nTo   MongoDB database "${col('counters').dbName}"`);

  const existing = (await col('products').countDocuments()) + (await col('orders').countDocuments());
  if (existing && !replace) {
    console.error('The MongoDB database already has products or orders. Nothing was copied.\nRun again with --replace to empty it and copy everything afresh.');
    process.exitCode = 1;
    return;
  }
  const NAMES = ['settings', 'admins', 'customers', 'addresses', 'categories', 'products', 'orders', 'sellers', 'seller_payouts', 'banners', 'support_tickets', 'counters'];
  if (replace) for (const name of NAMES) await col(name).deleteMany({});

  const copied = {};
  const put = async (name, docs) => {
    if (docs.length) await col(name).insertMany(docs, { ordered: true });
    copied[name] = docs.length;
    const top = docs.reduce((max, d) => Math.max(max, d.id || 0), 0);
    if (top) await bumpId(name, top);
  };

  // Settings: { _id: key, value }
  const settings = rows(sqlite, 'settings', 'key').map((s) => ({ _id: s.key, value: s.value }));
  if (settings.length) await col('settings').insertMany(settings);
  copied.settings = settings.length;

  await put('admins', rows(sqlite, 'admins'));
  // The old single address on a customer was moved to the address book long ago
  await put('customers', rows(sqlite, 'customers').map((c) => without(c, 'address', 'city')));
  await put('addresses', rows(sqlite, 'addresses'));
  await put('categories', rows(sqlite, 'categories').map((c) => ({ parent_id: null, store: 'agro', ...c })));

  // Products, each with its photos in order
  const photos = groupBy(rows(sqlite, 'product_images', 'product_id, sort, id'), 'product_id');
  await put('products', rows(sqlite, 'products').map((p) => {
    const images = (photos.get(p.id) || []).map((i) => i.filename);
    if (!images.length && p.image) images.push(p.image);
    return { store: 'agro', approval: 'approved', approval_note: '', seller_id: null, ...p, images, image: images[0] || null };
  }));

  // Orders, each with its lines
  const lines = rows(sqlite, 'order_items', 'order_id, id');
  const byOrder = groupBy(lines, 'order_id');
  await put('orders', rows(sqlite, 'orders').map((o) => ({
    store: 'agro', ...o,
    items: (byOrder.get(o.id) || []).map((line) => without({ status: 'processing', commission: 0, seller_id: null, ...line }, 'order_id')),
  })));
  copied.order_items = lines.length;
  await bumpId('order_items', lines.reduce((max, l) => Math.max(max, l.id), 0));

  await put('sellers', rows(sqlite, 'sellers'));
  await put('seller_payouts', rows(sqlite, 'seller_payouts'));
  await put('banners', rows(sqlite, 'banners').map((b) => ({ store: 'agro', ...b })));

  // Support requests, each with its conversation
  const messages = rows(sqlite, 'support_messages', 'ticket_id, id');
  const byTicket = groupBy(messages, 'ticket_id');
  await put('support_tickets', rows(sqlite, 'support_tickets').map((t) => ({
    store: 'agro', ...t, messages: (byTicket.get(t.id) || []).map((m) => without(m, 'ticket_id')),
  })));
  copied.support_messages = messages.length;
  await bumpId('support_messages', messages.reduce((max, m) => Math.max(max, m.id), 0));

  sqlite.close();
  console.log('\nCopied:');
  for (const [name, n] of Object.entries(copied)) console.log(`  ${name.padEnd(17)} ${n}`);
  console.log('\nDone. Start the server; it now uses MongoDB.');
}

main()
  .catch((err) => { console.error(err.message); process.exitCode = 1; })
  .finally(() => close());
