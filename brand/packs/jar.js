// Draws a Kurinji Roots PET jar (jar.html): the gold cap, the clear jar, the product inside showing
// above and below the label, and the label wrapped round it, in the pouch's style.
//   ?product=<key in products.js>   one jar, on a clear ground (&bg=1: on the brand's cream)
//   &cover=1 | &cover=spill         a cover for the marketplaces: the jar on white, a square round
//                                   it (spill: the product spilled in front, for pepper a fresh sprig)
//   ?group=1                        every product's jar together, from the pictures make.js --jars
//                                   saved first (print/jars/kurinji-roots-jar-<key>.png)
// The scene is 1000 × 1000 CSS pixels; make.js takes it at twice that.
import { PRODUCTS, THEMES } from './products.js';
import { art } from './art.js';

const params = new URLSearchParams(location.search);
const COVER = params.get('cover'); // '1': the jar alone on white; 'spill': with the product spilled in front
const GOLD = '#d9a441';
export const n = (v) => Math.round(v * 100) / 100;
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
function mix(from, to, t) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [rgb(from), rgb(to)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}
// The same scatter every time, so the pictures come out the same
export function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export const pick = (rand, list) => list[Math.floor(rand() * list.length)];

// ---- The jar: seen from a little above, so every level ring shows as a shallow curve (E: how deep
// it is for its width) ----
const CX = 500;
const R = 265; // the body's half-width
const E = 0.085;
const NECK = 214;
const SHOULDER = 298; // where the shoulder leaves the neck
const BODY = 392; // where it meets the body
const BASE = 884; // the foot, at the sides
const CORNER = 30;
const WALL = 7;
const FOOT = 22; // the thick clear base
const CAP = { top: 140, bottom: 280, w: 234 };
const RING = { top: 278, bottom: 296, w: 226 };
const LABEL = { top: 462, bottom: 806 }; // at the sides
const LW = Math.round(Math.PI * R); // the flat label's width that shows (half way round)
const LH = LABEL.bottom - LABEL.top;

// The jar's outline (inset: the inside of its wall)
function jarPath(inset = 0) {
  const r = R - inset;
  const k = NECK - inset;
  const top = SHOULDER + inset;
  const base = BASE - (inset ? FOOT : 0);
  const c = CORNER;
  return `M${CX - k} ${top} C${CX - k} ${top + 52} ${CX - r} ${BODY - 46} ${CX - r} ${BODY}`
    + ` V${base - c} Q${CX - r} ${base} ${CX - r + c} ${base} A${r - c} ${n((r - c) * E)} 0 0 0 ${CX + r - c} ${base}`
    + ` Q${CX + r} ${base} ${CX + r} ${base - c} V${BODY} C${CX + r} ${BODY - 46} ${CX + k} ${top + 52} ${CX + k} ${top}Z`;
}
// A band round the body between two heights (at the sides), its edges curved as the jar shows them
const band = (top, bottom, r = R) => `M${CX - r} ${top} A${r} ${n(r * E)} 0 0 0 ${CX + r} ${top} V${bottom} A${r} ${n(r * E)} 0 0 1 ${CX - r} ${bottom}Z`;

// ---- What is inside, seen above and below the label ----
const SHOW = [[286, 508], [784, 900]];
export const SHOW_AREA = SHOW.reduce((s, [a, b]) => s + b - a, 0) * 2 * R; // what the counts are for
function place(rand, count, draw) {
  const total = SHOW.reduce((s, [a, b]) => s + b - a, 0);
  let out = '';
  for (let i = 0; i < count; i++) {
    let t = rand() * total;
    let y = SHOW[0][0];
    for (const [a, b] of SHOW) { if (t < b - a) { y = a + t; break; } t -= b - a; }
    out += draw(CX - R + rand() * 2 * R, y, i);
  }
  return out;
}
const stroke = (d, color, width, extra = '') => `<path d="${d}" fill="none" stroke="${color}" stroke-width="${n(width)}" stroke-linecap="round"${extra}/>`;

