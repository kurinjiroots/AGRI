// Admin › Sales inbox: the sales mailbox's emails, read and answered from the admin panel
// (services/inboxService.js). Each shop shows its own mailbox once it has one (req.store).
const inbox = require('../../services/inboxService');
const { EMAIL } = require('../../services/mailService');
const Setting = require('../../models/settingModel');

const folderOf = (value) => (inbox.FOLDERS.includes(value) ? value : 'inbox');
function uidOf(value) {
  const uid = Number(value);
  return Number.isInteger(uid) && uid > 0 && uid < 2 ** 32 ? uid : null;
}

// The mail server's reasons are shown as they are: they say what to fix
const failed = (res, err) => res.status(err.status && err.status < 500 ? err.status : 422).json({ error: err.message });

// A shop's own admin login reads only its shop's own sales mailbox: the shared one (until a shop has
// its own) may hold the other shop's emails, so it is the main login's
function sharedOnly(req) {
  const state = inbox.status(req.store);
  if (!req.shopOnly || state.shopOwn) return null;
  return { ...state, ready: false, address: '', error: `This shop has no sales mailbox of its own yet (${state.ownNames.join(' and ')} in backend/.env). The shared one is read with the main admin login.` };
}

async function list(req, res) {
  const state = sharedOnly(req) || inbox.status(req.store);
  if (!state.ready) return res.json({ ...state, folders: [], items: [], total: 0, page: 1, pages: 1 });
  try {
    res.json({ ...state, ...await inbox.list(req.store, { folder: folderOf(req.query.folder), page: req.query.page, q: String(req.query.q || '') }) });
  } catch (err) {
    failed(res, err);
  }
}

async function unread(req, res) {
  if (sharedOnly(req)) return res.json({ ready: false, unread: 0 });
  try {
    res.json(await inbox.unread(req.store));
  } catch (err) {
    res.json({ ready: true, unread: 0, error: err.message });
  }
}

// For the rest: answers 409 when this login may not read the mailbox
const closed = (req, res) => {
  const shut = sharedOnly(req);
  if (shut) res.status(409).json({ error: shut.error });
  return !!shut;
};

async function message(req, res) {
  if (closed(req, res)) return;
  const uid = uidOf(req.query.uid);
  if (!uid) return res.status(400).json({ error: 'Which email?' });
  try {
    res.json(await inbox.message(req.store, folderOf(req.query.folder), uid));
  } catch (err) {
    failed(res, err);
  }
}

async function setSeen(req, res) {
  if (closed(req, res)) return;
  const uid = uidOf(req.body.uid);
  if (!uid) return res.status(400).json({ error: 'Which email?' });
  try {
    res.json(await inbox.setSeen(req.store, folderOf(req.body.folder), uid, req.body.seen !== false));
  } catch (err) {
    failed(res, err);
  }
}

// Downloads an attachment. Always as a file to save, never shown in the admin panel's own pages,
// whatever it says it is.
async function attachment(req, res) {
  if (closed(req, res)) return;
  const uid = uidOf(req.query.uid);
  const index = Number(req.query.n);
  if (!uid || !Number.isInteger(index) || index < 0) return res.status(400).json({ error: 'Which attachment?' });
  try {
    const file = await inbox.attachment(req.store, folderOf(req.query.folder), uid, index);
    const plain = file.name.replace(/[^\x20-\x7e]/g, '_').replace(/["\\]/g, '_');
    res.set({
      'Content-Type': 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'private, no-store',
    });
    res.send(file.content);
  } catch (err) {
    failed(res, err);
  }
}

// "a@b.com, Ravi <c@d.com>" or a list: the addresses, or null when one is not an address
function addresses(value) {
  const pieces = (Array.isArray(value) ? value : String(value || '').split(/[,;]/)).map((piece) => String(piece).trim()).filter(Boolean);
  const out = [];
  for (const piece of pieces) {
    const address = ((/<([^>]+)>\s*$/.exec(piece) || [])[1] || piece).trim().toLowerCase();
    if (!EMAIL.test(address)) return { bad: piece };
    if (!out.includes(address)) out.push(address);
  }
  return { list: out };
}

async function send(req, res) {
  if (closed(req, res)) return;
  const body = req.body || {};
  const to = addresses(body.to);
  const cc = addresses(body.cc);
  const errors = {};
  if (to.bad) errors.to = `“${to.bad}” is not an email address`;
  else if (!to.list.length) errors.to = 'Who is it to?';
  if (cc.bad) errors.cc = `“${cc.bad}” is not an email address`;
  if (!to.bad && !cc.bad && to.list.length + cc.list.length > 20) errors.to = 'At most 20 people at a time';
  const subject = String(body.subject || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 300);
  if (!subject) errors.subject = 'Write a subject';
  const text = String(body.text || '').slice(0, 50000);
  if (!text.trim()) errors.text = 'Write your message';
  let reply = null;
  if (body.reply) {
    const uid = uidOf(body.reply.uid);
    if (!uid) errors.reply = 'Which email is this answering?';
    else reply = { folder: folderOf(body.reply.folder), uid };
  }
  if (Object.keys(errors).length) return res.status(400).json({ error: Object.values(errors)[0], errors });
  try {
    const shop = await Setting.all(req.store);
    const result = await inbox.send(req.store, { to: to.list, cc: cc.list.filter((address) => !to.list.includes(address)), subject, text, reply, fromName: shop.store_name });
    res.json({ sent: true, ...result });
  } catch (err) {
    failed(res, err);
  }
}

module.exports = { list, unread, message, setSeen, attachment, send };
