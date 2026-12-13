// A log of the emails and WhatsApp messages the store sent (or tried to): what, to whom, and how it
// went, for the admin panel (Settings › Notifications). `status` is sent, failed or logged (the
// channel is in log mode: nothing went out). Entries older than KEEP_DAYS are deleted at start-up.
const { col, nextId, now, dayBefore, PUBLIC } = require('../config/db');
const { allOf, matchWords, pageOf } = require('../utils/listQuery');

const N = () => col('notifications');
const KEEP_DAYS = 120;
const STATUSES = ['sent', 'failed', 'logged'];
const CHANNELS = ['email', 'whatsapp'];
// What the search box looks in: the address, the email's subject, the WhatsApp template, why it
// failed, and which message it was
const SEARCHED = ['to', 'subject', 'template', 'error', 'event'];

async function add(entry) {
  await N().insertOne({ id: await nextId('notifications'), ...entry, created_at: now() });
}

// One page of the log, newest first, for Settings › Notifications: `list` is readList()'s search
// and page; `status` (sent, failed, logged) and `channel` (email, whatsapp) narrow it. Only `store`'s
// messages (Agro's include any logged before messages said their shop).
async function page(list, { status, channel, store = 'agro' } = {}) {
  const shop = store === 'agro' ? { store: { $in: ['agro', null] } } : { store };
  return pageOf(N(), {
    scope: shop,
    where: allOf(await matchWords(list.q, SEARCHED), STATUSES.includes(status) ? { status } : {}, CHANNELS.includes(channel) ? { channel } : {}),
    list: { ...list, paged: true },
  });
}

const prune = () => N().deleteMany({ created_at: { $lt: dayBefore(KEEP_DAYS) } });

// Every message of one offer (admin › Offers), in the order they went out
const ofCampaign = (campaignId, store) => N().find({ campaign_id: campaignId, store }, PUBLIC).sort({ id: 1 }).toArray();

module.exports = { add, page, prune, ofCampaign, KEEP_DAYS };