// Each product's contents: (rand, put) => { base colour, defs, items }. put(rand, count, draw) says where
// the items go; by default the jar's bands above and below the label, count items in all.
export const CONTENTS = {
  // Whole black pepper: wrinkled peppercorns, black to dark brown
  'hills-black-pepper': (rand, put = place) => ({
    base: '#120b07',
    defs: [['a', '#6e5a4c', '#2e221a', '#0d0906'], ['b', '#7a5a42', '#3b281b', '#120b07'], ['c', '#5f5650', '#28211c', '#0b0907']]
      .map(([id, a, b, c]) => `<radialGradient id="c-corn-${id}" cx=".36" cy=".32" r=".78"><stop offset="0" stop-color="${a}"/><stop offset=".42" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`).join(''),
    items: put(rand, 1500, (x, y) => {
      const r = 10.5 + rand() * 4;
      const a = rand() * 360;
      let wrinkles = '';
      for (let k = 0; k < 3; k++) {
        const u = -0.6 + rand() * 1.2;
        const v = -0.6 + rand() * 1.2;
        wrinkles += stroke(`M${n(r * u - r * 0.4)} ${n(r * v)} q${n(r * 0.35)} ${n(-r * (0.2 + rand() * 0.4))} ${n(r * 0.8)} ${n(-r * 0.1 + rand() * r * 0.3)}`, '#070403', 1.2, ' stroke-opacity=".55"');
      }
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})"><circle r="${n(r)}" fill="url(#c-corn-${pick(rand, ['a', 'b', 'c'])})"/>${wrinkles}`
        + `<circle cx="${n(-r * 0.38)}" cy="${n(-r * 0.4)}" r="${n(r * 0.18)}" fill="#fff" opacity=".12"/></g>`;
    }),
  }),
  // Dried hill garlic: small whole bulbs, papery white with a purple blush, and a few cloves
  'dried-hills-garlic': (rand, put = place) => ({
    base: '#4a3a2a',
    defs: `<radialGradient id="c-bulb" cx=".38" cy=".36" r=".75"><stop offset="0" stop-color="#fdf9f1"/><stop offset=".55" stop-color="#ece1cd"/><stop offset="1" stop-color="#b9a07c"/></radialGradient>
      <radialGradient id="c-clove" cx=".4" cy=".35" r=".8"><stop offset="0" stop-color="#f6ecd6"/><stop offset="1" stop-color="#c8ad80"/></radialGradient>`,
    items: put(rand, 110, (x, y, i) => {
      const s = 0.42 + rand() * 0.16;
      const a = -50 + rand() * 100;
      if (i % 5 === 4) {
        return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a * 2)}) scale(${n(s * 1.7)})"><path d="M0 -34 C-16 -20 -20 12 -6 30 C0 36 8 34 12 26 C22 6 14 -22 0 -34Z" fill="url(#c-clove)" stroke="#8a7050" stroke-opacity=".5"/>${stroke('M0 -30 C-6 -10 -4 12 2 28', '#9c7f58', 1.2, ' stroke-opacity=".5"')}</g>`;
      }
      const lines = ['M0 -100 C-30 -60 -52 10 -36 84', 'M0 -100 C30 -60 52 10 36 84', 'M0 -100 C-8 -40 -10 30 -4 86', 'M0 -96 C-56 -50 -80 18 -64 62', 'M0 -96 C56 -50 80 18 64 62'];
      const blush = ['M-20 -70 C-50 -30 -60 20 -44 70', 'M24 -64 C46 -20 52 26 40 66', 'M-4 -80 C-14 -20 -14 40 -8 80', 'M-40 -30 C-58 0 -56 40 -40 66'];
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)}) scale(${n(s)})">
        <path d="M-5 -108 L-4 -140 Q0 -146 4 -140 L5 -108Z" fill="#c4ab80"/>
        <path d="M-5 -110 C-10 -78 -80 -58 -86 2 C-91 54 -46 86 0 86 C46 86 91 54 86 2 C80 -58 10 -78 5 -110Z" fill="url(#c-bulb)" stroke="#7d6644" stroke-opacity=".55" stroke-width="2"/>
        ${blush.map((d) => stroke(d, pick(rand, ['#9a5a86', '#8a4a7a', '#a86a8e']), 9, ` stroke-opacity="${n(0.12 + rand() * 0.16)}"`)).join('')}
        ${lines.map((d) => stroke(d, '#7d6646', 2, ' stroke-opacity=".45"')).join('')}
        <ellipse cx="-30" cy="-20" rx="14" ry="30" fill="#fff" opacity=".35" transform="rotate(14 -30 -20)"/>
        ${['M-12 86 q-4 12 -12 18', 'M-2 88 q-2 12 -3 20', 'M8 87 q5 10 10 16'].map((d) => stroke(d, '#a8916c', 2.4)).join('')}</g>`;
    }),
  }),
  // Whole nutmeg: brown ovals, their skin a net of fine grooves and ridges
  'hills-nutmeg': (rand, put = place) => ({
    base: '#1e1108',
    defs: [['a', '#b48250', '#7a4c28', '#3a2110'], ['b', '#a06c3c', '#6a3f20', '#2e1a0c'], ['c', '#bf9462', '#86592f', '#44280f']]
      .map(([id, a, b, c]) => `<radialGradient id="c-nut-${id}" cx=".36" cy=".32" r=".8"><stop offset="0" stop-color="${a}"/><stop offset=".5" stop-color="${b}"/><stop offset="1" stop-color="${c}"/></radialGradient>`).join(''),
    items: put(rand, 70, (x, y, i) => {
      const rx = 38 + rand() * 9;
      const ry = 48 + rand() * 10;
      const a = rand() * 360;
      let grooves = '';
      for (let k = 0; k < 22; k++) {
        const t = rand() * Math.PI * 2;
        const q = Math.sqrt(rand()) * 0.9;
        const [px, py] = [Math.cos(t) * rx * q, Math.sin(t) * ry * q];
        const dir = rand() * Math.PI * 2;
        const len = 10 + rand() * 22;
        const [ex, ey] = [px + Math.cos(dir) * len, py + Math.sin(dir) * len];
        const bend = (rand() - 0.5) * 16;
        const d = `M${n(px)} ${n(py)} Q${n((px + ex) / 2 + bend)} ${n((py + ey) / 2 - bend)} ${n(ex)} ${n(ey)}`;
        grooves += stroke(d, '#24130a', 1.7, ' stroke-opacity=".5"') + stroke(d, '#e0b888', 1, ' stroke-opacity=".28" transform="translate(1.4 -1.4)"');
      }
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})"><clipPath id="c-n${i}"><ellipse rx="${n(rx)}" ry="${n(ry)}"/></clipPath>
        <ellipse rx="${n(rx)}" ry="${n(ry)}" fill="url(#c-nut-${pick(rand, ['a', 'b', 'c'])})" stroke="#160b04" stroke-opacity=".55" stroke-width="1.5"/>
        <g clip-path="url(#c-n${i})">${grooves}</g>
        <ellipse cx="${n(-rx * 0.35)}" cy="${n(-ry * 0.42)}" rx="${n(rx * 0.25)}" ry="${n(ry * 0.12)}" fill="#fff3dc" opacity=".2" transform="rotate(-30)"/></g>`;
    }),
  }),
  // Whole mace: flat lacy blades, red to orange: a web from the foot, its strands wavy and forked
  'hills-mace': (rand, put = place) => ({
    base: '#4a1208',
    defs: '',
    items: put(rand, 130, (x, y) => {
      const a = rand() * 360;
      const len = 50 + rand() * 36;
      const count = 5 + Math.floor(rand() * 3);
      const tone = pick(rand, [['#9c2a16', '#c8461f', '#e06a2c'], ['#b33a1a', '#d4542a', '#ec8a3e'], ['#c24a1e', '#e06a2c', '#f29a4a'], ['#a23218', '#c84a22', '#e27434']]);
      const tips = [];
      let strands = '';
      for (let k = 0; k < count; k++) {
        const t = -0.7 + (k / (count - 1)) * 1.4 + (rand() - 0.5) * 0.14;
        const L = len * (0.75 + rand() * 0.3);
        const tip = [Math.sin(t) * L, -Math.cos(t) * L];
        tips.push(tip);
        const w1 = (rand() - 0.5) * 12;
        const mid = [tip[0] * 0.55 + w1, tip[1] * 0.55];
        const d = `M0 0 Q${n(tip[0] * 0.25 + w1)} ${n(tip[1] * 0.3)} ${n(mid[0])} ${n(mid[1])} T${n(tip[0])} ${n(tip[1])}`;
        const side = rand() < 0.5 ? -1 : 1;
        const fork = [mid[0] + Math.sin(t + side * 0.5) * L * 0.4, mid[1] - Math.cos(t + side * 0.5) * L * 0.4];
        strands += stroke(d, tone[1], 4.5 + rand() * 2.5) + stroke(`M${n(mid[0])} ${n(mid[1])} Q${n((mid[0] + fork[0]) / 2 + side * 4)} ${n((mid[1] + fork[1]) / 2)} ${n(fork[0])} ${n(fork[1])}`, tone[1], 3.2)
          + stroke(d, tone[2], 1.4, ' stroke-opacity=".7" transform="translate(-.8 -.8)"');
      }
      const web = `M0 4 ${tips.map(([tx, ty], k) => { const p = k ? tips[k - 1] : [0, 0]; return `Q${n((p[0] + tx) * 0.42)} ${n((p[1] + ty) * 0.42)} ${n(tx * 0.7)} ${n(ty * 0.7)}`; }).join(' ')} Z`;
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(a)})"><path d="${web}" fill="${tone[0]}" stroke="#5a1408" stroke-opacity=".5" stroke-width="1"/>${strands}</g>`;
    }),
  }),
  // Premium tea: whole black tea leaf, twisted, a golden tip here and there
  'premium-tea': (rand, put = place) => ({
    base: '#120a06',
    defs: '',
    items: put(rand, 1300, (x, y) => {
      const L = 22 + rand() * 26;
      const w = 5 + rand() * 3.5;
      const gold = rand() < 0.05;
      const d = `M${n(-L / 2)} 0 C${n(-L / 6)} ${n(w * 0.9)} ${n(L / 6)} ${n(-w * 0.9)} ${n(L / 2)} 0`;
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rand() * 360)})">${stroke(d, gold ? pick(rand, ['#a87a3a', '#c4934a']) : pick(rand, ['#1e140c', '#2a1b10', '#3a2616', '#4a321d', '#2f1f12', '#56391f']), w)}${stroke(d, '#ffffff', w * 0.25, ' stroke-opacity=".07" transform="translate(0 -1.5)"')}</g>`;
    }),
  }),
  // Premium dust tea: fine dark granules
  'premium-dust-tea': (rand, put = place) => ({
    base: '#2a180c',
    defs: '',
    items: put(rand, 9000, (x, y) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1.3 + rand() * 1.5)}" fill="${pick(rand, ['#3a2312', '#4a2e18', '#5c3a1f', '#24150a', '#6b4524', '#1a0f06'])}"/>`),
  }),
  // Delight tea: round CTC granules
  'delight-tea': (rand, put = place) => ({
    base: '#170e08',
    defs: '',
    items: put(rand, 4600, (x, y) => {
      const r = 2.8 + rand() * 2.2;
      const shine = rand() < 0.4 ? `<circle cx="${n(x - r * 0.35)}" cy="${n(y - r * 0.35)}" r="${n(r * 0.35)}" fill="#fff" opacity=".13"/>` : '';
      return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${pick(rand, ['#2a1a10', '#3b2616', '#4d321c', '#20140c', '#5a3b22'])}"/>${shine}`;
    }),
  }),
  // Green tea: rolled and broken leaves in olive greens, a few paler stems
  'green-tea': (rand, put = place) => ({
    base: '#2a3414',
    defs: '',
    items: put(rand, 1500, (x, y) => {
      const L = 14 + rand() * 22;
      const w = 4 + rand() * 5;
      const curl = (rand() - 0.5) * w * 1.6;
      const leaf = `M${n(-L / 2)} 0 Q${n(-L / 6)} ${n(-w + curl)} ${n(L / 2)} ${n(curl / 2)} Q${n(L / 6)} ${n(w + curl)} ${n(-L / 2)} 0Z`;
      const color = rand() < 0.06 ? pick(rand, ['#a9b36a', '#bfc483']) : pick(rand, ['#4f5d24', '#5d6b2c', '#6c7a36', '#3e4a1c', '#7a8740', '#56642a', '#465320']);
      return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(rand() * 360)})"><path d="${leaf}" fill="${color}" stroke="#1f280c" stroke-opacity=".5" stroke-width=".8"/>${stroke(`M${n(-L / 2.4)} ${n(curl / 6)} L${n(L / 2.4)} ${n(curl / 3)}`, '#d6dc9a', 0.7, ' stroke-opacity=".25"')}</g>`;
    }),
  }),
  // Masala tea: a pale tan premix powder, flecked with spice
  'masala-tea': (rand, put = place) => ({
    base: '#d3ad7a',
    defs: '',
    items: put(rand, 6500, (x, y) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(0.9 + rand() * 1.1)}" fill="${pick(rand, ['#c49a63', '#e3c596', '#b9884f', '#dcbd8e', '#a8743f', '#efd6ad'])}" opacity=".85"/>`)
      + put(rand, 320, (x, y) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(1.1 + rand() * 1.3)}" fill="${pick(rand, ['#7a3a1c', '#5a2a14', '#8e4a22'])}"/>`),
  }),
};

