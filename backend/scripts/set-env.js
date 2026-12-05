// Writes settings into backend/.env. The deploy (.github/workflows/deploy.yml) uses it to put
// settings kept as GitHub secrets on the server: the mailbox for emails, the WhatsApp Cloud API,
// Shiprocket and the Razorpay keys. Reads lines "KEY BASE64-VALUE" from its input; each KEY's line in .env is
// replaced (or added at the end), everything else in the file is kept. It prints the names of the
// settings it wrote, never their values. (ENV_FILE names another file, for the tests.)
const fs = require('fs');
const path = require('path');

const FILE = process.env.ENV_FILE || path.join(__dirname, '..', '.env');
// Only these can be written this way
const ALLOWED = new Set([
  'SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM',
  'SMTP_OFFERS_USER', 'SMTP_OFFERS_PASSWORD', 'MAIL_OFFERS_FROM',
  'SALES_MAIL_USER', 'SALES_MAIL_PASSWORD', 'IMAP_HOST', 'IMAP_PORT',
  'WHATSAPP_TOKEN', 'WHATSAPP_PHONE_NUMBER_ID', 'WHATSAPP_TEMPLATE_LANG',
  'SHIPROCKET_EMAIL', 'SHIPROCKET_PASSWORD', 'SHIPROCKET_MODE',
  'RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET',
  'RAZORPAY_TEST_KEY_ID', 'RAZORPAY_TEST_KEY_SECRET', 'RAZORPAY_LIVE_KEY_ID', 'RAZORPAY_LIVE_KEY_SECRET',
]);

// A value in quotes .env keeps whole (unquoted, everything from a # on would be dropped)
function quoted(value) {
  if (!value.includes("'")) return `'${value}'`;
  if (!value.includes('"') && !value.includes('\\')) return `"${value}"`;
  if (!value.includes('`')) return `\`${value}\``;
  return null;
}

let input = '';
process.stdin.on('data', (chunk) => { input += chunk; }).on('end', () => {
  const values = new Map();
  for (const line of input.split(/\r?\n/)) {
    const [key, encoded = ''] = line.trim().split(/\s+/);
    if (!key) continue;
    if (!ALLOWED.has(key)) {
      console.error(`${key} is not a setting this can write`);
      process.exitCode = 1;
      continue;
    }
    const value = Buffer.from(encoded, 'base64').toString('utf8').trim();
    if (/[\r\n]/.test(value) || quoted(value) === null) {
      console.error(`${key} has a line break or every kind of quote in it, so it was not written`);
      process.exitCode = 1;
      continue;
    }
    values.set(key, value);
  }
  if (!values.size) {
    console.log('No settings to write');
    return;
  }
  const before = fs.existsSync(FILE) ? fs.readFileSync(FILE, 'utf8') : '';
  const kept = before.split(/\r?\n/).filter((line) => {
    const found = line.match(/^\s*(?:export\s+)?([\w.-]+)\s*=/);
    return !(found && values.has(found[1]));
  });
  while (kept.length && kept[kept.length - 1].trim() === '') kept.pop();
  const after = `${[...kept, ...[...values].map(([key, value]) => `${key}=${quoted(value)}`)].join('\n')}\n`;
  const names = [...values.keys()].join(', ');
  if (after === before) {
    console.log(`backend/.env already has these: ${names}`);
    return;
  }
  // The file as it was, in case a setting has to be put back by hand
  if (before) fs.writeFileSync(`${FILE}.before-secrets`, before, { mode: 0o600 });
  fs.writeFileSync(FILE, after, { mode: 0o600 });
  console.log(`Set in backend/.env: ${names}`);
});
