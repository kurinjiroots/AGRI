// Categories are up to three levels deep: a category, the groups inside it, and the kinds
// inside a group (Crop Protection › Chemical Pesticides › Insecticides). parent_id links them.
// Each shop (`store`: agro or hills) has its own categories.
// A category is never deleted: the admin switches it off (`active`: 0) instead. A switched-off
// category, everything inside it and the products filed in them leave the shop; orders keep theirs.
const { col, nextId, PUBLIC } = require('../config/db');
const { uniqueSlug } = require('../utils/helpers');

const C = () => col('categories');
const ORDER = { sort: 1, name: 1 };

const all = (store) => C().find({ store }, PUBLIC).sort(ORDER).toArray();

const isOff = (c) => c.active === 0 || c.active === false;

// The ids of every switched-off category and of every category inside one (any shop)
async function offIds() {
  const categories = await C().find({}, { projection: { _id: 0, id: 1, parent_id: 1, active: 1 } }).toArray();
  const off = new Set(categories.filter(isOff).map((c) => c.id));
  for (let grew = off.size > 0; grew;) {
    grew = false;
    for (const c of categories) if (!off.has(c.id) && off.has(c.parent_id)) { off.add(c.id); grew = true; }
  }
  return [...off];
}

// The categories shoppers see: those switched on, and not inside one that is switched off
async function allPublic(store) {
  const off = new Set(await offIds());
  return (await all(store)).filter((c) => !off.has(c.id));
}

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
// (`inside`) and how many products are filed in it and everything inside it (`total_products`).
// `off_above` names a switched-off category it is inside, which hides it from the shop too.
function flat(categories) {
  const under = (parentId) => categories.filter((c) => (c.parent_id || null) === parentId);
  const rows = [];
  const walk = (parentId, depth, above, offAbove) => {
    for (const c of under(parentId)) {
      const row = { ...c, depth, path: [...above, c.name].join(' › '), off_above: offAbove };
      rows.push(row);
      const start = rows.length;
      walk(c.id, depth + 1, [...above, c.name], offAbove || (isOff(c) ? c.name : null));
      const below = rows.slice(start);
      row.inside = below.length;
      row.total_products = (c.product_count || 0) + below.reduce((sum, b) => sum + (b.product_count || 0), 0);
    }
  };
  walk(null, 0, [], null);
  return rows;
}

const findById = (id) => C().findOne({ id }, PUBLIC);

// Only finds a category of that shop
const findInStore = (id, store) => C().findOne({ id, store }, PUBLIC);

// A category's name and those of the two above it, as products are shown with them (productModel):
// { category_name, parent_category_name, top_category_name }, null where there is none
async function namesOf(id) {
  const c = id ? await findById(id) : null;
  const pc = c && c.parent_id ? await findById(c.parent_id) : null;
  const gc = pc && pc.parent_id ? await findById(pc.parent_id) : null;
  return { category_name: c ? c.name : null, parent_category_name: pc ? pc.name : null, top_category_name: gc ? gc.name : null };
}

// `parentId` makes it a subcategory of that category. Web addresses (slugs) are unique across
// both shops, so a second "Honey" becomes honey-2.
async function create(name, parentId = null, store = 'agro') {
  const [last] = await C().find({ store }).sort({ sort: -1 }).limit(1).toArray();
  const slug = await uniqueSlug(name, async (s) => !!(await C().findOne({ slug: s })));
  await C().insertOne({ id: await nextId('categories'), name, slug, sort: last ? last.sort + 1 : 0, parent_id: parentId, store, active: 1 });
}

// Changes its name, and its own title and description in Google when given (seo_title,
// seo_description; empty: made from its name and products, seo.js). Its web address stays.
// Returns false when the category does not exist.
async function rename(id, name, seo = {}) {
  const set = { name };
  for (const field of ['seo_title', 'seo_description']) if (seo[field] !== undefined) set[field] = seo[field];
  return (await C().updateOne({ id }, { $set: set })).matchedCount > 0;
}

// Switches the category on or off in the shop (see the top of this file)
const setActive = (id, on) => C().updateOne({ id }, { $set: { active: on ? 1 : 0 } });

module.exports = { all, allPublic, offIds, isOff, allWithProductCounts, flat, findById, findInStore, namesOf, create, rename, setActive };
