// Sends email through the store's own mailbox over SMTP (Titan, for kurinjiroots.com), with no
// extra package: a small client for what sending one message needs (TLS, sign-in, the message).
//
// Two mailboxes send (the `sender` of a message): "orders" for everything about orders, and
// "offers" for registration welcomes and offers. Without a mailbox of its own, "offers" sends
// from the orders one.
//
// backend/.env:
//   SMTP_HOST             the mail server of both (smtp.titan.email when left out)
//   SMTP_PORT             465: TLS from the start (Titan's "SSL" port, the default); 587: STARTTLS
//   SMTP_USER             the orders mailbox it signs in as, e.g. orders@kurinjiroots.com
//   SMTP_PASSWORD         that mailbox's password
//   MAIL_FROM             the address order emails come from (SMTP_USER when left out)
//   SMTP_OFFERS_USER      the mailbox for registration and offer emails, e.g. hello@kurinjiroots.com
//   SMTP_OFFERS_PASSWORD  that mailbox's password
//   MAIL_OFFERS_FROM      the address they come from (SMTP_OFFERS_USER when left out)
//   MAIL_MODE=log         nothing is sent: messages only go in the notifications log (tests, or
//                         before the mailboxes are ready)
//
// Each shop can send from mailboxes of its own: the same names starting with AGRO_ or HILLS_
// (AGRO_SMTP_USER, AGRO_SMTP_PASSWORD, AGRO_MAIL_FROM, AGRO_SMTP_OFFERS_USER…). Once a shop has
// any of them it uses only its own; until then it sends from the shared ones above. Its own
// AGRO_SMTP_HOST and AGRO_SMTP_PORT are needed only when its mailboxes are on another mail server.
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');
const { isStore } = require('../config/sites');

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const TIMEOUT = 20000;
const SENDERS = ['orders', 'offers'];
const SHARED = 'shared';
const OWN_NAMES = ['SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'MAIL_OFFERS_FROM'];

const env = (name) => String(process.env[name] || '').trim();
const prefixOf = (account) => (account === SHARED ? '' : `${account.toUpperCase()}_`);
// Whose mailboxes a shop sends from: its own (once it has any), or the shared ones
const accountOf = (store) => (isStore(store) && OWN_NAMES.some((name) => env(`${prefixOf(store)}${name}`)) ? store : SHARED);
// Whether registration and offer emails have a mailbox of their own
const offersOwn = (p) => !!(env(`${p}SMTP_OFFERS_USER`) || env(`${p}MAIL_OFFERS_FROM`));

// The mailbox `sender` of `store` signs in to: { host, port, user, password, from, account, prefix }
function config(sender = 'orders', store) {
  const account = accountOf(store);
  const p = prefixOf(account);
  const shared = { host: env(`${p}SMTP_HOST`) || env('SMTP_HOST') || 'smtp.titan.email', port: Number(env(`${p}SMTP_PORT`)) || Number(env('SMTP_PORT')) || 465, account, prefix: p };
  const orders = { ...shared, user: env(`${p}SMTP_USER`), password: String(process.env[`${p}SMTP_PASSWORD`] || ''), from: env(`${p}MAIL_FROM`) || env(`${p}SMTP_USER`) };
  if (sender !== 'offers' || !offersOwn(p)) return orders;
  const user = env(`${p}SMTP_OFFERS_USER`);
  return { ...shared, user: user || orders.user, password: user ? String(process.env[`${p}SMTP_OFFERS_PASSWORD`] || '') : orders.password, from: env(`${p}MAIL_OFFERS_FROM`) || user };
}
const logOnly = () => String(process.env.MAIL_MODE || '').trim().toLowerCase() === 'log';

// Why that mailbox cannot send, or null when it can (or messages are only logged)
function configError(sender = 'orders', store) {
  if (logOnly()) return null;
  const c = config(sender, store);
  const p = c.prefix;
  const own = sender === 'offers' && offersOwn(p);
  if (!c.user || !c.password) return own ? `${p}SMTP_OFFERS_PASSWORD is not set in backend/.env` : `${p}SMTP_USER and ${p}SMTP_PASSWORD are not set in backend/.env`;
  if (!EMAIL.test(c.from)) return own ? `${p}MAIL_OFFERS_FROM (or ${p}SMTP_OFFERS_USER) is not an email address` : `${p}MAIL_FROM (or ${p}SMTP_USER) is not an email address`;
  return null;
}

// What the admin panel shows for a shop: { ready, mode, host, from, error } for order emails, and
// the same for each mailbox in `senders` (`own`: offers have a mailbox of their own). `account`:
// the shop's own mailboxes or the shared ones; `ownNames`: what the shop's own would be called.
function status(store) {
  const one = (sender) => ({ ready: !configError(sender, store), from: config(sender, store).from, error: configError(sender, store), own: sender === 'orders' || offersOwn(config(sender, store).prefix) });
  const senders = Object.fromEntries(SENDERS.map((sender) => [sender, one(sender)]));
  const account = accountOf(store);
  return {
    ...senders.orders, mode: logOnly() ? 'log' : 'smtp', host: config('orders', store).host, senders,
    account, shopOwn: account !== SHARED, ownNames: isStore(store) ? ['SMTP_USER', 'SMTP_PASSWORD', 'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD'].map((name) => `${prefixOf(store)}${name}`) : [],
  };
}

// ---- The message ----

const oneLine = (value) => String(value ?? '').replace(/[\r\n]+/g, ' ').trim();
const base64Lines = (text) => Buffer.from(text, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');

// A header value: plain when it is plain ASCII, else UTF-8 "encoded words" short enough for a line
function encodeWords(value) {
  const text = oneLine(value);
  if (/^[\x20-\x7e]*$/.test(text)) return text;
  const words = [];
  let chunk = '';
  for (const char of text) {
    if (Buffer.byteLength(chunk + char, 'utf8') > 45) {
      words.push(chunk);
      chunk = '';
    }
    chunk += char;
  }
  if (chunk) words.push(chunk);
  return words.map((word) => `=?UTF-8?B?${Buffer.from(word, 'utf8').toString('base64')}?=`).join('\r\n ');
}

// "Kurinji Roots" <orders@kurinjiroots.com>
function mailbox(name, address) {
  const shown = oneLine(name);
  if (!shown) return `<${address}>`;
  return /^[\x20-\x7e]*$/.test(shown) ? `"${shown.replace(/["\\]/g, '')}" <${address}>` : `${encodeWords(shown)} <${address}>`;
}

// The whole message: headers, then a plain text and an HTML version. `to` is one address or a
// list; `cc` a list.
function compose({ from, fromName, to, cc = [], subject, text, html, replyTo, headers = {} }) {
  const boundary = `kr_${crypto.randomBytes(12).toString('hex')}`;
  const domain = from.split('@')[1] || 'localhost';
  const list = (addresses) => [].concat(addresses).map((address) => `<${address}>`).join(', ');
  const lines = [
    `From: ${mailbox(fromName, from)}`,
    `To: ${list(to)}`,
    ...(cc.length ? [`Cc: ${list(cc)}`] : []),
    ...(replyTo && EMAIL.test(replyTo) ? [`Reply-To: <${replyTo}>`] : []),
    `Subject: ${encodeWords(subject)}`,
    `Date: ${new Date().toUTCString()}`,
    `Message-ID: <${crypto.randomUUID()}@${domain}>`,
    ...Object.entries(headers).map(([key, value]) => `${key.replace(/[^A-Za-z0-9-]/g, '')}: ${oneLine(value)}`),
    'MIME-Version: 1.0',
    `Content-Type: multipart/alternative; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(text || ''),
    `--${boundary}`,
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    base64Lines(html || ''),
    `--${boundary}--`,
    '',
  ];
  return lines.join('\r\n');
}

// ---- Talking to the server ----

// Reads the server's replies off a socket: each reply is one or more lines, the last one
// "250 text" (the ones before it "250-text"). `next()` answers the next whole reply.
function replies(socket) {
  let buffer = '';
  let lines = [];
  const ready = [];
  const waiting = [];
  let failed = null;
  const deliver = (reply) => (waiting.length ? waiting.shift().resolve(reply) : ready.push(reply));
  const onData = (chunk) => {
    buffer += chunk.toString('utf8');
    let at;
    while ((at = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, at).replace(/\r$/, '');
      buffer = buffer.slice(at + 1);
      lines.push(line);
      if (/^\d{3}(?: |$)/.test(line)) {
        deliver({ code: Number(line.slice(0, 3)), text: lines.join('\n') });
        lines = [];
      }
    }
  };
  const onError = (err) => {
    failed = err;
    while (waiting.length) waiting.shift().reject(err);
  };
  const onClose = () => onError(failed || new Error('The mail server closed the connection'));
  socket.on('data', onData);
  socket.on('error', onError);
  socket.on('close', onClose);
  return {
    next: () => (ready.length ? Promise.resolve(ready.shift()) : failed ? Promise.reject(failed) : new Promise((resolve, reject) => waiting.push({ resolve, reject }))),
    detach: () => {
      socket.off('data', onData);
      socket.off('error', onError);
      socket.off('close', onClose);
    },
  };
}

function connected(socket, event) {
  return new Promise((resolve, reject) => {
    socket.once(event, resolve);
    socket.once('error', reject);
  });
}

// Signs in to `store`'s `sender` mailbox (or `account`: { user, password, from, keys, host, port },
// another mailbox, on the shop's mail server unless it says) and sends one message to `to`, one
// address or a list. Answers { messageId }.
async function deliver({ to, message, sender, account, store }) {
  const c = account ? { ...config('orders', store), ...account } : config(sender, store);
  const keys = account ? account.keys : sender === 'offers' && env(`${c.prefix}SMTP_OFFERS_USER`) ? `${c.prefix}SMTP_OFFERS_USER and ${c.prefix}SMTP_OFFERS_PASSWORD` : `${c.prefix}SMTP_USER and ${c.prefix}SMTP_PASSWORD`;
  // Titan refuses the login of a right password too, until the mailbox may be used by other apps
  const titan = /(^|\.)titan\.email$/i.test(c.host) ? `, and that “Enable Titan on other apps” is on for ${c.user} in Titan’s settings` : '';
  const login = `the mailbox login (check ${keys}${titan})`;
  const local = ['127.0.0.1', 'localhost', '::1'].includes(c.host);
  let socket = c.port === 465 ? tls.connect({ host: c.host, port: c.port, servername: c.host }) : net.connect({ host: c.host, port: c.port });
  const timeout = () => socket.destroy(new Error('The mail server did not answer in time'));
  socket.setTimeout(TIMEOUT, timeout);
  let reader;
  try {
    await connected(socket, c.port === 465 ? 'secureConnect' : 'connect');
    reader = replies(socket);
    const expect = async (codes, what) => {
      const reply = await reader.next();
      if (!codes.includes(reply.code)) throw new Error(`The mail server refused ${what}: ${reply.text.replace(/\n/g, ' ')}`);
      return reply;
    };
    const command = (line, codes, what) => {
      socket.write(`${line}\r\n`);
      return expect(codes, what);
    };
    await expect([220], 'the connection');
    const name = (c.from.split('@')[1] || 'localhost').replace(/[^A-Za-z0-9.-]/g, '');
    let hello = await command(`EHLO ${name}`, [250], 'the greeting');

    // On 587 the connection is made secure before signing in. Only a server on this computer
    // (the tests' stand-in) may be used without it.
    if (c.port !== 465) {
      if (/STARTTLS/i.test(hello.text)) {
        await command('STARTTLS', [220], 'a secure connection');
        reader.detach();
        socket.setTimeout(0);
        socket = tls.connect({ socket, servername: c.host });
        socket.setTimeout(TIMEOUT, timeout);
        await connected(socket, 'secureConnect');
        reader = replies(socket);
        hello = await command(`EHLO ${name}`, [250], 'the greeting');
      } else if (!local) {
        throw new Error('The mail server does not offer a secure connection (STARTTLS) on this port: use port 465');
      }
    }

    const auth = (hello.text.match(/AUTH[ =]([^\n]*)/i) || [])[1] || '';
    if (/PLAIN/i.test(auth) || !/LOGIN/i.test(auth)) {
      await command(`AUTH PLAIN ${Buffer.from(`\0${c.user}\0${c.password}`, 'utf8').toString('base64')}`, [235], login);
    } else {
      await command('AUTH LOGIN', [334], 'the mailbox login');
      await command(Buffer.from(c.user, 'utf8').toString('base64'), [334], 'the mailbox login');
      await command(Buffer.from(c.password, 'utf8').toString('base64'), [235], login);
    }
    await command(`MAIL FROM:<${c.from}>`, [250], 'the sender');
    for (const address of [].concat(to)) await command(`RCPT TO:<${address}>`, [250, 251], `the address ${address}`);
    await command('DATA', [354], 'the message');
    // A line starting with a dot is doubled, so it cannot end the message early
    const accepted = await command(`${message.replace(/\r\n\./g, '\r\n..')}\r\n.`, [250], 'the message');
    socket.write('QUIT\r\n');
    return { messageId: (message.match(/^Message-ID: (.*)$/m) || [])[1] || '', reply: accepted.text };
  } finally {
    if (reader) reader.detach();
    socket.setTimeout(0);
    socket.on('error', () => {});
    socket.end();
  }
}

// Sends an email from `store`'s `sender` mailbox (orders, or offers for registration and offer emails).
// `to` is one address; `html` and `text` are the two versions of the body; `headers` adds headers
// (List-Unsubscribe). With MAIL_MODE=log nothing is sent and it answers { logged: true }. Answers
// `from`, the address it came from. Throws with the server's reason when it cannot be sent.
async function send({ to, subject, html, text, fromName = '', replyTo = '', headers = {}, sender = 'orders', store }) {
  const address = oneLine(to).toLowerCase();
  if (!EMAIL.test(address)) throw new Error(`Not an email address: ${address || '(none)'}`);
  const problem = configError(sender, store);
  if (problem) throw new Error(problem);
  const from = config(sender, store).from;
  const message = compose({ from: logOnly() && !EMAIL.test(from) ? 'test@example.test' : from, fromName, to: address, subject, text, html, replyTo, headers });
  if (logOnly()) return { logged: true, messageId: '', from };
  return { ...await deliver({ to: address, message, sender, store }), from };
}

// The address `store`'s `sender` emails come from
const fromOf = (sender, store) => config(sender, store).from;

module.exports = { SHARED, SENDERS, accountOf, send, status, configError, fromOf, compose, deliver, encodeWords, EMAIL };
