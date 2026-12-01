// Categories are up to three levels deep: a category, the groups inside it, and the kinds
// inside a group (Crop Protection › Chemical Pesticides › Insecticides). parent_id links them.
// Each shop (`store`: agro or hills) has its own categories.
const { db } = require('../config/db');
const { uniqueSlug } = require('../utils/helpers');

const all = (store) => db.prepare('SELECT * FROM categories WHERE store = ? ORDER BY sort, name').all(store);

const allWithProductCounts = (store) => db.prepare(`
  SELECT c.*, (SELECT COUNT(*) FROM products p WHERE p.category_id = c.id) AS product_count
  FROM categories c WHERE c.store = ? ORDER BY c.sort, c.name`).all(store);

const findById = (id) => db.prepare('SELECT * FROM categories WHERE id = ?').get(id);

// Only finds a category of that shop
const findInStore = (id, store) => db.prepare('SELECT * FROM categories WHERE id = ? AND store = ?').get(id, store);

// `parentId` makes it a subcategory of that category. Web addresses (slugs) are unique across
// both shops, so a second "Honey" becomes honey-2.
function create(name, parentId = null, store = 'agro') {
  const slugTaken = db.prepare('SELECT 1 FROM categories WHERE slug = ?');
  const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM categories WHERE store = ?').get(store).n;
  db.prepare('INSERT INTO categories (name, slug, sort, parent_id, store) VALUES (?, ?, ?, ?, ?)')
    .run(name, uniqueSlug(name, (slug) => slugTaken.get(slug)), sort, parentId, store);
}

// Returns false when the category does not exist
const rename = (id, name) => db.prepare('UPDATE categories SET name = ? WHERE id = ?').run(name, id).changes > 0;

// Its subcategories are deleted with it. Products are kept and become uncategorised.
const remove = (id) => db.prepare('DELETE FROM categories WHERE id = ?').run(id);

module.exports = { all, allWithProductCounts, findById, findInStore, create, rename, remove };
