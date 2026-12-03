// A small IMAP client (RFC 3501) with no extra package, for reading a mailbox on the mail server
// (Titan: imap.titan.email, port 993). It does what the sales inbox needs: sign in, list folders,
// search, fetch, set flags and save a copy of a sent email.
//
//   const imap = await connect({ host, port, user, password });
//   const { untagged } = await imap.command('UID SEARCH ALL');
//   await imap.logout();
//
// Arguments that are strings from outside (folder names, search words) go through quote(), or as
// a Buffer, which is sent as a literal.
const net = require('net');
const tls = require('tls');

const TIMEOUT = 30000;

// ---- Reading the server's answers ----

// One response, as values: atoms and quoted strings as strings, literals as Buffers, NIL as null,
// parenthesised lists as arrays. An atom keeps a [section] with spaces in it whole, as in
// BODY[HEADER.FIELDS (FROM SUBJECT)].
function parse(buffer) {
  let i = 0;
  const end = buffer.length;
  const space = () => { while (i < end && buffer[i] === 0x20) i++; };
  function value() {
    space();
    const char = buffer[i];
    if (char === 0x28) { // (
      i++;
      const list = [];
      for (;;) {
        space();
        if (i >= end || buffer[i] === 0x0d || buffer[i] === 0x0a) return list;
        if (buffer[i] === 0x29) { i++; return list; }
        list.push(value());
      }
    }
    if (char === 0x22) { // "
      i++;
      const bytes = [];
      while (i < end && buffer[i] !== 0x22) {
        if (buffer[i] === 0x5c) i++;
        bytes.push(buffer[i]);
        i++;
      }
      i++;
      return Buffer.from(bytes).toString('utf8');
    }
    if (char === 0x7b) { // {n}
      const close = buffer.indexOf(0x7d, i);
      const size = parseInt(buffer.toString('latin1', i + 1, close), 10) || 0;
      i = close + 3;
      const literal = buffer.subarray(i, i + size);
      i += size;
      return literal;
    }
    const start = i;
    let depth = 0;
    while (i < end) {
      const c = buffer[i];
      if (c === 0x5b) depth++;
      else if (c === 0x5d) depth = Math.max(0, depth - 1);
      else if (depth === 0 && (c === 0x20 || c === 0x28 || c === 0x29 || c === 0x0d || c === 0x0a)) break;
      i++;
    }
    if (i === start) { i++; return ''; }
    const atom = buffer.toString('latin1', start, i);
    return atom === 'NIL' ? null : atom;
  }
  const out = [];
  for (;;) {
    space();
    if (i >= end || buffer[i] === 0x0d || buffer[i] === 0x0a) return out;
    out.push(value());
  }
}

// A FETCH item list (UID 5 FLAGS (\Seen) ...) as { UID: '5', FLAGS: ['\\Seen'], ... }
function pairs(list) {
  const out = {};
  for (let n = 0; n + 1 < (list || []).length; n += 2) out[String(list[n]).toUpperCase()] = list[n + 1];
  return out;
}

const text = (value) => (Buffer.isBuffer(value) ? value.toString('utf8') : value == null ? '' : String(value));

// ---- Folder names (modified UTF-7, RFC 3501 5.1.3) ----

function decodeName(name) {
  return String(name).replace(/&([^-]*)-/g, (all, data) => {
    if (!data) return '&';
    const bytes = Buffer.from(data.replace(/,/g, '/'), 'base64');
    let out = '';
    for (let n = 0; n + 1 < bytes.length; n += 2) out += String.fromCharCode((bytes[n] << 8) | bytes[n + 1]);
    return out;
  });
}

function encodeName(name) {
  return String(name).replace(/&/g, '&-').replace(/[^\x20-\x7e]+/g, (run) => {
    const bytes = [];
    for (let n = 0; n < run.length; n++) {
      const code = run.charCodeAt(n);
      bytes.push(code >> 8, code & 0xff);
    }
    return `&${Buffer.from(bytes).toString('base64').replace(/=+$/, '').replace(/\//g, ',')}-`;
  });
}

// A string argument: quoted when it is plain, else a literal (Buffer)
function quote(value) {
  const string = String(value ?? '');
  if (/^[\x20-\x7e]*$/.test(string)) return `"${string.replace(/["\\]/g, '\\$&')}"`;
  return Buffer.from(string, 'utf8');
}

// ---- The connection ----

class Connection {
  constructor(socket) {
    this.socket = socket;
    this.chunks = [];
    this.size = 0;
    this.need = 0;
    this.tag = 0;
    this.pending = null;
    this.greeted = null;
    this.closed = false;
    this.failure = null;
    socket.on('data', (chunk) => this.data(chunk));
    socket.on('error', (err) => this.fail(err));
    socket.on('close', () => this.fail(new Error('The mail server closed the connection')));
    socket.setTimeout(TIMEOUT, () => socket.destroy(new Error('The mail server did not answer in time')));
  }

  fail(err) {
    if (!this.closed) {
      this.closed = true;
      this.failure = err;
    }
    if (this.greeted) {
      this.greeted.reject(err);
      this.greeted = null;
    }
    if (this.pending) {
      const { reject } = this.pending;
      this.pending = null;
      reject(err);
    }
  }

