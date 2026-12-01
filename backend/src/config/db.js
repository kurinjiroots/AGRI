// Database connection and schema. All queries live in src/models.
const fs = require('fs');
const path = require('path');
const Database = require('better-sqlite3');

// DATA_DIR in .env moves the database and uploads elsewhere, e.g. to try things on a copy
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : path.join(__dirname, '..', '..', 'data');
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new Database(path.join(DATA_DIR, 'store.db'));
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

db.exec(`
  CREATE TABLE IF NOT EXISTS categories (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    sort INTEGER NOT NULL DEFAULT 0
  );
  CREATE TABLE IF NOT EXISTS products (
    id INTEGER PRIMARY KEY,
    category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    name TEXT NOT NULL,
    slug TEXT NOT NULL UNIQUE,
    description TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    stock INTEGER NOT NULL DEFAULT 0,
    image TEXT,
    featured INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY,
    token TEXT NOT NULL UNIQUE,
    customer_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    notes TEXT NOT NULL DEFAULT '',
    subtotal INTEGER NOT NULL,
    shipping INTEGER NOT NULL,
    total INTEGER NOT NULL,
    currency TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'awaiting_payment',
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    payment_provider TEXT,
    payment_ref TEXT,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    paid_at TEXT
  );
  CREATE TABLE IF NOT EXISTS order_items (
    id INTEGER PRIMARY KEY,
    order_id INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
    product_id INTEGER,
    name TEXT NOT NULL,
    unit TEXT NOT NULL DEFAULT '',
    price INTEGER NOT NULL,
    quantity INTEGER NOT NULL
  );
  CREATE TABLE IF NOT EXISTS admins (
    id INTEGER PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS settings (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Orders belong to the customer account that placed them
if (!db.prepare("SELECT 1 FROM pragma_table_info('orders') WHERE name = 'customer_id'").get()) {
  db.exec('ALTER TABLE orders ADD COLUMN customer_id INTEGER REFERENCES customers(id) ON DELETE SET NULL');
}

// A category with a parent is a subcategory. Deleting a category deletes its subcategories.
if (!db.prepare("SELECT 1 FROM pragma_table_info('categories') WHERE name = 'parent_id'").get()) {
  db.exec('ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE');
}

// A customer's address book. One address is the default for delivery and one for billing
// (it can be the same one).
db.exec(`
  CREATE TABLE IF NOT EXISTS addresses (
    id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    label TEXT NOT NULL DEFAULT '',
    name TEXT NOT NULL,
    phone TEXT NOT NULL,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    state TEXT NOT NULL DEFAULT '',
    pincode TEXT NOT NULL DEFAULT '',
    is_default_delivery INTEGER NOT NULL DEFAULT 0,
    is_default_billing INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// `address` is the flat / house / building line; these two complete it
for (const column of ['address2', 'landmark']) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('addresses') WHERE name = ?").get(column)) {
    db.exec(`ALTER TABLE addresses ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
}

// Every entry in the address book holds a delivery address and the billing address that goes
// with it. While billing_same is 1 the billing address is the delivery address.
// (is_default_delivery marks the customer's default entry; is_default_billing is no longer used.)
if (!db.prepare("SELECT 1 FROM pragma_table_info('addresses') WHERE name = 'billing_same'").get()) {
  db.exec('ALTER TABLE addresses ADD COLUMN billing_same INTEGER NOT NULL DEFAULT 1');
}
for (const column of ['billing_name', 'billing_phone', 'billing_address', 'billing_address2', 'billing_landmark', 'billing_city', 'billing_state', 'billing_pincode']) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('addresses') WHERE name = ?").get(column)) {
    db.exec(`ALTER TABLE addresses ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
}

// Orders keep their own copy of the delivery and billing address they were placed with.
// (customer_name, phone, address and city are the delivery address.)
for (const column of ['state', 'pincode', 'billing_name', 'billing_phone', 'billing_address', 'billing_city', 'billing_state', 'billing_pincode']) {
  if (!db.prepare("SELECT 1 FROM pragma_table_info('orders') WHERE name = ?").get(column)) {
    db.exec(`ALTER TABLE orders ADD COLUMN ${column} TEXT NOT NULL DEFAULT ''`);
  }
}

// Customers used to have a single address on their account. It becomes the first entry
// in their address book, and the old fields are emptied so this happens only once.
db.transaction(() => {
  db.exec(`
    INSERT INTO addresses (customer_id, label, name, phone, address, city, is_default_delivery, is_default_billing)
    SELECT id, 'Home', name, phone, address, city, 1, 1 FROM customers c
    WHERE c.address != '' AND NOT EXISTS (SELECT 1 FROM addresses a WHERE a.customer_id = c.id);
    UPDATE customers SET address = '', city = '' WHERE address != '' OR city != '';
  `);
})();

// Slides of the home page banner carousel, shown in `sort` order
db.exec(`
  CREATE TABLE IF NOT EXISTS banners (
    id INTEGER PRIMARY KEY,
    sort INTEGER NOT NULL DEFAULT 0,
    active INTEGER NOT NULL DEFAULT 1,
    image TEXT NOT NULL DEFAULT '',
    badge TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    text TEXT NOT NULL DEFAULT '',
    points TEXT NOT NULL DEFAULT '',
    button_text TEXT NOT NULL DEFAULT '',
    button_link TEXT NOT NULL DEFAULT '',
    button2_text TEXT NOT NULL DEFAULT '',
    button2_link TEXT NOT NULL DEFAULT ''
  );
`);

// Tax. A product can have its own rate (empty = the store's usual rate) and an HSN code.
// An order keeps the tax it was placed with: per line, and the total, so later changes
// to rates or settings never alter past orders or their invoices.
const addColumn = (table, column, type) => {
  if (!db.prepare(`SELECT 1 FROM pragma_table_info('${table}') WHERE name = ?`).get(column)) db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${type}`);
};
// The maker of a product, and the price it is marked down from (MRP). A product is "on offer"
// while its MRP is above its price.
addColumn('products', 'brand', "TEXT NOT NULL DEFAULT ''");
addColumn('products', 'mrp', 'INTEGER');
addColumn('products', 'tax_rate', 'REAL');
addColumn('products', 'hsn', "TEXT NOT NULL DEFAULT ''");
addColumn('order_items', 'tax_rate', 'REAL NOT NULL DEFAULT 0');
addColumn('order_items', 'tax', 'INTEGER NOT NULL DEFAULT 0');
addColumn('order_items', 'hsn', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'tax', 'INTEGER NOT NULL DEFAULT 0');
addColumn('orders', 'tax_inclusive', 'INTEGER NOT NULL DEFAULT 1');
addColumn('orders', 'tax_label', "TEXT NOT NULL DEFAULT ''");

// Shipping. A product's weight in grams decides the courier's rate. An order remembers the
// shipment booked for it with Shiprocket: its ids there, the courier, and the tracking (AWB) number.
addColumn('products', 'weight', 'INTEGER');
addColumn('orders', 'shiprocket_order_id', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'shiprocket_shipment_id', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'awb', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'courier', "TEXT NOT NULL DEFAULT ''");
addColumn('orders', 'weight', 'INTEGER NOT NULL DEFAULT 0');

// Sellers: other businesses selling through the store. A product with a seller_id is theirs
// (without one it is the store's own) and shows in the store only once the store has approved it.
// Each line of an order remembers whose it is, how far that seller has got with it, and the
// store's commission on it. Payouts are what the store has paid a seller.
db.exec(`
  CREATE TABLE IF NOT EXISTS sellers (
    id INTEGER PRIMARY KEY,
    name TEXT NOT NULL,
    contact_name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL UNIQUE,
    phone TEXT NOT NULL DEFAULT '',
    address TEXT NOT NULL DEFAULT '',
    gstin TEXT NOT NULL DEFAULT '',
    commission_rate REAL,
    password_hash TEXT NOT NULL,
    active INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS seller_payouts (
    id INTEGER PRIMARY KEY,
    seller_id INTEGER NOT NULL REFERENCES sellers(id) ON DELETE CASCADE,
    amount INTEGER NOT NULL,
    note TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);
// A seller who signed up on the site is 'pending' until the store approves (or rejects) them.
// Sellers the store adds itself are approved from the start.
addColumn('sellers', 'approval', "TEXT NOT NULL DEFAULT 'approved'");
addColumn('products', 'seller_id', 'INTEGER REFERENCES sellers(id) ON DELETE SET NULL');
addColumn('products', 'approval', "TEXT NOT NULL DEFAULT 'approved'");
addColumn('products', 'approval_note', "TEXT NOT NULL DEFAULT ''");
addColumn('order_items', 'seller_id', 'INTEGER');
addColumn('order_items', 'commission', 'INTEGER NOT NULL DEFAULT 0');
if (!db.prepare("SELECT 1 FROM pragma_table_info('order_items') WHERE name = 'status'").get()) {
  db.exec("ALTER TABLE order_items ADD COLUMN status TEXT NOT NULL DEFAULT 'processing'");
  // Lines of orders placed before this follow their order
  db.exec("UPDATE order_items SET status = (SELECT o.status FROM orders o WHERE o.id = order_items.order_id) WHERE order_id IN (SELECT id FROM orders WHERE status IN ('shipped', 'delivered', 'cancelled'))");
}

// The order number customers and staff see: "AR", five random digits, "PM", then the order's
// running number in at least three digits (AR48213PM006). Orders placed before this get one now.
addColumn('orders', 'order_no', 'TEXT');
{
  const crypto = require('crypto');
  const give = db.prepare('UPDATE orders SET order_no = ? WHERE id = ?');
  for (const { id } of db.prepare("SELECT id FROM orders WHERE order_no IS NULL OR order_no = ''").all()) {
    give.run(`AR${crypto.randomInt(10000, 100000)}PM${String(id).padStart(3, '0')}`, id);
  }
  // Numbers first given the other way round (PM…AR…) are turned to AR…PM…, keeping their digits
  db.exec("UPDATE orders SET order_no = 'AR' || substr(order_no, 3, 5) || 'PM' || substr(order_no, 10) WHERE order_no GLOB 'PM[0-9][0-9][0-9][0-9][0-9]AR[0-9]*'");
}

// When the order was handed to the courier. The invoice is issued then and carries this date.
if (!db.prepare("SELECT 1 FROM pragma_table_info('orders') WHERE name = 'shipped_at'").get()) {
  db.exec('ALTER TABLE orders ADD COLUMN shipped_at TEXT');
  // Orders shipped before this was recorded: the nearest date known
  db.exec("UPDATE orders SET shipped_at = COALESCE(paid_at, created_at) WHERE status IN ('shipped', 'delivered')");
}

// A product's photos, shown in `sort` order. The first one is the main photo and is also
// kept in products.image, which is what lists and cards show.
db.exec(`
  CREATE TABLE IF NOT EXISTS product_images (
    id INTEGER PRIMARY KEY,
    product_id INTEGER NOT NULL REFERENCES products(id) ON DELETE CASCADE,
    filename TEXT NOT NULL,
    sort INTEGER NOT NULL DEFAULT 0
  );
  INSERT INTO product_images (product_id, filename)
  SELECT id, image FROM products p
  WHERE image IS NOT NULL AND image != '' AND NOT EXISTS (SELECT 1 FROM product_images i WHERE i.product_id = p.id);
`);

// Customer support: a request is a conversation between one customer and the store.
// status: open (waiting for the store), answered (the store replied), closed.
db.exec(`
  CREATE TABLE IF NOT EXISTS support_tickets (
    id INTEGER PRIMARY KEY,
    customer_id INTEGER NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
    order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL,
    topic TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'open',
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
  CREATE TABLE IF NOT EXISTS support_messages (
    id INTEGER PRIMARY KEY,
    ticket_id INTEGER NOT NULL REFERENCES support_tickets(id) ON DELETE CASCADE,
    author TEXT NOT NULL,
    body TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  );
`);

// Two shops share this database: Agro (agrinanbanagro.in) and Kurinji Roots, the hill products
// shop (kurinjiroots.com), known in the code as 'hills'.
// Products, categories, home banners, orders and support requests each belong to one of them;
// everything from before there were two belongs to Agro. Customers, sellers and admins are shared.
for (const table of ['products', 'categories', 'banners', 'orders', 'support_tickets']) {
  addColumn(table, 'store', "TEXT NOT NULL DEFAULT 'agro'");
  db.exec(`CREATE INDEX IF NOT EXISTS ${table}_store ON ${table} (store)`);
}

module.exports = { db, UPLOAD_DIR };
