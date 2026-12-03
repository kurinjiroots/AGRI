// Builds the logos of Kurinji Roots and Kurinji Roots Agro (the KR monogram in an arch) and every
// file made from them. Run it after changing anything below (the name, the lines, the colours):
//
//   cd brand/source && npm install && npm run build
//
// Writes brand/<shop>/ (logo files), frontend/public/<shop>/ (favicons, app icon, the logo Google
// shows, the share picture, the logo in emails), frontend/src/components/logoArt.<shop>.js (the logo the sites draw)
// and icon-paths.json (the one-colour bloom and sprig). npm run build then runs pack.js, which makes
// the logo packs to send out (brand/logo-pack/). Then rebuild the sites (npm run build in frontend/).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const { F, text, measure, lens, n } = require('./lib');

const ROOT = path.join(__dirname, '..', '..');
// The name in the logo, and the two letters of the monogram
const NAME = 'KURINJI ROOTS';
const MONOGRAM = ['K', 'R'];
// The two shops: names, colours and the line beneath (shops.js)
const { SHOPS } = require('./shops');

const g = (body, x, y, s = 1) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})">${body}</g>`;
const svgDoc = (body, w, h, { bg } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}">${bg ? `<rect width="${n(w)}" height="${n(h)}" fill="${bg}"/>` : ''}${body}</svg>\n`;
const bloom = (cx, cy, r0, r1, w, fill) => Array.from({ length: 5 }, (_, i) => `<path d="${lens(cx, cy, r0, r1, w, i * 72)}" fill="${fill}"/>`).join('');
const sprig = (cx, cy, r0, r1, w, fill) => [0, 1, 2].map((i) => `<path d="${lens(cx, cy, r0, r1, w, -58 + i * 58)}" fill="${fill}"/>`).join('');

// ---- The monogram: K and R in Cormorant Garamond inside a double-lined arch, a bloom (Agro: a
// sprig) at its crown. Drawn in a box 76.6 × 92.6 (the arch with its stroke). ----
const MONO_W = 76.6; const MONO_H = 92.6;
function letters(fill) {
  const kw = measure(F.garamondBold, MONOGRAM[0], 56);
  const rw = measure(F.garamondBold, MONOGRAM[1], 56);
  const x0 = 50 - (kw + rw - 7) / 2;
  const k = text(F.garamondBold, MONOGRAM[0], { size: 56, x: x0, y: 79 });
  const r = text(F.garamondBold, MONOGRAM[1], { size: 56, x: x0 + kw - 7, y: 79 });
  return `<path d="${k.d}${r.d}" fill="${fill}"/>`;
}
const crown = (shop, fill) => (shop.sprig ? sprig(50, 31, 0.8, 11, 5, fill) : bloom(50, 24, 1.3, 8.2, 4.4, fill));
const ARCH = 'M13 98V45A37 37 0 0 1 87 45V98Z';
const INNER = 'M17.5 94V45.5A32.5 32.5 0 0 1 82.5 45.5V94Z';
// Outline: for light and dark backgrounds
function monogram(shop, { ink = shop.ink, accent = shop.accent } = {}) {
  return g(`<path d="${ARCH}" fill="none" stroke="${ink}" stroke-width="2.6"/><path d="${INNER}" fill="none" stroke="${ink}" stroke-width=".9"/>${letters(ink)}${crown(shop, accent)}`, -11.7, -6.7);
}
// Solid: the arch filled, for icons and small sizes
function monogramSolid(shop, { fill = shop.ink, ink = '#ffffff', accent = shop.accent } = {}) {
  return g(`<path d="${ARCH}" fill="${fill}" stroke="${fill}" stroke-width="2.6"/><path d="${INNER}" fill="none" stroke="${ink}" stroke-width="1.1" opacity=".75"/>${letters(ink)}${crown(shop, accent)}`, -11.7, -6.7);
}

