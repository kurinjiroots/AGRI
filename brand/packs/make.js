// Makes the Kurinji Roots stand-up pouch artwork (pack.html, pack.js, products.js): for each
// product and size a PDF for the printer (page 1 the front, page 2 the back, each the pouch face
// with 3 mm of bleed all round, text and drawings as vectors) and a PNG proof of both faces with
// the trim (red), the safe area (cyan) and the zip (dashed) marked.
//
//   node brand/packs/make.js                        every product, every size, into brand/packs/print/
//   node brand/packs/make.js hills-black-pepper     one product's sizes
//   node brand/packs/make.js --out <folder>
//   node brand/packs/make.js --fronts                instead, the front of each product's 250 g pouch (or
//                                                    its first size) as a picture, trimmed, 1400 px tall, its
//                                                    net weight and any words still to come left off, into
//                                                    <out>/fronts/ (for the videos' endings: brand/reels/promo.js)
//   node brand/packs/make.js --poster [6x2 8x3]      instead, the shop name board (brand/poster/poster.html) at
//                                                    each size in feet, wide × tall (6x2 if none), into <out>/poster/:
//                                                    a PDF at its full size, a 100 dpi JPG for the flex printer,
//                                                    a small preview
//   node brand/packs/make.js --jars [keys]           instead, each product's PET jar with its gold cap (jar.html), the
//                                                    product showing through and the label wrapped round, 2000 px
//                                                    square, into <out>/jars/: a PNG on a clear ground and a JPG
//                                                    on the brand's cream; and all the jars together
//   node brand/packs/make.js --covers [keys]         instead, each product's cover for the marketplaces (Meesho's first
//                                                    picture): its jar on white, 2000 px square, and the same with
//                                                    the product spilled in front, into <out>/covers/; no words but
//                                                    the label's own
//   node brand/packs/make.js --card ["Name" "Title"] instead, the visiting card (brand/card/card.html), 3.5 × 2 in, in
//                     [--style arch|ivory]         each style (or the one named), the shop's or with a person's
//                                                    name and title on it, into <out>/card/:
//                                                    a PDF (front, back, 3 mm bleed), each side as a 600 dpi JPG with
//                                                    its bleed, a proof with the trim and safe area, and a preview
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
const only = args.filter((a, i) => !a.startsWith('--') && !['--out', '--style'].includes(args[i - 1]));
const FRONTS = args.includes('--fronts');
const POSTER = args.includes('--poster');
const JARS = args.includes('--jars');
const COVERS = args.includes('--covers');
const CARD = args.includes('--card');
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));

const FOLDERS = {
  '/packs/': __dirname,
  '/brand/': path.join(ROOT, 'brand'),
  '/fonts/': path.join(ROOT, 'brand', 'source', 'node_modules', '@fontsource'),
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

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
  // Chrome may still be writing the file (on Windows, locked): read it again until it can be
  let port = null;
  for (let i = 0; i < 50 && !port; i++) {
    try { port = fs.readFileSync(portFile, 'utf8').split('\n')[0] || null; } catch { /* still being written */ }
    if (!port) await sleep(100);
  }
  if (!port) throw new Error('Chrome did not start');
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

// The front of a pouch, trimmed (no bleed), 1400 px tall, as a PNG
async function front(page, base, key, size) {
  const name = `kurinji-roots-front-${key}`;
  await page.send('Emulation.clearDeviceMetricsOverride');
  await page.send('Page.navigate', { url: `${base}/packs/pack.html?product=${encodeURIComponent(key)}&size=${encodeURIComponent(size)}&video=1` });
  for (let i = 0; i < 100; i++) {
    await sleep(100);
    const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify(window.packDone ? { done: window.packDone, box: document.querySelector(".panel.front").getBoundingClientRect() } : null)', returnByValue: true });
    const shown = JSON.parse(result.value);
    if (shown?.done.error) throw new Error(`${name}: ${shown.done.error}`);
    if (shown) {
      const bleed = (3 * 96) / 25.4;
      const { x, y, width, height } = shown.box;
      const clip = { x: x + bleed, y: y + bleed, width: width - 2 * bleed, height: height - 2 * bleed };
      const { data } = await page.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: true, clip: { ...clip, scale: 1400 / clip.height } });
      fs.writeFileSync(path.join(OUT, 'fronts', `${name}.png`), Buffer.from(data, 'base64'));
      return console.log(`  fronts/${name}.png`);
    }
  }
  throw new Error(`${name}: the page did not finish`);
}