// ---- The label, flat, in the pouch's style: the drawing in its arch on the left, the name on the
// right, between gold lines that run all the way round; the front framed by gold uprights ----
const VEG = '<svg class="veg" viewBox="0 0 20 20" aria-label="Vegetarian"><rect x="1" y="1" width="18" height="18" fill="#fff" stroke="#1a8f3c" stroke-width="2"/><circle cx="10" cy="10" r="5" fill="#1a8f3c"/></svg>';

function labelHTML(product, theme, logo) {
  const c = LW / 2;
  const tile = 26;
  const petal = (a) => `<ellipse cx="20" cy="16.6" rx="1.5" ry="3.1" transform="rotate(${a} 20 20)"/>`;
  const lattice = `<svg class="full lattice" aria-hidden="true"><defs><pattern id="l-lattice" width="${tile}" height="${tile}" viewBox="0 0 40 40" patternUnits="userSpaceOnUse">
      <path d="M20 0 L40 20 L20 40 L0 20Z" fill="none" stroke="${GOLD}" stroke-width=".6"/><g fill="${GOLD}">${[0, 90, 180, 270].map(petal).join('')}</g>
    </pattern></defs><rect width="100%" height="100%" fill="url(#l-lattice)"/></svg>`;
  // The arch, lit from within, behind the drawing
  const ax = c - 112;
  const hw = 84;
  const crown = 54;
  const arch = (inset) => `M${ax - hw + inset} ${LH} V${crown + hw} A${hw - inset} ${hw - inset} 0 0 1 ${ax + hw - inset} ${crown + hw} V${LH}`;
  const archSvg = `<svg class="full" viewBox="0 0 ${LW} ${LH}" aria-hidden="true">
    <defs><radialGradient id="l-glow" cx=".5" cy=".3" r=".62"><stop offset="0" stop-color="${mix(theme.mid, GOLD, 0.42)}"/><stop offset=".5" stop-color="${mix(theme.mid, GOLD, 0.16)}"/><stop offset="1" stop-color="${theme.mid}"/></radialGradient></defs>
    <path d="${arch(0)}Z" fill="url(#l-glow)"/>
    <path d="${arch(0)}" fill="none" stroke="${GOLD}" stroke-width="1.6"/><path d="${arch(5)}" fill="none" stroke="#f2d38a" stroke-opacity=".7" stroke-width=".8"/>
    <path d="M${ax} ${crown - 7} L${ax + 5} ${crown} L${ax} ${crown + 7} L${ax - 5} ${crown}Z" fill="${GOLD}" stroke="${theme.top}" stroke-width="1"/></svg>`;
  const hills = `<svg class="full" viewBox="0 0 ${LW} ${LH}" preserveAspectRatio="none" aria-hidden="true"><g transform="translate(0 ${LH - 66}) scale(${n(LW / 300)} ${n(66 / 120)})">
    <path d="M0 52 C30 34 52 30 78 44 C104 58 122 22 156 18 C190 14 206 44 232 40 C258 36 276 20 300 28 V120 H0Z" fill="${mix(theme.deep, theme.mid, 0.35)}"/>
    <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66 V120 H0Z" fill="${mix(theme.deep, '#000000', 0.2)}"/>
    <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66" fill="none" stroke="${GOLD}" stroke-width="1" vector-effect="non-scaling-stroke"/></g></svg>`;
  // Gold lines all the way round, top and foot; gold uprights either side of the front
  const side = 224;
  const diamond = (x, y) => `<path d="M${x} ${y - 6} L${x + 4.2} ${y} L${x} ${y + 6} L${x - 4.2} ${y}Z" fill="${GOLD}"/>`;
  const frame = `<svg class="full" viewBox="0 0 ${LW} ${LH}" aria-hidden="true">
    <path d="M0 11 H${LW} M0 ${LH - 11} H${LW} M${c - side} 11 V${LH - 11} M${c + side} 11 V${LH - 11}" stroke="${GOLD}" stroke-width="2"/>
    <path d="M0 16.5 H${LW} M0 ${LH - 16.5} H${LW} M${c - side + 5} 16.5 V${LH - 16.5} M${c + side - 5} 16.5 V${LH - 16.5}" stroke="#f2d38a" stroke-opacity=".7" stroke-width=".8"/>
    ${diamond(c - side, 11)}${diamond(c + side, 11)}${diamond(c - side, LH - 11)}${diamond(c + side, LH - 11)}</svg>`;
  const kind = product.kind && !product.kind.includes('[') ? `<div class="kind"><i></i>${esc(product.kind)}<i></i></div>` : '';
  return `<div class="label" style="width:${LW}px;height:${LH}px">
    ${lattice}${archSvg}${hills}
    <div class="art" style="left:${n(ax - 100)}px;width:200px;top:${n(LH - 24 - (292 / 300) * 200)}px">${art(product.art)}</div>
    ${frame}
    <div class="text" style="left:${n(c - 8)}px;width:220px">
      <div class="logo">${logo}</div>
      <div class="names"><h1>${esc(product.name)}</h1>${product.tamil ? `<div class="tamil">${esc(product.tamil)}</div>` : ''}${kind}</div>
      <div class="foot">${VEG}<div class="net"><small>NET WT.</small><b>${esc(product.sizes[0])}</b></div></div>
    </div>
  </div>`;
}

