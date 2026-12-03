// Categories are up to three levels deep: a category, the groups inside it, and the kinds
// inside a group (Crop Protection › Chemical Pesticides › Insecticides). parent_id links them.
// Each shop (`store`: agro or hills) has its own categories.
const { col, nextId, PUBLIC } = require('../config/db');
const { uniqueSlug } = require('../utils/helpers');

const C = () => col('categories');
const ORDER = { sort: 1, name: 1 };

const all = (store) => C().find({ store }, PUBLIC).sort(ORDER).toArray();

async function allWithProductCounts(store) {
  const categories = await all(store);
  const counts = await col('products').aggregate([
    { $match: { category_id: { $in: categories.map((c) => c.id) } } },
    { $group: { _id: '$category_id', n: { $sum: 1 } } },
  ]).toArray();
  const byCategory = new Map(counts.map((row) => [row._id, row.n]));
  return categories.map((c) => ({ ...c, product_count: byCategory.get(c.id) || 0 }));
}

// The categories as the admin's table shows them: each followed by those inside it, with its
// `depth` (0 to 2), `path` ("Seeds › Vegetable Seeds"), how many categories are inside it
// (`inside`) and how many products are filed in it and everything inside it (`total_products`)
function flat(categories) {
  const under = (parentId) => categories.filter((c) => (c.parent_id || null) === parentId);
  const rows = [];
  const walk = (parentId, depth, above) => {
    for (const c of under(parentId)) {
      const row = { ...c, depth, path: [...above, c.name].join(' › ') };
      rows.push(row);
      const start = rows.length;
      walk(c.id, depth + 1, [...above, c.name]);
      const below = rows.slice(start);
      row.inside = below.length;
      row.total_products = (c.product_count || 0) + below.reduce((sum, b) => sum + (b.product_count || 0), 0);
    }
  };
  walk(null, 0, []);
  return rows;
}

const findById = (id) => C().findOne({ id }, PUBLIC);

// Only finds a category of that shop
const findInStore = (id, store) => C().findOne({ id, store }, PUBLIC);

// `parentId` makes it a subcategory of that category. Web addresses (slugs) are unique across
// both shops, so a second "Honey" becomes honey-2.
async function create(name, parentId = null, store = 'agro') {
  const [last] = await C().find({ store }).sort({ sort: -1 }).limit(1).toArray();
  const slug = await uniqueSlug(name, async (s) => !!(await C().findOne({ slug: s })));
  await C().insertOne({ id: await nextId('categories'), name, slug, sort: last ? last.sort + 1 : 0, parent_id: parentId, store });
}

// Returns false when the category does not exist
const rename = async (id, name) => (await C().updateOne({ id }, { $set: { name } })).matchedCount > 0;

// Its subcategories are deleted with it. Products are kept and become uncategorised.
async function remove(id) {
  const ids = [id];
  for (let level = [id]; level.length;) {
    level = (await C().find({ parent_id: { $in: level } }, { projection: { id: 1 } }).toArray()).map((c) => c.id);
    ids.push(...level);
  }
  await C().deleteMany({ id: { $in: ids } });
  await col('products').updateMany({ category_id: { $in: ids } }, { $set: { category_id: null } });
}

module.exports = { all, allWithProductCounts, flat, findById, findInStore, create, rename, remove };