// The shop board at a size in feet (e.g. 6x2): the PDF at that size, then the JPGs (CSS draws 96 px
// to the inch; the preview 2304 px wide)
async function poster(page, base, size) {
  if (!/^\d+(\.\d+)?x\d+(\.\d+)?$/.test(size)) throw new Error(`"${size}" is not a size in feet such as 6x2`);
  const name = `kurinji-roots-shop-board-${size}ft`;
  await page.send('Emulation.clearDeviceMetricsOverride');
  await page.send('Page.navigate', { url: `${base}/brand/poster/poster.html?size=${size}` });
  let box = null;
  for (let i = 0; i < 100 && !box; i++) {
    await sleep(100);
    const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify(window.posterDone ? { done: window.posterDone, box: document.querySelector(".sheet").getBoundingClientRect() } : null)', returnByValue: true });
    const shown = JSON.parse(result.value);
    if (shown?.done.error) throw new Error(`${name}: ${shown.done.error}`);
    box = shown?.box || null;
  }
  if (!box) throw new Error(`${name}: the page did not finish`);
  const { data: pdf } = await page.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  fs.writeFileSync(path.join(OUT, 'poster', `${name}.pdf`), Buffer.from(pdf, 'base64'));
  console.log(`  poster/${name}.pdf`);
  for (const [scale, end] of [[100 / 96, ''], [2304 / box.width, '-preview']]) {
    const clip = { x: box.x, y: box.y, width: box.width, height: box.height, scale };
    const { data } = await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 92, captureBeyondViewport: true, clip });
    fs.writeFileSync(path.join(OUT, 'poster', `${name}${end}.jpg`), Buffer.from(data, 'base64'));
    console.log(`  poster/${name}${end}.jpg`);
  }
}

// A jar picture (jar.html): taken at twice its size, as a PNG on a clear ground or a JPG
async function jarShot(page, url, file, { clear = false, dir = 'jars', size = 0 } = {}) {
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
  await page.send('Emulation.setDefaultBackgroundColorOverride', clear ? { color: { r: 0, g: 0, b: 0, a: 0 } } : {});
  await page.send('Page.navigate', { url });
  let box = null;
  for (let i = 0; i < 600 && !box; i++) {
    await sleep(100);
    const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify(window.jarDone || null)', returnByValue: true });
    box = JSON.parse(result.value);
    if (box?.error) throw new Error(`${file}: ${box.error}`);
  }
  if (!box) throw new Error(`${file}: the page did not finish`);
  const format = file.endsWith('.png') ? 'png' : 'jpeg';
  const { data } = await page.send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 92 } : {}), captureBeyondViewport: true, clip: { ...box, scale: size ? size / box.width : 2 } });
  fs.writeFileSync(path.join(OUT, dir, file), Buffer.from(data, 'base64'));
  console.log(`  ${dir}/${file}`);
}

// The visiting card, the shop's or with a person's name and title: the PDF (each side a page with its
// bleed), each side as a 600 dpi JPG with its bleed, a proof of both with the guides, and a preview
async function card(page, base, style, [name, title] = []) {
  const file = `kurinji-roots-visiting-card-${style}${name ? `-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')}` : ''}`;
  const query = `style=${style}&${name ? `name=${encodeURIComponent(name)}&title=${encodeURIComponent(title || '')}&` : ''}`;
  const load = async (more) => {
    await page.send('Page.navigate', { url: `${base}/brand/card/card.html?${query}${more}` });
    for (let i = 0; i < 100; i++) {
      await sleep(100);
      const { result } = await page.send('Runtime.evaluate', { expression: 'JSON.stringify(window.cardDone || null)', returnByValue: true });
      const done = JSON.parse(result.value);
      if (done?.error) throw new Error(`${file}: ${done.error}`);
      if (done) return done;
    }
    throw new Error(`${file}: the page did not finish`);
  };
  const shot = async (clip, scale, format, out) => {
    const { data } = await page.send('Page.captureScreenshot', { format, ...(format === 'jpeg' ? { quality: 95 } : {}), captureBeyondViewport: true, clip: { ...clip, scale } });
    fs.writeFileSync(path.join(OUT, 'card', out), Buffer.from(data, 'base64'));
    console.log(`  card/${out}`);
  };
  await page.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 1100, deviceScaleFactor: 1, mobile: false });
  const done = await load('');
  const { data: pdf } = await page.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true, marginTop: 0, marginBottom: 0, marginLeft: 0, marginRight: 0 });
  fs.writeFileSync(path.join(OUT, 'card', `${file}.pdf`), Buffer.from(pdf, 'base64'));
  console.log(`  card/${file}.pdf${done.fits ? '' : `  (too long for its room: ${done.tooLong.join(', ')})`}`);
  for (const [i, side] of ['front', 'back'].entries()) await shot(done.boxes[i], 600 / 96, 'jpeg', `${file}-${side}.jpg`);
  const guided = await load('guides=1');
  const [a, b] = guided.boxes;
  await shot({ x: a.x - 20, y: a.y - 20, width: b.x + b.width - a.x + 40, height: a.height + 40 }, 4, 'png', `${file}-proof.png`);
  const mock = await load('view=mockup');
  await shot(mock.box, 1.5, 'jpeg', `${file}-preview.jpg`);
}

