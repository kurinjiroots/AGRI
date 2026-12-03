// Sends email through the store's own mailbox over SMTP (Titan, for kurinjiroots.com), with no
// extra package: a small client for what sending one message needs (TLS, sign-in, the message).
//
// backend/.env:
//   SMTP_HOST      the mail server (smtp.titan.email when left out)
//   SMTP_PORT      465: TLS from the start (Titan's "SSL" port, the default); 587: STARTTLS
//   SMTP_USER      the mailbox it signs in as, e.g. orders@kurinjiroots.com
//   SMTP_PASSWORD  that mailbox's password
//   MAIL_FROM      the address messages come from (SMTP_USER when left out)
//   MAIL_MODE=log  nothing is sent: messages only go in the notifications log (tests, or before
//                  the mailbox is ready)
const net = require('net');
const tls = require('tls');
const crypto = require('crypto');

const EMAIL = /^[^\s@<>()",;:]+@[^\s@<>()",;:]+\.[^\s@<>()",;:]+$/;
const TIMEOUT = 20000;

const config = () => ({
  host: String(process.env.SMTP_HOST || 'smtp.titan.email').trim(),
  port: Number(process.env.SMTP_PORT) || 465,
  user: String(process.env.SMTP_USER || '').trim(),
  password: String(process.env.SMTP_PASSWORD || ''),
  from: String(process.env.MAIL_FROM || process.env.SMTP_USER || '').trim(),
});
const logOnly = () => String(process.env.MAIL_MODE || '').trim().toLowerCase() === 'log';

// Why email cannot be sent, or null when it can (or is only logged)
function configError() {
  if (logOnly()) return null;
  const c = config();
  if (!c.user || !c.password) return 'SMTP_USER and SMTP_PASSWORD are not set in backend/.env';
  if (!EMAIL.test(c.from)) return 'MAIL_FROM (or SMTP_USER) is not an email address';
  return null;
}

// What the admin panel shows: { ready, mode, from, host, error }
const status = () => ({ ready: !configError(), mode: logOnly() ? 'log' : 'smtp', from: config().from, host: config().host, error: configError() });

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

// The whole message as SMTP sends it: headers, then a plain text and an HTML version
function compose({ from, fromName, to, subject, text, html, replyTo, headers = {} }) {
  const boundary = `kr_${crypto.randomBytes(12).toString('hex')}`;
  const domain = from.split('@')[1] || 'localhost';
  const lines = [
    `From: ${mailbox(fromName, from)}`,
    `To: <${to}>`,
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
  // A line starting with a dot is doubled, so it cannot end the message early
  return lines.join('\r\n').replace(/\r\n\./g, '\r\n..');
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

// Signs in and sends one message. Answers { messageId }.
async function deliver({ to, message }) {
  const c = config();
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
      await command(`AUTH PLAIN ${Buffer.from(`\0${c.user}\0${c.password}`, 'utf8').toString('base64')}`, [235], 'the mailbox login (check SMTP_USER and SMTP_PASSWORD)');
    } else {
      await command('AUTH LOGIN', [334], 'the mailbox login');
      await command(Buffer.from(c.user, 'utf8').toString('base64'), [334], 'the mailbox login');
      await command(Buffer.from(c.password, 'utf8').toString('base64'), [235], 'the mailbox login (check SMTP_USER and SMTP_PASSWORD)');
    }
    await command(`MAIL FROM:<${c.from}>`, [250], 'the sender');
    await command(`RCPT TO:<${to}>`, [250, 251], `the address ${to}`);
    await command('DATA', [354], 'the message');
    const accepted = await command(`${message}\r\n.`, [250], 'the message');
    socket.write('QUIT\r\n');
    return { messageId: (message.match(/^Message-ID: (.*)$/m) || [])[1] || '', reply: accepted.text };
  } finally {
    if (reader) reader.detach();
    socket.setTimeout(0);
    socket.on('error', () => {});
    socket.end();
  }
}

// Sends an email. `to` is one address; `html` and `text` are the two versions of the body;
// `headers` adds headers (List-Unsubscribe). With MAIL_MODE=log nothing is sent and it answers
// { logged: true }. Throws with the server's reason when it cannot be sent.
async function send({ to, subject, html, text, fromName = '', replyTo = '', headers = {} }) {
  const address = oneLine(to).toLowerCase();
  if (!EMAIL.test(address)) throw new Error(`Not an email address: ${address || '(none)'}`);
  const problem = configError();
  if (problem) throw new Error(problem);
  const from = config().from;
  const message = compose({ from: logOnly() && !EMAIL.test(from) ? 'test@example.test' : from, fromName, to: address, subject, text, html, replyTo, headers });
  if (logOnly()) return { logged: true, messageId: '' };
  return deliver({ to: address, message });
}

module.exports = { send, status, configError, compose, EMAIL };
