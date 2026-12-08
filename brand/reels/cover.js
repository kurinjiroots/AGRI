// A product's cover picture, in the launch pictures' look (launch.js): the brand's night colour,
// gold fine lines, the double frame and the logo, the product's photo in an arch like the logo's,
// and beside it the product's name, its sizes and prices, and the shop's address. 1080 × 1080, for
// Instagram, Facebook and WhatsApp. make.js --covers opens this page for each product the shop
// lists, with the products and the shop's phone number as the shop gives them
// (/photos/products.json) and their photos (/photos/<file>), and saves the JPGs.
//   ?shop=hills|agro &id=<product id>

// Photos on the shop that are not of the product (packaging concepts printed with another tea's
// name): their covers show a tea sprig instead, until real photos are uploaded
const NOT_THE_PRODUCT = ['kurinji-roots-masala-tea', 'kurinji-roots-green-tea', 'kurinji-roots-delight-tea', 'kurinji-roots-premium-dust-tea', 'misty-crown-premium-tea'];

const SHOPS = {
  hills: {
    folder: 'kurinji-roots', site: 'kurinjiroots.com',
    night: '#2b1d47', deep: '#1c1230', light: '#f8f4ec', gold: '#d9a441', goldLight: '#f2d38a', goldDark: '#9a6a12',
  },
  agro: {
    folder: 'kurinji-roots-agro', site: 'agro.kurinjiroots.com',
    night: '#0b3b38', deep: '#062624', light: '#f3f7f6', gold: '#84cc16', goldLight: '#c8ef8a', goldDark: '#4d7c0f',
  },
};

const W = 1080;
const H = 1080;
const INSET = 30;
// The photo's arch, and the column of words beside it
const ARCH = { left: 92, right: 548, top: 192, bottom: 916 };
const COL = { left: 604, right: 994 };

const params = new URLSearchParams(location.search);
const shop = SHOPS[params.get('shop')] || SHOPS.hills;
const canvas = document.querySelector('canvas');
canvas.width = W;
canvas.height = H;
const ctx = canvas.getContext('2d');

const hash = (i) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };
function rgba(hex, alpha) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${alpha})`;
}

async function loadFonts() {
  const faces = [['Cormorant Garamond', 'cormorant-garamond', '500', 'italic'], ['Cormorant Garamond', 'cormorant-garamond', '600', 'normal'],
    ['Manrope', 'manrope', '500', 'normal'], ['Manrope', 'manrope', '600', 'normal'], ['Manrope', 'manrope', '700', 'normal'], ['Manrope', 'manrope', '800', 'normal']];
  await Promise.all(faces.flatMap(([family, dir, weight, style]) => [
    new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-${weight}-${style}.woff2)`, { weight, style }),
    // The rupee sign is in the extended set
    ...(family === 'Manrope' ? [new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-ext-${weight}-${style}.woff2)`, { weight, style, unicodeRange: 'U+20A0-20C0' })] : []),
  ].map(async (face) => document.fonts.add(await face.load()))));
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${src}`));
    img.src = src;
  });
}

// One line of words; align is left, right or center. Returns its width.
function text(str, x, y, { font, fill, spacing = 0, alpha = 1, align = 'left' }) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  ctx.textBaseline = 'alphabetic';
  const width = ctx.measureText(str).width - spacing;
  const left = align === 'center' ? x - width / 2 : align === 'right' ? x - width : x;
  const px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.textAlign = 'left';
  ctx.fillStyle = typeof fill === 'function' ? fill(left, left + width, y - px * 0.75, y) : fill;
  ctx.fillText(str, left, y);
  ctx.restore();
  return width;
}

function measure(str, font, spacing = 0) {
  ctx.save();
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  const width = ctx.measureText(str).width - spacing;
  ctx.restore();
  return width;
}

function wrap(str, font, maxWidth) {
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && measure(next, font) > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  return lines;
}

// Gold foil across the letters
const foil = (x0, x1) => {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, shop.goldLight);
  g.addColorStop(0.35, shop.gold);
  g.addColorStop(0.55, shop.goldLight);
  g.addColorStop(0.8, shop.gold);
  g.addColorStop(1, shop.goldDark);
  return g;
};

function diamond(x, y, r, color) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.translate(x, y);
  ctx.rotate(Math.PI / 4);
  ctx.fillStyle = color;
  ctx.fillRect(-r, -r, r * 2, r * 2);
  ctx.restore();
}

// A rectangle with a round top, as the logo's arch
function archPath(left, top, right, bottom) {
  const r = (right - left) / 2;
  ctx.beginPath();
  ctx.moveTo(left, bottom);
  ctx.lineTo(left, top + r);
  ctx.arc(left + r, top + r, r, Math.PI, 0);
  ctx.lineTo(right, bottom);
  ctx.closePath();
}

