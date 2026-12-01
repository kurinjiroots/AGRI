const { db } = require('../config/db');
const { uniqueSlug } = require('../utils/helpers');

// ---- Storefront: only products that are on sale ----

// The product's own category, the one above it (`parent_category_*`) and the one above
// that (`top_category_*`), as far as they exist
const JOINS = `
  FROM products p
  LEFT JOIN categories c ON c.id = p.category_id
  LEFT JOIN categories pc ON pc.id = c.parent_id
  LEFT JOIN categories gc ON gc.id = pc.parent_id
  LEFT JOIN sellers s ON s.id = p.seller_id`;
// On sale: switched on, approved by the store, and its seller (if it has one) still selling
const ON_SALE = "p.active = 1 AND p.approval = 'approved' AND (p.seller_id IS NULL OR (s.active = 1 AND s.approval = 'approved'))";
const PUBLIC_SELECT = `
  SELECT p.*, c.name AS category_name, c.slug AS category_slug,
         pc.name AS parent_category_name, pc.slug AS parent_category_slug,
         gc.name AS top_category_name, gc.slug AS top_category_slug, s.name AS seller_name
  ${JOINS}
  WHERE ${ON_SALE}`;

const SORTS = {
  newest: 'p.created_at DESC, p.id DESC',
  price_asc: 'p.price ASC',
  price_desc: 'p.price DESC',
  name: 'p.name COLLATE NOCASE ASC',
};

// The products on sale in one shop (`store`: agro or hills).
// `ids` limits the list to those products, e.g. the ones in a wishlist
function listPublic({ store = 'agro', category, q, featured, sort, ids, brand } = {}) {
  let sql = `${PUBLIC_SELECT} AND p.store = ?`;
  const params = [store];
  if (ids) {
    if (!ids.length) return [];
    sql += ` AND p.id IN (${ids.map(() => '?').join(', ')})`;
    params.push(...ids);
  }
  // A category also lists the products of everything inside it
  if (category) {
    sql += ' AND (c.slug = ? OR pc.slug = ? OR gc.slug = ?)';
    params.push(category, category, category);
  }
  if (brand) {
    sql += ' AND p.brand = ? COLLATE NOCASE';
    params.push(brand);
  }
  if (q) {
    sql += ' AND (p.name LIKE ? OR p.description LIKE ? OR p.brand LIKE ?)';
    params.push(`%${q}%`, `%${q}%`, `%${q}%`);
  }
  if (featured) sql += ' AND p.featured = 1';
  sql += ` ORDER BY ${SORTS[sort] || SORTS.newest} LIMIT 200`;
  return db.prepare(sql).all(...params);
}

// Every photo of a product, the main one first
const images = (id) => db.prepare('SELECT filename FROM product_images WHERE product_id = ? ORDER BY sort, id').all(id).map((row) => row.filename);
const withImages = (product) => product && { ...product, images: images(product.id) };

const findPublicBySlug = (slug, store = 'agro') => withImages(db.prepare(`${PUBLIC_SELECT} AND p.slug = ? AND p.store = ?`).get(slug, store));
// A product on sale in that shop
const findActiveById = (id, store = 'agro') => db.prepare(`SELECT p.* ${JOINS} WHERE p.id = ? AND p.store = ? AND ${ON_SALE}`).get(id, store);

// ---- Admin: every product ----

// Every product of one shop, or of both when no shop is named (a seller's own list)
const listAll = (store) => db.prepare(`
  SELECT p.*, c.name AS category_name, pc.name AS parent_category_name, gc.name AS top_category_name, s.name AS seller_name
  ${JOINS}
  ${store ? 'WHERE p.store = ?' : ''}
  ORDER BY p.id DESC`).all(...(store ? [store] : []));

// The brands on sale in a shop, with the main category each sells in: [{ name, category_id, products }].
// A brand that sells in several main categories has a row for each.
const brands = (store = 'agro') => db.prepare(`
  SELECT MIN(p.brand) AS name, COALESCE(gc.id, pc.id, c.id) AS category_id, COUNT(*) AS products
  ${JOINS}
  WHERE ${ON_SALE} AND p.store = ? AND p.brand != ''
  GROUP BY p.brand COLLATE NOCASE, COALESCE(gc.id, pc.id, c.id)
  ORDER BY products DESC, name COLLATE NOCASE`).all(store);