// ---- Lockups (monogram 100 high). Each returns { body, w, h }. ----
const NAME_SIZE = 46; const NAME_TRACK = 0.14; const TAG_SIZE = 12; const TAG_TRACK = 0.34;
const capOf = (f, size) => (f.tables.os2.sCapHeight / f.unitsPerEm) * size;
function nameBlock(shop, x, top, colours, withTag) {
  const nameCap = capOf(F.garamond, NAME_SIZE);
  const nm = text(F.garamond, NAME, { size: NAME_SIZE, x, y: top + nameCap, tracking: NAME_TRACK });
  let out = `<path d="${nm.d}" fill="${colours.name}"/>`;
  let bottom = top + nameCap;
  if (withTag) {
    const tagCap = capOf(F.manrope, TAG_SIZE);
    const tw = measure(F.manrope, shop.tag, TAG_SIZE, TAG_TRACK);
    const tx = x + (nm.width - tw) / 2;
    const base = top + nameCap + 16 + tagCap;
    const tag = text(F.manrope, shop.tag, { size: TAG_SIZE, x: tx, y: base, tracking: TAG_TRACK });
    const ry = base - tagCap / 2;
    out += `<path d="${tag.d}" fill="${colours.tag}"/><path d="M${n(x)} ${n(ry)}H${n(tx - 12)}M${n(tx + tw + 12)} ${n(ry)}H${n(x + nm.width)}" stroke="${colours.rule}" stroke-width="1.3"/>`;
    bottom = base;
  }
  return { body: out, width: nm.width, height: bottom - top };
}
function horizontal(shop, { dark = false, withTag = true } = {}) {
  const colours = dark
    ? { mono: shop.dark.ink, accent: shop.accent, name: shop.dark.ink, tag: shop.dark.tag, rule: shop.dark.tag }
    : { mono: shop.ink, accent: shop.accent, name: shop.deep, tag: shop.tagInk, rule: shop.accent };
  const s = 100 / MONO_H;
  const monoW = MONO_W * s;
  const x = monoW + 26;
  const probe = nameBlock(shop, x, 0, colours, withTag);
  const top = (100 - probe.height) / 2;
  const block = nameBlock(shop, x, top, colours, withTag);
  let body = g(monogram(shop, { ink: colours.mono, accent: colours.accent }), 0, 0, s) + block.body;
  let w = x + block.width + 2;
  // Agro's name line without the tagline: "KURINJI ROOTS | AGRO", so the header says which shop it is
  if (!withTag && shop.sprig) {
    const cap = capOf(F.garamond, NAME_SIZE);
    const base = top + cap;
    const rx = w + 16;
    const sub = text(F.manrope, 'AGRO', { size: 31, x: rx + 18, y: base - 0.5, tracking: 0.14 });
    body += `<path d="M${n(rx)} ${n(top - 3)}V${n(base + 3)}" stroke="${shop.accent}" stroke-width="2"/><path d="${sub.d}" fill="${dark ? shop.dark.tag : shop.tagInk}"/>`;
    w = rx + 18 + sub.width + 2;
  }
  return { body, w, h: 100 };
}
function stacked(shop, { dark = false } = {}) {
  const colours = dark
    ? { mono: shop.dark.ink, name: shop.dark.ink, tag: shop.dark.tag, rule: shop.dark.tag }
    : { mono: shop.ink, name: shop.deep, tag: shop.tagInk, rule: shop.accent };
  const nameW = measure(F.garamond, NAME, NAME_SIZE, NAME_TRACK);
  const w = Math.max(nameW, 120) + 4;
  const s = 110 / MONO_H;
  const mono = g(monogram(shop, { ink: colours.mono, accent: shop.accent }), (w - MONO_W * s) / 2, 0, s);
  const block = nameBlock(shop, (w - nameW) / 2, 110 + 26, colours, true);
  return { body: mono + block.body, w, h: 110 + 26 + block.height + 4 };
}

