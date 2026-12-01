// Slides of the home page banner carousel. Each shop (`store`: agro or hills) has its own.
const { db } = require('../config/db');

const FIELDS = ['image', 'badge', 'title', 'text', 'points', 'button_text', 'button_link', 'button2_text', 'button2_link', 'active'];

const listAll = (store) => db.prepare('SELECT * FROM banners WHERE store = ? ORDER BY sort, id').all(store);
const listActive = (store) => db.prepare('SELECT * FROM banners WHERE store = ? AND active = 1 ORDER BY sort, id').all(store);
const findById = (id) => db.prepare('SELECT * FROM banners WHERE id = ?').get(id);
// Only finds a slide of that shop
const findInStore = (id, store) => db.prepare('SELECT * FROM banners WHERE id = ? AND store = ?').get(id, store);
const count = (store) => db.prepare('SELECT COUNT(*) AS n FROM banners WHERE store = ?').get(store).n;

// New slides go to the end of their shop's carousel
function create(values, store = 'agro') {
  const sort = db.prepare('SELECT COALESCE(MAX(sort), -1) + 1 AS n FROM banners WHERE store = ?').get(store).n;
  const info = db.prepare(`INSERT INTO banners (${FIELDS.join(', ')}, sort, store) VALUES (${FIELDS.map(() => '?').join(', ')}, ?, ?)`)
    .run(...FIELDS.map((field) => values[field]), sort, store);
  return findById(info.lastInsertRowid);
}

function update(id, values) {
  db.prepare(`UPDATE banners SET ${FIELDS.map((field) => `${field} = ?`).join(', ')} WHERE id = ?`).run(...FIELDS.map((field) => values[field]), id);
  return findById(id);
}

const remove = (id) => db.prepare('DELETE FROM banners WHERE id = ?').run(id);

// `ids` is every slide in the order they should be shown
const reorder = db.transaction((ids) => {
  const setSort = db.prepare('UPDATE banners SET sort = ? WHERE id = ?');
  ids.forEach((id, position) => setSort.run(position, id));
});

module.exports = { listAll, listActive, findById, findInStore, count, create, update, remove, reorder };