  data(chunk) {
    this.chunks.push(chunk);
    this.size += chunk.length;
    // A long literal (a whole email) arrives in many pieces: wait for all of it before looking
    if (this.size < this.need) return;
    let buffer = this.chunks.length === 1 ? this.chunks[0] : Buffer.concat(this.chunks);
    this.need = 0;
    let from = 0;
    let scan = 0;
    for (;;) {
      const eol = buffer.indexOf('\r\n', scan);
      if (eol < 0) break;
      const tail = buffer.toString('latin1', Math.max(scan, eol - 24), eol);
      const literal = /\{(\d+)\+?\}$/.exec(tail);
      if (literal) {
        const after = eol + 2 + Number(literal[1]);
        if (after > buffer.length) {
          this.need = after - from;
          break;
        }
        scan = after;
        continue;
      }
      this.response(buffer.subarray(from, eol + 2));
      from = eol + 2;
      scan = from;
    }
    buffer = buffer.subarray(from);
    this.chunks = buffer.length ? [buffer] : [];
    this.size = buffer.length;
  }

  response(buffer) {
    const line = buffer.toString('latin1', 0, Math.min(buffer.length, 200));
    if (line.startsWith('+')) {
      const next = this.pending && this.pending.continue;
      if (next) {
        this.pending.continue = null;
        next();
      }
      return;
    }
    if (line.startsWith('* ')) {
      if (this.greeted) {
        const { resolve, reject } = this.greeted;
        this.greeted = null;
        if (/^\* (OK|PREAUTH)/i.test(line)) resolve(line);
        else reject(new Error(`The mail server refused the connection: ${line.trim()}`));
        return;
      }
      if (/^\* BYE/i.test(line) && !this.pending) {
        this.closed = true;
        return;
      }
      if (this.pending) this.pending.untagged.push(parse(buffer.subarray(2)));
      return;
    }
    const match = /^(\S+) (OK|NO|BAD)\b ?(.*)/i.exec(buffer.toString('utf8').trim());
    if (!match || !this.pending || match[1] !== this.pending.tag) return;
    const { resolve, reject, untagged, what } = this.pending;
    this.pending = null;
    if (match[2].toUpperCase() === 'OK') resolve({ untagged, text: match[3] });
    else {
      const err = new Error(`The mail server refused ${what}: ${match[2].toUpperCase()} ${match[3]}`);
      err.fromServer = true;
      err.reason = match[3];
      reject(err);
    }
  }

  greeting() {
    return new Promise((resolve, reject) => { this.greeted = { resolve, reject }; });
  }

  // Sends one command and answers { untagged, text } when it is done. `pieces` are joined into
  // the command: strings as they are, Buffers as literals (each waits for the server's go-ahead),
  // and { line } as an answer to the server's "+" (signing in).
  command(pieces, what = 'the request') {
    if (this.closed) return Promise.reject(this.failure || new Error('The mail server closed the connection'));
    if (this.pending) return Promise.reject(new Error('One request at a time'));
    const tag = `k${++this.tag}`;
    const queue = [].concat(pieces);
    return new Promise((resolve, reject) => {
      this.pending = { tag, untagged: [], resolve, reject, what, continue: null };
      let out = `${tag} `;
      const pump = () => {
        while (queue.length) {
          const piece = queue.shift();
          if (Buffer.isBuffer(piece)) {
            this.socket.write(`${out}{${piece.length}}\r\n`);
            out = '';
            if (this.pending) this.pending.continue = () => { this.socket.write(piece); pump(); };
            return;
          }
          if (piece && typeof piece === 'object') {
            this.socket.write(`${out}\r\n`);
            if (this.pending) this.pending.continue = () => { this.socket.write(`${piece.line}\r\n`); };
            return;
          }
          out += piece;
        }
        this.socket.write(`${out}\r\n`);
      };
      pump();
    });
  }

  async logout() {
    try {
      if (!this.closed) await this.command('LOGOUT');
    } catch { /* closing anyway */ }
    this.socket.destroy();
    this.closed = true;
  }
}

// Connects and signs in. `keys` names the settings to check when the login is refused.
async function connect({ host, port, user, password, keys = 'the mailbox address and password' }) {
  const secure = port === 993;
  const socket = secure ? tls.connect({ host, port, servername: host }) : net.connect({ host, port });
  const imap = new Connection(socket);
  const greeting = imap.greeting();
  try {
    await greeting;
    if (!secure && !['127.0.0.1', 'localhost', '::1'].includes(host)) {
      throw new Error('Reading mail needs a secure connection: use port 993');
    }
    const login = Buffer.from(`\0${user}\0${password}`, 'utf8').toString('base64');
    // Titan refuses the login of a right password too, until the mailbox may be used by other apps
    const titan = /(^|\.)titan\.email$/i.test(host) ? `, and that “Enable Titan on other apps” is on for ${user} in Titan’s settings` : '';
    await imap.command(['AUTHENTICATE PLAIN', { line: login }], `the mailbox login (check ${keys}${titan})`);
    return imap;
  } catch (err) {
    socket.destroy();
    throw err;
  }
}

module.exports = { connect, parse, pairs, text, quote, decodeName, encodeName };
