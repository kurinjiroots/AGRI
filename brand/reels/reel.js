// The Kurinji Roots reels, drawn on a 1080 × 1920 canvas: draw(t) is the picture at t seconds, so
// the same moment always looks the same. make.js opens this page in Chrome, which encodes the
// frames one by one as H.264 and sends the MP4 back to make.js.
//   ?shop=hills|agro
//   &kind=intro  15 s: the logo drawn in, three scenes of what the shop sells, its web address
//        |sting   4 s: the logo alone, to start other reels with
//   &at=<seconds>&out=<name>  just that moment, as a PNG (for checking)
// The look: the brand's night colour throughout, its gold (Agro: green) as fine lines and foil
// lettering, a double frame like the logo's double arch, slow eased movement. The logo is the
// brand's own (brand/<shop>/logo-stacked-on-dark.svg, made by brand/source/build.js), taken apart
// so its arches, letters, bloom, name and line can each be animated; after it is drawn in, the
// monogram glides to the top for the scenes and back down for the end. Words only, no photos: the
// scenes name what the shop sells, in the words of its own story.
import { mux } from './mp4.js';

const W = 1080;
const H = 1920;
const FPS = 30;

const SHOPS = {
  hills: {
    folder: 'kurinji-roots', site: 'kurinjiroots.com',
    night: '#2b1d47', deep: '#1c1230', light: '#f8f4ec', gold: '#d9a441', goldLight: '#f2d38a', goldDark: '#9a6a12',
    closing: ['Bringing the goodness of the hills', 'closer to you.'],
    footer: 'SHOP ONLINE  ·  DELIVERED ACROSS INDIA',
    // Each scene: a small line, a title (| starts its second line), then the products it names
    // (`items`) or a line of words (`sub`)
    scenes: [
      { kicker: 'DISCOVER', title: 'The flavours|of the hills', items: ['Tea', 'Coffee', 'Chocolates'] },
      { kicker: 'PREMIUM SPICES', title: 'Carefully|selected', items: ['Cardamom', 'Black pepper', 'Nutmeg', 'Mace', 'Hill garlic'] },
      { kicker: 'DELIVERED ACROSS INDIA', title: 'To your|doorstep', sub: 'Order online in a few taps' },
    ],
  },
  agro: {
    folder: 'kurinji-roots-agro', site: 'agro.kurinjiroots.com',
    night: '#0b3b38', deep: '#062624', light: '#f3f7f6', gold: '#84cc16', goldLight: '#c8ef8a', goldDark: '#4d7c0f',
    closing: ['Farm supplies you can rely on,', 'delivered to your door.'],
    footer: 'SEEDS  ·  FERTILIZERS  ·  TOOLS  ·  FEED',
    scenes: [
      { kicker: 'FOR FARMERS & GROWERS', title: 'Quality|seeds', items: ['Tomato', 'Chilli', 'Cucumber', 'Carrot'] },
      { kicker: 'CROP NUTRITION & CARE', title: 'Fertilizers|& crop care', items: ['NPK', 'Vermicompost', 'Neem', 'Crop protection'] },
      { kicker: 'EVERYTHING THE SEASON NEEDS', title: 'Irrigation|& tools', items: ['Drip kits', 'Sprayers', 'Hand tools', 'Animal feed'] },
    ],
  },
};

// When things happen in the 15-second reel (seconds)
const SCENES_AT = 4.0;                    // the first scene (the monogram glides up from 3.55)
const SCENE = 2.8;                        // each scene
const END_AT = SCENES_AT + 3 * SCENE;     // 12.4: the end card (the monogram glides down from 12.15)
const LENGTH = { intro: 15, sting: 4 };

const params = new URLSearchParams(location.search);
const shop = SHOPS[params.get('shop')] || SHOPS.hills;
const kind = LENGTH[params.get('kind')] ? params.get('kind') : 'intro';

const canvas = document.querySelector('canvas');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');

