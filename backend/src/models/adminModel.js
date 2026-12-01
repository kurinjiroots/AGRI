const { db } = require('../config/db');

const count = () => db.prepare('SELECT COUNT(*) AS n FROM admins').get().n;
const findById = (id) => db.prepare('SELECT * FROM admins WHERE id = ?').get(id);
const findByEmail = (email) => db.prepare('SELECT * FROM admins WHERE email = ?').get(email);

function create(email, passwordHash) {
  return db.prepare('INSERT INTO admins (email, password_hash) VALUES (?, ?)').run(email, passwordHash).lastInsertRowid;
}

function setPassword(id, passwordHash) {
  db.prepare('UPDATE admins SET password_hash = ? WHERE id = ?').run(passwordHash, id);
}

module.exports = { count, findById, findByEmail, create, setPassword };
