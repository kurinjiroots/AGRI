// The launch video for YouTube: 1920 × 1080 at 30 frames a second (MP4), about 42 seconds, and a
// thumbnail (1280 × 720 JPG). Drawn on a canvas: draw(t) is the picture at t seconds.
//   The opening (5 s): the logo drawn in gold on the brand's violet, the line "from the hills to
//   your kitchen" in Tamil and English.
//   The products (3.2 s each): the colour turns to the product's own, its pouch comes in on the
//   left, its name and a line about it on the right, in English and Tamil.
//   The finale (8 s): all the pouches rise in a fan, then the launch date and the shop's address;
//   it holds long enough for YouTube's end screen.
//   youtube.html  [&at=<seconds>&out=<name>: just that moment, as a PNG, for checking]
// The pouches are the print artwork's own fronts (node brand/packs/make.js --fronts).
import { record } from './mp4.js';
import { PRODUCTS, THEMES } from '/brand/packs/products.js';

const W = 1920;
const H = 1080;
const FPS = 30;
const GOLD = '#d9a441';
const GOLD_LIGHT = '#f2d38a';
const CREAM = '#f8f4ec';
const SITE = 'kurinjiroots.com';
const LEAD = { tamil: 'மலையிலிருந்து உங்க சமையலறைக்கு', english: 'From the hills to your kitchen' };
const LAUNCH = { kicker: 'GRAND ONLINE LAUNCH', date: '20 January 2027', tamil: 'ஜனவரி 20 முதல் ஆன்லைனில்!' };
// What each product's scene says: its group, its name in Tamil (the spices' as on their pouches),
// and a line about it in English and Tamil
const SAY = {
  'dried-hills-garlic': { group: 'SPICES', english: 'Hill-grown, dried slowly to keep its aroma', tamil: 'மலையில் விளைந்து, மெதுவாகக் காய வைத்தது' },
  'hills-black-pepper': { group: 'SPICES', english: 'The king of spices, sharp and fragrant', tamil: 'கார வாசனையுடன், மசாலாக்களின் ராஜா' },
  'hills-nutmeg': { group: 'SPICES', english: 'Warm and fragrant: a pinch is enough', tamil: 'ஒரு சிட்டிகை போதும், நிறைந்த வாசனை' },
  'hills-mace': { group: 'SPICES', english: 'The delicate lace around the nutmeg', tamil: 'ஜாதிக்காயைச் சுற்றிய மென்மையான சட்டை' },
  'premium-tea': { group: 'TEA', name: 'பிரீமியம் டீ', english: 'From the gardens on the hill slopes', tamil: 'மலைச் சரிவுத் தோட்டங்களிலிருந்து' },
  'premium-dust-tea': { group: 'TEA', name: 'பிரீமியம் தூள் டீ', english: 'Quick to brew, strong in the cup', tamil: 'சீக்கிரம் ஊறும், ஸ்ட்ராங்கான டீ' },
  'delight-tea': { group: 'TEA', name: 'டிலைட் டீ', english: 'For the evening cup with the family', tamil: 'குடும்பத்தோடு ஒரு சாயங்கால டீ' },
  'green-tea': { group: 'TEA', name: 'கிரீன் டீ', english: 'Light and fresh, gently made', tamil: 'லேசான, ஃப்ரெஷ்ஷான சுவை' },
  'masala-tea': { group: 'TEA', name: 'மசாலா டீ', english: 'Ready in a minute, with the aroma of masala', tamil: 'ஒரே நிமிஷத்தில், மசாலா வாசனையுடன்' },
};
const GROUP_TAMIL = { SPICES: 'மசாலா', TEA: 'டீ' };
const KEYS = Object.keys(PRODUCTS).filter((key) => !PRODUCTS[key].common && SAY[key]);
const BRAND = THEMES.violet;
// When things happen (seconds)
const OPENING = 5;
const SCENE = 3.2;
const FINALE = OPENING + KEYS.length * SCENE;
const LENGTH = FINALE + 8;
const TURN = 0.5; // the colour's change from one scene to the next

const params = new URLSearchParams(location.search);
const canvas = document.querySelector('canvas');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');
const fronts = {};
let logo = null;

