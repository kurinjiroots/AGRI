// Makes the Kurinji Roots reels (reel.js): for each shop a 15-second intro reel, its cover picture,
// and a 4-second logo intro to start other reels with. 1080 × 1920, 30 frames a second, MP4.
//
//   node brand/reels/make.js                 all of them, into brand/reels/videos/
//   node brand/reels/make.js hills           one shop's (hills or agro)
//   node brand/reels/make.js --stills 2,6,14 --out <folder>   pictures of those moments only
//   node brand/reels/make.js --launch        the online launch pictures (launch.js) for each shop, JPG:
//                                            a feed post (1080 × 1350), a story (1080 × 1920) and a
//                                            home page banner (2304 × 1158); --sizes banner for some only
//   node brand/reels/make.js --covers hills  a cover picture (cover.js, 1080 × 1080 JPG) for each product
//                                            the live shop lists, with its sizes and prices as they are
//                                            there now, into videos/covers/
//   node brand/reels/make.js --promos [product...]  the ending of each product's video (promo.js): a
//                                            5-second launch promo (MP4) and its last frame (JPG), into
//                                            videos/promos/; the products of brand/packs/products.js, their
//                                            pouch fronts made first by node brand/packs/make.js --fronts;
//                                            with --stills 1,2 --out <folder>: pictures of those moments only
//   node brand/reels/make.js --youtube       the launch video for YouTube (youtube.js): 1920 × 1080, about
//                                            42 s, MP4, and its thumbnail (1280 × 720 JPG), into videos/;
//                                            the pouch fronts made first, as for --promos (--stills works here too)
//
// Nothing to install: it uses Google Chrome (or CHROME=<path to chrome.exe>), which draws the reel
// and encodes it frame by frame, and the brand's own logo files and fonts (brand/source, npm install there once).
const fs = require('fs');
const os = require('os');
const path = require('path');
const http = require('http');
const { spawn, execFileSync } = require('child_process');
const { pathToFileURL } = require('url');

const ROOT = path.resolve(__dirname, '..', '..');
const args = process.argv.slice(2);
const option = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const OUT = path.resolve(option('--out') || path.join(__dirname, 'videos', ['covers', 'promos'].find((kind) => args.includes(`--${kind}`)) || ''));
const stills = option('--stills');
const shops = ['hills', 'agro'].filter((shop) => !args.some((a) => a === 'hills' || a === 'agro') || args.includes(shop));
const CHROME = process.env.CHROME || ['C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome'].find((p) => fs.existsSync(p));

// What the page may read: the reel itself, the logo files and the fonts
const FOLDERS = {
  '/reels/': __dirname,
  '/brand/': path.join(ROOT, 'brand'),
  '/fonts/': path.join(ROOT, 'brand', 'source', 'node_modules', '@fontsource'),
};
const TYPES = {
  '.html': 'text/html', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.woff2': 'font/woff2',
  '.json': 'application/json', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp',
};

// The products a live shop lists, with its phone number, and their photos, for the covers: put in a
// folder of their own, which the page reads as /photos/ (products.json and the photos)
const SITES = { hills: 'kurinjiroots.com', agro: 'agro.kurinjiroots.com' };
async function liveProducts(shop) {
  const site = `https://${SITES[shop]}`;
  const get = async (url, as) => {
    const res = await fetch(url, { headers: { 'X-Requested-With': 'fetch', 'X-Store': shop, 'User-Agent': 'kurinji-covers' } });
    if (!res.ok) throw new Error(`${url}: ${res.status}`);
    return as === 'bytes' ? Buffer.from(await res.arrayBuffer()) : res.json();
  };
  const list = await get(`${site}/api/products?limit=100`);
  const rows = Array.isArray(list) ? list : list.rows || list.products || [];
  const store = await get(`${site}/api/store`);
  const settings = store.settings || store;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-covers-'));
  const products = [];
  for (const p of rows) {
    const image = p.image || (p.images || [])[0];
    const photo = image && /^[\w.-]+$/.test(image) ? image : null;
    if (photo) fs.writeFileSync(path.join(dir, photo), await get(`${site}/uploads/${encodeURIComponent(photo)}`, 'bytes'));
    products.push({
      id: p.id, slug: p.slug, name: p.name, category: p.category_name, price: p.price, mrp: p.mrp, unit: p.unit, photo,
      variants: (p.variants || []).map(({ label, price, mrp }) => ({ label, price, mrp })),
    });
  }
  // A ten-digit number in two fives, as it is said
  const phone = String(settings.contact_phone || '').replace(/^(\d{5})(\d{5})$/, '$1 $2');
  fs.writeFileSync(path.join(dir, 'products.json'), JSON.stringify({ products, phone }));
  return { dir, products };
}