// The label round the jar: thin strips of the flat label, each where the curve puts it, squeezed
// toward the sides, lowered by the ring's curve and tilted along it (so its edges run smooth)
function wrap(html) {
  const STEP = 4;
  let out = '';
  for (let u = 0; u < LW; u += STEP) {
    const t0 = (u - LW / 2) / R;
    const t1 = (Math.min(u + STEP, LW) - LW / 2) / R;
    const x0 = CX + R * Math.sin(t0);
    const w = CX + R * Math.sin(t1) - x0;
    if (w < 0.03) continue;
    const [y0, y1] = [E * R * Math.cos(t0), E * R * Math.cos(t1)];
    const tilt = Math.atan((y1 - y0) / w);
    // placed by its transform, not left/top, so it is not rounded to whole pixels
    out += `<div class="strip" style="width:${n(w + 0.7)}px;height:${LH}px;transform:translate(${x0.toFixed(3)}px, ${(LABEL.top + y0).toFixed(3)}px) skewY(${tilt.toFixed(5)}rad)">`
      + `<div class="flat" style="transform:scaleX(${(w / STEP).toFixed(5)}) translateX(${-u}px)">${html}</div></div>`;
  }
  return `<div class="strips">${out}</div>`;
}

// ---- Covers for the marketplaces (?cover=1: the jar alone on white; ?cover=spill: with the product
// spilled in front of it, and for black pepper a fresh sprig). No words but the label's own. ----
// Where a heap's items go: thick at the middle and raised there (rise), drawn back to front.
let serial = 10000; // item numbers that the jar's own (from 0) never reach
function heap({ cx, cy, rx, ry, rise = 0, density = 1, spread = 0.75, size = 1 }) {
  return (rand, count, draw) => {
    const total = Math.max(1, Math.round(((count * Math.PI * rx * ry) / SHOW_AREA) * density));
    const spots = [];
    for (let i = 0; i < total; i++) {
      const t = rand() * Math.PI * 2;
      const q = rand() ** spread;
      const y = cy + Math.sin(t) * ry * q;
      spots.push([cx + Math.cos(t) * rx * q, y, y - rise * (1 - q * q)]);
    }
    spots.sort((a, b) => a[1] - b[1]);
    return spots.map(([x, , y]) => {
      const item = draw(x, y, serial++);
      return size === 1 ? item : `<g transform="translate(${n(x)} ${n(y)}) scale(${size}) translate(${n(-x)} ${n(-y)})">${item}</g>`;
    }).join('');
  };
}
// The small things sit on a mound of their own colour, so the heap looks full
const MOUND = new Set(['hills-black-pepper', 'premium-tea', 'premium-dust-tea', 'delight-tea', 'green-tea', 'masala-tea']);

