// The MongoDB connection, and the folder for uploaded photos. All queries live in src/models.
//
// MONGODB_URI in .env says where the database is, e.g.
//   mongodb://kurinji:password@127.0.0.1:27017/kurinjiroots?authSource=admin
// The database is the one named in the address (kurinjiroots when it names none; MONGODB_DB names
// another). Each project has its own: Kurinji Roots' is kurinjiroots, the Agro project's
// agrokurinji (filled once from kurinjiroots' Agro records, config/importShop.js). Collections and
// their indexes are set up when the server starts.
//
// Every record keeps a numeric `id` (as the site's addresses and the API use), handed out in
// order by nextId(), next to MongoDB's own _id, which is never sent anywhere. Dates are kept as
// text in UTC, "YYYY-MM-DD HH:MM:SS", so they sort and compare as they read.
const fs = require('fs');
const path = require('path');
const { MongoClient } = require('mongodb');

// DATA_DIR in .env moves the uploaded photos elsewhere (on the server: outside the app folder)
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

let client = null;
let database = null;

// What each collection is looked up by. Unique ones keep two records from sharing a value.
const INDEXES = {
  categories: [[{ id: 1 }, { unique: true }], [{ slug: 1 }, { unique: true }], [{ store: 1, sort: 1 }]],
  products: [[{ id: 1 }, { unique: true }], [{ slug: 1 }, { unique: true }], [{ store: 1 }], [{ category_id: 1 }], [{ seller_id: 1 }]],
  orders: [[{ id: 1 }, { unique: true }], [{ token: 1 }, { unique: true }], [{ store: 1, payment_status: 1 }], [{ customer_id: 1 }], [{ 'items.seller_id': 1 }]],
  // Each shop has its own customers (asked for on 3 Dec 2026): an email is unique within a shop.
  // Customers the shop adds may have none (''), as many as it likes: only real emails count.
  customers: [[{ id: 1 }, { unique: true }], [{ store: 1, email: 1 }, { unique: true, partialFilterExpression: { email: { $gt: '' } } }]],
  addresses: [[{ id: 1 }, { unique: true }], [{ customer_id: 1 }]],
  admins: [[{ id: 1 }, { unique: true }], [{ email: 1 }, { unique: true }]],
  sellers: [[{ id: 1 }, { unique: true }], [{ email: 1 }, { unique: true }]],
  seller_payouts: [[{ id: 1 }, { unique: true }], [{ seller_id: 1 }]],
  banners: [[{ id: 1 }, { unique: true }], [{ store: 1, sort: 1 }]],
  support_tickets: [[{ id: 1 }, { unique: true }], [{ customer_id: 1 }], [{ store: 1, status: 1 }]],
  enquiries: [[{ id: 1 }, { unique: true }], [{ store: 1, status: 1, id: -1 }]],
  coupons: [[{ id: 1 }, { unique: true }], [{ code: 1 }, { unique: true }]],
  // One review per customer per product
  reviews: [[{ id: 1 }, { unique: true }], [{ product_id: 1, customer_id: 1 }, { unique: true }], [{ product_id: 1, status: 1, created_at: -1 }], [{ store: 1, created_at: -1 }], [{ store: 1, status: 1, created_at: -1 }]],
  // Where parcels are picked up from: the shop's own places (per shop) and each seller's
  pickups: [[{ id: 1 }, { unique: true }], [{ seller_id: 1, store: 1 }]],
  // Stock and accounts, each shop's own (models/stockModel.js, accountsModel.js): loose stock and
  // packing materials, every movement in and out, packing, suppliers and their bills, offline
  // sales and expenses
  stock_items: [[{ id: 1 }, { unique: true }], [{ store: 1, name: 1 }]],
  stock_moves: [[{ id: 1 }, { unique: true }], [{ store: 1, day: -1, id: -1 }], [{ 'item.kind': 1, 'item.id': 1 }], [{ ref_type: 1, ref_id: 1 }]],
  packings: [[{ id: 1 }, { unique: true }], [{ store: 1, day: -1 }], [{ product_id: 1 }]],
  suppliers: [[{ id: 1 }, { unique: true }], [{ store: 1, name: 1 }]],
  purchases: [[{ id: 1 }, { unique: true }], [{ store: 1, day: -1 }], [{ supplier_id: 1 }]],
  sales: [[{ id: 1 }, { unique: true }], [{ store: 1, day: -1 }]],
  expenses: [[{ id: 1 }, { unique: true }], [{ store: 1, day: -1 }]],
};

// Indexes from before that would now be wrong: one account per email across both shops
const DROPPED = { customers: ['email_1'] };

// The database a client's address names: MONGODB_DB, else the one in the address, else kurinjiroots
// (`own`: false for another database's address, which MONGODB_DB does not change)
function dbName(mongoClient, own = true) {
  const named = mongoClient.options.dbName;
  return (own && process.env.MONGODB_DB) || (named && named !== 'test' ? named : 'kurinjiroots');
}

// Connects once, at start-up (server.js), and prepares the collections
async function connect(uri = process.env.MONGODB_URI) {
  if (database) return database;
  if (!uri) throw new Error('MONGODB_URI is not set. Add it to backend/.env (see .env.example).');
  client = new MongoClient(uri);
  await client.connect();
  database = client.db(dbName(client));
  for (const [name, indexes] of Object.entries(INDEXES)) {
    const have = await database.collection(name).indexes().catch(() => []);
    for (const [keys, options = {}] of indexes) {
      // One made before without the filter it has now is made again (createIndex cannot change it)
      const before = have.find((index) => JSON.stringify(index.key) === JSON.stringify(keys));
      if (before && options.partialFilterExpression && !before.partialFilterExpression) await database.collection(name).dropIndex(before.name);
      await database.collection(name).createIndex(keys, options);
    }
  }
  for (const [name, indexes] of Object.entries(DROPPED)) {
    const have = (await database.collection(name).indexes()).map((index) => index.name);
    for (const index of indexes) if (have.includes(index)) await database.collection(name).dropIndex(index);
  }
  return database;
}

async function close() {
  if (client) await client.close();
  client = null;
  database = null;
}

// A collection, e.g. col('products')
function col(name) {
  if (!database) throw new Error('The database is not connected yet');
  return database.collection(name);
}

// The next number in a sequence (one per collection): 1, 2, 3, ...
async function nextId(name) {
  const counter = await col('counters').findOneAndUpdate({ _id: name }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after' });
  return counter.seq;
}

// Makes sure the next number handed out is above `id` (used when records are copied in)
async function bumpId(name, id) {
  await col('counters').updateOne({ _id: name }, { $max: { seq: id } }, { upsert: true });
}

// The time now, as dates are kept: "2026-12-01 18:44:05" (UTC)
const now = () => new Date().toISOString().slice(0, 19).replace('T', ' ');
// The same, `minutes` from now (before now when negative)
const timeIn = (minutes) => new Date(Date.now() + minutes * 60000).toISOString().slice(0, 19).replace('T', ' ');

// The day `back` days before today (UTC): "2026-11-01"
const dayBefore = (back) => new Date(Date.now() - back * 86400000).toISOString().slice(0, 10);

// Leaves out MongoDB's own _id from what is read
const PUBLIC = { projection: { _id: 0 } };

module.exports = { connect, close, dbName, col, nextId, bumpId, now, timeIn, dayBefore, PUBLIC, UPLOAD_DIR, DATA_DIR };
