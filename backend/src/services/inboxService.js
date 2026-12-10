// The sales mailbox (e.g. sales@kurinjiroots.com) inside the admin panel: its emails are read from
// the mail server over IMAP, and replies are sent from it over SMTP, with a copy put in its Sent
// folder as a mail app would. Nothing is kept in the database: the mail server is the record.
//
// backend/.env:
//   SALES_MAIL_USER      the mailbox, e.g. sales@kurinjiroots.com
//   SALES_MAIL_PASSWORD  its password
//   IMAP_HOST            where mail is read (imap.titan.email when left out)
//   IMAP_PORT            993 (TLS) when left out
// Replies go out through the same mail server as the other emails (SMTP_HOST, SMTP_PORT).
//
// Each shop can have a sales mailbox of its own: AGRO_SALES_MAIL_USER and AGRO_SALES_MAIL_PASSWORD
// (HILLS_… for Kurinji Roots; AGRO_IMAP_HOST and AGRO_IMAP_PORT only when it is on another mail
// server). Once a shop has its own it shows only that one; until then it shows the shared one.
const imap = require('./imapClient');
const mail = require('./mailService');
const parser = require('./mailParser');
const { isStore } = require('../config/sites');

const SHARED = 'shared';
const PAGE = 25;
// A signed-in connection is kept this long after a request, so moving around the inbox is quick
const IDLE = 20000;
const UNREAD_FOR = 60000;
// Emails read lately, kept for their attachments and replies: at most this many, and bytes
const CACHE_COUNT = 8;
const CACHE_BYTES = 40 * 1024 * 1024;

const env = (name) => String(process.env[name] || '').trim();
const prefixOf = (account) => (account === SHARED ? '' : `${account.toUpperCase()}_`);
// Whose sales mailbox a shop shows: its own (once it has any of it), or the shared one
const accountOf = (store) => (isStore(store) && ['SALES_MAIL_USER', 'SALES_MAIL_PASSWORD'].some((name) => env(`${prefixOf(store)}${name}`)) ? store : SHARED);

function config(store) {
  const account = accountOf(store);
  const p = prefixOf(account);
  return {
    account,
    keys: `${p}SALES_MAIL_USER and ${p}SALES_MAIL_PASSWORD`,
    host: env(`${p}IMAP_HOST`) || env('IMAP_HOST') || 'imap.titan.email',
    port: Number(env(`${p}IMAP_PORT`)) || Number(env('IMAP_PORT')) || 993,
    user: env(`${p}SALES_MAIL_USER`).toLowerCase(),
    password: String(process.env[`${p}SALES_MAIL_PASSWORD`] || ''),
    userName: `${p}SALES_MAIL_USER`,
  };
}

function configError(store) {
  const c = config(store);
  if (!c.user || !c.password) return `${c.keys} are not set in backend/.env`;
  if (!mail.EMAIL.test(c.user)) return `${c.userName} is not an email address`;
  return null;
}

// `account`: the shop's own mailbox or the shared one; `ownNames`: what its own would be called
const status = (store) => ({
  ready: !configError(store), address: config(store).user, error: configError(store), account: accountOf(store), shopOwn: accountOf(store) !== SHARED,
  ownNames: isStore(store) ? ['SALES_MAIL_USER', 'SALES_MAIL_PASSWORD'].map((name) => `${prefixOf(store)}${name}`) : [],
});

const problem = (message, status) => Object.assign(new Error(message), { status });

// ---- One connection per mailbox, taking requests in turn ----

// Each mailbox (shared, or a shop's own): its connection, its queue of requests, the emails read
// lately and its unread count
const boxes = new Map();
function boxOf(store) {
  const { account } = config(store);
  if (!boxes.has(account)) boxes.set(account, { session: null, turn: Promise.resolve(), cache: new Map(), unreadCount: null });
  return boxes.get(account);
}

function rest(box, current) {
  clearTimeout(current.timer);
  current.timer = setTimeout(() => {
    if (box.session === current) box.session = null;
    current.imap.logout();
  }, IDLE);
  if (current.timer.unref) current.timer.unref();
}

async function open(store, box) {
  if (box.session && !box.session.imap.closed) {
    clearTimeout(box.session.timer);
    return box.session;
  }
  box.session = null;
  const c = config(store);
  const imapSession = await imap.connect({ host: c.host, port: c.port, user: c.user, password: c.password, keys: c.keys });
  box.session = { imap: imapSession, selected: null, uidValidity: '', folders: null, timer: null, box };
  return box.session;
}

