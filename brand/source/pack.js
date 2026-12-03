// Builds the logo packs to send out (to printers, sign makers, designers, marketplaces) and to use
// on social media: brand/logo-pack/<Shop> logo pack/ and a .zip of each. Everything is made from
// the logo files build.js writes to brand/<shop>/, so run that first (npm run build does both).
const fs = require('fs');
const path = require('path');
const sharp = require('sharp');
const PDFDocument = require('pdfkit');
const SVGtoPDF = require('svg-to-pdfkit');
const { SHOPS } = require('./shops');

const BRAND = path.join(__dirname, '..');
const OUT = path.join(BRAND, 'logo-pack');
const n = (v) => +v.toFixed(2);

// ---- SVG helpers ----

const parse = (doc) => {
  const [, , w, h] = doc.match(/viewBox="([^"]+)"/)[1].split(/\s+/).map(Number);
  return { w, h, body: doc.replace(/^<svg[^>]*>/, '').replace(/<\/svg>\s*$/, '') };
};
const svgDoc = (body, w, h, bg) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}">${bg ? `<rect width="${n(w)}" height="${n(h)}" fill="${bg}"/>` : ''}${body}</svg>\n`;
const g = (body, x, y, s = 1) => `<g transform="translate(${n(x)} ${n(y)}) scale(${n(s)})">${body}</g>`;
// Every colour in the drawing changed by `to(hex)`
const recolour = (doc, to) => doc.replace(/#[0-9a-fA-F]{6}/g, (hex) => to(hex.toLowerCase()));
const oneColour = (doc, colour) => recolour(doc, () => colour);

// ---- Files ----

const TRANSPARENT = { r: 0, g: 0, b: 0, alpha: 0 };
// The drawing as a PNG `width` wide (or `height` high), drawn at that size so it stays sharp
function raster(doc, { width, height }) {
  const { w, h } = parse(doc);
  const scale = width ? width / w : height / h;
  return sharp(Buffer.from(doc), { density: 72 * scale, limitInputPixels: false })
    .resize(width ? { width, fit: 'contain', background: TRANSPARENT } : { height, fit: 'contain', background: TRANSPARENT });
}
const savePng = async (doc, size, file, dpi = 72) => (await raster(doc, size)).png({ compressionLevel: 9 }).withMetadata({ density: dpi }).toFile(file);
// On white, with a margin of `pad` of the width all round (for Word, invoices, marketplaces)
async function saveJpg(doc, size, file, pad = 0.08) {
  const png = await raster(doc, size).png().toBuffer();
  const { width } = await sharp(png).metadata();
  const m = Math.round(width * pad);
  await sharp(png).extend({ top: m, bottom: m, left: m, right: m, background: '#ffffff' }).flatten({ background: '#ffffff' })
    .jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).withMetadata({ density: 150 }).toFile(file);
}
// A vector PDF the size given in millimetres (one of width or height)
function savePdf(doc, file, { widthMm, heightMm, title, author }) {
  const { w, h } = parse(doc);
  const pt = (mm) => (mm / 25.4) * 72;
  const scale = widthMm ? pt(widthMm) / w : pt(heightMm) / h;
  const [pw, ph] = [w * scale, h * scale];
  return new Promise((resolve, reject) => {
    const pdf = new PDFDocument({ size: [pw, ph], margin: 0, info: { Title: title, Author: author, Creator: `${author} logo pack` } });
    const stream = fs.createWriteStream(file);
    stream.on('finish', resolve);
    stream.on('error', reject);
    pdf.pipe(stream);
    SVGtoPDF(pdf, doc, 0, 0, { width: pw, height: ph });
    pdf.end();
  });
}

// ---- A .zip (stored compressed with deflate), without any other package ----

