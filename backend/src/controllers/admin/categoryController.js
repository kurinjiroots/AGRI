const Category = require('../../models/categoryModel');
const { text } = require('../../utils/helpers');

const readName = (req) => text((req.body || {}).name, 80);

// The categories of the shop being managed (req.store)
exports.list = async (req, res) => res.json(await Category.allWithProductCounts(req.store));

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

exports.rename = async (req, res) => {
  const name = readName(req);
  if (name.length < 2) return res.status(422).json({ error: 'Enter a category name' });
  if (!await Category.findInStore(Number(req.params.id), req.store)) return res.status(404).json({ error: 'Category not found' });
  if (!await Category.rename(Number(req.params.id), name)) return res.status(404).json({ error: 'Category not found' });
  res.json({ ok: true });
};

exports.remove = async (req, res) => {
  if (!await Category.findInStore(Number(req.params.id), req.store)) return res.status(404).json({ error: 'Category not found' });
  await Category.remove(Number(req.params.id));
  res.json({ ok: true });
};