function backdrop() {
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, shop.deep);
  base.addColorStop(0.5, shop.night);
  base.addColorStop(1, shop.deep);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // A soft light behind the photo
  const cx = (ARCH.left + ARCH.right) / 2;
  const cy = (ARCH.top + ARCH.bottom) / 2;
  const glow = ctx.createRadialGradient(cx, cy, 0, cx, cy, 620);
  glow.addColorStop(0, rgba(shop.gold, 0.2));
  glow.addColorStop(0.5, rgba(shop.gold, 0.05));
  glow.addColorStop(1, rgba(shop.gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  const edge = ctx.createRadialGradient(W / 2, H / 2, H * 0.3, W / 2, H / 2, H * 0.75);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
  // Gold dust along the edges only, clear of the photo, the words, the logo and the footer
  const clear = [[70, 160, W - 70, H - 110], [330, 60, W - 330, 165], [200, H - 120, W - 200, H - 55]];
  for (let i = 0; i < 90; i++) {
    const x = hash(i) * W;
    const y = hash(i + 3) * H;
    if (clear.some(([x0, y0, x1, y1]) => x > x0 && x < x1 && y > y0 && y < y1)) continue;
    ctx.fillStyle = rgba(shop.goldLight, 0.2 + 0.35 * hash(i + 5));
    ctx.beginPath();
    ctx.arc(x, y, 1.1 + hash(i + 11) * 2, 0, Math.PI * 2);
    ctx.fill();
  }
  // The double frame, with diamonds at the top and bottom centre
  for (const [inset, width, alpha] of [[INSET, 2, 0.6], [INSET + 12, 1, 0.38]]) {
    ctx.strokeStyle = rgba(shop.gold, alpha);
    ctx.lineWidth = width;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }
  diamond(W / 2, INSET, 6, shop.gold);
  diamond(W / 2, H - INSET, 6, shop.gold);
}

// The photo fills the arch (cut to fit, from its middle)
function photoInArch(img) {
  const w = ARCH.right - ARCH.left;
  const h = ARCH.bottom - ARCH.top;
  const scale = Math.max(w / img.naturalWidth, h / img.naturalHeight);
  const dw = img.naturalWidth * scale;
  const dh = img.naturalHeight * scale;
  ctx.save();
  archPath(ARCH.left, ARCH.top, ARCH.right, ARCH.bottom);
  ctx.clip();
  ctx.fillStyle = '#fff';
  ctx.fillRect(ARCH.left, ARCH.top, w, h);
  ctx.drawImage(img, ARCH.left + (w - dw) / 2, ARCH.top + (h - dh) / 2, dw, dh);
  ctx.restore();
}

// One tea leaf from its foot at (x, y), `angle` from upright
function leaf(x, y, length, width, angle) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.bezierCurveTo(-width, -length * 0.22, -width * 0.78, -length * 0.74, 0, -length);
  ctx.bezierCurveTo(width * 0.78, -length * 0.74, width, -length * 0.22, 0, 0);
  ctx.closePath();
  const fill = ctx.createLinearGradient(-width, 0, width, -length);
  fill.addColorStop(0, shop.goldDark);
  fill.addColorStop(0.45, shop.gold);
  fill.addColorStop(0.7, shop.goldLight);
  fill.addColorStop(1, shop.gold);
  ctx.fillStyle = fill;
  ctx.fill();
  // The midrib and the veins
  ctx.strokeStyle = rgba(shop.deep, 0.5);
  ctx.lineCap = 'round';
  ctx.lineWidth = 2.4;
  ctx.beginPath();
  ctx.moveTo(0, -length * 0.03);
  ctx.quadraticCurveTo(width * 0.08, -length * 0.5, 0, -length * 0.93);
  ctx.stroke();
  ctx.lineWidth = 1.5;
  for (let k = 1; k <= 4; k++) {
    const t = k / 5.2;
    const reach = width * 0.6 * Math.sin(Math.PI * Math.min(t + 0.12, 0.92));
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(width * 0.04, -length * t);
      ctx.quadraticCurveTo(side * reach * 0.5, -length * (t + 0.02), side * reach, -length * (t + 0.1));
      ctx.stroke();
    }
  }
  ctx.restore();
}