// Runs `work(session)` on `store`'s mailbox once the requests before it are done. A connection the
// mail server dropped while it rested is replaced, once.
function use(store, work) {
  const box = boxOf(store);
  const run = box.turn.then(async () => {
    const missing = configError(store);
    if (missing) throw problem(missing, 409);
    for (let attempt = 0; ; attempt++) {
      const current = await open(store, box);
      try {
        const result = await work(current);
        rest(box, current);
        return result;
      } catch (err) {
        if (!current.imap.closed) rest(box, current);
        else if (box.session === current) box.session = null;
        if (current.imap.closed && !err.fromServer && !err.status && attempt === 0) continue;
        throw err;
      }
    }
  });
  box.turn = run.catch(() => {});
  return run;
}

// ---- Folders ----

const ROLES = [
  { id: 'inbox', label: 'Inbox' },
  { id: 'sent', label: 'Sent', flag: '\\sent', name: /^sent( items| messages| mail)?$/i },
  { id: 'spam', label: 'Spam', flag: '\\junk', name: /^(spam|junk|junk e-?mail|bulk mail)$/i },
  { id: 'trash', label: 'Trash', flag: '\\trash', name: /^(trash|deleted( items| messages)?|bin)$/i },
];
const FOLDERS = ROLES.map((role) => role.id);

// The folders the inbox shows, found by their special-use flag or their usual names
async function folders(current) {
  if (current.folders) return current.folders;
  const { untagged } = await current.imap.command('LIST "" "*"', 'the folder list');
  const all = untagged.filter((entry) => String(entry[0]).toUpperCase() === 'LIST')
    .map((entry) => ({ flags: (entry[1] || []).map((flag) => String(flag).toLowerCase()), name: imap.text(entry[3]) }))
    .filter((folder) => folder.name && !folder.flags.includes('\\noselect') && !folder.flags.includes('\\nonexistent'));
  const leaf = (folder) => imap.decodeName(folder.name).split(/[/.]/).pop();
  current.folders = ROLES.map((role) => {
    const found = role.id === 'inbox'
      ? all.find((folder) => folder.name.toUpperCase() === 'INBOX') || { name: 'INBOX' }
      : all.find((folder) => folder.flags.includes(role.flag)) || all.find((folder) => role.name.test(leaf(folder)));
    return found && { id: role.id, label: role.label, name: found.name };
  }).filter(Boolean);
  return current.folders;
}

async function select(current, id) {
  const folder = (await folders(current)).find((one) => one.id === id);
  if (!folder) throw problem('The mailbox has no such folder', 404);
  if (current.selected !== folder.name) {
    current.selected = null;
    const { untagged } = await current.imap.command(['SELECT ', imap.quote(folder.name)], `the ${folder.label} folder`);
    const said = untagged.map((entry) => entry.map((value) => imap.text(value)).join(' ')).join('\n');
    current.uidValidity = (/UIDVALIDITY (\d+)/i.exec(said) || [])[1] || '';
    current.selected = folder.name;
  }
  return folder;
}

const fetched = (untagged) => untagged.filter((entry) => String(entry[1]).toUpperCase() === 'FETCH').map((entry) => imap.pairs(entry[2]));
const flagsOf = (item) => (Array.isArray(item.FLAGS) ? item.FLAGS : []).map((flag) => String(flag).toLowerCase());
// INTERNALDATE "03-Dec-2026 10:15:00 +0530": when the email arrived
function arrived(item, fallback) {
  const date = new Date(imap.text(item.INTERNALDATE).replace(/-/g, ' '));
  if (!Number.isNaN(date.getTime())) return date.toISOString();
  const sent = new Date(fallback);
  return Number.isNaN(sent.getTime()) ? null : sent.toISOString();
}

// ---- The list ----

function summary(item) {
  const uid = Number(item.UID);
  if (!uid) return null;
  const key = Object.keys(item).find((name) => name.startsWith('BODY['));
  const head = key ? item[key] : '';
  const headers = parser.parseHeaders(Buffer.isBuffer(head) ? head : Buffer.from(imap.text(head), 'utf8'));
  const flags = flagsOf(item);
  return {
    uid,
    from: parser.parseAddresses(parser.first(headers, 'from'))[0] || null,
    to: parser.parseAddresses((headers.to || []).join(', ')),
    subject: parser.decodeWords(parser.first(headers, 'subject')).trim(),
    date: arrived(item, parser.first(headers, 'date')),
    seen: flags.includes('\\seen'),
    answered: flags.includes('\\answered'),
    attachment: parser.parseParams(parser.first(headers, 'content-type')).value === 'multipart/mixed',
    size: Number(item['RFC822.SIZE']) || 0,
  };
}