async function main() {
  if (!CHROME) throw new Error('Google Chrome was not found: set CHROME to the path of chrome.exe');
  if (!fs.existsSync(FOLDERS['/fonts/'])) throw new Error('The brand fonts are missing: run "npm install" in brand/source first');
  fs.mkdirSync(path.join(OUT, CARD ? 'card' : COVERS ? 'covers' : POSTER ? 'poster' : JARS ? 'jars' : FRONTS ? 'fronts' : 'proofs'), { recursive: true });
  const { PRODUCTS } = await import(pathToFileURL(path.join(__dirname, 'products.js')).href);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const page = await openChrome();
  try {
    await page.send('Page.enable');
    await page.send('Runtime.enable');
    const base = `http://127.0.0.1:${server.address().port}`;
    if (CARD) {
      for (const style of option('--style') ? [option('--style')] : ['arch', 'ivory']) {
        console.log(`The visiting card, ${style}${only.length ? `, ${only[0]}` : ''}`);
        await card(page, base, style, only);
      }
      return console.log(`Done: ${OUT}`);
    }
    if (POSTER) {
      for (const size of only.length ? only : ['6x2']) {
        console.log(`The shop board, ${size.replace('x', ' × ')} ft`);
        await poster(page, base, size);
      }
      return console.log(`Done: ${OUT}`);
    }
    if (COVERS) {
      for (const [key, product] of Object.entries(PRODUCTS)) {
        if (product.common || (only.length && !only.includes(key))) continue;
        console.log(product.name);
        await jarShot(page, `${base}/packs/jar.html?product=${key}&cover=1`, `kurinji-roots-cover-${key}.jpg`, { dir: 'covers', size: 2000 });
        await jarShot(page, `${base}/packs/jar.html?product=${key}&cover=spill`, `kurinji-roots-cover-${key}-spill.jpg`, { dir: 'covers', size: 2000 });
      }
      return console.log(`Done: ${OUT}`);
    }
    if (JARS) {
      for (const [key, product] of Object.entries(PRODUCTS)) {
        if (product.common || (only.length && !only.includes(key))) continue;
        console.log(product.name);
        await jarShot(page, `${base}/packs/jar.html?product=${key}`, `kurinji-roots-jar-${key}.png`, { clear: true });
        await jarShot(page, `${base}/packs/jar.html?product=${key}&bg=1`, `kurinji-roots-jar-${key}.jpg`);
      }
      if (!only.length) {
        console.log('All the jars together');
        await jarShot(page, `${base}/packs/jar.html?group=1`, 'kurinji-roots-jars.jpg');
      }
      return console.log(`Done: ${OUT}`);
    }
    for (const [key, product] of Object.entries(PRODUCTS)) {
      if (only.length && !only.includes(key)) continue;
      if (FRONTS && product.common) continue;
      console.log(product.name);
      if (FRONTS) await front(page, base, key, product.sizes.includes('250 g') ? '250 g' : product.sizes[0]);
      else for (const size of product.sizes) await render(page, base, key, size);
    }
    console.log(`Done: ${OUT}`);
  } finally {
    page.close();
    server.close();
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