// A sprig of the pepper vine: glossy heart-shaped leaves and a spike of green peppercorns
function pepperSprig(rand) {
  const leaf = (x, y, a, L, W) => {
    const d = `M0 0 C${n(L * 0.16)} ${n(-W * 0.95)} ${n(L * 0.68)} ${n(-W * 0.72)} ${L} 0 C${n(L * 0.68)} ${n(W * 0.72)} ${n(L * 0.16)} ${n(W * 0.95)} 0 0Z`;
    const veins = [-1, 1].map((s) => `M${n(L * 0.04)} 0 C${n(L * 0.3)} ${n(s * W * 0.62)} ${n(L * 0.62)} ${n(s * W * 0.5)} ${n(L * 0.9)} ${n(s * W * 0.08)}`).join(' ');
    return `<g transform="translate(${x} ${y}) rotate(${a})">
      <path d="${d}" fill="#2a1c10" opacity=".2" transform="translate(6 10)" filter="url(#sp-blur)"/>
      <path d="${d}" fill="url(#sp-leaf)" stroke="#24470f" stroke-width="1.2"/>
      ${stroke(`M0 0 Q${n(L * 0.5)} ${n(-W * 0.05)} ${n(L * 0.96)} 0`, '#c4dc8a', 2.2, ' stroke-opacity=".7"')}
      ${stroke(veins, '#b4d07a', 1.4, ' stroke-opacity=".45"')}
      ${stroke(`M${n(L * 0.22)} ${n(-W * 0.5)} C${n(L * 0.4)} ${n(-W * 0.66)} ${n(L * 0.6)} ${n(-W * 0.56)} ${n(L * 0.76)} ${n(-W * 0.36)}`, '#fff', 5, ' stroke-opacity=".2"')}</g>`;
  };
  // The spike along a curve from (x0, y0) to (x1, y1), its berries either side of the stalk
  const spike = (x0, y0, x1, y1, bx, by) => {
    const [qx, qy] = [(x0 + x1) / 2 + bx, (y0 + y1) / 2 + by];
    let out = `<path d="M${x0} ${y0} Q${n(qx)} ${n(qy)} ${x1} ${y1}" fill="none" stroke="#2a1c10" stroke-opacity=".18" stroke-width="10" transform="translate(4 8)" filter="url(#sp-blur)"/>`
      + stroke(`M${x0} ${y0} Q${n(qx)} ${n(qy)} ${x1} ${y1}`, '#5d7f2a', 4);
    const N = 26;
    for (let i = 0; i < N; i++) {
      const t = 0.05 + (i / (N - 1)) * 0.95;
      const px = (1 - t) ** 2 * x0 + 2 * (1 - t) * t * qx + t * t * x1;
      const py = (1 - t) ** 2 * y0 + 2 * (1 - t) * t * qy + t * t * y1;
      const tx = 2 * (1 - t) * (qx - x0) + 2 * t * (x1 - qx);
      const ty = 2 * (1 - t) * (qy - y0) + 2 * t * (y1 - qy);
      const len = Math.hypot(tx, ty);
      const side = i % 2 ? 1 : -1;
      const r = 9 + rand() * 2 - t * 2.5;
      const [cx, cy] = [px + (-ty / len) * side * 6.5, py + (tx / len) * side * 6.5];
      out += `<circle cx="${n(cx)}" cy="${n(cy)}" r="${n(r)}" fill="url(#sp-berry-${pick(rand, ['a', 'b'])})" stroke="#2f520e" stroke-opacity=".35"/>`
        + `<circle cx="${n(cx - r * 0.35)}" cy="${n(cy - r * 0.38)}" r="${n(r * 0.28)}" fill="#fff" opacity=".35"/>`;
    }
    return out;
  };
  return {
    defs: `<linearGradient id="sp-leaf" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#6e9e34"/><stop offset=".5" stop-color="#3f721d"/><stop offset="1" stop-color="#2a5514"/></linearGradient>
      <radialGradient id="sp-berry-a" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#c2e266"/><stop offset=".5" stop-color="#7aa62e"/><stop offset="1" stop-color="#3e6a14"/></radialGradient>
      <radialGradient id="sp-berry-b" cx=".38" cy=".34" r=".75"><stop offset="0" stop-color="#aed056"/><stop offset=".5" stop-color="#649224"/><stop offset="1" stop-color="#31580f"/></radialGradient>`,
    // Behind the right-hand heap: the stem and its leaves, reaching out to the right
    leaves: stroke('M915 1000 Q860 978 800 945', '#56782a', 6) + leaf(850, 978, -40, 122, 52) + leaf(822, 962, -84, 108, 46) + leaf(884, 994, 4, 112, 48),
    // Over the heap's front: the spike, hanging from the stem's end
    spike: spike(800, 945, 632, 998, -10, 32),
  };
}