// Newest first, PAGE at a time. `q` searches the emails' words (headers and text).
function list(store, { folder = 'inbox', page = 1, q = '' } = {}) {
  return use(store, async (current) => {
    const all = await folders(current);
    await select(current, folder);
    const words = String(q || '').trim().slice(0, 100);
    const search = words
      ? ['UID SEARCH ', /^[\x20-\x7e]*$/.test(words) ? '' : 'CHARSET UTF-8 ', 'TEXT ', imap.quote(words)]
      : 'UID SEARCH ALL';
    const { untagged } = await current.imap.command(search, 'the search');
    const uids = untagged.filter((entry) => String(entry[0]).toUpperCase() === 'SEARCH')
      .flatMap((entry) => entry.slice(1)).map(Number).filter((uid) => uid > 0).sort((a, b) => b - a);
    const pages = Math.max(1, Math.ceil(uids.length / PAGE));
    const at = Math.min(Math.max(1, Math.floor(Number(page)) || 1), pages);
    const shown = uids.slice((at - 1) * PAGE, at * PAGE);
    let items = [];
    if (shown.length) {
      const answer = await current.imap.command(`UID FETCH ${shown.join(',')} (UID FLAGS INTERNALDATE RFC822.SIZE BODY.PEEK[HEADER.FIELDS (FROM TO SUBJECT DATE CONTENT-TYPE)])`, 'the email list');
      items = fetched(answer.untagged).map(summary).filter(Boolean).sort((a, b) => b.uid - a.uid);
    }
    return { folder, folders: all.map(({ id, label }) => ({ id, label })), total: uids.length, page: at, pages, items, search: words };
  });
}

// ---- One email ----

function remember(cache, key, bytes) {
  cache.delete(key);
  cache.set(key, bytes);
  let total = 0;
  for (const value of cache.values()) total += value.length;
  for (const [old, value] of cache) {
    if (cache.size <= CACHE_COUNT && total <= CACHE_BYTES) break;
    if (old === key) continue;
    cache.delete(old);
    total -= value.length;
  }
}

// The email's bytes and flags; the bytes from the cache when it was read lately
async function load(current, folder, uid) {
  const box = await select(current, folder);
  const key = `${box.name}\n${current.uidValidity}\n${uid}`;
  const { cache } = current.box;
  const known = cache.get(key);
  const answer = await current.imap.command(`UID FETCH ${uid} (UID FLAGS INTERNALDATE${known ? '' : ' BODY.PEEK[]'})`, 'the email');
  const item = fetched(answer.untagged).find((one) => Number(one.UID) === uid);
  if (!item) throw problem('This email is no longer in the mailbox', 404);
  let bytes = known;
  if (!bytes) {
    const body = item['BODY[]'];
    bytes = Buffer.isBuffer(body) ? body : Buffer.from(imap.text(body), 'utf8');
  }
  remember(cache, key, bytes);
  return { bytes, flags: flagsOf(item), arrivedAt: item.INTERNALDATE ? arrived(item) : null };
}

// Opens an email (marking it read). Attachments are listed without their content.
function message(store, folder, uid) {
  return use(store, async (current) => {
    const { bytes, flags, arrivedAt } = await load(current, folder, uid);
    const email = parser.parseMessage(bytes);
    if (!flags.includes('\\seen')) {
      await current.imap.command(`UID STORE ${uid} +FLAGS.SILENT (\\Seen)`, 'marking it read');
      current.box.unreadCount = null;
    }
    return {
      uid, folder, address: config(store).user, subject: email.subject, from: email.from, to: email.to, cc: email.cc, replyTo: email.replyTo,
      date: email.date || arrivedAt, answered: flags.includes('\\answered'), text: email.text, html: email.html,
      attachments: email.attachments.map(({ name, type, size }, index) => ({ index, name, type, size })),
    };
  });
}

function attachment(store, folder, uid, index) {
  return use(store, async (current) => {
    const { bytes } = await load(current, folder, uid);
    const found = parser.parseMessage(bytes).attachments[index];
    if (!found) throw problem('No such attachment', 404);
    return found;
  });
}