// No photo of the product yet: two leaves and a bud, as tea is plucked, in gold in the arch
function sprigInArch() {
  const cx = (ARCH.left + ARCH.right) / 2;
  ctx.save();
  archPath(ARCH.left, ARCH.top, ARCH.right, ARCH.bottom);
  ctx.clip();
  const inside = ctx.createLinearGradient(0, ARCH.top, 0, ARCH.bottom);
  inside.addColorStop(0, rgba(shop.light, 0.07));
  inside.addColorStop(1, rgba(shop.light, 0.02));
  ctx.fillStyle = inside;
  ctx.fillRect(ARCH.left, ARCH.top, ARCH.right - ARCH.left, ARCH.bottom - ARCH.top);
  const glow = ctx.createRadialGradient(cx, 600, 0, cx, 600, 300);
  glow.addColorStop(0, rgba(shop.gold, 0.22));
  glow.addColorStop(1, rgba(shop.gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(ARCH.left, ARCH.top, ARCH.right - ARCH.left, ARCH.bottom - ARCH.top);
  // The stem, then the lower leaf, the upper leaf and the bud
  ctx.strokeStyle = shop.gold;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx + 18, 852);
  ctx.bezierCurveTo(cx + 26, 740, cx - 14, 610, cx, 470);
  ctx.stroke();
  ctx.shadowColor = rgba('#000000', 0.35);
  ctx.shadowBlur = 24;
  ctx.shadowOffsetY = 8;
  leaf(cx + 10, 690, 232, 76, 0.95);
  leaf(cx - 4, 590, 226, 70, -0.97);
  leaf(cx, 482, 158, 30, 0.04);
  ctx.restore();
}

// The arch's gold outline, double like the logo's
function archOutline() {
  ctx.save();
  ctx.strokeStyle = shop.gold;
  ctx.lineWidth = 2.5;
  archPath(ARCH.left, ARCH.top, ARCH.right, ARCH.bottom);
  ctx.stroke();
  ctx.strokeStyle = rgba(shop.gold, 0.5);
  ctx.lineWidth = 1;
  archPath(ARCH.left - 12, ARCH.top - 12, ARCH.right + 12, ARCH.bottom + 12);
  ctx.stroke();
  ctx.restore();
}

// What the cover calls the product: its name without the words added for search engines or the
// shop's own name (which the logo says), and a second name (in brackets, or before a "|") under it
function namesOf(product) {
  let name = product.name.replace(/\s*\|\s*Kurinji Roots\s*$/i, '').replace(/\s+Online$/i, '').trim();
  let second = '';
  const bracket = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (bracket) [, name, second] = bracket;
  else if (name.includes('|')) [second, name] = name.split('|').map((part) => part.trim());
  return { name: name.replace(/^Kurinji Roots\s+/i, ''), second };
}

const rupees = (paise) => `₹${new Intl.NumberFormat('en-IN', { minimumFractionDigits: paise % 100 ? 2 : 0, maximumFractionDigits: 2 }).format(paise / 100)}`;
// "1KG" → "1 kg", "100 G" → "100 g"
function sizeLabel(label) {
  const m = String(label || '').trim().match(/^(\d+(?:\.\d+)?)\s*([a-z]+)$/i);
  return m ? `${m[1]} ${m[2].toLowerCase()}` : String(label || '').trim();
}
function sizesOf(product) {
  const list = product.variants && product.variants.length ? product.variants : [{ label: product.unit, price: product.price, mrp: product.mrp }];
  return list.slice(0, 4).map((v) => ({ label: sizeLabel(v.label), price: v.price, mrp: v.mrp > v.price ? v.mrp : null }));
}
const isTamil = (str) => /[஀-௿]/.test(str);

// The words beside the photo, as large as they fit above the address
function words(product) {
  const { name, second } = namesOf(product);
  const sizes = sizesOf(product);
  const maxWidth = COL.right - COL.left;
  let plan;
  for (const px of [72, 66, 60, 54]) {
    const nameFont = `600 ${px}px "Cormorant Garamond"`;
    const lines = wrap(name, nameFont, maxWidth);
    let y = 246 + 22 + px;
    const nameYs = lines.map((line, i) => y + i * px * 1.02);
    y = nameYs[nameYs.length - 1];
    const secondY = second ? y + 56 : null;
    y = (secondY || y) + 44;
    const ruleY = y;
    const rowYs = sizes.map((s, i) => ruleY + 66 + i * 64);
    plan = { px, nameFont, lines, nameYs, secondY, ruleY, rowYs };
    if (rowYs[rowYs.length - 1] <= 790 && lines.length <= 3) break;
  }

  // The category, between fine gold rules
  const kicker = String(product.category || '').toUpperCase();
  const kickerFont = '700 21px Manrope';
  const kw = text(kicker, COL.left, 246, { font: kickerFont, fill: foil, spacing: 5 });
  ctx.fillStyle = rgba(shop.gold, 0.7);
  ctx.fillRect(COL.left + kw + 18, 246 - 8, Math.max(0, COL.right - COL.left - kw - 18), 1.5);

  plan.lines.forEach((line, i) => text(line, COL.left, plan.nameYs[i], { font: plan.nameFont, fill: shop.light }));
  if (second) {
    const font = isTamil(second) ? '600 36px "Nirmala UI"' : 'italic 500 40px "Cormorant Garamond"';
    text(second, COL.left, plan.secondY, { font, fill: shop.goldLight });
  }
  const rule = ctx.createLinearGradient(COL.left, 0, COL.right, 0);
  rule.addColorStop(0, rgba(shop.gold, 0.9));
  rule.addColorStop(1, rgba(shop.gold, 0.1));
  ctx.fillStyle = rule;
  ctx.fillRect(COL.left, plan.ruleY, COL.right - COL.left, 1.5);
  diamond(COL.left, plan.ruleY + 0.75, 4.5, shop.gold);

  // Each size with its price, and the MRP struck through
  sizes.forEach((s, i) => {
    const y = plan.rowYs[i];
    const labelW = text(s.label, COL.left, y, { font: '600 28px Manrope', fill: shop.light });
    const priceFont = '800 34px Manrope';
    const priceW = text(rupees(s.price), COL.right, y, { font: priceFont, fill: shop.goldLight, align: 'right' });
    let end = COL.right - priceW - 18;
    if (s.mrp) {
      const mrpFont = '500 22px Manrope';
      const mrp = rupees(s.mrp);
      const mw = text(mrp, end, y, { font: mrpFont, fill: shop.light, alpha: 0.55, align: 'right' });
      ctx.fillStyle = rgba(shop.light, 0.6);
      ctx.fillRect(end - mw - 2, y - 8, mw + 4, 1.5);
      end -= mw + 16;
    }
    // Dots from the size to its price
    ctx.fillStyle = rgba(shop.gold, 0.45);
    for (let x = COL.left + labelW + 16; x < end - 4; x += 10) ctx.fillRect(x, y - 2, 2.5, 2.5);
  });

  // The web address in a fine gold outline, level with the foot of the arch
  const label = shop.site.toUpperCase();
  const btnFont = '700 23px Manrope';
  const bw = Math.min(COL.right - COL.left, measure(label, btnFont, 4) + 76);
  const bh = 68;
  const bx = COL.left;
  const by = ARCH.bottom - bh;
  ctx.fillStyle = rgba(shop.gold, 0.1);
  ctx.strokeStyle = shop.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, bw, bh, bh / 2);
  ctx.fill();
  ctx.stroke();
  text(label, bx + bw / 2, by + bh / 2 + 8, { font: btnFont, fill: shop.light, spacing: 4, align: 'center' });
  text('Order online', COL.left + 4, by - 22, { font: 'italic 500 32px "Cormorant Garamond"', fill: shop.light, alpha: 0.85 });
}

