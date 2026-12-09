// The ending of each product's video: a 5-second promo for the shop's launch, 1080 × 1920 at 30
// frames a second (MP4), and its last frame as a picture (JPG). On the product's own colour its
// pouch rises and a light passes over it; then the launch date and the shop's address, in Tamil and
// English. Drawn on a canvas: draw(t) is the picture at t seconds.
//   promo.html?product=<key in brand/packs/products.js>
//   &at=<seconds>&out=<name>  just that moment, as a PNG (for checking)
// The pouch is the print artwork's own front (node brand/packs/make.js --fronts makes the pictures).
import { record } from './mp4.js';
import { PRODUCTS, THEMES } from '/brand/packs/products.js';

const W = 1080;
const H = 1920;
const FPS = 30;
const LENGTH = 5;
const GOLD = '#d9a441';
const GOLD_LIGHT = '#f2d38a';
const CREAM = '#f8f4ec';
const SITE = 'kurinjiroots.com';
const LEAD = { tamil: 'மலையிலிருந்து உங்க சமையலறைக்கு', english: 'From the hills to your kitchen' };
const LAUNCH = { kicker: 'GRAND ONLINE LAUNCH', date: '20 January 2027', tamil: 'ஜனவரி 20 முதல் ஆன்லைனில்!' };
// Where things stand (px). The foot of the frame is left to the app's own buttons and captions.
const POUCH_TOP = 300;
const POUCH_H = 880;

const params = new URLSearchParams(location.search);
const key = params.get('product');
const product = PRODUCTS[key];
const theme = THEMES[product?.theme] || THEMES.violet;
const canvas = document.querySelector('canvas');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
let pouch = null;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const prog = (t, start, dur) => clamp((t - start) / dur);
const easeOut = (x) => 1 - (1 - x) ** 3;
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

async function loadFonts() {
  const faces = [['Cormorant Garamond', 'cormorant-garamond', '600', 'normal'], ['Cormorant Garamond', 'cormorant-garamond', '500', 'italic'],
    ['Manrope', 'manrope', '800', 'normal']];
  await Promise.all(faces.map(async ([family, dir, weight, style]) => {
    const face = new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-${weight}-${style}.woff2)`, { weight, style });
    document.fonts.add(await face.load());
  }));
  // Tamil: Windows' own Tamil type
  await document.fonts.load("600 44px 'Nirmala UI'", LEAD.tamil);
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`${src} is missing: run "node brand/packs/make.js --fronts" first`));
    img.src = src;
  });
}

// The product's colour from top to foot, a gold glow behind the pouch, gold dust drifting up
function backdrop(t) {
  const fill = ctx.createLinearGradient(0, 0, 0, H);
  fill.addColorStop(0, theme.top);
  fill.addColorStop(0.45, theme.mid);
  fill.addColorStop(1, theme.deep);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);
  const lit = easeOut(prog(t, 0.1, 1.2));
  const glow = ctx.createRadialGradient(W / 2, POUCH_TOP + POUCH_H * 0.45, 0, W / 2, POUCH_TOP + POUCH_H * 0.45, 760);
  glow.addColorStop(0, rgba(GOLD, 0.32 * lit));
  glow.addColorStop(1, rgba(GOLD, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 70; i++) {
    const rise = 18 + hash(i + 100) * 42;
    const x = hash(i) * W + Math.sin(t * 0.7 + i) * 10;
    const y = (((hash(i + 200) * H - t * rise) % H) + H) % H;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2.2 + i * 1.7));
    ctx.fillStyle = rgba(GOLD_LIGHT, 0.5 * twinkle * lit);
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + hash(i + 300) * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function rounded(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

// The pouch rises into place, then floats; a band of light passes over it once
function drawPouch(t) {
  const k = easeOut(prog(t, 0.25, 1.1));
  if (!k) return;
  const h = POUCH_H * (0.93 + 0.07 * k);
  const w = (h * pouch.width) / pouch.height;
  const float = Math.sin((t - 1.35) * 1.7) * 7 * prog(t, 1.35, 0.6);
  const x = (W - w) / 2;
  const y = POUCH_TOP + (POUCH_H - h) / 2 + (1 - k) * 170 + float;
  ctx.save();
  ctx.globalAlpha = k;
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = 60;
  ctx.shadowOffsetY = 34;
  rounded(x, y, w, h, 16);
  ctx.fillStyle = theme.deep;
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(pouch, x, y, w, h);
  const pass = prog(t, 1.5, 1.1);
  if (pass > 0 && pass < 1) {
    ctx.translate(x - w * 0.5 + pass * w * 2, y + h / 2);
    ctx.rotate(0.35);
    const band = ctx.createLinearGradient(-130, 0, 130, 0);
    band.addColorStop(0, 'rgba(255,248,225,0)');
    band.addColorStop(0.5, 'rgba(255,248,225,.32)');
    band.addColorStop(1, 'rgba(255,248,225,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-130, -h, 260, h * 2);
  }
  ctx.restore();
}

// A line of words, centred, coming up into place as it appears
function words(str, y, font, color, appear, spacing = 0) {
  if (!appear) return;
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  ctx.globalAlpha = appear;
  ctx.fillStyle = color;
  ctx.fillText(str, W / 2 + spacing / 2, y + (1 - easeOut(appear)) * 26);
  ctx.restore();
}

// A gold line drawn out from the middle, a small diamond at each end
function rule(y, half, color) {
  if (half <= 0) return;
  ctx.fillStyle = color;
  ctx.fillRect(W / 2 - half, y - 1.2, half * 2, 2.4);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(W / 2 + side * half, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
  }
}

function draw(t) {
  backdrop(t);
  words(LEAD.tamil, 172, "600 44px 'Nirmala UI'", GOLD_LIGHT, prog(t, 0.9, 0.7));
  words(LEAD.english, 236, "italic 500 50px 'Cormorant Garamond'", CREAM, prog(t, 1.1, 0.7));
  drawPouch(t);
  words(LAUNCH.kicker, 1290, "800 30px Manrope", GOLD, prog(t, 2.0, 0.6), 9);
  words(LAUNCH.date, 1380, "600 88px 'Cormorant Garamond'", CREAM, prog(t, 2.3, 0.7));
  rule(1418, 250 * easeOut(prog(t, 2.6, 0.7)), GOLD);
  words(LAUNCH.tamil, 1484, "600 42px 'Nirmala UI'", GOLD_LIGHT, prog(t, 2.9, 0.6));
  words(SITE, 1586, "800 66px Manrope", GOLD_LIGHT, prog(t, 3.3, 0.7), 1);
}

async function send(name, blob) {
  const res = await fetch(`/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  if (!res.ok) throw new Error(`Could not save ${name}`);
}

async function main() {
  if (!product || product.common) throw new Error(`No product ${key} in brand/packs/products.js`);
  await loadFonts();
  pouch = await loadImage(`/brand/packs/print/fronts/kurinji-roots-front-${key}.png`);
  if (params.has('at')) {
    draw(Number(params.get('at')));
    await send(params.get('out'), await new Promise((resolve) => canvas.toBlob(resolve, 'image/png')));
    return;
  }
  await send(`kurinji-roots-promo-${key}.mp4`, await record(canvas, draw, LENGTH, FPS));
  draw(LENGTH);
  await send(`kurinji-roots-endcard-${key}.jpg`, await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.92)));
}

main().then(() => fetch(`/done?job=${params.get('job')}`), (err) => fetch(`/done?job=${params.get('job')}&error=${encodeURIComponent(err.stack || err.message)}`));
