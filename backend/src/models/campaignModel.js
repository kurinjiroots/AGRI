// Offers the admin sends to a shop's customers (admin › Offers): { id, store, title, message, code,
// link, to (asked: the customers who asked for offers; all: every customer but those who said no,
// by email, and on WhatsApp only those who asked), channels: { email, whatsapp }, status (sending, sent,
// stopped: the server restarted part way), audience, email: { sent, failed }, whatsapp: { sent,
// failed }, created_at, finished_at }
const { col, nextId, now, PUBLIC } = require('../config/db');

const K = () => col('campaigns');

async function create({ store, title, message, code, link, to, channels }) {
  const id = await nextId('campaigns');
  await K().insertOne({
    id, store, title, message, code, link, to: to === 'all' ? 'all' : 'asked', channels, status: 'sending', audience: 0,
    email: { sent: 0, failed: 0 }, whatsapp: { sent: 0, failed: 0 }, created_at: now(), finished_at: null,
  });
  return findById(id);
}

const findById = (id) => K().findOne({ id: Number(id) }, PUBLIC);
const list = (store) => K().find({ store }, PUBLIC).sort({ id: -1 }).limit(100).toArray();
const setAudience = (id, audience) => K().updateOne({ id }, { $set: { audience } });
// One message sent or failed: `channel` email or whatsapp, `outcome` sent or failed
const count = (id, channel, outcome) => K().updateOne({ id }, { $inc: { [`${channel}.${outcome}`]: 1 } });
const finish = (id) => K().updateOne({ id }, { $set: { status: 'sent', finished_at: now() } });
// Offers still "sending" when the server stopped are marked stopped at start-up
const stopInterrupted = () => K().updateMany({ status: 'sending' }, { $set: { status: 'stopped', finished_at: now() } });

module.exports = { create, findById, list, setAudience, count, finish, stopInterrupted };
