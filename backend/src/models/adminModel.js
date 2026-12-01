// Admin accounts (the admin panel)
const { col, nextId, now, PUBLIC } = require('../config/db');

const A = () => col('admins');

const count = () => A().countDocuments();
const findById = (id) => A().findOne({ id }, PUBLIC);
const findByEmail = (email) => A().findOne({ email }, PUBLIC);

async function create(email, passwordHash) {
  const id = await nextId('admins');
  await A().insertOne({ id, email, password_hash: passwordHash, created_at: now() });
  return id;
}

async function setPassword(id, passwordHash) {
  await A().updateOne({ id }, { $set: { password_hash: passwordHash } });
}

module.exports = { count, findById, findByEmail, create, setPassword };