function spill(key) {
  const rand = seeded(key.length * 104729 + 17);
  const draw = (where) => CONTENTS[key](rand, heap(where));
  // Whole garlic, nutmeg and mace are big: fewer, a little smaller and higher, so none runs off the bottom
  const big = !MOUND.has(key);
  const loose = draw(big
    ? { cx: 500, cy: 962, rx: 440, ry: 16, density: 0.05, spread: 0.5, size: 0.85 }
    : { cx: 500, cy: 1018, rx: 430, ry: 34, density: 0.07, spread: 0.5 });
  const piles = (big
    ? [{ cx: 300, cy: 950, rx: 120, ry: 22, rise: 10, density: 1.1, size: 0.85 }, { cx: 700, cy: 942, rx: 165, ry: 28, rise: 14, density: 1.1, size: 0.85 }]
    : [{ cx: 300, cy: 985, rx: 118, ry: 34, rise: 34, density: 1.7 }, { cx: 700, cy: 975, rx: 160, ry: 42, rise: 44, density: 1.7 }]
  ).map((p) => ({ ...p, fill: draw(p) }));
  const sprig = key === 'hills-black-pepper' ? pepperSprig(rand) : null;
  const shadow = (p) => `<ellipse cx="${p.cx}" cy="${n(p.cy + p.ry * 0.35)}" rx="${n(p.rx * 1.06)}" ry="${n(p.ry * 0.85)}" fill="#2a1c10" opacity=".22" filter="url(#sp-soft)"/>`;
  const mound = (p) => (MOUND.has(key)
    ? `<path d="M${n(p.cx - p.rx * 0.92)} ${p.cy} C${n(p.cx - p.rx * 0.55)} ${n(p.cy - p.ry * 0.9 - p.rise)} ${n(p.cx + p.rx * 0.55)} ${n(p.cy - p.ry * 0.9 - p.rise)} ${n(p.cx + p.rx * 0.92)} ${p.cy} A${n(p.rx * 0.92)} ${n(p.ry * 0.92)} 0 0 1 ${n(p.cx - p.rx * 0.92)} ${p.cy}Z" fill="${p.fill.base}"/>`
    : '');
  return `<svg class="spill" viewBox="0 0 1000 1100" style="height:1100px" aria-hidden="true">
    <defs>${loose.defs}${sprig ? sprig.defs : ''}
      <filter id="sp-soft" x="-30%" y="-100%" width="160%" height="300%"><feGaussianBlur stdDeviation="7"/></filter>
      <filter id="sp-blur" x="-30%" y="-30%" width="160%" height="160%"><feGaussianBlur stdDeviation="4"/></filter></defs>
    ${piles.map(shadow).join('')}
    ${loose.items}
    ${sprig ? sprig.leaves : ''}
    ${piles.map((p) => mound(p) + p.fill.items).join('')}
    ${sprig ? sprig.spike : ''}
  </svg>`;
}

// What make.js takes of a cover: a square round the jar (and the spill)
const COVER_CROP = { 1: { x: 50, y: 80, width: 900, height: 900 }, spill: { x: 0, y: 70, width: 1000, height: 1000 } };

