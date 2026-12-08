// Makes the Kurinji Roots stand-up pouch artwork (pack.html, pack.js, products.js): for each
// product and size a PDF for the printer (page 1 the front, page 2 the back, each the pouch face
// with 3 mm of bleed all round, text and drawings as vectors) and a PNG proof of both faces with
// the trim (red), the safe area (cyan) and the zip (dashed) marked.
//
//   node brand/packs/make.js                        every product, every size, into brand/packs/print/
//   node brand/packs/make.js nilgiris-black-pepper  one product's sizes
//   node brand/packs/make.js --out <folder>
//
// Nothing to install: it uses Google Chrome (or CHROME=<path to chrome.exe>) and the brand's fonts
// (brand/source: npm install there once). Words in [brackets] in products.js are not known yet and
// print in magenta: fill them in before sending the PDFs to print.
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const OUT = path.resolve(option('--out') || path.join(__dirname, 'print'));
const only = args.filter((a, i) => !a.startsWith('--') && args[i - 1] !== '--out');
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));

const FOLDERS = {
  '/packs/': __dirname,
  '/brand/': path.join(ROOT, 'brand'),
  '/fonts/': path.join(ROOT, 'brand', 'source', 'node_modules', '@fontsource'),
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const prefix = Object.keys(FOLDERS).find((p) => url.pathname.startsWith(p));
  if (!prefix) return res.writeHead(404).end();
  const base = FOLDERS[prefix];
  const file = path.resolve(base, decodeURIComponent(url.pathname.slice(prefix.length)));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  return fs.createReadStream(file).pipe(res);
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Chrome without a window, and a connection to its page through the DevTools protocol
async function openChrome() {
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-packs-'));
  const chrome = spawn(CHROME, ['--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--remote-debugging-port=0', 'about:blank'], { stdio: 'ignore' });
  const portFile = path.join(profile, 'DevToolsActivePort');
  for (let i = 0; i < 100 && !fs.existsSync(portFile); i++) await sleep(100);
  const port = fs.readFileSync(portFile, 'utf8').split('\n')[0];
  let target;
  for (let i = 0; i < 50 && !target; i++) {
    try { target = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).find((t) => t.type === 'page'); } catch { await sleep(100); }
  }
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve) => { ws.onopen = resolve; });
  let id = 0;
  const pending = new Map();
  ws.onmessage = (m) => {
    const msg = JSON.parse(m.data);
    if (pending.has(msg.id)) {
      const { resolve, reject } = pending.get(msg.id);
      pending.delete(msg.id);
      if (msg.error) reject(new Error(msg.error.message)); else resolve(msg.result);
    }
  };
  const send = (method, params = {}) => new Promise((resolve, reject) => { const n = ++id; pending.set(n, { resolve, reject }); ws.send(JSON.stringify({ id: n, method, params })); });
  const close = () => {
    ws.close();
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
      else chrome.kill();
    } catch { /* already gone */ }
    setTimeout(() => { try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* the system's temp folder clears it */ } }, 1500);
  };
  return { send, close };
}

async function render(page, base, key, size) {
  const name = `kurinji-roots-pouch-${key}-${size.replace(/\s+/g, '')}`;
  const load = async (guides) => {
    await page.send('Page.navigate', { url: `${base}/packs/pack.html?product=${encodeURIComponent(key)}&size=${encodeURIComponent(size)}&guides=${guides ? 1 : 0}` });
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify(window.packDone || null)', returnByValue: true });
      const done = JSON.parse(result.value);
      if (done) {
        if (done.error) throw new Error(`${name}: ${done.error}`);
        return done;
      }
    }
    throw new Error(`${name}: the page did not finish`);
  };
  // The PDF, without the guides
  await page.send('Emulation.clearDeviceMetricsOverride');
  const done = await load(false);
  const { data: pdf } = await page.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  fs.writeFileSync(path.join(OUT, `${name}.pdf`), Buffer.from(pdf, 'base64'));
  // The proof, with them
  await page.send('Emulation.setDeviceMetricsOverride', { width: done.width, height: done.height, deviceScaleFactor: 2, mobile: false });
  const shown = await load(true);
  const { data: png } = await page.send('Page.captureScreenshot', { format: 'png', clip: { x: 0, y: 0, width: shown.width, height: shown.height, scale: 1 } });
  fs.writeFileSync(path.join(OUT, 'proofs', `${name}.png`), Buffer.from(png, 'base64'));
  console.log(`  ${name}.pdf${done.fits ? '' : '  (the back is too full: shorten its words)'}`);
}

async function main() {
  if (!CHROME) throw new Error('Google Chrome was not found: set CHROME to the path of chrome.exe');
  if (!fs.existsSync(FOLDERS['/fonts/'])) throw new Error('The brand fonts are missing: run "npm install" in brand/source first');
  fs.mkdirSync(path.join(OUT, 'proofs'), { recursive: true });
  const { PRODUCTS } = await import(pathToFileURL(path.join(__dirname, 'products.js')).href);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await openChrome();
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    const base = `http://127.0.0.1:${server.address().port}`;
    for (const [key, product] of Object.entries(PRODUCTS)) {
      if (only.length && !only.includes(key)) continue;
      console.log(product.name);
      for (const size of product.sizes) await render(page, base, key, size);
    }
    console.log(`Done: ${OUT}`);
  } finally {
    page.close();
    server.close();
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