const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const prog = (t, start, dur) => clamp((t - start) / dur);
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeIn = (x) => x ** 3;
const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}
function mixHex(from, to, k) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [rgb(from), rgb(to)];
  return `#${a.map((v, i) => Math.round(lerp(v, b[i], k)).toString(16).padStart(2, '0')).join('')}`;
}
const mixTheme = (a, b, k) => ({ top: mixHex(a.top, b.top, k), mid: mixHex(a.mid, b.mid, k), deep: mixHex(a.deep, b.deep, k) });

// ---- Loading ----
async function loadFonts() {
  const faces = [['Cormorant Garamond', 'cormorant-garamond', '600', 'normal'], ['Cormorant Garamond', 'cormorant-garamond', '500', 'italic'],
    ['Manrope', 'manrope', '800', 'normal']];
  await Promise.all(faces.map(async ([family, dir, weight, style]) => {
    const face = new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-${weight}-${style}.woff2)`, { weight, style });
    document.fonts.add(await face.load());
  }));
  await document.fonts.load("600 50px 'Nirmala UI'", LEAD.tamil);
}
function loadImage(src, missing) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(missing || `Could not load ${src}`));
    img.src = src;
  });
}
// The logo has no size of its own, only a viewBox: given one, large, so it draws sharp
async function loadLogo() {
  const svg = await (await fetch('/brand/kurinji-roots/logo-stacked-on-dark.svg')).text();
  const [, , vw, vh] = svg.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  const sized = svg.replace('<svg ', `<svg width="2000" height="${Math.round((2000 * vh) / vw)}" `);
  return loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(sized)}`);
}

// ---- Drawing helpers ----
// A line of words coming up into place as it appears; made smaller if wider than maxWidth
function words(str, x, y, font, color, appear, { align = 'left', spacing = 0, rise = 22, maxWidth = Infinity } = {}) {
  if (appear <= 0) return;
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  const wide = ctx.measureText(str).width;
  if (wide > maxWidth) ctx.font = font.replace(/(\d+)px/, (_, px) => `${Math.floor((px * maxWidth) / wide)}px`);
  ctx.textAlign = align;
  ctx.globalAlpha = clamp(appear);
  ctx.fillStyle = color;
  ctx.fillText(str, x + (align === 'center' ? spacing / 2 : 0), y + (1 - easeOut(clamp(appear))) * rise);
  ctx.restore();
}
function rule(x, y, length, color, centred = false) {
  if (length <= 0) return;
  const from = centred ? x - length / 2 : x;
  ctx.fillStyle = color;
  ctx.fillRect(from, y - 1.2, length, 2.4);
  for (const end of centred ? [from, from + length] : [from + length]) {
    ctx.save();
    ctx.translate(end, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
  }
}

// The colour of the moment (each scene's own, turning into the next), a gold glow, gold dust
function backdrop(t, theme, glow) {
  const fill = ctx.createLinearGradient(0, 0, W * 0.4, H);
  fill.addColorStop(0, theme.top);
  fill.addColorStop(0.5, theme.mid);
  fill.addColorStop(1, theme.deep);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);
  const light = ctx.createRadialGradient(glow.x, glow.y, 0, glow.x, glow.y, 760);
  light.addColorStop(0, rgba(GOLD, 0.28));
  light.addColorStop(1, rgba(GOLD, 0));
  ctx.fillStyle = light;
  ctx.fillRect(0, 0, W, H);
  for (let i = 0; i < 110; i++) {
    const rise = 14 + hash(i + 100) * 36;
    const x = hash(i) * W + Math.sin(t * 0.6 + i) * 12;
    const y = (((hash(i + 200) * H - t * rise) % H) + H) % H;
    const twinkle = 0.35 + 0.65 * (0.5 + 0.5 * Math.sin(t * 2 + i * 1.7));
    ctx.fillStyle = rgba(GOLD_LIGHT, 0.45 * twinkle);
    ctx.beginPath();
    ctx.arc(x, y, 1.2 + hash(i + 300) * 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

// A pouch: its picture with rounded corners and a shadow; `shine` (0 to 1) runs a light across it
function pouch(img, x, y, h, { alpha = 1, angle = 0, shine = -1 } = {}) {
  const w = (h * img.width) / img.height;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x + w / 2, y + h / 2);
  ctx.rotate(angle);
  ctx.shadowColor = 'rgba(0,0,0,.5)';
  ctx.shadowBlur = h * 0.06;
  ctx.shadowOffsetY = h * 0.035;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.018);
  ctx.fillStyle = '#000';
  ctx.fill();
  ctx.shadowColor = 'transparent';
  ctx.clip();
  ctx.drawImage(img, -w / 2, -h / 2, w, h);
  if (shine > 0 && shine < 1) {
    ctx.translate(-w + shine * w * 2, 0);
    ctx.rotate(0.35);
    const band = ctx.createLinearGradient(-w * 0.22, 0, w * 0.22, 0);
    band.addColorStop(0, 'rgba(255,248,225,0)');
    band.addColorStop(0.5, 'rgba(255,248,225,.3)');
    band.addColorStop(1, 'rgba(255,248,225,0)');
    ctx.fillStyle = band;
    ctx.fillRect(-w * 0.22, -h, w * 0.44, h * 2);
  }
  ctx.restore();
  return w;
}

// ---- The parts ----
function opening(t) {
  const shown = easeOut(prog(t, 0.5, 1.4)) * (1 - easeIn(prog(t, OPENING - 0.8, 0.7)));
  if (shown > 0) {
    const w = 1040 * (0.95 + 0.05 * shown);
    const h = (w * logo.height) / logo.width;
    ctx.save();
    ctx.globalAlpha = shown;
    ctx.drawImage(logo, (W - w) / 2, 400 - h / 2, w, h);
    ctx.restore();
  }
  const words1 = prog(t, 2.0, 0.8) * (1 - prog(t, OPENING - 0.8, 0.6));
  words(LEAD.tamil, W / 2, 790, "600 52px 'Nirmala UI'", GOLD_LIGHT, words1, { align: 'center' });
  words(LEAD.english, W / 2, 866, "italic 500 58px 'Cormorant Garamond'", CREAM, prog(t, 2.3, 0.8) * (1 - prog(t, OPENING - 0.8, 0.6)), { align: 'center' });
}

function productScene(i, local) {
  const key = KEYS[i];
  const product = PRODUCTS[key];
  const say = SAY[key];
  const enter = easeOut(prog(local, 0, 0.7));
  const leave = easeIn(prog(local, SCENE - 0.45, 0.45));
  const h = 820;
  const w = (h * fronts[key].width) / fronts[key].height;
  const float = Math.sin(local * 1.6) * 6;
  pouch(fronts[key], 600 - w / 2 + (1 - enter) * 160 - leave * 180, (H - h) / 2 + float, h,
    { alpha: enter * (1 - leave), shine: prog(local, 0.9, 1.1) });
  const out = 1 - leave;
  const x = 1060;
  const fit = W - x - 90;
  // The group in spaced capitals, then its Tamil name unspaced (spacing breaks Tamil's vowel signs)
  ctx.font = "800 28px Manrope";
  ctx.letterSpacing = '8px';
  const group = ctx.measureText(`${say.group}  ·`).width;
  ctx.letterSpacing = '0px';
  words(`${say.group}  ·`, x, 318, "800 28px Manrope", GOLD, prog(local, 0.15, 0.5) * out, { spacing: 8 });
  words(GROUP_TAMIL[say.group], x + group + 14, 318, "600 28px 'Nirmala UI'", GOLD, prog(local, 0.15, 0.5) * out);
  words(product.name, x, 432, "600 92px 'Cormorant Garamond'", CREAM, prog(local, 0.25, 0.55) * out, { maxWidth: fit });
  words(say.name || product.tamil, x, 512, "600 50px 'Nirmala UI'", GOLD_LIGHT, prog(local, 0.4, 0.55) * out, { maxWidth: fit });
  rule(x, 562, 300 * easeOut(prog(local, 0.55, 0.6)) * out, GOLD);
  words(say.english, x, 646, "italic 500 46px 'Cormorant Garamond'", CREAM, prog(local, 0.7, 0.6) * out, { maxWidth: fit });
  words(say.tamil, x, 712, "600 36px 'Nirmala UI'", rgba(CREAM, 0.88), prog(local, 0.85, 0.6) * out, { maxWidth: fit });
}

function finale(local) {
  // The pouches rise one by one into a fan, the middle one in front
  const n = KEYS.length;
  const h = 390;
  const step = 182;
  const middle = (n - 1) / 2;
  const order = KEYS.map((_, i) => i).sort((a, b) => Math.abs(b - middle) - Math.abs(a - middle));
  for (const i of order) {
    const img = fronts[KEYS[i]];
    const w = (h * img.width) / img.height;
    const up = easeOut(prog(local, 0.1 + Math.abs(i - middle) * 0.1, 0.8));
    const from = i - middle;
    pouch(img, W / 2 + from * step - w / 2, 110 + Math.abs(from) * 14 + (1 - up) * 120, h,
      { alpha: up, angle: (from * 2.4 * Math.PI) / 180, shine: prog(local, 1.3 + Math.abs(from) * 0.06, 1.2) });
  }
  words(LAUNCH.kicker, W / 2, 636, "800 34px Manrope", GOLD, prog(local, 1.2, 0.6), { align: 'center', spacing: 12 });
  words(LAUNCH.date, W / 2, 752, "600 118px 'Cormorant Garamond'", CREAM, prog(local, 1.5, 0.7), { align: 'center' });
  rule(W / 2, 796, 660 * easeOut(prog(local, 1.8, 0.7)), GOLD, true);
  words(LAUNCH.tamil, W / 2, 876, "600 52px 'Nirmala UI'", GOLD_LIGHT, prog(local, 2.1, 0.6), { align: 'center' });
  words(SITE, W / 2, 984, "800 78px Manrope", GOLD_LIGHT, prog(local, 2.5, 0.7), { align: 'center', spacing: 1 });
}

// The colour and the glow's place at t: the brand's, each product's in turn, the brand's again
function colourAt(t) {
  const themes = [BRAND, ...KEYS.map((key) => THEMES[PRODUCTS[key].theme]), BRAND];
  const glows = [{ x: W / 2, y: 420 }, ...KEYS.map(() => ({ x: 600, y: 540 })), { x: W / 2, y: 330 }];
  const ends = [OPENING, ...KEYS.map((_, i) => OPENING + (i + 1) * SCENE), Infinity];
  const at = ends.findIndex((end) => t < end);
  const k = at < themes.length - 1 ? easeInOut(prog(t, ends[at] - TURN, TURN)) : 0;
  const next = Math.min(at + 1, themes.length - 1);
  return {
    theme: mixTheme(themes[at], themes[next], k),
    glow: { x: lerp(glows[at].x, glows[next].x, k), y: lerp(glows[at].y, glows[next].y, k) },
  };
}

function draw(t) {
  const { theme, glow } = colourAt(t);
  backdrop(t, theme, glow);
  if (t < OPENING) opening(t);
  else if (t < FINALE) productScene(Math.floor((t - OPENING) / SCENE), (t - OPENING) % SCENE);
  else finale(t - FINALE);
  // In from black at the start
  const dark = 1 - prog(t, 0, 0.8);
  if (dark > 0) {
    ctx.fillStyle = `rgba(0,0,0,${dark})`;
    ctx.fillRect(0, 0, W, H);
  }
}

async function send(name, blob) {
  const res = await fetch(`/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  if (!res.ok) throw new Error(`Could not save ${name}`);
}
const picture = (source, type, quality) => new Promise((resolve) => source.toBlob(resolve, type, quality));

async function main() {
  await loadFonts();
  logo = await loadLogo();
  await Promise.all(KEYS.map(async (key) => {
    fronts[key] = await loadImage(`/brand/packs/print/fronts/kurinji-roots-front-${key}.png`, `The pouch picture for ${key} is missing: run "node brand/packs/make.js --fronts" first`);
  }));
  if (params.has('at')) {
    draw(Number(params.get('at')));
    await send(params.get('out'), await picture(canvas, 'image/png'));
    return;
  }
  await send('kurinji-roots-launch-youtube.mp4', await record(canvas, draw, LENGTH, FPS));
  // The thumbnail: the finale, 1280 × 720
  draw(LENGTH - 0.05);
  const thumb = document.createElement('canvas');
  thumb.width = 1280;
  thumb.height = 720;
  thumb.getContext('2d').drawImage(canvas, 0, 0, 1280, 720);
  await send('kurinji-roots-launch-youtube-thumbnail.jpg', await picture(thumb, 'image/jpeg', 0.92));
}

main().then(() => fetch(`/done?job=${params.get('job')}`), (err) => fetch(`/done?job=${params.get('job')}&error=${encodeURIComponent(err.stack || err.message)}`));
