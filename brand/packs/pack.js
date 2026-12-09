// One stand-up pouch, front and back, for printing: make.js opens this page for each product and
// size and prints it to PDF (a page for each face, 3 mm of bleed all round), and takes a picture of
// it with the guides shown.
//   ?product=<key in products.js> &size=<one of its sizes> &guides=1 (the trim, the safe area, the zip)
//   &video=1: the picture for the videos: no net weight (one picture stands for every size), and no
//   words still to come ([brackets])
import { COMMON, POUCHES, PRODUCTS, THEMES } from './products.js';
import { art, sprig } from './art.js';

const params = new URLSearchParams(location.search);
const product = PRODUCTS[params.get('product')];
const size = params.get('size');
const pouch = POUCHES[size];
const theme = THEMES[product?.theme] || THEMES.violet;
const FOR_VIDEO = params.get('video') === '1';
const SHOW_NET = !FOR_VIDEO;
const GOLD = '#d9a441';

// A colour part of the way (t, 0 to 1) from one to another
function mix(from, to, t) {
  const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const [a, b] = [rgb(from), rgb(to)];
  return `#${a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, '0')).join('')}`;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Words still to come, in [brackets], show in magenta
const fill = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<span class="todo">[$1]</span>');

const VEG = '<svg class="veg" viewBox="0 0 20 20" aria-label="Vegetarian"><rect x="1" y="1" width="18" height="18" fill="#fff" stroke="#1a8f3c" stroke-width="2"/><circle cx="10" cy="10" r="5" fill="#1a8f3c"/></svg>';

// The hills across the foot of the front: a far ridge, and a near one with a gold line along it,
// in the product's own colour
const HILLS = `<svg class="hills" viewBox="0 0 300 120" preserveAspectRatio="none">
  <path d="M0 52 C30 34 52 30 78 44 C104 58 122 22 156 18 C190 14 206 44 232 40 C258 36 276 20 300 28 V120 H0Z" fill="${mix(theme.deep, theme.mid, 0.35)}"/>
  <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66 V120 H0Z" fill="${mix(theme.deep, '#000000', 0.2)}"/>
  <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66" fill="none" stroke="${GOLD}" stroke-width=".8" vector-effect="non-scaling-stroke"/>
</svg>`;

// The foot of the back's coloured head, a gentle ridge
const EDGE = `<svg class="edge" viewBox="0 0 300 30" preserveAspectRatio="none"><path d="M0 0 H300 V8 C260 24 220 30 180 20 C140 10 110 26 70 24 C40 22 20 12 0 18Z" fill="${theme.mid}"/></svg>`;

// A faint gold lattice over the front, a small flower in each diamond, as on fine paper
function lattice() {
  const tile = 9 * (pouch.w / 150) * (96 / 25.4); // 9 mm on the 250 g pouch, in CSS pixels
  const petal = (a) => `<ellipse cx="20" cy="16.6" rx="1.5" ry="3.1" transform="rotate(${a} 20 20)"/>`;
  return `<svg class="lattice" aria-hidden="true"><defs><pattern id="lattice" width="${tile.toFixed(2)}" height="${tile.toFixed(2)}" viewBox="0 0 40 40" patternUnits="userSpaceOnUse">
      <path d="M20 0 L40 20 L20 40 L0 20Z" fill="none" stroke="${GOLD}" stroke-width=".6"/>
      <g fill="${GOLD}">${[0, 90, 180, 270].map(petal).join('')}<circle cx="0" cy="0" r="1.2"/><circle cx="40" cy="0" r="1.2"/><circle cx="0" cy="40" r="1.2"/><circle cx="40" cy="40" r="1.2"/></g>
    </pattern></defs><rect width="100%" height="100%" fill="url(#lattice)"/></svg>`;
}

// An arch behind the drawing, like the arch of the logo: lit from within, lined in gold twice,
// a gold diamond at its crown. Its feet go down behind the hills.
function archWindow() {
  const { w: W, h: H } = pouch;
  const k = W / 150;
  const r = 0.35 * W;
  const cx = W / 2;
  const top = 0.485 * H;
  const cy = top + r;
  const arch = (inset) => `M${(cx - r + inset).toFixed(2)} ${H + 3} V${cy.toFixed(2)} A${(r - inset).toFixed(2)} ${(r - inset).toFixed(2)} 0 0 1 ${(cx + r - inset).toFixed(2)} ${cy.toFixed(2)} V${H + 3}`;
  const d = 1.9 * k;
  return `<svg class="window" viewBox="0 0 ${W} ${H}" aria-hidden="true">
    <defs><radialGradient id="glow" cx=".5" cy=".3" r=".62">
      <stop offset="0" stop-color="${mix(theme.mid, GOLD, 0.42)}"/><stop offset=".5" stop-color="${mix(theme.mid, GOLD, 0.16)}"/><stop offset="1" stop-color="${theme.mid}"/>
    </radialGradient></defs>
    <path d="${arch(0)}Z" fill="url(#glow)"/>
    <path d="${arch(0)}" fill="none" stroke="${GOLD}" stroke-width="${(0.5 * k).toFixed(2)}"/>
    <path d="${arch(1.4 * k)}" fill="none" stroke="#f2d38a" stroke-opacity=".7" stroke-width="${(0.22 * k).toFixed(2)}"/>
    <path d="M${cx} ${(top - d).toFixed(2)} L${(cx + d * 0.7).toFixed(2)} ${top} L${cx} ${(top + d).toFixed(2)} L${(cx - d * 0.7).toFixed(2)} ${top}Z" fill="${GOLD}" stroke="${theme.top}" stroke-width="${(0.3 * k).toFixed(2)}"/>
  </svg>`;
}

const svgOf = async (file) => (await fetch(file)).text();

function panel(face, inner) {
  return `<section class="panel ${face}"><div class="fill"></div>${inner}
    <div class="guides"><div class="t"></div><div class="s"></div><div class="z"></div></div></section>`;
}

// Net quantity: its figures at least 4 mm tall on a face up to 500 cm², 6 mm above that
// (Legal Metrology (Packaged Commodities) Rules); Manrope's figures are 0.72 of the type size
function netSize() {
  const area = (pouch.w * pouch.h) / 100;
  const figures = area > 500 ? 6 : 4;
  return Math.max(figures / 0.72, (pouch.w / 150) * 6.2);
}

function front(stacked) {
  return panel('front', `
    ${lattice()}
    <div class="trim">${archWindow()}</div>
    ${HILLS}
    <div class="trim">
      ${sprig('class="corner left"')}${sprig('class="corner right"')}
      <div class="frame"><i class="tl"></i><i class="tr"></i><i class="bl"></i><i class="br"></i></div>
      <div class="logo">${stacked}</div>
      ${product.common ? '<div class="names"><div class="plate"><small>Product</small></div></div>' : `<div class="names">
        <h1>${esc(product.name)}</h1>
        ${product.tamil ? `<div class="tamil">${esc(product.tamil)}</div>` : ''}
        ${FOR_VIDEO && product.kind.includes('[') ? '' : `<div class="kind"><span class="rule"></span>${fill(product.kind)}<span class="rule"></span></div>`}
      </div>`}
      <div class="art">${art(product.art)}</div>
      <div class="foot${SHOW_NET ? '' : ' no-net'}">
        ${VEG}
        <span class="site">${esc(COMMON.care.site)}</span>
        <div class="net"${SHOW_NET ? '' : ' style="visibility: hidden"'}><small>NET WT.</small>${product.common ? '<b class="blank"></b>' : `<b>${esc(size)}</b>`}</div>
      </div>
    </div>`);
}

// The unit the sale price is given per: per kg from 1 kg, else per 100 g (as the rules allow)
const unitOfSale = () => (/kg/.test(size) ? 'kg' : '100 g');

function back(flat) {
  const sections = product.common ? [['Storage', COMMON.storage]] : [
    [product.useTitle, product.use],
    ['Storage', product.storage || COMMON.storage],
    ['Ingredients', product.ingredients],
  ];
  // On the common pouch the label (stuck or stamped on) gives the product and its details
  const stamp = product.common ? `<div class="stamp label">
          <div class="wide">Product:</div>
          <div class="wide tall">Ingredients:</div>
          <div>Net quantity:</div>
          <div>MRP ₹ <br><small>(inclusive of all taxes)</small></div>
          <div>Unit sale price: ₹ <br><small>per</small></div>
          <div>Batch no.:</div>
          <div>Packed on:</div>
          <div>Best before:</div>
        </div>` : `<div class="stamp">
          <div>Net quantity: <b>${esc(size)}</b></div>
          <div>MRP ₹ <br><small>(inclusive of all taxes)</small></div>
          <div>Unit sale price: ₹ <br><small>per ${unitOfSale()}</small></div>
          <div>Batch no.:</div>
          <div>Packed on:</div>
          <div>Best before: ${fill(COMMON.shelfLife)}</div>
        </div>`;
  return panel('back', `
    <div class="head">${EDGE}</div>
    <div class="trim">
      <div class="logo">${flat}</div>
      <div class="body">
        <h2>${esc(product.name)}${product.tamil ? `<span class="tamil">${esc(product.tamil)}</span>` : ''}</h2>
        ${product.about ? `<p class="about">${fill(product.about)}</p>` : ''}
        ${sections.map(([title, text]) => `<div class="sec"><h3>${esc(title)}</h3><p>${fill(text)}</p></div>`).join('')}
        ${product.nutrition ? '<div class="nutrition">[Nutritional information per 100 g: energy, protein, carbohydrate, total sugars, added sugars, total fat, saturated fat, trans fat, sodium]</div>' : ''}
        ${stamp}
        <div class="legal">
          <p><b>Packed and marketed by:</b> ${fill(COMMON.packer)}</p>
          <p><b>GSTIN:</b> ${esc(COMMON.gstin)}</p>
          <p><b>Customer care:</b> ${esc(COMMON.care.phone)} · ${esc(COMMON.care.email)} · ${esc(COMMON.care.site)}, at the address above.</p>
          <p><b>Country of origin:</b> ${esc(COMMON.origin)}</p>
        </div>
        <div class="marks">${VEG}<div class="fssai"><img src="/packs/fssai-logo.png" alt="fssai"><span>Lic. No. ${fill(COMMON.fssai)}</span></div></div>
      </div>
    </div>`);
}

// The back's words: as large as fit above the foot of the pouch (a quarter larger than the
// pouch's size at most), shrinking a little at a time
function fitBack() {
  const body = document.querySelector('.back .body');
  for (let s = 1.25; s > 0.6; s -= 0.03) {
    body.style.setProperty('--s', String(Math.max(s * (pouch.w / 150), 0.78 * s)));
    if (body.scrollHeight <= body.clientHeight + 1) return true;
  }
  return false;
}

async function main() {
  if (!product || !pouch || !product.sizes.includes(size)) throw new Error(`No pouch for ${params.get('product')} ${size}`);
  const [stacked, flat] = await Promise.all([svgOf('/brand/kurinji-roots/logo-stacked-on-dark.svg'), svgOf('/brand/kurinji-roots/logo-on-dark.svg')]);
  const root = document.documentElement.style;
  for (const part of ['top', 'mid', 'deep']) root.setProperty(`--${part}`, theme[part]);
  root.setProperty('--w', `${pouch.w}mm`);
  root.setProperty('--h', `${pouch.h}mm`);
  root.setProperty('--k', String(pouch.w / 150));
  root.setProperty('--zip', `${Math.round(pouch.h * 0.13)}mm`);
  root.setProperty('--net', `${netSize().toFixed(2)}mm`);
  const page = document.createElement('style');
  page.textContent = `@page { size: ${pouch.w + 6}mm ${pouch.h + 6}mm; margin: 0; }`;
  document.head.append(page);
  document.body.insertAdjacentHTML('beforeend', front(stacked) + back(flat));
  if (params.get('guides') !== '1') document.querySelectorAll('.guides').forEach((g) => g.remove());
  await Promise.all([document.fonts.ready, ...[...document.images].map((img) => img.decode())]);
  const fits = fitBack();
  const box = document.body.getBoundingClientRect();
  window.packDone = { fits, width: Math.ceil(box.width), height: Math.ceil(box.height) };
}

main().catch((err) => { window.packDone = { error: err.stack || err.message }; });
