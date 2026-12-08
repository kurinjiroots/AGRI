// The online launch announcement ("save the date"), as still pictures in the reels' look: the
// brand's night colour, gold (Agro: green) fine lines and foil lettering, the double frame, the
// logo. make.js --launch opens this page in Chrome for each shop and size and saves the JPGs.
//   ?shop=hills|agro  &size=post (1080 × 1350, Instagram and Facebook feed)
//                          |story (1080 × 1920, Instagram Stories and WhatsApp Status)
//                          |banner (2304 × 1158, the shop's home page banner: the shape of the
//                           banners there, 1536 × 772, at 1.5 times the size for sharp screens)
// The date and the words are below (LAUNCH); the logo is brand/<shop>/logo-stacked-on-dark.svg.
const LAUNCH = { day: '20', monthYear: 'JANUARY 2027', weekday: 'WEDNESDAY', kicker: 'GRAND ONLINE LAUNCH', lead: 'Our online store opens on' };
// The banner is seen on the shop itself, which already takes orders: it names the day the launch
const BANNER_WORDS = { kicker: 'SAVE THE DATE', lead: 'Our grand online launch' };

const SHOPS = {
  hills: {
    folder: 'kurinji-roots', site: 'kurinjiroots.com',
    night: '#2b1d47', deep: '#1c1230', light: '#f8f4ec', gold: '#d9a441', goldLight: '#f2d38a', goldDark: '#9a6a12',
    promise: ['Bringing the goodness of the hills closer to you.'],
    footer: 'TEA  ·  COFFEE  ·  SPICES  ·  DELIVERED ACROSS INDIA',
  },
  agro: {
    folder: 'kurinji-roots-agro', site: 'agro.kurinjiroots.com',
    night: '#0b3b38', deep: '#062624', light: '#f3f7f6', gold: '#84cc16', goldLight: '#c8ef8a', goldDark: '#4d7c0f',
    promise: ['Farm supplies you can rely on,', 'delivered to your door.'],
    footer: 'SEEDS  ·  FERTILIZERS  ·  TOOLS  ·  FEED',
  },
};

// Where everything goes in each size (y is the middle of the monogram, the top of the name, the
// middle of the closing line(s), or a line of words' baseline). The story keeps clear of the top
// 250 and bottom 280 pixels, where Instagram and WhatsApp put the name bar and the reply box.
const SIZES = {
  post: { w: 1080, h: 1350, inset: 36, mono: [178, 150], name: [272, 460], kicker: 420, lead: 494, day: [770, 470], month: 856, weekday: 910, promise: 1000, button: 1130, footer: 1236 },
  story: { w: 1080, h: 1920, inset: 44, mono: [400, 220], name: [540, 620], kicker: 740, lead: 826, day: [1144, 560], month: 1240, weekday: 1302, promise: 1392, button: 1520, footer: 1630 },
  // Side by side: the logo, the promise and the address on the left (logoX the middle of that
  // side), the date on the right (dateX), the footer across the bottom. The words are `scale`
  // times the post's size, to stay readable when a phone shows the banner 390 pixels wide.
  banner: {
    w: 2304, h: 1158, inset: 40, scale: 1.45, logoX: 640, dateX: 1700, promiseWidth: 900, divider: [230, 950],
    mono: [282, 280], name: [470, 900], kicker: 262, lead: 372, day: [748, 640], month: 868, weekday: 948, promise: 722, button: 922, footer: 1072,
  },
};
// Cormorant's figures are old style: a 2 and a 0 stand as tall as a small letter, 0.4 of the size
const FIGURE = 0.4;