const CRC = Array.from({ length: 256 }, (_, i) => {
  let c = i;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
function zip(entries, file) {
  const zlib = require('zlib');
  const d = new Date();
  const time = (d.getHours() << 11) | (d.getMinutes() << 5) | (d.getSeconds() >> 1);
  const date = ((d.getFullYear() - 1980) << 9) | ((d.getMonth() + 1) << 5) | d.getDate();
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of entries) {
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const nameBuf = Buffer.from(name, 'utf8');
    const crc = crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(time, 10); local.writeUInt16LE(date, 12); local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(packed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(nameBuf.length, 26);
    parts.push(local, nameBuf, packed);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0); entry.writeUInt16LE(20, 4); entry.writeUInt16LE(20, 6); entry.writeUInt16LE(0x0800, 8); entry.writeUInt16LE(8, 10);
    entry.writeUInt16LE(time, 12); entry.writeUInt16LE(date, 14); entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(packed.length, 20); entry.writeUInt32LE(data.length, 24); entry.writeUInt16LE(nameBuf.length, 28); entry.writeUInt32LE(offset, 42);
    central.push(entry, nameBuf);
    offset += 30 + nameBuf.length + packed.length;
  }
  const size = central.reduce((sum, b) => sum + b.length, 0);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(size, 12); end.writeUInt32LE(offset, 16);
  fs.writeFileSync(file, Buffer.concat([...parts, ...central, end]));
}
const filesIn = (dir, base = dir) => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const full = path.join(dir, e.name);
  return e.isDirectory() ? filesIn(full, base) : [{ name: path.relative(path.dirname(base), full).split(path.sep).join('/'), data: fs.readFileSync(full) }];
});

// ---- The pack's text ----

const cmyk = (hex) => {
  const [r, gr, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const k = 1 - Math.max(r, gr, b);
  if (k >= 1) return [0, 0, 0, 100];
  return [(1 - r - k) / (1 - k), (1 - gr - k) / (1 - k), (1 - b - k) / (1 - k), k].map((v) => Math.round(v * 100));
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));

