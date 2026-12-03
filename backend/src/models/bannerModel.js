// Slides of the home page banner carousel. Each shop (`store`: agro or hills) has its own.
// `text_place` is where a slide's words go when it has a photo: 'over' it (the photo fills the
// banner, trimmed to fit) or 'below' it (the photo shown whole, for a finished banner design).
const { col, nextId, PUBLIC } = require('../config/db');

const FIELDS = ['image', 'badge', 'title', 'text', 'points', 'button_text', 'button_link', 'button2_text', 'button2_link', 'text_place', 'active'];
const DEFAULTS = { active: 1, text_place: 'over' };

const B = () => col('banners');
const ORDER = { sort: 1, id: 1 };
const pick = (values) => Object.fromEntries(FIELDS.map((field) => [field, values[field] ?? DEFAULTS[field] ?? '']));

const listAll = (store) => B().find({ store }, PUBLIC).sort(ORDER).toArray();
const listActive = (store) => B().find({ store, active: 1 }, PUBLIC).sort(ORDER).toArray();
const findById = (id) => B().findOne({ id }, PUBLIC);
// Only finds a slide of that shop
const findInStore = (id, store) => B().findOne({ id, store }, PUBLIC);
const count = (store) => B().countDocuments({ store });

// New slides go to the end of their shop's carousel
async function create(values, store = 'agro') {
  const [last] = await B().find({ store }).sort({ sort: -1 }).limit(1).toArray();
  const id = await nextId('banners');
  await B().insertOne({ id, store, sort: last ? last.sort + 1 : 0, ...pick(values) });
  return findById(id);
}

async function update(id, values) {
  await B().updateOne({ id }, { $set: pick(values) });
  return findById(id);
}

const remove = (id) => B().deleteOne({ id });

// `ids` is every slide in the order they should be shown
async function reorder(ids) {
  if (!ids.length) return;
  await B().bulkWrite(ids.map((id, position) => ({ updateOne: { filter: { id }, update: { $set: { sort: position } } } })));
}

module.exports = { listAll, listActive, findById, findInStore, count, create, update, remove, reorder };