// ---- One jar ----
async function jar(key) {
  const product = PRODUCTS[key];
  if (!product || product.common || !CONTENTS[key]) throw new Error(`No jar for ${key}`);
  const theme = THEMES[product.theme];
  for (const part of ['top', 'mid', 'deep']) document.documentElement.style.setProperty(`--${part}`, theme[part]);
  const logo = await (await fetch('/brand/kurinji-roots/logo-on-dark.svg')).text();
  const fill = CONTENTS[key](seeded(key.length * 7919 + key.charCodeAt(0)));
  const bottomArc = BASE + R * E;

  const back = `<svg viewBox="0 0 1000 1000" aria-hidden="true">
    <defs>
      <radialGradient id="shadow"><stop offset="0" stop-color="#2a1c10" stop-opacity=".34"/><stop offset=".6" stop-color="#2a1c10" stop-opacity=".12"/><stop offset="1" stop-color="#2a1c10" stop-opacity="0"/></radialGradient>
      <filter id="soft" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="5"/></filter>
      <clipPath id="inside"><path d="${jarPath(WALL)}"/></clipPath>
      <clipPath id="whole"><path d="${jarPath()}"/></clipPath>
      <linearGradient id="sides" x1="${CX - R}" x2="${CX + R}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#000" stop-opacity=".58"/><stop offset=".12" stop-color="#000" stop-opacity=".2"/><stop offset=".3" stop-color="#000" stop-opacity="0"/>
        <stop offset=".7" stop-color="#000" stop-opacity="0"/><stop offset=".88" stop-color="#000" stop-opacity=".22"/><stop offset="1" stop-color="#000" stop-opacity=".6"/></linearGradient>
      <linearGradient id="under" x1="0" x2="0" y1="${SHOULDER}" y2="${BODY + 10}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#000" stop-opacity=".5"/><stop offset="1" stop-color="#000" stop-opacity="0"/></linearGradient>
      <linearGradient id="edges" x1="${CX - R}" x2="${CX + R}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#fff" stop-opacity=".7"/><stop offset=".012" stop-color="#fff" stop-opacity=".2"/><stop offset=".03" stop-color="#3c2d1e" stop-opacity=".2"/><stop offset=".07" stop-color="#fff" stop-opacity="0"/>
        <stop offset=".93" stop-color="#fff" stop-opacity="0"/><stop offset=".97" stop-color="#3c2d1e" stop-opacity=".2"/><stop offset=".988" stop-color="#fff" stop-opacity=".2"/><stop offset="1" stop-color="#fff" stop-opacity=".65"/></linearGradient>
      <linearGradient id="foot" x1="0" x2="0" y1="${BASE - FOOT - 10}" y2="${bottomArc}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#fff" stop-opacity=".2"/><stop offset=".5" stop-color="#fff" stop-opacity=".5"/><stop offset="1" stop-color="#f3ebdd" stop-opacity=".7"/></linearGradient>
      ${fill.defs}
    </defs>
    <ellipse cx="${CX}" cy="${n(bottomArc - 6)}" rx="${n(R * 1.16)}" ry="40" fill="url(#shadow)"/>
    <ellipse cx="${CX}" cy="${n(bottomArc - 3)}" rx="${n(R * 0.96)}" ry="11" fill="#1e140b" opacity=".38" filter="url(#soft)"/>
    <g clip-path="url(#inside)">
      <rect x="0" y="0" width="1000" height="1000" fill="${fill.base}"/>
      ${fill.items}
      <rect x="0" y="0" width="1000" height="1000" fill="url(#sides)"/>
      <rect x="0" y="0" width="1000" height="${BODY + 10}" fill="url(#under)"/>
    </g>
    <g clip-path="url(#whole)">
      <path d="${jarPath()} ${jarPath(WALL)}" fill-rule="evenodd" fill="#fff" fill-opacity=".1"/>
      <rect x="0" y="${BASE - FOOT - 12}" width="1000" height="${FOOT + 60}" fill="url(#foot)" clip-path="url(#below)"/>
      <rect x="0" y="0" width="1000" height="1000" fill="url(#edges)"/>
    </g>
    <clipPath id="below"><path d="${jarPath()} ${jarPath(WALL)}" clip-rule="evenodd"/></clipPath>
    <path d="M${CX - R + WALL + CORNER} ${BASE - FOOT} A${R - WALL - CORNER} ${n((R - WALL - CORNER) * E)} 0 0 0 ${CX + R - WALL - CORNER} ${BASE - FOOT}" fill="none" stroke="#2a1c10" stroke-opacity=".35" stroke-width="1.6"/>
    <path d="M${CX - R + WALL + CORNER} ${BASE - FOOT + 4} A${R - WALL - CORNER} ${n((R - WALL - CORNER) * E)} 0 0 0 ${CX + R - WALL - CORNER} ${BASE - FOOT + 4}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="1.4"/>
    <path d="${jarPath()}" fill="none" stroke="#4e3a26" stroke-opacity=".4" stroke-width="1.3"/>
  </svg>`;

  const capW = CAP.w;
  let knurls = '';
  for (let a = -86; a <= 86; a += 3) {
    const t = (a * Math.PI) / 180;
    const x = CX + capW * Math.sin(t);
    const foot = CAP.bottom - 9 + capW * E * Math.cos(t);
    knurls += `<path d="M${n(x)} ${CAP.top + 16} V${n(foot)}" stroke="#4a300a" stroke-opacity=".32" stroke-width="${n(0.4 + 1.5 * Math.cos(t))}"/>`
      + `<path d="M${n(x + 1.3 * Math.cos(t))} ${CAP.top + 16} V${n(foot)}" stroke="#fff3cf" stroke-opacity=".22" stroke-width="${n(0.3 + 0.8 * Math.cos(t))}"/>`;
  }
  const front = `<svg viewBox="0 0 1000 1000" aria-hidden="true">
    <defs>
      <clipPath id="whole2"><path d="${jarPath()}"/></clipPath>
      <linearGradient id="labelShade" x1="${CX - R}" x2="${CX + R}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#000" stop-opacity=".62"/><stop offset=".08" stop-color="#000" stop-opacity=".32"/><stop offset=".2" stop-color="#000" stop-opacity=".08"/>
        <stop offset=".3" stop-color="#fff" stop-opacity=".07"/><stop offset=".42" stop-color="#fff" stop-opacity="0"/><stop offset=".7" stop-color="#000" stop-opacity=".05"/>
        <stop offset=".88" stop-color="#000" stop-opacity=".3"/><stop offset="1" stop-color="#000" stop-opacity=".64"/></linearGradient>
      <linearGradient id="gloss" x1="0" x2="1" y1="0" y2="0"><stop offset="0" stop-color="#fff" stop-opacity="0"/><stop offset=".5" stop-color="#fff" stop-opacity=".3"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></linearGradient>
      <linearGradient id="capSide" x1="${CX - capW}" x2="${CX + capW}" y1="0" y2="0" gradientUnits="userSpaceOnUse">
        <stop offset="0" stop-color="#3e2a08"/><stop offset=".06" stop-color="#7a5310"/><stop offset=".2" stop-color="#c9973a"/><stop offset=".3" stop-color="#f2d38a"/><stop offset=".36" stop-color="#fff1c4"/>
        <stop offset=".44" stop-color="#e8c070"/><stop offset=".6" stop-color="#b8862e"/><stop offset=".8" stop-color="#8a5e14"/><stop offset=".94" stop-color="#5e400e"/><stop offset="1" stop-color="#3a2706"/></linearGradient>
      <linearGradient id="capTop" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff0c0"/><stop offset=".45" stop-color="#e3b65e"/><stop offset="1" stop-color="#a7771f"/></linearGradient>
      <linearGradient id="capShadow" x1="0" x2="0" y1="${CAP.bottom}" y2="${CAP.bottom + 40}" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="#1e1208" stop-opacity=".45"/><stop offset="1" stop-color="#1e1208" stop-opacity="0"/></linearGradient>
    </defs>
    <path d="${band(LABEL.top, LABEL.bottom)}" fill="url(#labelShade)"/>
    <path d="M${CX - R} ${LABEL.top} A${R} ${n(R * E)} 0 0 0 ${CX + R} ${LABEL.top}" fill="none" stroke="#fff" stroke-opacity=".18" stroke-width="1"/>
    <g clip-path="url(#whole2)">
      <rect x="${n(CX - 0.7 * R)}" y="${SHOULDER}" width="54" height="${BASE}" fill="url(#gloss)"/>
      <rect x="${n(CX - 0.5 * R)}" y="${SHOULDER}" width="9" height="${BASE}" fill="url(#gloss)" opacity=".6"/>
      <rect x="${n(CX + 0.76 * R)}" y="${SHOULDER}" width="15" height="${BASE}" fill="url(#gloss)"/>
      <path d="M${CX - NECK + 14} ${SHOULDER + 10} C${CX - NECK + 8} ${SHOULDER + 44} ${CX - R + 24} ${BODY - 44} ${CX - R + 16} ${BODY + 4}" fill="none" stroke="#fff" stroke-opacity=".55" stroke-width="3.5" stroke-linecap="round"/>
      <path d="M${CX + NECK - 20} ${SHOULDER + 14} C${CX + NECK - 14} ${SHOULDER + 40} ${CX + R - 34} ${BODY - 40} ${CX + R - 24} ${BODY}" fill="none" stroke="#fff" stroke-opacity=".25" stroke-width="2.5" stroke-linecap="round"/>
      <path d="${band(CAP.bottom, CAP.bottom + 40, RING.w)}" fill="url(#capShadow)"/>
    </g>
    <path d="M${CX - RING.w} ${RING.top} V${RING.bottom} A${RING.w} ${n(RING.w * E)} 0 0 0 ${CX + RING.w} ${RING.bottom} V${RING.top}Z" fill="#f6efe4" fill-opacity=".55" stroke="#4e3a26" stroke-opacity=".35" stroke-width="1.2"/>
    <path d="M${CX - RING.w + 4} ${RING.bottom - 3} A${RING.w - 4} ${n((RING.w - 4) * E)} 0 0 0 ${CX + RING.w - 4} ${RING.bottom - 3}" fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.5"/>
    <path d="M${CX - capW} ${CAP.top} V${CAP.bottom} A${capW} ${n(capW * E)} 0 0 0 ${CX + capW} ${CAP.bottom} V${CAP.top}Z" fill="url(#capSide)"/>
    ${knurls}
    <path d="M${CX - capW} ${CAP.bottom - 12} A${capW} ${n(capW * E)} 0 0 0 ${CX + capW} ${CAP.bottom - 12} V${CAP.bottom} A${capW} ${n(capW * E)} 0 0 1 ${CX - capW} ${CAP.bottom}Z" fill="#3a2506" fill-opacity=".28"/>
    <path d="M${CX - capW} ${CAP.top + 12} A${capW} ${n(capW * E)} 0 0 0 ${CX + capW} ${CAP.top + 12}" fill="none" stroke="#fff6d8" stroke-opacity=".45" stroke-width="1.4"/>
    <ellipse cx="${CX}" cy="${CAP.top}" rx="${capW}" ry="${n(capW * E)}" fill="url(#capTop)" stroke="#9a6a12" stroke-width="1.4"/>
    <ellipse cx="${CX}" cy="${CAP.top}" rx="${capW - 12}" ry="${n((capW - 12) * E)}" fill="none" stroke="#fff7dc" stroke-opacity=".6" stroke-width="1.2"/>
  </svg>`;

  const scene = document.createElement('div');
  scene.className = `scene${COVER ? ' cover' : params.get('bg') === '1' ? ' bg' : ''}`;
  scene.innerHTML = back + wrap(labelHTML(product, theme, logo)) + front + (COVER === 'spill' ? spill(key) : '');
  document.body.append(scene);
}