function readme(shop, slug, sizes) {
  const name = shop.title;
  const compact = shop.sprig ? '"KURINJI ROOTS | AGRO" on one line' : 'the name without the line beneath it';
  const lines = [
    `${name.toUpperCase()} - LOGO FILES`,
    `${shop.site}`,
    '',
    'Each version of the logo comes in four colourings:',
    '  colour     in its own colours, for white and light backgrounds',
    '  on-dark    for dark colours and dark photos',
    '  black      one colour: rubber stamps, newspaper ads, engraving, one-colour printing',
    '  white      one colour, white: dark packaging, screen printing, embroidery on dark cloth',
    '',
    'The versions:',
    '  logo           the main logo: the KR monogram, the name and the line beneath',
    `  logo-compact   ${compact}, for small and narrow spaces`,
    '  logo-stacked   the monogram above the name: labels, packaging, signboards, square spaces',
    '  monogram       the KR monogram alone: seals, stickers, embossing, small spaces',
    '  monogram-solid the monogram filled in, for very small sizes and icons',
    '',
    'WHICH FOLDER',
    '',
    '1 Print - vector (PDF, SVG)',
    '  For printers, sign makers, packaging and designers. These stay sharp at any size.',
    '  If someone asks for an "AI", "EPS" or "CDR" file, send the PDF: Illustrator and',
    '  CorelDRAW open it as artwork they can edit.',
    '  (The white versions look empty in a PDF viewer: they are white on a clear background.)',
    '',
    '2 Print - high resolution (PNG, 300 dpi)',
    '  When a vector file cannot be used. Clear (transparent) background.',
    `  Sizes: ${sizes}.`,
    '',
    '3 Office and web (PNG, JPG)',
    '  Letterheads, invoices, email signatures, Word and PowerPoint, websites, and marketplaces',
    '  (Amazon, Flipkart, IndiaMART, JustDial, Google Business Profile).',
    '  PNG files have a clear background; JPG files are on white, for places that do not take PNG.',
    '  logo-square: the stacked logo in a white square, for places that ask for a square logo.',
    '',
    '4 Social media',
    '  profile-picture.png         1080 x 1080   WhatsApp Business, Instagram, Facebook, YouTube, X',
    '  profile-picture-light.png   1080 x 1080   the same on a light background',
    '                              (shown in a circle; the monogram stays inside it)',
    '  facebook-cover.png          1640 x 624',
    '  x-twitter-header.png        1500 x 500',
    '  youtube-banner.png          2560 x 1440   (the logo sits in the part every screen shows)',
    '  linkedin-cover.png          1128 x 191    (company page)',
    '  share-image.png             1200 x 630    link previews and posts',
    '',
    'COLOURS',
    '',
    '  Name               HEX       RGB             CMYK (approximate)',
    ...shop.palette.map(([label, hex, use]) => {
      const [c, m, y, k] = cmyk(hex);
      return `  ${label.padEnd(18)} ${hex.toUpperCase().padEnd(9)} ${rgb(hex).join(', ').padEnd(15)} ${`C${c} M${m} Y${y} K${k}`.padEnd(20)} ${use}`;
    }),
    '',
    '  The CMYK values are converted from the screen colours; ask the printer for a proof,',
    '  as printed colours differ from those on a screen.',
    '',
    'TYPEFACES',
    '',
    '  The name: Cormorant Garamond SemiBold, in spaced capitals. The line beneath: Manrope Bold.',
    '  In the logo files the letters are drawn shapes, so no font needs to be installed.',
    '  For other material use Cormorant Garamond for headings and Manrope for text. Both are free',
    '  for any use from fonts.google.com (SIL Open Font License).',
    '',
    'USING THE LOGO',
    '',
    "  - Leave clear space all round the logo of at least half the monogram's width.",
    '  - Smallest sizes, so that every part can still be read:',
    '      logo            75 mm wide in print, 420 px on screen',
    '      logo-stacked    60 mm wide in print, 340 px on screen',
    `      logo-compact    ${shop.sprig ? '35' : '30'} mm wide in print, ${shop.sprig ? '210' : '170'} px on screen`,
    '      monogram        13 mm high in print, 40 px on screen',
    '      Smaller than that, use monogram-solid.',
    '  - Do not stretch, squash, rotate or recolour the logo, add shadows or outlines to it,',
    '    or type the name out again in another typeface.',
    '  - Place it on a plain background or a calm part of a photo. On dark backgrounds use the',
    '    on-dark or white version.',
    '',
  ];
  return lines.join('\r\n');
}

// ---- One shop's pack ----

