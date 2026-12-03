// Reads an email as it comes from the mail server (RFC 5322 with MIME) into what the sales inbox
// shows: who it is from and to, the subject, the text and HTML versions, and the attachments.
// Covers what mail apps actually send: nested multipart messages, base64 and quoted-printable,
// any character set, "encoded words" in headers, long and non-English attachment names, and
// pictures inside the HTML (cid:) that are shown in place instead of as attachments.

const MAX_DEPTH = 20;
// Pictures inside an email's HTML are put in place up to this size in all
const MAX_EMBEDDED = 5 * 1024 * 1024;

// ---- Characters ----

function decodeBytes(bytes, charset) {
  let label = String(charset || 'utf-8').trim().toLowerCase().replace(/\*.*$/, '').replace(/^"|"$/g, '');
  if (['us-ascii', 'ascii', 'utf8', ''].includes(label)) label = 'utf-8';
  try {
    return new TextDecoder(label).decode(bytes);
  } catch {
    return new TextDecoder('utf-8').decode(bytes);
  }
}

// Header lines are meant to be plain ASCII, but some mail apps write UTF-8 (or Latin-1) straight in
function headerText(bytes) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// "=?UTF-8?B?4K6o4K6p4K+N4K6x4K6/?=" and the like. Neighbouring words of the same character set
// are joined before decoding, since a letter may be split between them.
function decodeWords(value) {
  const text = String(value ?? '');
  if (!text.includes('=?')) return text;
  const pattern = /=\?([^?\s]+)\?([BbQq])\?([^?]*)\?=/g;
  let out = '';
  let last = 0;
  let pending = null;
  const flush = () => {
    if (pending) out += decodeBytes(Buffer.concat(pending.bytes), pending.charset);
    pending = null;
  };
  for (let match = pattern.exec(text); match; match = pattern.exec(text)) {
    const between = text.slice(last, match.index);
    // Spaces between two encoded words are not part of the text
    if (!(pending && /^\s*$/.test(between))) {
      flush();
      out += between;
    }
    const [, charset, kind, data] = match;
    const bytes = kind.toUpperCase() === 'B'
      ? Buffer.from(data.replace(/[^A-Za-z0-9+/=]/g, ''), 'base64')
      : decodeQuotedPrintable(Buffer.from(data.replace(/_/g, ' '), 'latin1'));
    const label = charset.toLowerCase().replace(/\*.*$/, '');
    if (pending && pending.charset !== label) flush();
    if (!pending) pending = { charset: label, bytes: [] };
    pending.bytes.push(bytes);
    last = pattern.lastIndex;
  }
  flush();
  return out + text.slice(last);
}

// ---- Transfer encodings ----

function decodeQuotedPrintable(buffer) {
  const text = buffer.toString('latin1').replace(/[ \t]+(?=\r?\n)/g, '').replace(/=\r?\n/g, '');
  const out = Buffer.alloc(text.length);
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const hex = text[i] === '=' ? text.slice(i + 1, i + 3) : '';
    if (/^[0-9A-Fa-f]{2}$/.test(hex)) {
      out[n++] = parseInt(hex, 16);
      i += 2;
    } else {
      out[n++] = text.charCodeAt(i) & 0xff;
    }
  }
  return out.subarray(0, n);
}

