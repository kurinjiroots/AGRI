const Category = require('../../models/categoryModel');
const { text } = require('../../utils/helpers');
const { readList, wordsOf, pageOfRows } = require('../../utils/listQuery');

const readName = (req) => text((req.body || {}).name, 80);

// The categories of the shop being managed (req.store). With ?q or ?page they come as the
// admin's table shows them (see Category.flat), those whose name, or the name of one above
// them, has every word of ?q; with ?page (and ?limit) one page: { rows, total, all, page, limit }.
exports.list = async (req, res) => {
  const list = readList(req.query);
  const categories = await Category.allWithProductCounts(req.store);
  if (!list.paged && !list.q) return res.json(categories);
  const words = wordsOf(list.q).map((word) => word.toLowerCase());
  const rows = Category.flat(categories).filter((c) => words.every((word) => c.path.toLowerCase().includes(word)));
  if (!list.paged) return res.json(rows);
  res.json({ ...pageOfRows(rows, list), all: categories.length });
};

// Send `parent_id` to add a subcategory
exports.create = async (req, res) => {
  const name = readName(req);
  const parentId = Number((req.body || {}).parent_id) || null;
  if (name.length < 2) return res.status(422).json({ error: 'Enter a category name' });
  if (parentId) {
    const parent = await Category.findInStore(parentId, req.store);
    if (!parent) return res.status(422).json({ error: 'Choose a valid parent category' });
    // Three levels at most: the parent may itself be inside a category, but not any deeper
    const grandparent = parent.parent_id && await Category.findById(parent.parent_id);
    if (grandparent && grandparent.parent_id) return res.status(422).json({ error: 'Categories can be three levels deep at most' });
  }
  await Category.create(name, parentId, req.store);
  res.status(201).json({ ok: true });
};

// PUT /categories/:id { name, seo_title?, seo_description? }: its name, and its own title and
// description in Google when sent (empty: made automatically)
exports.rename = async (req, res) => {
  const name = readName(req);
  const body = req.body || {};
  if (name.length < 2) return res.status(422).json({ error: 'Enter a category name' });
  if (!await Category.findInStore(Number(req.params.id), req.store)) return res.status(404).json({ error: 'Category not found' });
  const seo = {};
  if (body.seo_title !== undefined) seo.seo_title = text(body.seo_title, 120).replace(/\s+/g, ' ');
  if (body.seo_description !== undefined) seo.seo_description = text(body.seo_description, 320).replace(/\s+/g, ' ');
  if (!await Category.rename(Number(req.params.id), name, seo)) return res.status(404).json({ error: 'Category not found' });
  res.json({ ok: true });
};

// PUT /categories/:id/active { active: true|false }. Categories are never deleted: a switched-off
// one, with everything inside it and the products filed there, leaves the shop until it is switched on.
exports.setActive = async (req, res) => {
  const active = (req.body || {}).active;
  if (![true, false, 1, 0].includes(active)) return res.status(422).json({ error: 'Choose on or off' });
  if (!await Category.findInStore(Number(req.params.id), req.store)) return res.status(404).json({ error: 'Category not found' });
  await Category.setActive(Number(req.params.id), !!active);
  res.json({ ok: true });
};
