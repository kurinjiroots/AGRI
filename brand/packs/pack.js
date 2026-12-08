// One stand-up pouch, front and back, for printing: make.js opens this page for each product and
// size and prints it to PDF (a page for each face, 3 mm of bleed all round), and takes a picture of
// it with the guides shown.
//   ?product=<key in products.js> &size=<one of its sizes> &guides=1 (the trim, the safe area, the zip)
import { COMMON, POUCHES, PRODUCTS } from './products.js';
import { art, sprig } from './art.js';

const params = new URLSearchParams(location.search);
const product = PRODUCTS[params.get('product')];
const size = params.get('size');
const pouch = POUCHES[size];

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
// Words still to come, in [brackets], show in magenta
const fill = (s) => esc(s).replace(/\[([^\]]+)\]/g, '<span class="todo">[$1]</span>');

const VEG = '<svg class="veg" viewBox="0 0 20 20" aria-label="Vegetarian"><rect x="1" y="1" width="18" height="18" fill="#fff" stroke="#1a8f3c" stroke-width="2"/><circle cx="10" cy="10" r="5" fill="#1a8f3c"/></svg>';

// The hills across the foot of the front: a far ridge, and a near one with a gold line along it
const HILLS = `<svg class="hills" viewBox="0 0 300 120" preserveAspectRatio="none">
  <path d="M0 52 C30 34 52 30 78 44 C104 58 122 22 156 18 C190 14 206 44 232 40 C258 36 276 20 300 28 V120 H0Z" fill="#241839"/>
  <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66 V120 H0Z" fill="#170f28"/>
  <path d="M0 78 C36 60 70 58 104 70 C138 82 160 56 198 54 C236 52 262 74 300 66" fill="none" stroke="#d9a441" stroke-width=".8" vector-effect="non-scaling-stroke"/>
</svg>`;

// The foot of the back's violet head, a gentle ridge
const EDGE = '<svg class="edge" viewBox="0 0 300 30" preserveAspectRatio="none"><path d="M0 0 H300 V8 C260 24 220 30 180 20 C140 10 110 26 70 24 C40 22 20 12 0 18Z" fill="#3a2860"/></svg>';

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
    ${HILLS}
    <div class="trim">
      ${sprig('class="corner left"')}${sprig('class="corner right"')}
      <div class="logo">${stacked}</div>
      <div class="names">
        <h1>${esc(product.name)}</h1>
        ${product.tamil ? `<div class="tamil">${esc(product.tamil)}</div>` : ''}
        <div class="kind"><span class="rule"></span>${fill(product.kind)}<span class="rule"></span></div>
      </div>
      <div class="art">${art(product.art)}</div>
      <div class="foot">
        ${VEG}
        <span class="site">${esc(COMMON.care.site)}</span>
        <div class="net"><small>NET WT.</small><b>${esc(size)}</b></div>
      </div>
    </div>`);
}

// The unit the sale price is given per: per kg from 1 kg, else per 100 g (as the rules allow)
const unitOfSale = () => (/kg/.test(size) ? 'kg' : '100 g');

function back(flat) {
  const sections = [
    [product.useTitle, product.use],
    ['Storage', product.storage || COMMON.storage],
    ['Ingredients', product.ingredients],
  ];
  return panel('back', `
    <div class="head">${EDGE}</div>
    <div class="trim">
      <div class="logo">${flat}</div>
      <div class="body">
        <h2>${esc(product.name)}${product.tamil ? `<span class="tamil">${esc(product.tamil)}</span>` : ''}</h2>
        ${product.about ? `<p class="about">${fill(product.about)}</p>` : ''}
        ${sections.map(([title, text]) => `<div class="sec"><h3>${esc(title)}</h3><p>${fill(text)}</p></div>`).join('')}
        ${product.nutrition ? '<div class="nutrition">[Nutritional information per 100 g: energy, protein, carbohydrate, total sugars, added sugars, total fat, saturated fat, trans fat, sodium]</div>' : ''}
        <div class="stamp">
          <div>Net quantity: <b>${esc(size)}</b></div>
          <div>MRP ₹ <br><small>(inclusive of all taxes)</small></div>
          <div>Unit sale price: ₹ <br><small>per ${unitOfSale()}</small></div>
          <div>Batch no.:</div>
          <div>Packed on:</div>
          <div>Best before: ${fill(COMMON.shelfLife)}</div>
        </div>
        <div class="legal">
          <p><b>Packed and marketed by:</b> ${fill(COMMON.packer)}</p>
          <p><b>FSSAI Lic. No.:</b> ${fill(COMMON.fssai)}</p>
          <p><b>Customer care:</b> ${esc(COMMON.care.phone)} · ${esc(COMMON.care.email)} · ${esc(COMMON.care.site)}, at the address above.</p>
          <p><b>Country of origin:</b> ${esc(COMMON.origin)}</p>
        </div>
        <div class="marks">${VEG}<div class="slot fssai">[FSSAI logo]</div><div class="slot barcode">[Barcode, GS1 EAN-13]</div></div>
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
  await document.fonts.ready;
  const fits = fitBack();
  const box = document.body.getBoundingClientRect();
  window.packDone = { fits, width: Math.ceil(box.width), height: Math.ceil(box.height) };
}

main().catch((err) => { window.packDone = { error: err.stack || err.message }; });