function decodeTransfer(body, encoding) {
  const kind = String(encoding || '').trim().toLowerCase();
  if (kind === 'base64') return Buffer.from(body.toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
  if (kind === 'quoted-printable') return decodeQuotedPrintable(body);
  return body;
}

// ---- Headers ----

// The header block (bytes) as { name: [values] }, names in lower case, folded lines joined
function parseHeaders(bytes) {
  const headers = {};
  let current = null;
  for (const line of headerText(bytes).split(/\r?\n/)) {
    if (/^[ \t]/.test(line) && current) {
      current.value += ` ${line.trim()}`;
      continue;
    }
    const colon = line.indexOf(':');
    if (colon <= 0) {
      current = null;
      continue;
    }
    current = { name: line.slice(0, colon).trim().toLowerCase(), value: line.slice(colon + 1).trim() };
    (headers[current.name] = headers[current.name] || []).push(current);
  }
  const out = {};
  for (const [name, entries] of Object.entries(headers)) out[name] = entries.map((entry) => entry.value);
  return out;
}

const first = (headers, name) => (headers[name] || [])[0] || '';

// 'text/plain; charset="utf-8"; name*=UTF-8\'\'%E0%AE...' as { value, params }, with RFC 2231
// continued and encoded parameters put together
function parseParams(text) {
  const parts = [];
  let current = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const char = text[i];
    if (char === '\\' && quoted) {
      current += text[i + 1] || '';
      i++;
    } else if (char === '"') {
      quoted = !quoted;
    } else if (char === ';' && !quoted) {
      parts.push(current);
      current = '';
    } else {
      current += char;
    }
  }
  parts.push(current);
  const value = parts.shift().trim().toLowerCase();
  const pieces = {};
  for (const part of parts) {
    const at = part.indexOf('=');
    if (at < 0) continue;
    const key = part.slice(0, at).trim().toLowerCase();
    const raw = part.slice(at + 1).trim();
    const match = /^([^*]+)(?:\*(\d+))?(\*)?$/.exec(key);
    if (!match) continue;
    const [, name, index, encoded] = match;
    (pieces[name] = pieces[name] || []).push({ index: Number(index || 0), encoded: !!encoded, raw });
  }
  const params = {};
  for (const [name, list] of Object.entries(pieces)) {
    list.sort((a, b) => a.index - b.index);
    let charset = '';
    const bytes = [];
    let plain = '';
    list.forEach((piece, n) => {
      if (!piece.encoded) {
        plain += piece.raw;
        return;
      }
      let data = piece.raw;
      if (n === 0) {
        const quote = /^([^']*)'[^']*'(.*)$/.exec(data);
        if (quote) {
          charset = quote[1];
          data = quote[2];
        }
      }
      bytes.push(Buffer.from(data.replace(/%([0-9A-Fa-f]{2})/g, (all, hex) => String.fromCharCode(parseInt(hex, 16))), 'latin1'));
    });
    params[name] = bytes.length ? decodeBytes(Buffer.concat(bytes), charset) + plain : decodeWords(plain);
  }
  return { value, params };
}

// 'Ravi Kumar <ravi@example.com>, "Shop, Inc" <shop@example.com>' as [{ name, address }]
function parseAddresses(text) {
  const out = [];
  let current = '';
  let quoted = false;
  let angle = false;
  const push = () => {
    const piece = current.trim();
    current = '';
    if (!piece) return;
    const match = /^(.*?)<([^>]*)>\s*$/.exec(piece);
    const address = (match ? match[2] : piece).trim().replace(/^mailto:/i, '');
    if (!address.includes('@')) return;
    const name = match ? decodeWords(match[1].trim().replace(/^"(.*)"$/, '$1').replace(/\\(.)/g, '$1')).trim() : '';
    out.push({ name: name === address ? '' : name, address: address.toLowerCase() });
  };
  for (const char of String(text || '')) {
    if (char === '"' && !angle) quoted = !quoted;
    if (char === '<' && !quoted) angle = true;
    if (char === '>' && !quoted) angle = false;
    // "undisclosed-recipients:;" and other groups: the group's name is not an address
    if (char === ':' && !quoted && !angle) {
      current = '';
      continue;
    }
    if ((char === ',' || char === ';') && !quoted && !angle) {
      push();
      continue;
    }
    current += char;
  }
  push();
  return out;
}

// The message ids in a Message-ID, In-Reply-To or References header
const messageIds = (text) => String(text || '').match(/<[^<>\s]+>/g) || [];

// ---- The body ----

// Where the headers end: the first empty line
function splitHead(buffer) {
  const text = buffer.toString('latin1');
  if (/^\r?\n/.test(text)) return { head: buffer.subarray(0, 0), body: buffer.subarray(text[0] === '\r' ? 2 : 1) };
  const crlf = text.indexOf('\r\n\r\n');
  const lf = text.indexOf('\n\n');
  if (crlf < 0 && lf < 0) return { head: buffer, body: buffer.subarray(buffer.length) };
  if (lf < 0 || (crlf >= 0 && crlf < lf)) return { head: buffer.subarray(0, crlf), body: buffer.subarray(crlf + 4) };
  return { head: buffer.subarray(0, lf), body: buffer.subarray(lf + 2) };
}

// The parts of a multipart body, between its boundary lines
function splitMultipart(body, boundary) {
  const text = body.toString('latin1');
  const line = `--${boundary}`;
  const parts = [];
  let start = -1;
  let from = 0;
  for (;;) {
    const at = text.indexOf(line, from);
    if (at < 0) break;
    const after = text[at + line.length];
    // A boundary line starts a line and is followed by nothing but "--", spaces or the line's end
    if ((at > 0 && text[at - 1] !== '\n') || (after !== undefined && !/[-\r\n \t]/.test(after))) {
      from = at + line.length;
      continue;
    }
    if (start >= 0) {
      let end = at;
      if (text[end - 1] === '\n') end--;
      if (text[end - 1] === '\r') end--;
      parts.push(body.subarray(start, Math.max(start, end)));
    }
    if (text.startsWith('--', at + line.length)) return parts;
    const eol = text.indexOf('\n', at + line.length);
    if (eol < 0) return parts;
    start = eol + 1;
    from = start;
  }
  if (start >= 0 && start < text.length) parts.push(body.subarray(start));
  return parts;
}

function parsePart(buffer, depth = 0) {
  const { head, body } = splitHead(buffer);
  const headers = parseHeaders(head);
  const type = parseParams(first(headers, 'content-type') || 'text/plain; charset=us-ascii');
  if (type.value.startsWith('multipart/') && type.params.boundary && depth < MAX_DEPTH) {
    return { type: type.value, headers, parts: splitMultipart(body, type.params.boundary).map((part) => parsePart(part, depth + 1)) };
  }
  const disposition = parseParams(first(headers, 'content-disposition'));
  return {
    type: type.value || 'text/plain',
    headers,
    charset: type.params.charset,
    content: decodeTransfer(body, first(headers, 'content-transfer-encoding')),
    disposition: disposition.value,
    name: disposition.params.filename || type.params.name || '',
    cid: first(headers, 'content-id').replace(/^\s*<|>\s*$/g, '').trim(),
  };
}

const EXTENSIONS = { 'application/pdf': 'pdf', 'image/jpeg': 'jpg', 'image/png': 'png', 'image/gif': 'gif', 'image/webp': 'webp', 'text/calendar': 'ics', 'message/rfc822': 'eml', 'text/plain': 'txt', 'text/html': 'html' };

// Goes through the parts: the text and HTML to show, and everything else as attachments
function collect(part, out) {
  if (part.parts) {
    for (const child of part.parts) collect(child, out);
    return;
  }
  const attached = part.disposition === 'attachment' || (part.name && part.disposition !== 'inline' && !part.type.startsWith('text/'));
  if (!attached && (part.type === 'text/plain' || part.type === 'text/html')) {
    const text = decodeBytes(part.content, part.charset);
    const key = part.type === 'text/html' ? 'html' : 'text';
    out[key] = out[key] ? `${out[key]}\n${text}` : text;
    return;
  }
  const n = out.attachments.length + 1;
  const subject = part.type === 'message/rfc822' ? decodeWords(first(parseHeaders(splitHead(part.content).head), 'subject')) : '';
  const name = (part.name || (subject ? `${subject}.eml` : `attachment-${n}.${EXTENSIONS[part.type] || 'bin'}`)).replace(/[\\/\r\n\0]/g, '_');
  out.attachments.push({ name, type: part.type, size: part.content.length, content: part.content, cid: part.cid, inline: part.disposition === 'inline' });
}

// Pictures the HTML shows from inside the email (src="cid:..."): put in place, and no longer listed
// as attachments
function embedPictures(html, attachments) {
  let budget = MAX_EMBEDDED;
  const byCid = new Map(attachments.filter((a) => a.cid && a.type.startsWith('image/')).map((a) => [a.cid.toLowerCase(), a]));
  const used = new Set();
  const out = html.replace(/(["'(=]\s*)cid:([^"')\s>]+)/gi, (all, before, id) => {
    let key = id.toLowerCase();
    try { key = decodeURIComponent(key); } catch { /* as it is */ }
    const picture = byCid.get(key);
    if (!picture || picture.size > budget) return all;
    budget -= picture.size;
    used.add(picture);
    return `${before}data:${picture.type};base64,${picture.content.toString('base64')}`;
  });
  return { html: out, attachments: attachments.filter((a) => !used.has(a)) };
}

// ---- HTML to plain text (for quoting an HTML-only email in a reply) ----

const ENTITIES = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“', ndash: '–', mdash: '—', hellip: '…', copy: '©', reg: '®', trade: '™', euro: '€', pound: '£', bull: '•', middot: '·', zwnj: '' };

function decodeEntities(text) {
  return text.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, code) => {
    if (code[0] === '#') {
      const n = code[1] === 'x' || code[1] === 'X' ? parseInt(code.slice(2), 16) : parseInt(code.slice(1), 10);
      try { return String.fromCodePoint(n); } catch { return all; }
    }
    const named = ENTITIES[code.toLowerCase()];
    return named === undefined ? all : named;
  });
}

function htmlToText(html) {
  return decodeEntities(String(html || '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<(script|style|head|title)\b[\s\S]*?<\/\1\s*>/gi, '')
    .replace(/<br\b[^>]*>/gi, '\n')
    .replace(/<li\b[^>]*>/gi, '\n• ')
    .replace(/<\/(p|div|tr|li|h[1-6]|table|blockquote|ul|ol)\s*>/gi, '\n')
    .replace(/<[^>]+>/g, ''))
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n */g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

// ---- The whole email ----

// `raw` is the email's bytes. Attachments keep their content (Buffer) for downloading.
function parseMessage(raw) {
  const root = parsePart(Buffer.isBuffer(raw) ? raw : Buffer.from(String(raw), 'utf8'));
  const headers = root.headers;
  const found = { text: '', html: '', attachments: [] };
  collect(root, found);
  const { html, attachments } = found.html ? embedPictures(found.html, found.attachments) : found;
  const date = new Date(first(headers, 'date'));
  return {
    subject: decodeWords(first(headers, 'subject')).trim(),
    from: parseAddresses(first(headers, 'from'))[0] || null,
    to: parseAddresses((headers.to || []).join(', ')),
    cc: parseAddresses((headers.cc || []).join(', ')),
    replyTo: parseAddresses(first(headers, 'reply-to')),
    date: Number.isNaN(date.getTime()) ? null : date.toISOString(),
    messageId: messageIds(first(headers, 'message-id'))[0] || '',
    references: messageIds(`${first(headers, 'references')} ${first(headers, 'in-reply-to')}`),
    text: found.text.replace(/\r\n?/g, '\n'),
    html,
    attachments,
  };
}

module.exports = { parseMessage, parseHeaders, parseAddresses, parseParams, decodeWords, decodeQuotedPrintable, htmlToText, splitHead, first };