// ---- Every jar together: the back row a little smaller and higher, the front row before it ----
const GROUP = {
  back: ['green-tea', 'premium-dust-tea', 'delight-tea', 'masala-tea'],
  front: ['hills-black-pepper', 'dried-hills-garlic', 'premium-tea', 'hills-nutmeg', 'hills-mace'],
};
async function group() {
  const box = document.createElement('div');
  box.className = 'group scene';
  const row = (keys, size, gap, top) => keys.map((key, i) => {
    const left = 750 - ((keys.length - 1) / 2) * gap + i * gap - size / 2;
    return `<img src="/packs/print/jars/kurinji-roots-jar-${key}.png" style="left:${n(left)}px;top:${top}px;width:${size}px;height:${size}px" alt="">`;
  }).join('');
  box.innerHTML = row(GROUP.back, 470, 300, 40) + row(GROUP.front, 520, 282, 330);
  document.body.append(box);
  await Promise.all([...box.querySelectorAll('img')].map((img) => img.decode()));
}

async function main() {
  if (params.get('group') === '1') await group();
  else await jar(params.get('product'));
  await document.fonts.ready;
  await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
  const box = document.querySelector('.scene').getBoundingClientRect();
  const crop = COVER_CROP[COVER] || { x: 0, y: 0, width: box.width, height: box.height };
  window.jarDone = { x: box.x + crop.x, y: box.y + crop.y, width: crop.width, height: crop.height };
}
// Only on jar.html: other pages (cover.js) import the contents from here
if (location.pathname.endsWith('/jar.html')) main().catch((err) => { window.jarDone = { error: err.stack || err.message }; });
