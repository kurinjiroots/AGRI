// Drawing helpers for the logos (build.js): text as outlines, lens-shaped petals and leaves.
const fs = require('fs');
const path = require('path');
const opentype = require('opentype.js');

const C = {
  violet: '#4b2f7f', violetDeep: '#2b1b4a', violetSoft: '#8b6cc4', gold: '#c9973a', goldSoft: '#e6c27a', cream: '#f6f1e7', ink: '#221a2e',
  teal: '#0d5c56', tealDeep: '#08332f', green: '#6fae2a', greenSoft: '#a9d46a', mist: '#eef4f2',
};

const font = (file) => { const b = fs.readFileSync(file); return opentype.parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const FS = path.join(__dirname, 'node_modules', '@fontsource');
const F = {
  garamond: font(`${FS}/cormorant-garamond/files/cormorant-garamond-latin-600-normal.woff`),
  garamondBold: font(`${FS}/cormorant-garamond/files/cormorant-garamond-latin-700-normal.woff`),
  manrope: font(`${FS}/manrope/files/manrope-latin-700-normal.woff`),
};

const n = (v) => +v.toFixed(2);

// Text as outlines. Returns { d, width, glyphs: [{ d, x, width, char }] }; tracking in em.
function text(f, str, { size, x = 0, y = 0, tracking = 0 }) {
  const gl = f.stringToGlyphs(str);
  const s = size / f.unitsPerEm;
  let pos = 0;
  const glyphs = [];
  gl.forEach((g, i) => {
    const w = g.advanceWidth * s;
    glyphs.push({ d: g.getPath(x + pos, y, size).toPathData(2), x: x + pos, width: w, char: str[i], glyph: g });
    pos += w;
    if (i < gl.length - 1) pos += f.getKerningValue(g, gl[i + 1]) * s + tracking * size;
  });
  return { d: glyphs.map((g) => g.d).join(''), width: pos, glyphs };
}
const measure = (f, str, size, tracking = 0) => text(f, str, { size, tracking }).width;

// Splits a path into its contours, each with its bounding box
function contours(d) {
  return d.split(/(?=M)/).filter(Boolean).map((part) => {
    const nums = part.match(/-?\d*\.?\d+/g).map(Number);
    const xs = nums.filter((_, i) => i % 2 === 0);
    const ys = nums.filter((_, i) => i % 2 === 1);
    return { d: part, x1: Math.min(...xs), x2: Math.max(...xs), y1: Math.min(...ys), y2: Math.max(...ys) };
  });
}

// ---- Symbols (100×100) ----

// A lens-shaped petal (two circle arcs) from radius r0 to r1 round (cx,cy), at angle a, width w
function lens(cx, cy, r0, r1, w, a) {
  const L = r1 - r0;
  const R = (L * L / 4 + w * w / 4) / w; // arc radius for chord L and bulge w/2
  const rot = (x, y) => { const t = (a * Math.PI) / 180; return [n(cx + x * Math.cos(t) - y * Math.sin(t)), n(cy + x * Math.sin(t) + y * Math.cos(t))]; };
  const [ax, ay] = rot(0, -r0);
  const [bx, by] = rot(0, -r1);
  return `M${ax} ${ay}A${n(R)} ${n(R)} 0 0 1 ${bx} ${by}A${n(R)} ${n(R)} 0 0 1 ${ax} ${ay}Z`;
}

const svg = (body, { w = 100, h = 100, bg } = {}) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n(w)} ${n(h)}" width="${n(w)}" height="${n(h)}">${bg ? `<rect width="100%" height="100%" fill="${bg}"/>` : ''}${body}</svg>`;

module.exports = { C, F, text, measure, contours, lens, svg, n };