const params = new URLSearchParams(location.search);
const shop = SHOPS[params.get('shop')] || SHOPS.hills;
const sizeName = SIZES[params.get('size')] ? params.get('size') : 'post';
const size = SIZES[sizeName];
const { w: W, h: H } = size;
// The banner's words are larger, and its logo and date stand side by side
const S = size.scale || 1;
const LOGO_X = size.logoX || W / 2;
const DATE_X = size.dateX || W / 2;
const WORDS = sizeName === 'banner' ? { ...LAUNCH, ...BANNER_WORDS } : LAUNCH;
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
  const faces = [['Cormorant Garamond', 'cormorant-garamond', '500', 'normal'], ['Cormorant Garamond', 'cormorant-garamond', '600', 'normal'],
    ['Cormorant Garamond', 'cormorant-garamond', '500', 'italic'], ['Manrope', 'manrope', '600', 'normal'], ['Manrope', 'manrope', '700', 'normal']];
  await Promise.all(faces.map(async ([family, dir, weight, style]) => {
    const face = new FontFace(family, `url(/fonts/${dir}/files/${dir}-latin-${weight}-${style}.woff2)`, { weight, style });
    document.fonts.add(await face.load());
  }));
}

// The logo, as the reels take it apart: the monogram's paths, and the name, line and rules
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
    const b = el.getBBox();
    const corners = [[b.x, b.y], [b.x + b.width, b.y + b.height]].map(([x, y]) => m.transformPoint(new DOMPoint(x, y)));
    return {
      path: new Path2D(el.getAttribute('d')), m, fill: el.getAttribute('fill'), stroke: el.getAttribute('stroke'), width: Number(el.getAttribute('stroke-width') || 0),
      box: { x: corners[0].x, y: corners[0].y, right: corners[1].x, bottom: corners[1].y },
      inMonogram: el.parentNode.tagName === 'g' && el.parentNode.parentNode.tagName === 'g',
    };
  });
  host.remove();
  const union = (list) => {
    const b = { x: Math.min(...list.map((p) => p.box.x)), y: Math.min(...list.map((p) => p.box.y)), right: Math.max(...list.map((p) => p.box.right)), bottom: Math.max(...list.map((p) => p.box.bottom)) };
    return { ...b, width: b.right - b.x, height: b.bottom - b.y, cx: (b.x + b.right) / 2, cy: (b.y + b.bottom) / 2 };
  };
  const mono = parts.filter((p) => p.inMonogram);
  const rest = parts.filter((p) => !p.inMonogram);
  return { mono, rest, monoBox: union(mono), restBox: union(rest) };
}

function drawParts(list, base) {
  for (const p of list) {
    ctx.save();
    ctx.setTransform(base.multiply(p.m));
    if (p.stroke) {
      ctx.strokeStyle = p.stroke;
      ctx.lineWidth = p.width;
      ctx.stroke(p.path);
    } else {
      ctx.fillStyle = p.fill;
      ctx.fill(p.path);
    }
    ctx.restore();
  }
}

function text(str, x, y, { font, fill, spacing = 0, alpha = 1 }) {
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = alpha;
  ctx.font = font;
  ctx.letterSpacing = `${spacing}px`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'alphabetic';
  const width = ctx.measureText(str).width;
  const px = parseFloat(font.match(/(\d+)px/)[1]);
  ctx.fillStyle = typeof fill === 'function' ? fill(x - width / 2, x + width / 2, y - px * 0.75, y) : fill;
  ctx.fillText(str, x + spacing / 2, y);
  ctx.restore();
  return width - spacing;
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
  ctx.save();
  ctx.font = font;
  const lines = [];
  let line = '';
  for (const word of str.split(' ')) {
    const next = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(next).width > maxWidth) { lines.push(line); line = word; } else line = next;
  }
  lines.push(line);
  ctx.restore();
  return lines;
}

// Gold foil across the letters, and from top to bottom on the big date
const foil = (x0, x1) => {
  const g = ctx.createLinearGradient(x0, 0, x1, 0);
  g.addColorStop(0, shop.goldLight);
  g.addColorStop(0.35, shop.gold);
  g.addColorStop(0.55, shop.goldLight);
  g.addColorStop(0.8, shop.gold);
  g.addColorStop(1, shop.goldDark);
  return g;
};
const foilDown = (x0, x1, y0, y1) => {
  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, '#fff6dc');
  g.addColorStop(0.3, shop.goldLight);
  g.addColorStop(0.62, shop.gold);
  g.addColorStop(0.78, shop.goldLight);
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