const findById = (id) => withImages(db.prepare('SELECT * FROM products WHERE id = ?').get(id));

// Replaces the product's photos with `filenames`, in that order. The first becomes the main photo.
function setImages(id, filenames) {
  db.prepare('DELETE FROM product_images WHERE product_id = ?').run(id);
  const add = db.prepare('INSERT INTO product_images (product_id, filename, sort) VALUES (?, ?, ?)');
  filenames.forEach((filename, sort) => add.run(id, filename, sort));
  db.prepare('UPDATE products SET image = ? WHERE id = ?').run(filenames[0] || null, id);
}

// `photos` is the product's photo filenames, the main one first. `v.store` is the shop it is sold in.
const create = db.transaction((v, photos) => {
  const slugTaken = db.prepare('SELECT 1 FROM products WHERE slug = ?');
  const info = db.prepare(`
    INSERT INTO products (category_id, name, slug, description, unit, price, stock, featured, active, tax_rate, hsn, brand, mrp, seller_id, approval, weight, store)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(v.category_id, v.name, uniqueSlug(v.name, (slug) => slugTaken.get(slug)), v.description, v.unit, v.price, v.stock,
    v.featured, v.active, v.tax_rate, v.hsn, v.brand, v.mrp, v.seller_id || null, v.approval || 'approved', v.weight ?? null, v.store || 'agro');
  setImages(info.lastInsertRowid, photos);
  return findById(info.lastInsertRowid);
});

// Without `v.store` the product stays in the shop it is in
const update = db.transaction((id, v, photos) => {
  db.prepare(`
    UPDATE products SET category_id = ?, name = ?, description = ?, unit = ?, price = ?, stock = ?, featured = ?, active = ?,
                        tax_rate = ?, hsn = ?, brand = ?, mrp = ?, weight = ?, store = COALESCE(?, store)
    WHERE id = ?
  `).run(v.category_id, v.name, v.description, v.unit, v.price, v.stock, v.featured, v.active, v.tax_rate, v.hsn, v.brand, v.mrp, v.weight ?? null, v.store || null, id);
  setImages(id, photos);
  return findById(id);
});

const remove = (id) => db.prepare('DELETE FROM products WHERE id = ?').run(id);

// The store's verdict on a seller's product: approved, rejected (with the reason), or pending again
const setApproval = (id, approval, note) => db.prepare('UPDATE products SET approval = ?, approval_note = ? WHERE id = ?').run(approval, note, id);
// Seller products waiting for approval, in one shop
const countPending = (store) => db.prepare("SELECT COUNT(*) AS n FROM products WHERE approval = 'pending' AND store = ?").get(store).n;

// Adds `delta` to the stock (negative to take stock out), never going below zero
const adjustStock = (id, delta) => db.prepare('UPDATE products SET stock = MAX(stock + ?, 0) WHERE id = ?').run(delta, id);

const countActive = (store) => db.prepare('SELECT COUNT(*) AS n FROM products WHERE active = 1 AND store = ?').get(store).n;

// How many products on sale in a shop are running low (1 to 5 left) and how many have none
const stockCounts = (store) => db.prepare(`
  SELECT COALESCE(SUM(CASE WHEN stock BETWEEN 1 AND 5 THEN 1 ELSE 0 END), 0) AS low, COALESCE(SUM(CASE WHEN stock < 1 THEN 1 ELSE 0 END), 0) AS out
  FROM products WHERE active = 1 AND approval = 'approved' AND store = ?`).get(store);

const lowStock = (store) => db.prepare(
  'SELECT id, name, unit, stock FROM products WHERE active = 1 AND stock <= 5 AND store = ? ORDER BY stock, name LIMIT 10').all(store);

module.exports = {
  listPublic, findPublicBySlug, findActiveById, listAll, brands, setApproval, countPending, stockCounts, findById, create, update, remove, adjustStock, countActive, lowStock,
};