// ---- Timing helpers ----
const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
const prog = (t, start, dur) => clamp((t - start) / dur);
const lerp = (a, b, k) => a + (b - a) * k;
const easeOut = (x) => 1 - (1 - x) ** 3;
const easeInOut = (x) => (x < 0.5 ? 4 * x ** 3 : 1 - (-2 * x + 2) ** 3 / 2);
const easeBack = (x) => 1 + 2.2 * (x - 1) ** 3 + 1.2 * (x - 1) ** 2;
// A fixed "random" number in [0, 1) for each i (the same every frame)
const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

// ---- Loading ----
async function loadFonts() {
  const faces = [['Cormorant Garamond', 'cormorant-garamond', '500', 'normal'], ['Cormorant Garamond', 'cormorant-garamond', '600', 'normal'],
    ['Cormorant Garamond', 'cormorant-garamond', '500', 'italic'], ['Manrope', 'manrope', '500', 'normal'], ['Manrope', 'manrope', '600', 'normal'], ['Manrope', 'manrope', '700', 'normal']];
  await Promise.all(faces.map(async ([family, dir, weight, style]) => {
    const face = new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-${weight}-${style}.woff2)`, { weight, style });
    document.fonts.add(await face.load());
  }));
}

// A box in a part's own units, as the logo's units (through its group transforms)
function boxIn(m, box) {
  const corners = [[box.x, box.y], [box.x + box.width, box.y], [box.x, box.y + box.height], [box.x + box.width, box.y + box.height]]
    .map(([x, y]) => m.transformPoint(new DOMPoint(x, y)));
  const xs = corners.map((p) => p.x);
  const ys = corners.map((p) => p.y);
  return { x: Math.min(...xs), y: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
}
function union(boxes) {
  const b = { x: Math.min(...boxes.map((x) => x.x)), y: Math.min(...boxes.map((x) => x.y)), right: Math.max(...boxes.map((x) => x.right)), bottom: Math.max(...boxes.map((x) => x.bottom)) };
  return { ...b, width: b.right - b.x, height: b.bottom - b.y, cx: (b.x + b.right) / 2, cy: (b.y + b.bottom) / 2 };
}

// The logo taken apart: { arches: [outer, inner], letters, bloom: [...], name, tag, rules,
// mono: box of the monogram, block: box of the name, line and rules } (in the logo's units)
async function loadLogo() {
  const source = await (await fetch(`/brand/${shop.folder}/logo-stacked-on-dark.svg`)).text();
  const host = document.createElement('div');
  host.style.cssText = 'position:absolute;left:-20000px;top:0';
  host.innerHTML = source;
  document.body.append(host);
  const svg = host.querySelector('svg');
  const vb = svg.viewBox.baseVal;
  svg.setAttribute('width', vb.width);
  svg.setAttribute('height', vb.height);
  const parts = [...svg.querySelectorAll('path')].map((el) => {
    const c = el.getCTM();
    const m = new DOMMatrix([c.a, c.b, c.c, c.d, c.e, c.f]);
    const box = el.getBBox();
    return {
      path: new Path2D(el.getAttribute('d')), m, box, root: boxIn(m, box), length: el.getTotalLength(), size: el.getAttribute('d').length,
      fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), width: Number(el.getAttribute('stroke-width') || 0),
      inMonogram: el.parentNode.tagName === 'g' && el.parentNode.parentNode.tagName === 'g',
    };
  });
  host.remove();
  const mono = parts.filter((p) => p.inMonogram);
  const rest = parts.filter((p) => !p.inMonogram);
  const arches = mono.filter((p) => p.fill === 'none').sort((a, b) => b.width - a.width);
  const filled = mono.filter((p) => p.fill !== 'none').sort((a, b) => b.size - a.size);
  const rules = rest.find((p) => p.stroke);
  const words = rest.filter((p) => p !== rules).sort((a, b) => b.size - a.size);
  const logo = { arches, letters: filled[0], bloom: filled.slice(1), name: words[0], tag: words[1], rules };
  logo.mono = union(mono.map((p) => p.root));
  logo.block = union([logo.name, logo.tag, rules].map((p) => p.root));
  logo.bloomBox = union(logo.bloom.map((p) => p.root));
  return logo;
}

// Fine grain over everything, as on film (it also keeps the dark gradients from banding)
function makeGrain() {
  const tile = document.createElement('canvas');
  tile.width = 256;
  tile.height = 256;
  const g = tile.getContext('2d');
  const image = g.createImageData(256, 256);
  for (let i = 0; i < 256 * 256; i++) {
    const v = Math.floor(hash(i * 0.731 + 5) * 255);
    image.data.set([v, v, v, 255], i * 4);
  }
  g.putImageData(image, 0, 0);
  return tile;
}

let logo;
let grain;

// ---- Drawing helpers ----
// The monogram centred on (cx, cy), `height` pixels tall
const monoAt = (cx, cy, height) => { const s = height / logo.mono.height; return new DOMMatrix().translate(cx, cy).scale(s).translate(-logo.mono.cx, -logo.mono.cy); };
// The name, line and rules: centred on cx, their top at `top`, `width` pixels wide
const blockAt = (cx, top, width) => { const s = width / logo.block.width; return new DOMMatrix().translate(cx, top).scale(s).translate(-logo.block.cx, -logo.block.y); };

// One part of the logo. `draw` (0–1) draws a stroke on along its length; `grow` scales it about its
// own centre; `clip` is [x, y, w, h] in its own units; `blur` in pixels.
function part(base, p, { color, alpha = 1, draw = 1, grow = 1, clip = null, lift = 0, blur = 0 } = {}) {
  if (alpha <= 0.002 || draw <= 0 || grow <= 0) return;
  ctx.save();
  ctx.setTransform(base.multiply(p.m));
  ctx.translate(0, lift);
  if (grow !== 1) {
    const cx = p.box.x + p.box.width / 2;
    const cy = p.box.y + p.box.height / 2;
    ctx.translate(cx, cy);
    ctx.scale(grow, grow);
    ctx.translate(-cx, -cy);
  }
  if (clip) {
    ctx.beginPath();
    ctx.rect(...clip);
    ctx.clip();
  }
  if (blur > 0.1) ctx.filter = `blur(${blur}px)`;
  ctx.globalAlpha = alpha;
  if (p.stroke) {
    ctx.strokeStyle = color || p.stroke;
    ctx.lineWidth = p.width;
    if (draw < 1) {
      ctx.setLineDash([p.length, p.length]);
      ctx.lineDashOffset = p.length * (1 - draw);
    }
    ctx.stroke(p.path);
  } else {
    ctx.fillStyle = color || p.fill;
    ctx.fill(p.path);
  }
  ctx.restore();
}

// Words on the canvas. `fill` is a colour or a function (x0, x1, y0, y1) => gradient.
function text(str, x, y, { font, fill, alpha = 1, spacing = 0, blur = 0, align = 'center' }) {
  if (alpha <= 0.002) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  if (blur > 0.1) ctx.filter = `blur(${blur}px)`;
  const width = ctx.measureText(str).width;
  const size = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.fillStyle = typeof fill === 'function' ? fill(x - width / 2, x + width / 2, y - size, y) : fill;
  // Letter spacing is added after each letter: shift back by half of it to stay centred
  ctx.fillText(str, x + (align === 'center' ? spacing / 2 : 0), y);
  ctx.restore();
}

function measure(str, font, spacing = 0) {
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  const width = ctx.measureText(str).width - spacing;
  ctx.restore();
  return width;
}

// Gold foil: light and dark gold across the words, its shine slowly moving
const foil = (t) => (x0, x1) => {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  const shift = (Math.sin(t * 0.9) + 1) * 0.12;
  g.addColorStop(0, shop.goldLight);
  g.addColorStop(clamp(0.28 + shift), shop.gold);
  g.addColorStop(clamp(0.5 + shift), shop.goldLight);
  g.addColorStop(clamp(0.72 + shift), shop.gold);
  g.addColorStop(1, shop.goldDark);
  return g;
};
// The titles: cream, warming towards the foot of the letters
const cream = (x0, x1, y0, y1) => {
  const g = ctx.createLinearGradient(0, y0, 0, y1);
  g.addColorStop(0, '#fffdf8');
  g.addColorStop(1, shop.goldLight);
  return g;
};

// ---- The setting: night colour, a soft light, gold dust, the double frame, grain ----
function backdrop(t) {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, shop.deep);
  base.addColorStop(0.45, shop.night);
  base.addColorStop(1, shop.deep);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(540, 860, 0, 540, 860, 900);
  glow.addColorStop(0, rgba(shop.gold, 0.17 + 0.025 * Math.sin(t * 1.3)));
  glow.addColorStop(0.5, rgba(shop.gold, 0.045));
  glow.addColorStop(1, rgba(shop.gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const edge = ctx.createRadialGradient(540, 900, 420, 540, 900, 1250);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
  // Gold dust drifting up, a few motes softly out of focus
  for (let i = 0; i < 46; i++) {
    const speed = 12 + hash(i + 7) * 34;
    const x = hash(i) * W + Math.sin(t * 0.5 + i) * 16;
    const y = (((hash(i + 3) * (H + 200) - t * speed) % (H + 200)) + H + 200) % (H + 200) - 100;
    const near = hash(i + 19) > 0.85;
    const r = near ? 5 + hash(i + 11) * 5 : 1.2 + hash(i + 11) * 2.4;
    const twinkle = (near ? 0.12 : 0.3) + 0.4 * (0.5 + 0.5 * Math.sin(t * (1 + hash(i + 5) * 1.6) + i));
    ctx.save();
    if (near) ctx.filter = 'blur(3px)';
    ctx.fillStyle = rgba(shop.goldLight, twinkle * Math.min(1, t * 1.2));
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

// Two fine lines around the picture, like the logo's double arch, drawn in from the top centre
function frame(t) {
  const k = kind === 'sting' ? easeInOut(prog(t, 0.1, 1.6)) : easeInOut(prog(t, 0.1, 1.8));
  if (k <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  for (const [inset, width, alpha] of [[44, 2, 0.55], [58, 1, 0.35]]) {
    const w = W - inset * 2;
    const h = H - inset * 2;
    const length = 2 * (w + h);
    // From the top centre both ways round, meeting at the bottom centre
    ctx.strokeStyle = rgba(shop.gold, alpha);
    ctx.lineWidth = width;
    for (const dir of [1, -1]) {
      ctx.beginPath();
      ctx.moveTo(540, inset);
      const pts = dir === 1 ? [[W - inset, inset], [W - inset, H - inset], [540, H - inset]] : [[inset, inset], [inset, H - inset], [540, H - inset]];
      let left = (length / 2) * k;
      let [px, py] = [540, inset];
      for (const [nx, ny] of pts) {
        const seg = Math.hypot(nx - px, ny - py);
        if (left >= seg) { ctx.lineTo(nx, ny); left -= seg; [px, py] = [nx, ny]; } else {
          ctx.lineTo(px + ((nx - px) * left) / seg, py + ((ny - py) * left) / seg);
          break;
        }
      }
      ctx.stroke();
    }
  }
  // Small diamonds at the top and bottom centre
  ctx.fillStyle = rgba(shop.gold, 0.8 * k);
  for (const y of [44, H - 44]) {
    ctx.save();
    ctx.translate(540, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillRect(-7, -7, 14, 14);
    ctx.restore();
  }
  ctx.restore();
}

function grainOver(t) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.05;
  ctx.globalCompositeOperation = 'overlay';
  const f = Math.floor(t * FPS);
  ctx.translate(-Math.floor(hash(f) * 256), -Math.floor(hash(f + 0.5) * 256));
  ctx.fillStyle = ctx.createPattern(grain, 'repeat');
  ctx.fillRect(0, 0, W + 256, H + 256);
  ctx.restore();
}

// A four-pointed sparkle
function sparkle(x, y, size, alpha, turn) {
  if (alpha <= 0 || size <= 0) return;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  const halo = ctx.createRadialGradient(x, y, 0, x, y, size * 1.6);
  halo.addColorStop(0, rgba(shop.goldLight, 0.55));
  halo.addColorStop(1, rgba(shop.goldLight, 0));
  ctx.fillStyle = halo;
  ctx.fillRect(x - size * 2, y - size * 2, size * 4, size * 4);
  ctx.translate(x, y);
  ctx.rotate(turn);
  ctx.fillStyle = '#fffaf0';
  ctx.beginPath();
  for (let k = 0; k < 8; k++) {
    const r = k % 2 === 0 ? size : size * 0.16;
    const a = (k * Math.PI) / 4;
    ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

// ---- The logo ----
// Where the monogram is: large while it is drawn in, small at the top during the scenes, then
// back down for the end card
const BIG = [540, 820, 420];
const TOP = [540, 300, 116];
const END = [540, 560, 300];
function monogramPlace(t) {
  if (kind === 'sting') return BIG;
  const up = easeInOut(prog(t, 3.55, 0.9));
  const down = easeInOut(prog(t, END_AT - 0.25, 0.9));
  const at = BIG.map((v, i) => lerp(v, TOP[i], up));
  return at.map((v, i) => lerp(v, END[i], down));
}

// A glint of light across the monogram's letters
function shine(mono, k) {
  if (k <= 0 || k >= 1) return;
  const b = logo.letters.box;
  ctx.save();
  ctx.setTransform(mono.multiply(logo.letters.m));
  ctx.clip(logo.letters.path);
  const x = b.x - b.width * 0.4 + b.width * 1.8 * easeInOut(k);
  const band = ctx.createLinearGradient(x - 12, b.y, x + 12, b.y + b.height * 0.35);
  band.addColorStop(0, rgba(shop.goldLight, 0));
  band.addColorStop(0.5, rgba(shop.goldLight, 0.9));
  band.addColorStop(1, rgba(shop.goldLight, 0));
  ctx.fillStyle = band;
  ctx.fillRect(b.x, b.y, b.width, b.height);
  ctx.restore();
}

function drawMonogram(t) {
  const mono = monoAt(...monogramPlace(t));
  logo.arches.forEach((p, i) => part(mono, p, { draw: easeInOut(prog(t, 0.25 + i * 0.22, 1.25)) }));
  const letters = easeOut(prog(t, 1.0, 0.8));
  part(mono, logo.letters, { alpha: letters, grow: 0.94 + 0.06 * letters, lift: 6 * (1 - letters), blur: 6 * (1 - letters) });
  logo.bloom.forEach((p, i) => {
    const k = prog(t, 1.5 + i * 0.07, 0.5);
    part(mono, p, { alpha: clamp(k * 3), grow: easeBack(k) });
  });
  const s = prog(t, 1.8, 0.75);
  if (s > 0 && s < 1) {
    const c = mono.transformPoint(new DOMPoint(logo.bloomBox.cx, logo.bloomBox.cy));
    sparkle(c.x, c.y, 56 * Math.sin(s * Math.PI), Math.sin(s * Math.PI), s * 1.2);
  }
  shine(mono, prog(t, 2.85, 0.7));
  if (kind === 'intro') shine(mono, prog(t, END_AT + 1.6, 0.75));
}

// The name, the line beneath and its rules, `u` seconds after they start to appear; `gone` (0–1)
// blurs them away
function drawName(u, block, gone = 0) {
  const leave = 1 - gone;
  const blur = 10 * gone;
  const n = easeInOut(prog(u, 0, 0.95));
  if (n > 0) {
    const b = logo.name.box;
    part(block, logo.name, { alpha: clamp(n * 1.6) * leave, clip: [b.x - 4, b.y - 4, (b.width + 8) * n, b.height + 8], blur });
  }
  const r = easeOut(prog(u, 0.6, 0.8));
  if (r > 0) {
    const mid = logo.rules.m.inverse().transformPoint(new DOMPoint((logo.tag.root.x + logo.tag.root.right) / 2, 0)).x;
    const b = logo.rules.box;
    const left = mid - (mid - b.x + 2) * r;
    const right = mid + (b.x + b.width - mid + 2) * r;
    part(block, logo.rules, { clip: [left, b.y - 3, right - left, b.height + 6], alpha: leave, blur });
  }
  const g = easeOut(prog(u, 0.7, 0.7));
  part(block, logo.tag, { alpha: g * leave, lift: 4 * (1 - g), blur });
}

// ---- The scenes: what the shop sells, in words ----
function drawScene(t, index) {
  const scene = shop.scenes[index];
  const u = t - (SCENES_AT + index * SCENE);
  if (u < 0 || u > SCENE) return;
  // Everything drifts up and softens away at the end of the scene
  const out = easeInOut(prog(u, SCENE - 0.45, 0.45));
  const leave = 1 - out;
  const drift = -36 * out;
  const blurOut = 12 * out;

  // The small line in gold, between two fine rules
  const k = easeOut(prog(u, 0.15, 0.7));
  const kickerFont = '700 28px Manrope';
  const ky = 690 + 20 * (1 - k) + drift;
  text(scene.kicker, 540, ky, { font: kickerFont, fill: foil(t), alpha: k * leave, spacing: 9, blur: Math.max(6 * (1 - k), blurOut) });
  if (k * leave > 0.01) {
    const half = measure(scene.kicker, kickerFont, 9) / 2;
    const reach = 70 * k;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = k * leave;
    ctx.fillStyle = shop.gold;
    ctx.fillRect(540 - half - 28 - reach, ky - 10, reach, 1.5);
    ctx.fillRect(540 + half + 28, ky - 10, reach, 1.5);
    ctx.restore();
  }

  // The title, each line rising into view from behind a straight edge
  const titleFont = '500 156px "Cormorant Garamond"';
  const lineHeight = 150;
  const lines = scene.title.split('|');
  lines.forEach((line, i) => {
    const base = 870 + i * lineHeight;
    const p = easeOut(prog(u, 0.28 + i * 0.13, 0.85));
    if (p <= 0) return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(0, base - lineHeight * 0.9 + drift, W, lineHeight * 1.2);
    ctx.clip();
    text(line, 540, base + (1 - p) * lineHeight + drift, { font: titleFont, fill: cream, alpha: Math.min(1, p * 1.3) * leave, blur: blurOut });
    ctx.restore();
  });
  const below = 870 + (lines.length - 1) * lineHeight;

  // A small gold diamond, then the products, in spaced capitals with diamonds between
  const d = easeOut(prog(u, 0.6, 0.5)) * leave;
  if (d > 0) {
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = d;
    ctx.translate(540, below + 78 + drift);
    ctx.rotate(Math.PI / 4);
    ctx.scale(d, d);
    ctx.fillStyle = shop.gold;
    ctx.fillRect(-6, -6, 12, 12);
    ctx.restore();
  }
  if (scene.items) {
    const font = '600 34px Manrope';
    const spacing = 6;
    const gap = 64;
    const words = scene.items.map((item) => ({ word: item.toUpperCase(), w: measure(item.toUpperCase(), font, spacing) }));
    const rows = [];
    for (const word of words) {
      const row = rows[rows.length - 1];
      if (row && row.reduce((n, x) => n + x.w + gap, 0) + word.w <= 900) row.push(word);
      else rows.push([word]);
    }
    let n = 0;
    rows.forEach((row, r) => {
      const width = row.reduce((sum, x) => sum + x.w, 0) + gap * (row.length - 1);
      let x = 540 - width / 2;
      const y = below + 178 + r * 72 + drift;
      row.forEach((word, j) => {
        const p = easeOut(prog(u, 0.75 + n * 0.1, 0.6));
        n += 1;
        text(word.word, x + word.w / 2, y + 14 * (1 - p), { font, fill: shop.light, alpha: 0.92 * p * leave, spacing, blur: Math.max(5 * (1 - p), blurOut) });
        if (j < row.length - 1 && p > 0) {
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.globalAlpha = p * leave;
          ctx.translate(x + word.w + gap / 2, y - 12);
          ctx.rotate(Math.PI / 4);
          ctx.fillStyle = shop.gold;
          ctx.fillRect(-4, -4, 8, 8);
          ctx.restore();
        }
        x += word.w + gap;
      });
    });
  }
  if (scene.sub) {
    const p = easeOut(prog(u, 0.75, 0.7));
    text(scene.sub, 540, below + 190 + 16 * (1 - p) + drift, { font: 'italic 500 62px "Cormorant Garamond"', fill: shop.light, alpha: 0.92 * p * leave, blur: Math.max(6 * (1 - p), blurOut) });
  }
}

// ---- The end card: the logo, the shop's promise, its web address ----
function drawEnd(t) {
  const u = t - END_AT;
  if (u < 0) return;
  drawName(u - 0.35, blockAt(540, 762, 700));
  shop.closing.forEach((line, i) => {
    const k = easeOut(prog(u, 1.0 + i * 0.14, 0.8));
    text(line, 540, 1010 + i * 76 + 18 * (1 - k), { font: 'italic 500 60px "Cormorant Garamond"', fill: shop.light, alpha: 0.95 * k, blur: 6 * (1 - k) });
  });
  // The web address in a fine gold outline
  const pop = easeOut(prog(u, 1.4, 0.8));
  if (pop > 0) {
    const label = shop.site.toUpperCase();
    const font = '700 34px Manrope';
    const w = measure(label, font, 6) + 120;
    const h = 96;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.translate(540, 1232);
    ctx.globalAlpha = pop;
    ctx.scale(0.94 + 0.06 * pop, 0.94 + 0.06 * pop);
    ctx.fillStyle = rgba(shop.gold, 0.1);
    ctx.strokeStyle = shop.gold;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.roundRect(-w / 2 - 9, -h / 2 - 9, w + 18, h + 18, h / 2 + 9);
    ctx.lineWidth = 1;
    ctx.strokeStyle = rgba(shop.gold, 0.45);
    ctx.stroke();
    // A glint across it
    const glint = prog(u, 2.1, 0.8);
    if (glint > 0 && glint < 1) {
      ctx.save();
      ctx.beginPath();
      ctx.roundRect(-w / 2, -h / 2, w, h, h / 2);
      ctx.clip();
      const x = -w / 2 - 80 + (w + 160) * easeInOut(glint);
      const band = ctx.createLinearGradient(x - 60, 0, x + 60, 0);
      band.addColorStop(0, rgba(shop.goldLight, 0));
      band.addColorStop(0.5, rgba(shop.goldLight, 0.35));
      band.addColorStop(1, rgba(shop.goldLight, 0));
      ctx.fillStyle = band;
      ctx.fillRect(-w / 2, -h / 2, w, h);
      ctx.restore();
    }
    ctx.restore();
    text(label, 540, 1244, { font, fill: shop.light, alpha: pop, spacing: 6 });
  }
  const foot = easeOut(prog(u, 1.75, 0.7));
  text(shop.footer, 540, 1372 + 12 * (1 - foot), { font: '600 24px Manrope', fill: foil(t), alpha: foot, spacing: 6 });
}

function draw(t) {
  backdrop(t);
  frame(t);
  drawMonogram(t);
  // The name under the big monogram: drawn in, then (in the reel) blurred away as it glides up
  drawName(t - 2.0, blockAt(540, 1095, 880), kind === 'intro' ? easeInOut(prog(t, 3.35, 0.5)) : 0);
  if (kind === 'intro') {
    shop.scenes.forEach((_, i) => drawScene(t, i));
    drawEnd(t);
  }
  grainOver(t);
}

// ---- Making the video, and sending it to make.js ----
// Every frame is drawn at its own moment and encoded as H.264 (WebCodecs), however long that
// takes, so none is dropped; mp4.js puts them in an MP4 at a steady 30 frames a second.
async function encode(seconds) {
  const frames = Math.round(seconds * FPS);
  const base = { width: W, height: H, bitrate: 10_000_000, bitrateMode: 'variable', framerate: FPS, avc: { format: 'avc' }, latencyMode: 'quality' };
  // High, then Main, then Baseline profile (level 4.0: up to 1080 × 1920 at 30 frames a second)
  let config = null;
  for (const codec of ['avc1.640028', 'avc1.4d0028', 'avc1.42e028']) {
    for (const hardwareAcceleration of ['prefer-software', 'no-preference']) {
      const tried = { ...base, codec, hardwareAcceleration };
      if (!config && (await VideoEncoder.isConfigSupported(tried)).supported) config = tried;
    }
  }
  if (!config) throw new Error('This Chrome cannot encode H.264 video');
  const samples = [];
  let description = null;
  let failure = null;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (meta && meta.decoderConfig && meta.decoderConfig.description) description = new Uint8Array(meta.decoderConfig.description);
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      samples.push({ data, key: chunk.type === 'key', timestamp: chunk.timestamp });
    },
    error: (err) => { failure = err; },
  });
  encoder.configure(config);
  for (let i = 0; i < frames; i++) {
    draw(i / FPS);
    const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / FPS), duration: Math.round(1e6 / FPS) });
    encoder.encode(frame, { keyFrame: i % (FPS * 2) === 0 });
    frame.close();
    if (encoder.encodeQueueSize > 8) await new Promise((resolve) => encoder.addEventListener('dequeue', resolve, { once: true }));
    if (failure) throw failure;
  }
  await encoder.flush();
  encoder.close();
  if (failure) throw failure;
  // Frames must come out in the order they are shown (no B-frames) for the simple index in mp4.js
  if (samples.length !== frames || samples.some((s, i) => i && s.timestamp <= samples[i - 1].timestamp)) {
    throw new Error(`The encoder gave ${samples.length} frames of ${frames}, or not in order`);
  }
  return new Blob([mux({ samples, description, width: W, height: H, fps: FPS })], { type: 'video/mp4' });
}

async function send(name, blob) {
  const res = await fetch(`/save?name=${encodeURIComponent(name)}`, { method: 'POST', body: blob });
  if (!res.ok) throw new Error(`Could not save ${name}`);
}

const png = () => new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));

async function main() {
  await loadFonts();
  logo = await loadLogo();
  grain = makeGrain();
  if (params.has('at')) {
    draw(Number(params.get('at')));
    await send(params.get('out'), await png());
    return;
  }
  const blob = await encode(LENGTH[kind]);
  await send(`${shop.folder}-${kind === 'intro' ? 'intro-reel' : 'logo-intro'}.mp4`, blob);
  if (kind === 'intro') {
    draw(14.9);
    await send(`${shop.folder}-reel-cover.png`, await png());
  }
}

main().then(() => fetch(`/done?job=${params.get('job')}`), (err) => fetch(`/done?job=${params.get('job')}&error=${encodeURIComponent(err.stack || err.message)}`));