async function buildPack(shop) {
  const src = (file) => fs.readFileSync(path.join(BRAND, shop.folder, file), 'utf8');
  const slug = shop.folder;
  const top = path.join(OUT, `${shop.title} logo pack`);
  const dirs = { vector: '1 Print - vector (PDF, SVG)', hires: '2 Print - high resolution (PNG, 300 dpi)', office: '3 Office and web (PNG, JPG)', social: '4 Social media' };
  try {
    fs.rmSync(top, { recursive: true, force: true });
  } catch (err) {
    // Windows will not delete a folder that is open somewhere
    if (['EBUSY', 'EPERM'].includes(err.code)) throw new Error(`"${path.relative(BRAND, top)}" is in use. Close it (and any file from it) and run this again.`);
    throw err;
  }
  for (const d of Object.values(dirs)) fs.mkdirSync(path.join(top, d), { recursive: true });
  const at = (dir, file) => path.join(top, dirs[dir], file);

  // The same drawing on dark backgrounds: its dark colours made light
  const darkMap = { [shop.ink]: shop.dark.ink, [shop.deep]: shop.dark.ink, [shop.tagInk]: shop.dark.tag };
  const onDark = (doc) => recolour(doc, (hex) => darkMap[hex] || hex);
  const lockups = {
    logo: { colour: src('logo.svg'), 'on-dark': src('logo-on-dark.svg'), pdf: { widthMm: 180 }, hires: { width: 4800 }, web: { width: 1200 } },
    'logo-compact': { colour: src('logo-name.svg'), 'on-dark': onDark(src('logo-name.svg')), pdf: { widthMm: 180 }, hires: { width: 4800 }, web: { width: 1200 } },
    'logo-stacked': { colour: src('logo-stacked.svg'), 'on-dark': src('logo-stacked-on-dark.svg'), pdf: { widthMm: 120 }, hires: { width: 3600 }, web: { width: 900 } },
    monogram: { colour: src('monogram.svg'), 'on-dark': onDark(src('monogram.svg')), pdf: { heightMm: 60 }, hires: { height: 2400 }, web: { height: 600 } },
  };
  const solid = src('monogram-solid.svg');

  for (const [lockup, l] of Object.entries(lockups)) {
    const versions = { colour: l.colour, 'on-dark': l['on-dark'], black: oneColour(l.colour, '#000000'), white: oneColour(l.colour, '#ffffff') };
    for (const [version, doc] of Object.entries(versions)) {
      const base = `${slug}-${lockup}-${version}`;
      fs.writeFileSync(at('vector', `${base}.svg`), doc);
      await savePdf(doc, at('vector', `${base}.pdf`), { ...l.pdf, title: `${shop.title} ${lockup.replace('-', ' ')} (${version})`, author: shop.title });
      await savePng(doc, l.hires, at('hires', `${base}.png`), 300);
      if (version === 'colour' || version === 'on-dark') await savePng(doc, l.web, at('office', `${base}.png`));
      if (version === 'colour') await saveJpg(doc, l.web, at('office', `${slug}-${lockup}-on-white.jpg`));
    }
  }
  fs.writeFileSync(at('vector', `${slug}-monogram-solid.svg`), solid);
  await savePdf(solid, at('vector', `${slug}-monogram-solid.pdf`), { heightMm: 30, title: `${shop.title} monogram (solid)`, author: shop.title });
  await savePng(solid, { height: 2400 }, at('hires', `${slug}-monogram-solid.png`), 300);
  await savePng(solid, { height: 512 }, at('office', `${slug}-monogram-solid.png`));

  // A square with the stacked logo on white
  const stacked = parse(lockups['logo-stacked'].colour);
  const sq = 1080 * 0.78 / stacked.w;
  const square = svgDoc(g(stacked.body, (1080 - stacked.w * sq) / 2, (1080 - stacked.h * sq) / 2, sq), 1080, 1080, '#ffffff');
  await sharp(Buffer.from(square)).png({ compressionLevel: 9 }).toFile(at('office', `${slug}-logo-square.png`));
  await sharp(Buffer.from(square)).flatten({ background: '#ffffff' }).jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toFile(at('office', `${slug}-logo-square.jpg`));

  // ---- Social media ----
  // Profile pictures: the monogram alone (the name shows beside the picture), kept well inside
  // the circle these pictures are shown in
  const mono = parse(lockups.monogram.colour);
  const pictured = (body, bg) => {
    const s = (1080 * 0.56) / mono.h;
    return svgDoc(g(body, (1080 - mono.w * s) / 2, (1080 - mono.h * s) / 2, s), 1080, 1080, bg);
  };
  const reversed = parse(recolour(lockups.monogram.colour, (hex) => (hex === shop.ink ? '#ffffff' : hex)));
  await sharp(Buffer.from(pictured(reversed.body, shop.ink))).png({ compressionLevel: 9 }).toFile(at('social', 'profile-picture.png'));
  await sharp(Buffer.from(pictured(mono.body, shop.bg))).png({ compressionLevel: 9 }).toFile(at('social', 'profile-picture-light.png'));
  // Covers: the main logo on the shop's background, inside a fine double frame, in the middle
  // (the part every screen shows)
  const logo = parse(lockups.logo.colour);
  const cover = (w, h, logoWidth) => {
    const u = Math.min(w, h) / 630;
    const inset = 28 * u;
    const s = logoWidth / logo.w;
    return svgDoc(`<rect x="${n(inset)}" y="${n(inset)}" width="${n(w - 2 * inset)}" height="${n(h - 2 * inset)}" fill="none" stroke="${shop.accent}" stroke-width="${n(2 * u)}"/>`
      + `<rect x="${n(inset + 10 * u)}" y="${n(inset + 10 * u)}" width="${n(w - 2 * inset - 20 * u)}" height="${n(h - 2 * inset - 20 * u)}" fill="none" stroke="${shop.accent}" stroke-width="${n(0.8 * u)}"/>`
      + g(logo.body, (w - logo.w * s) / 2, (h - logo.h * s) / 2, s), w, h, shop.bg);
  };
  const covers = { 'facebook-cover.png': [1640, 624, 820], 'x-twitter-header.png': [1500, 500, 720], 'youtube-banner.png': [2560, 1440, 1100], 'linkedin-cover.png': [1128, 191, 420] };
  for (const [file, [w, h, lw]] of Object.entries(covers)) {
    await sharp(Buffer.from(cover(w, h, lw)), { density: 72 * 2 }).resize(w, h).png({ compressionLevel: 9 }).toFile(at('social', file));
  }
  await sharp(Buffer.from(src('share-image.svg')), { density: 144 }).resize(1200, 630).png({ compressionLevel: 9 }).toFile(at('social', 'share-image.png'));

  // ---- A picture of every version, to see at a glance what is in the pack ----
  const tile = 300;
  const tiles = Object.entries(lockups).map(([, l]) => [
    [l.colour, '#ffffff'], [l['on-dark'], shop.dark.bg], [oneColour(l.colour, '#000000'), '#ffffff'], [oneColour(l.colour, '#ffffff'), '#4b5563'],
  ]);
  const cols = 4;
  const W = cols * tile * 1.6;
  const rowH = tile * 0.62;
  const sheet = svgDoc(tiles.flatMap((row, r) => row.map(([doc, bg], c) => {
    const p = parse(doc);
    const x = c * tile * 1.6; const y = r * rowH;
    const s = Math.min((tile * 1.6 - 60) / p.w, (rowH - 50) / p.h);
    return `<rect x="${n(x + 6)}" y="${n(y + 6)}" width="${n(tile * 1.6 - 12)}" height="${n(rowH - 12)}" rx="10" fill="${bg}" stroke="#e5e7eb"/>${g(p.body, x + (tile * 1.6 - p.w * s) / 2, y + (rowH - p.h * s) / 2, s)}`;
  })).join(''), W, rowH * tiles.length, '#f3f4f6');
  await sharp(Buffer.from(sheet), { density: 72 }).png({ compressionLevel: 9 }).toFile(path.join(top, 'All versions.png'));

  const sizes = 'logo and logo-compact 4800 px wide (40 cm), logo-stacked 3600 px wide (30 cm), monogram 2400 px high (20 cm)';
  fs.writeFileSync(path.join(top, 'READ ME.txt'), readme(shop, slug, sizes));

  const zipFile = path.join(OUT, `${shop.title.replace(/\s+/g, '-')}-logo-pack.zip`);
  zip(filesIn(top), zipFile);
  return { top, zipFile };
}

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  for (const shop of Object.values(SHOPS)) {
    const { top, zipFile } = await buildPack(shop);
    const count = filesIn(top).length;
    console.log(`${shop.title}: ${count} files in ${path.relative(BRAND, top)}, and ${path.basename(zipFile)} (${(fs.statSync(zipFile).size / 1048576).toFixed(1)} MB)`);
  }
})().catch((err) => { console.error(err); process.exit(1); });