function setSeen(store, folder, uid, seen) {
  return use(store, async (current) => {
    await select(current, folder);
    await current.imap.command(`UID STORE ${uid} ${seen ? '+' : '-'}FLAGS.SILENT (\\Seen)`, seen ? 'marking it read' : 'marking it unread');
    current.box.unreadCount = null;
    return { uid, seen };
  });
}

// How many emails in the inbox are unread (for the count in the admin menu), worked out at
// most once a minute
async function unread(store) {
  if (configError(store)) return { ready: false, unread: 0 };
  const box = boxOf(store);
  if (box.unreadCount && Date.now() - box.unreadCount.at < UNREAD_FOR) return { ready: true, unread: box.unreadCount.count };
  const count = await use(store, async (current) => {
    await select(current, 'inbox');
    const { untagged } = await current.imap.command('UID SEARCH UNSEEN', 'the unread count');
    return untagged.filter((entry) => String(entry[0]).toUpperCase() === 'SEARCH').reduce((sum, entry) => sum + entry.length - 1, 0);
  });
  box.unreadCount = { at: Date.now(), count };
  return { ready: true, unread: count };
}

// ---- Sending ----

const escapeHtml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const htmlLines = (text) => escapeHtml(text).replace(/\n/g, '<br>');

// The body of a new email or a reply: what was written, then the email answered, quoted
function body(written, original) {
  const mine = String(written || '').replace(/\r\n?/g, '\n').trim();
  let text = mine;
  let html = `<div style="font-family:Arial,Helvetica,sans-serif;font-size:14px;line-height:1.5;color:#222">${htmlLines(mine)}</div>`;
  if (original) {
    const who = original.from ? (original.from.name ? `${original.from.name} <${original.from.address}>` : original.from.address) : '';
    const when = original.date ? new Date(original.date).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' }) : '';
    const intro = `${when ? `On ${when}, ` : ''}${who || 'they'} wrote:`;
    const quoted = (original.text.trim() || parser.htmlToText(original.html)).slice(0, 20000);
    text += `\n\n${intro}\n${quoted.split('\n').map((line) => `> ${line}`).join('\n')}`;
    html += `<br><div style="font-family:Arial,Helvetica,sans-serif;font-size:13px;color:#555">${escapeHtml(intro)}</div>`
      + `<blockquote style="margin:4px 0 0 .8ex;border-left:2px solid #ccc;padding-left:1ex;color:#555;font-family:Arial,Helvetica,sans-serif;font-size:13px">${htmlLines(quoted)}</blockquote>`;
  }
  return { text: text.replace(/\n/g, '\r\n'), html };
}

// Sends an email from `store`'s sales mailbox: `to` and `cc` are lists of addresses, `reply` the
// email it answers ({ folder, uid }), if any. Answers { saved }: whether the copy went into Sent.
async function send(store, { to, cc = [], subject, text, reply = null, fromName = '' }) {
  const missing = configError(store);
  if (missing) throw problem(missing, 409);
  const c = config(store);
  const original = reply ? await use(store, async (current) => parser.parseMessage((await load(current, reply.folder, reply.uid)).bytes)) : null;
  const headers = {};
  if (original && original.messageId) {
    headers['In-Reply-To'] = original.messageId;
    headers.References = [...new Set([...original.references, original.messageId])].slice(-12).join(' ');
  }
  const { text: plain, html } = body(text, original);
  const message = mail.compose({ from: c.user, fromName, to, cc, subject, text: plain, html, headers });
  await mail.deliver({ to: [...to, ...cc], message, store, account: { user: c.user, password: c.password, from: c.user, keys: c.keys } });

  // As a mail app would: a copy in Sent, and the email answered marked so
  let saved = false;
  try {
    await use(store, async (current) => {
      const sent = (await folders(current)).find((folder) => folder.id === 'sent');
      if (sent) {
        await current.imap.command(['APPEND ', imap.quote(sent.name), ' (\\Seen) ', Buffer.from(message, 'utf8')], 'saving a copy in Sent');
        saved = true;
      }
      if (reply) {
        await select(current, reply.folder);
        await current.imap.command(`UID STORE ${reply.uid} +FLAGS.SILENT (\\Answered)`, 'marking it answered');
      }
    });
  } catch (err) {
    console.warn(`Sales inbox: the email was sent, but ${err.message}`);
  }
  return { saved };
}

module.exports = { SHARED, accountOf, FOLDERS, status, configError, list, message, attachment, setSeen, unread, send, body };