function grain() {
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
  ctx.save();
  ctx.globalAlpha = 0.04;
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

async function main() {
  await loadFonts();
  const { products, phone } = await (await fetch('/photos/products.json')).json();
  const product = products.find((p) => String(p.id) === params.get('id'));
  if (!product) throw new Error(`No product ${params.get('id')}`);
  const photo = product.photo && !NOT_THE_PRODUCT.includes(product.slug) ? await loadImage(`/photos/${encodeURIComponent(product.photo)}`) : null;
  const logoFile = `/brand/${shop.folder}/logo-on-dark.svg`;
  const logo = await loadImage(logoFile);
  // (the file gives only its viewBox, not a size)
  const [, , vbW, vbH] = (await (await fetch(logoFile)).text()).match(/viewBox="([^"]+)"/)[1].trim().split(/[\s,]+/).map(Number);

  backdrop();
  // The logo across the top
  const lh = 70;
  const lw = (vbW / vbH) * lh;
  ctx.drawImage(logo, (W - lw) / 2, 78, lw, lh);

  if (photo) photoInArch(photo);
  else sprigInArch();
  archOutline();
  words(product);
  if (phone) text(`DELIVERED ACROSS INDIA   ·   CALL ${phone}`, W / 2, 1002, { font: '600 19px Manrope', fill: foil, spacing: 4, align: 'center' });
  grain();

  const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.93));
  const res = await fetch(`/save?name=${encodeURIComponent(`${shop.folder}-cover-${product.slug}.jpg`)}`, { method: 'POST', body: jpg });
  if (!res.ok) throw new Error('Could not save the picture');
}

main().then(() => fetch(`/done?job=${params.get('job')}`), (err) => fetch(`/done?job=${params.get('job')}&error=${encodeURIComponent(err.stack || err.message)}`));