function backdrop() {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const base = ctx.createLinearGradient(0, 0, 0, H);
  base.addColorStop(0, shop.deep);
  base.addColorStop(0.5, shop.night);
  base.addColorStop(1, shop.deep);
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, W, H);
  // A soft light behind the date
  const cy = size.day[0] - (size.day[1] * FIGURE) / 2;
  const glow = ctx.createRadialGradient(DATE_X, cy, 0, DATE_X, cy, H * 0.55);
  glow.addColorStop(0, rgba(shop.gold, 0.22));
  glow.addColorStop(0.5, rgba(shop.gold, 0.06));
  glow.addColorStop(1, rgba(shop.gold, 0));
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);
  // (the banner, wider than it is tall, darkens towards its sides as the others do towards the top and bottom)
  const R = Math.max(W, H);
  const edge = ctx.createRadialGradient(W / 2, H / 2, R * 0.25, W / 2, H / 2, R * 0.7);
  edge.addColorStop(0, 'rgba(0,0,0,0)');
  edge.addColorStop(1, 'rgba(0,0,0,0.45)');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, W, H);
  // Gold dust, only beside the words, where a speck can't pass for a dot on a letter
  for (let i = 0; i < 120; i++) {
    const near = hash(i + 19) > 0.86;
    const x = hash(i) * W;
    if (x > Math.min(LOGO_X, DATE_X) - 450 && x < Math.max(LOGO_X, DATE_X) + 450) continue;
    ctx.save();
    if (near) ctx.filter = 'blur(3px)';
    ctx.fillStyle = rgba(shop.goldLight, near ? 0.2 : 0.25 + 0.4 * hash(i + 5));
    ctx.beginPath();
    ctx.arc(x, hash(i + 3) * H, near ? 5 + hash(i + 11) * 5 : 1.2 + hash(i + 11) * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
  // The double frame, with diamonds at the top and bottom centre
  for (const [inset, width, alpha] of [[size.inset, 2, 0.6], [size.inset + 13, 1, 0.38]]) {
    ctx.strokeStyle = rgba(shop.gold, alpha);
    ctx.lineWidth = width;
    ctx.strokeRect(inset, inset, W - inset * 2, H - inset * 2);
  }
  diamond(W / 2, size.inset, 7, shop.gold);
  diamond(W / 2, H - size.inset, 7, shop.gold);
  // The banner: a fine upright rule between the logo and the date
  if (size.divider) {
    const [top, bottom] = size.divider;
    const x = (LOGO_X + DATE_X) / 2 + 10;
    const line = ctx.createLinearGradient(0, top, 0, bottom);
    line.addColorStop(0, rgba(shop.gold, 0));
    line.addColorStop(0.5, rgba(shop.gold, 0.7));
    line.addColorStop(1, rgba(shop.gold, 0));
    ctx.fillStyle = line;
    ctx.fillRect(x - 0.75, top, 1.5, bottom - top);
    diamond(x, (top + bottom) / 2, 6, shop.gold);
  }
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
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 0.05;
  ctx.globalCompositeOperation = 'overlay';
  ctx.fillStyle = ctx.createPattern(tile, 'repeat');
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

function draw(logo) {
  backdrop();
  // The logo: the monogram, then the name and its line
  const [monoY, monoH] = size.mono;
  const ms = monoH / logo.monoBox.height;
  drawParts(logo.mono, new DOMMatrix().translate(LOGO_X, monoY).scale(ms).translate(-logo.monoBox.cx, -logo.monoBox.cy));
  const [nameTop, nameW] = size.name;
  const ns = nameW / logo.restBox.width;
  drawParts(logo.rest, new DOMMatrix().translate(LOGO_X, nameTop).scale(ns).translate(-logo.restBox.cx, -logo.restBox.y));

  // GRAND ONLINE LAUNCH (the banner: SAVE THE DATE), between fine rules
  const px = (n) => Math.round(n * S);
  const kickerFont = `700 ${px(30)}px Manrope`;
  const half = measure(WORDS.kicker, kickerFont, px(9)) / 2;
  text(WORDS.kicker, DATE_X, size.kicker, { font: kickerFont, fill: foil, spacing: px(9) });
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = shop.gold;
  ctx.fillRect(DATE_X - half - px(100), size.kicker - px(11), px(70), 1.5 * S);
  ctx.fillRect(DATE_X + half + px(30), size.kicker - px(11), px(70), 1.5 * S);

  text(WORDS.lead, DATE_X, size.lead, { font: `italic 500 ${px(54)}px "Cormorant Garamond"`, fill: shop.light });

  // The date: the day large in gold foil, the month and year, the weekday between diamonds
  const [dayY, dayPx] = size.day;
  ctx.save();
  ctx.shadowColor = rgba(shop.gold, 0.35);
  ctx.shadowBlur = px(50);
  text(WORDS.day, DATE_X, dayY, { font: `600 ${dayPx}px "Cormorant Garamond"`, fill: foilDown });
  ctx.restore();
  text(WORDS.monthYear, DATE_X, size.month, { font: `700 ${px(54)}px Manrope`, fill: shop.light, spacing: px(16) });
  const wdFont = `600 ${px(26)}px Manrope`;
  const wdHalf = measure(WORDS.weekday, wdFont, px(10)) / 2;
  text(WORDS.weekday, DATE_X, size.weekday, { font: wdFont, fill: foil, spacing: px(10) });
  diamond(DATE_X - wdHalf - px(30), size.weekday - px(9), 4.5 * S, shop.gold);
  diamond(DATE_X + wdHalf + px(30), size.weekday - px(9), 4.5 * S, shop.gold);

  // The shop's promise, in italics (a line too long for its place is broken at a space)
  const promiseFont = `italic 500 ${px(46)}px "Cormorant Garamond"`;
  const lines = shop.promise.flatMap((line) => wrap(line, promiseFont, size.promiseWidth || 860));
  const promiseY = size.promise + px(14) - (lines.length - 1) * px(26);
  lines.forEach((line, i) => text(line, LOGO_X, promiseY + i * px(52), { font: promiseFont, fill: shop.light, alpha: 0.92 }));

  // The web address in a fine gold outline
  const label = shop.site.toUpperCase();
  const btnFont = `700 ${px(32)}px Manrope`;
  const bw = measure(label, btnFont, px(6)) + px(116);
  const bh = px(86);
  const by = size.button;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.fillStyle = rgba(shop.gold, 0.1);
  ctx.strokeStyle = shop.gold;
  ctx.lineWidth = 2 * S;
  ctx.beginPath();
  ctx.roundRect(LOGO_X - bw / 2, by - bh / 2, bw, bh, bh / 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = rgba(shop.gold, 0.45);
  ctx.lineWidth = S;
  ctx.beginPath();
  ctx.roundRect(LOGO_X - bw / 2 - px(8), by - bh / 2 - px(8), bw + px(16), bh + px(16), bh / 2 + px(8));
  ctx.stroke();
  text(label, LOGO_X, by + px(11), { font: btnFont, fill: shop.light, spacing: px(6) });

  text(shop.footer, W / 2, size.footer, { font: `600 ${px(22)}px Manrope`, fill: foil, spacing: px(5) });
  grain();
}

async function main() {
  await loadFonts();
  draw(await loadLogo());
  const jpg = await new Promise((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.94));
  const res = await fetch(`/save?name=${encodeURIComponent(`${shop.folder}-launch-${sizeName}.jpg`)}`, { method: 'POST', body: jpg });
  if (!res.ok) throw new Error('Could not save the picture');
}

main().then(() => fetch(`/done?job=${params.get('job')}`), (err) => fetch(`/done?job=${params.get('job')}&error=${encodeURIComponent(err.stack || err.message)}`));