const waiting = new Map();

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/save') {
    const name = url.searchParams.get('name') || '';
    if (!/^[\w.-]+$/.test(name)) return res.writeHead(400).end();
    const parts = [];
    req.on('data', (chunk) => parts.push(chunk));
    req.on('end', () => {
      fs.writeFileSync(path.join(OUT, name), Buffer.concat(parts));
      console.log(`  saved ${name} (${(Buffer.concat(parts).length / 1048576).toFixed(1)} MB)`);
      res.writeHead(200).end();
    });
    return undefined;
  }
  if (url.pathname === '/done') {
    const job = waiting.get(url.searchParams.get('job'));
    if (job) job(url.searchParams.get('error'));
    return res.writeHead(200).end();
  }
  const prefix = Object.keys(FOLDERS).find((p) => url.pathname.startsWith(p));
  if (!prefix) return res.writeHead(404).end();
  const base = FOLDERS[prefix];
  const file = path.resolve(base, decodeURIComponent(url.pathname.slice(prefix.length)));
  if (!file.startsWith(base + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' });
  return fs.createReadStream(file).pipe(res);
});

// Opens the page in a Chrome of its own (its own profile, no window) and waits for it to finish
let jobs = 0;
function runPage(query, seconds, page = 'reel.html') {
  const id = String(++jobs);
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kurinji-reels-'));
  const chrome = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--mute-audio',
    '--autoplay-policy=no-user-gesture-required', '--disable-background-timer-throttling', '--disable-renderer-backgrounding',
    '--disable-backgrounding-occluded-windows', '--window-size=600,1000',
    `http://127.0.0.1:${server.address().port}/reels/${page}?${query}&job=${id}`,
  ], { stdio: 'ignore' });
  const stop = () => {
    try {
      if (process.platform === 'win32') execFileSync('taskkill', ['/pid', String(chrome.pid), '/T', '/F'], { stdio: 'ignore' });
      else chrome.kill();
    } catch { /* already gone */ }
    // Chrome's helpers can hold a file there for a moment after it closes
    setTimeout(() => {
      try { fs.rmSync(profile, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch { /* the system's temp folder clears it */ }
    }, 1500);
  };
  return new Promise((resolve, reject) => {
    // Encoding takes longer than the video lasts, the larger the picture the longer
    const timer = setTimeout(() => { waiting.delete(id); stop(); reject(new Error(`${query}: no answer from Chrome`)); }, (seconds * 5 + 60) * 1000);
    waiting.set(id, (error) => {
      clearTimeout(timer);
      waiting.delete(id);
      stop();
      if (error) reject(new Error(`${query}: ${error}`));
      else resolve();
    });
  });
}

async function main() {
  if (!CHROME) throw new Error('Google Chrome was not found: set CHROME to the path of chrome.exe');
  if (!fs.existsSync(FOLDERS['/fonts/'])) throw new Error('The brand fonts are missing: run "npm install" in brand/source first');
  fs.mkdirSync(OUT, { recursive: true });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  try {
    if (args.includes('--youtube')) {
      if (stills) {
        for (const at of stills.split(',')) await runPage(`at=${at}&out=youtube-${String(at).replace('.', '_')}s.png`, 5, 'youtube.html');
      } else {
        console.log('The launch video for YouTube (about 42 s, 1920 × 1080)');
        await runPage('video=youtube', 42, 'youtube.html');
      }
      console.log(`Done: ${OUT}`);
      return;
    }
    if (args.includes('--promos')) {
      const { PRODUCTS } = await import(pathToFileURL(path.join(ROOT, 'brand', 'packs', 'products.js')).href);
      const picked = args.filter((a) => PRODUCTS[a]);
      for (const [key, product] of Object.entries(PRODUCTS)) {
        if (product.common || (picked.length && !picked.includes(key))) continue;
        if (stills) {
          for (const at of stills.split(',')) await runPage(`product=${key}&at=${at}&out=${key}-${String(at).replace('.', '_')}s.png`, 5, 'promo.html');
          continue;
        }
        console.log(`${product.name}: the launch promo (5 s, 150 frames)`);
        await runPage(`product=${key}`, 5, 'promo.html');
      }
      console.log(`Done: ${OUT}`);
      return;
    }
    for (const shop of shops) {
      if (args.includes('--covers')) {
        const { dir, products } = await liveProducts(shop);
        console.log(`${shop}: a cover for each of its ${products.length} products`);
        FOLDERS['/photos/'] = dir;
        try {
          for (const product of products) await runPage(`shop=${shop}&id=${product.id}`, 5, 'cover.html');
        } finally {
          delete FOLDERS['/photos/'];
          fs.rmSync(dir, { recursive: true, force: true });
        }
        continue;
      }
      if (args.includes('--launch')) {
        console.log(`${shop}: the launch pictures`);
        for (const size of (option('--sizes') || 'post,story,banner').split(',')) await runPage(`shop=${shop}&size=${size}`, 5, 'launch.html');
        continue;
      }
      if (stills) {
        for (const at of stills.split(',')) await runPage(`shop=${shop}&kind=intro&at=${at}&out=${shop}-${String(at).replace('.', '_')}s.png`, 5);
        continue;
      }
      console.log(`${shop}: the intro reel (15 s, 450 frames)`);
      await runPage(`shop=${shop}&kind=intro`, 15);
      console.log(`${shop}: the logo intro (4 s, 120 frames)`);
      await runPage(`shop=${shop}&kind=sting`, 4);
    }
    console.log(`Done: ${OUT}`);
  } finally {
    server.close();
  }
}

main().catch((err) => { console.error(err.message); process.exit(1); });
