// A log of the emails and WhatsApp messages the store sent (or tried to): what, to whom, and how it
// went, for the admin panel (Settings › Notifications). `status` is sent, failed or logged (the
// channel is in log mode: nothing went out). Entries older than KEEP_DAYS are deleted at start-up.
const { col, nextId, now, dayBefore, PUBLIC } = require('../config/db');

const N = () => col('notifications');
const KEEP_DAYS = 120;

async function add(entry) {
  await N().insertOne({ id: await nextId('notifications'), ...entry, created_at: now() });
}

// The latest entries, newest first; `filter` narrows them (e.g. { order_id })
const recent = (filter = {}, limit = 100) => N().find(filter, PUBLIC).sort({ id: -1 }).limit(limit).toArray();

const prune = () => N().deleteMany({ created_at: { $lt: dayBefore(KEEP_DAYS) } });

module.exports = { add, recent, prune };