// One .ico holding a PNG
function ico(png, size) {
  const h = Buffer.alloc(6); h.writeUInt16LE(1, 2); h.writeUInt16LE(1, 4);
  const e = Buffer.alloc(16); e.writeUInt8(size, 0); e.writeUInt8(size, 1); e.writeUInt16LE(1, 4); e.writeUInt16LE(32, 6); e.writeUInt32LE(png.length, 8); e.writeUInt32LE(22, 12);
  return Buffer.concat([h, e, png]);
}
const png = (doc, w, h) => sharp(Buffer.from(doc), { density: 600 }).resize(w, h, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png({ compressionLevel: 9 });

// One-colour icons (24×24) for the sites: the bloom and the sprig from the monogram's crown
function iconPaths() {
  const bloomD = Array.from({ length: 5 }, (_, i) => lens(12, 12, 2.4, 11.6, 5.6, i * 72)).join('') + 'M12 10.3a1.7 1.7 0 1 0 0 3.4a1.7 1.7 0 1 0 0-3.4Z';
  const sprigD = [0, 1, 2].map((i) => lens(12, 15.5, 1, 14.5, 6.6, -58 + i * 58)).join('') + 'M11.1 16v6.4a.9.9 0 0 0 1.8 0V16Z';
  return { bloom: bloomD, sprig: sprigD };
}

(async () => {
  const art = {};
  for (const [key, shop] of Object.entries(SHOPS)) {
    const dir = path.join(ROOT, 'brand', shop.folder);
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
    const h = horizontal(shop);
    const hd = horizontal(shop, { dark: true });
    const hn = horizontal(shop, { withTag: false });
    const hnd = horizontal(shop, { dark: true, withTag: false });
    const st = stacked(shop);
    const std = stacked(shop, { dark: true });
    const solid = svgDoc(monogramSolid(shop), MONO_W, MONO_H);
    const appIcon = svgDoc(`<rect width="100" height="100" fill="${shop.ink}"/>${g(monogram(shop, { ink: '#ffffff', accent: shop.accent }), 50 - (MONO_W * 0.7) / 2, 50 - (MONO_H * 0.7) / 2, 0.7)}`, 100, 100);
    const files = {
      'logo.svg': svgDoc(h.body, h.w, h.h),
      'logo-on-dark.svg': svgDoc(hd.body, hd.w, hd.h),
      'logo-name.svg': svgDoc(hn.body, hn.w, hn.h),
      'logo-stacked.svg': svgDoc(st.body, st.w, st.h),
      'logo-stacked-on-dark.svg': svgDoc(std.body, std.w, std.h),
      'monogram.svg': svgDoc(monogram(shop), MONO_W, MONO_H),
      'monogram-solid.svg': solid,
      'app-icon.svg': appIcon,
    };
    for (const [name, doc] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), doc);
    await png(files['logo.svg'], 2000).toFile(path.join(dir, 'logo.png'));
    await png(files['logo-on-dark.svg'], 2000).toFile(path.join(dir, 'logo-on-dark.png'));
    await png(files['logo-stacked.svg'], 1400).toFile(path.join(dir, 'logo-stacked.png'));
    await png(files['logo-stacked-on-dark.svg'], 1400).toFile(path.join(dir, 'logo-stacked-on-dark.png'));
    await png(files['monogram.svg'], 1000).toFile(path.join(dir, 'monogram.png'));
    await png(files['monogram-solid.svg'], 1000).toFile(path.join(dir, 'monogram-solid.png'));
    await png(files['app-icon.svg'], 1024, 1024).toFile(path.join(dir, 'app-icon.png'));

    // Share picture (1200×630): the stacked logo on the shop's background inside a fine frame
    const sc = 360 / st.h;
    const share = svgDoc(`<rect width="1200" height="630" fill="${shop.bg}"/><rect x="28" y="28" width="1144" height="574" fill="none" stroke="${shop.accent}" stroke-width="2"/><rect x="38" y="38" width="1124" height="554" fill="none" stroke="${shop.accent}" stroke-width=".8"/>${g(st.body, (1200 - st.w * sc) / 2, (630 - st.h * sc) / 2, sc)}`, 1200, 630);
    fs.writeFileSync(path.join(dir, 'share-image.svg'), share);

    // The site's icons
    const pub = path.join(ROOT, 'frontend', 'public', key);
    fs.mkdirSync(pub, { recursive: true });
    for (const old of ['og-image.png', 'favicon.svg', 'favicon-48.png', 'favicon.ico', 'apple-touch-icon.png', 'icon-512.png']) fs.rmSync(path.join(pub, old), { force: true });
    fs.writeFileSync(path.join(pub, 'favicon.svg'), solid);
    const p48 = await png(solid, 48, 48).toBuffer();
    fs.writeFileSync(path.join(pub, 'favicon-48.png'), p48);
    fs.writeFileSync(path.join(pub, 'favicon.ico'), ico(p48, 48));
    await png(appIcon, 180, 180).toFile(path.join(pub, 'apple-touch-icon.png'));
    // The logo at the top of the shop's emails (backend/src/services/emailLayout.js): the full logo
    // for dark backgrounds on the shop's colour, three times the size it is shown at (400 wide)
    await png(files['logo-on-dark.svg'], 1200).flatten({ background: shop.ink }).toFile(path.join(pub, 'email-logo.png'));
    // The logo Google shows for the business: the solid monogram on white
    await sharp(await png(solid, 400, 400).toBuffer()).extend({ top: 56, bottom: 56, left: 56, right: 56, background: '#ffffff' }).flatten({ background: '#ffffff' }).png().toFile(path.join(pub, 'icon-512.png'));
    await sharp(Buffer.from(share), { density: 150 }).resize(1200, 630).png({ compressionLevel: 9 }).toFile(path.join(pub, 'og-image.png'));

    // For the sites (the letters are outlines, so no font is needed)
    const inner = (doc) => ({ viewBox: doc.match(/viewBox="([^"]+)"/)[1], body: doc.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '') });
    // The monogram in one colour: the colour of the text around it (watermarks, empty photos)
    const line = inner(files['monogram.svg'].replace(/#[0-9a-fA-F]{6}/g, 'currentColor'));
    art[key] = { name: inner(files['logo-name.svg']), fullDark: inner(files['logo-on-dark.svg']), mark: inner(solid), line };
    console.log(key, 'done');
  }
  for (const [key, a] of Object.entries(art)) {
    fs.writeFileSync(path.join(ROOT, 'frontend', 'src', 'components', `logoArt.${key}.js`), [
      `// ${SHOPS[key].title}'s logo (brand/${SHOPS[key].folder}/), as SVG for the site: the letters are`,
      '// outlines, so it looks the same everywhere without loading a font. Generated with the logo files;',
      "// change those, not this. Each site's build includes only its own shop's file ('@logo-art' in",
      '// vite.config.mjs).',
      '//   name      the monogram and the name, for headers on light backgrounds',
      '//   fullDark  with the line beneath ("From the hills"), for dark footers',
      '//   mark      the solid monogram, for small places',
      '//   line      the monogram in one colour (the colour of the text around it), for watermarks',
      `export const LOGO_ART = ${JSON.stringify(a)};`,
      '',
    ].join('\n'));
  }
  // The admin and seller panels manage both shops, so they get both solid monograms (small)
  fs.writeFileSync(path.join(ROOT, 'frontend', 'src', 'components', 'logoMarks.js'), [
    "// Both shops' solid KR monograms, for the admin and seller panels, which manage both shops.",
    '// Generated with the logo files (brand/source/build.js); change those, not this.',
    `export const LOGO_MARKS = ${JSON.stringify(Object.fromEntries(Object.entries(art).map(([key, a]) => [key, a.mark])))};`,
    '',
  ].join('\n'));
  fs.writeFileSync(path.join(__dirname, 'icon-paths.json'), `${JSON.stringify(iconPaths(), null, 2)}
`);
})();
