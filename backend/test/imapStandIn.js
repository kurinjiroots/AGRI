// A stand-in IMAP mail server for the tests (and for trying the sales inbox without a real
// mailbox): enough of RFC 3501 for services/imapClient.js, with the mailbox kept in memory.
//
//   const stand = await startImap({ user, password, folders: { INBOX: [raw, ...], Sent: [] },
//     flags: { INBOX: [['\\Seen'], []] } });   // each email's flags, in the same order
//   stand.port; stand.folders.INBOX.messages; stand.commands; stand.close();
const net = require('net');

function startImap({ user, password, folders = {}, flags = {} } = {}) {
  const boxes = {};
  for (const [name, raws] of Object.entries({ INBOX: [], Sent: [], Spam: [], Trash: [], ...folders })) {
    boxes[name] = { uidValidity: 7001, uidNext: 1, messages: [] };
    raws.forEach((raw, n) => add(name, raw, (flags[name] || [])[n] || []));
  }
  const commands = [];
  const logins = [];

  function add(name, raw, set = []) {
    const box = boxes[name];
    box.messages.push({ uid: box.uidNext++, flags: new Set(set), raw: Buffer.isBuffer(raw) ? raw : Buffer.from(raw, 'utf8'), date: new Date() });
  }

  const special = { Sent: '\\Sent', Spam: '\\Junk', Trash: '\\Trash' };
  const internalDate = (date) => {
    const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const pad = (n) => String(n).padStart(2, '0');
    return `${pad(date.getUTCDate())}-${months[date.getUTCMonth()]}-${date.getUTCFullYear()} ${pad(date.getUTCHours())}:${pad(date.getUTCMinutes())}:${pad(date.getUTCSeconds())} +0000`;
  };
  const headerBlock = (raw) => {
    const text = raw.toString('latin1');
    const end = text.indexOf('\r\n\r\n');
    return end < 0 ? text : text.slice(0, end + 2);
  };
  function headerFields(raw, names) {
    const wanted = names.map((name) => name.toLowerCase());
    const out = [];
    let keep = false;
    for (const line of headerBlock(raw).split('\r\n')) {
      if (/^[ \t]/.test(line)) { if (keep) out.push(line); continue; }
      keep = wanted.includes(line.split(':')[0].trim().toLowerCase());
      if (keep) out.push(line);
    }
    return Buffer.from(`${out.join('\r\n')}\r\n\r\n`, 'latin1');
  }
  const literal = (bytes) => Buffer.concat([Buffer.from(`{${bytes.length}}\r\n`), bytes]);

  // "1,3:5,9" against the uids there are
  function uidSet(text, messages) {
    const max = messages.length ? messages[messages.length - 1].uid : 0;
    const wanted = new Set();
    for (const part of text.split(',')) {
      const [a, b] = part.split(':').map((n) => (n === '*' ? max : Number(n)));
      for (let n = Math.min(a, b ?? a); n <= Math.max(a, b ?? a); n++) wanted.add(n);
    }
    return messages.filter((message) => wanted.has(message.uid));
  }

  const server = net.createServer((socket) => {
    let buffer = Buffer.alloc(0);
    let selected = null;
    let signedIn = false;
    let waiting = null; // a command waiting for its literal, or the login's answer
    const write = (data) => socket.write(data);
    socket.write('* OK [CAPABILITY IMAP4rev1 AUTH=PLAIN] stand-in ready\r\n');

    function run(tag, line, literals) {
      commands.push(line);
      const [verb, ...rest] = line.split(' ');
      const word = verb.toUpperCase();
      const args = rest.join(' ');
      if (word === 'LOGOUT') { write('* BYE see you\r\n'); write(`${tag} OK LOGOUT done\r\n`); socket.end(); return; }
      if (word === 'CAPABILITY') { write('* CAPABILITY IMAP4rev1 AUTH=PLAIN\r\n'); write(`${tag} OK done\r\n`); return; }
      if (word === 'AUTHENTICATE') {
        write('+ \r\n');
        waiting = { login: tag };
        return;
      }
      if (!signedIn) { write(`${tag} NO not signed in\r\n`); return; }
      if (word === 'LIST') {
        for (const name of Object.keys(boxes)) write(`* LIST (\\HasNoChildren${special[name] ? ` ${special[name]}` : ''}) "/" "${name}"\r\n`);
        write(`${tag} OK LIST done\r\n`);
        return;
      }
      if (word === 'SELECT' || word === 'EXAMINE') {
        const name = literals[0] ? literals[0].toString() : args.replace(/^"|"$/g, '');
        const box = boxes[name];
        if (!box) { write(`${tag} NO no such folder\r\n`); return; }
        selected = name;
        write(`* ${box.messages.length} EXISTS\r\n* OK [UIDVALIDITY ${box.uidValidity}] UIDs valid\r\n* OK [UIDNEXT ${box.uidNext}] next\r\n`);
        write(`${tag} OK [READ-WRITE] SELECT done\r\n`);
        return;
      }
      if (word === 'APPEND') {
        const name = (/^"([^"]+)"/.exec(args) || [])[1];
        if (!boxes[name]) { write(`${tag} NO [TRYCREATE] no such folder\r\n`); return; }
        add(name, literals[0], /\\Seen/i.test(args) ? ['\\Seen'] : []);
        write(`${tag} OK APPEND done\r\n`);
        return;
      }
      if (word === 'UID') {
        const box = selected && boxes[selected];
        if (!box) { write(`${tag} BAD nothing selected\r\n`); return; }
        const [sub, ...more] = args.split(' ');
        const what = sub.toUpperCase();
        if (what === 'SEARCH') {
          const query = more.join(' ');
          let found = box.messages;
          if (/UNSEEN/i.test(query)) found = found.filter((message) => !message.flags.has('\\Seen'));
          const text = /TEXT "((?:[^"\\]|\\.)*)"/i.exec(query);
          const words = text ? text[1].replace(/\\(.)/g, '$1') : literals[0] ? literals[0].toString('utf8') : null;
          if (words !== null) found = found.filter((message) => message.raw.toString('utf8').toLowerCase().includes(words.toLowerCase()));
          write(`* SEARCH${found.map((message) => ` ${message.uid}`).join('')}\r\n`);
          write(`${tag} OK SEARCH done\r\n`);
          return;
        }
        if (what === 'FETCH') {
          const items = more.slice(1).join(' ');
          const fields = /HEADER\.FIELDS \(([^)]*)\)/i.exec(items);
          for (const message of uidSet(more[0], box.messages)) {
            const parts = [Buffer.from(`* ${box.messages.indexOf(message) + 1} FETCH (UID ${message.uid} FLAGS (${[...message.flags].join(' ')})`)];
            if (/INTERNALDATE/i.test(items)) parts.push(Buffer.from(` INTERNALDATE "${internalDate(message.date)}"`));
            if (/RFC822\.SIZE/i.test(items)) parts.push(Buffer.from(` RFC822.SIZE ${message.raw.length}`));
            if (fields) parts.push(Buffer.from(` BODY[HEADER.FIELDS (${fields[1].toUpperCase()})] `), literal(headerFields(message.raw, fields[1].split(' '))));
            else if (/BODY(\.PEEK)?\[\]/i.test(items)) parts.push(Buffer.from(' BODY[] '), literal(message.raw));
            parts.push(Buffer.from(')\r\n'));
            write(Buffer.concat(parts));
          }
          write(`${tag} OK FETCH done\r\n`);
          return;
        }
        if (what === 'STORE') {
          const change = more[1].toUpperCase();
          const named = (/\(([^)]*)\)/.exec(more.slice(2).join(' ')) || [])[1].split(' ').filter(Boolean);
          for (const message of uidSet(more[0], box.messages)) {
            for (const flag of named) {
              if (change.startsWith('+')) message.flags.add(flag);
              else message.flags.delete(flag);
            }
          }
          write(`${tag} OK STORE done\r\n`);
          return;
        }
      }
      write(`${tag} BAD unknown command\r\n`);
    }

    // Commands arrive as lines; a line ending in {n} is followed by n bytes once told to go on
    let pendingLine = null;
    socket.on('data', (chunk) => {
      buffer = Buffer.concat([buffer, chunk]);
      for (;;) {
        if (pendingLine && pendingLine.need) {
          if (buffer.length < pendingLine.need) return;
          pendingLine.literals.push(buffer.subarray(0, pendingLine.need));
          buffer = buffer.subarray(pendingLine.need);
          pendingLine.need = 0;
        }
        const eol = buffer.indexOf('\r\n');
        if (eol < 0) return;
        const line = buffer.toString('utf8', 0, eol);
        buffer = buffer.subarray(eol + 2);
        if (waiting && waiting.login) {
          const tag = waiting.login;
          waiting = null;
          const [, name, secret] = Buffer.from(line, 'base64').toString('utf8').split('\0');
          logins.push(name);
          signedIn = name === user && secret === password;
          write(signedIn ? `${tag} OK signed in\r\n` : `${tag} NO [AUTHENTICATIONFAILED] Invalid credentials\r\n`);
          continue;
        }
        const size = /\{(\d+)\}$/.exec(line);
        if (pendingLine) pendingLine.text += line;
        else pendingLine = { text: line, literals: [] };
        if (size) {
          pendingLine.text = pendingLine.text.replace(/\{\d+\}$/, '');
          pendingLine.need = Number(size[1]);
          write('+ go on\r\n');
          continue;
        }
        const whole = pendingLine;
        pendingLine = null;
        const space = whole.text.indexOf(' ');
        run(whole.text.slice(0, space), whole.text.slice(space + 1).trim(), whole.literals);
      }
    });
    socket.on('error', () => {});
  });

  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => resolve({
      port: server.address().port, folders: boxes, commands, logins, add,
      close: () => new Promise((done) => { server.close(done); }),
    }));
  });
}

module.exports = { startImap };
