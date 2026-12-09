// A QR code (ISO/IEC 18004) for a short text such as a web address: byte mode, error correction
// level M (about 15% of the code can be smudged or covered and it still reads), versions 1 to 5
// (up to 84 bytes). qr(text) gives the modules as rows of true (dark) / false (light), without the
// quiet zone (leave 4 modules clear all round when printing it).

// Per version at level M: [error correction codewords per block, [blocks, data codewords each]...]
const LEVEL_M = {
  1: [10, [1, 16]],
  2: [16, [1, 28]],
  3: [26, [1, 44]],
  4: [18, [2, 32]],
  5: [24, [2, 43]],
};
const ALIGNMENT = { 1: [], 2: [6, 18], 3: [6, 22], 4: [6, 26], 5: [6, 30] };
const REMAINDER_BITS = { 1: 0, 2: 7, 3: 7, 4: 7, 5: 7 };

// Arithmetic in GF(256) with the QR polynomial x^8 + x^4 + x^3 + x^2 + 1
const EXP = new Uint8Array(512);
const LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) {
  EXP[i] = x;
  LOG[x] = i;
  x <<= 1;
  if (x & 0x100) x ^= 0x11d;
}
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
const mul = (a, b) => (a && b ? EXP[LOG[a] + LOG[b]] : 0);

// The Reed-Solomon error correction codewords for one block of data codewords
export function reedSolomon(data, count) {
  // The generator polynomial (x - a^0)(x - a^1)...(x - a^(count-1)), highest power first
  let gen = [1];
  for (let i = 0; i < count; i++) {
    const next = new Array(gen.length + 1).fill(0);
    gen.forEach((g, j) => { next[j] ^= g; next[j + 1] ^= mul(g, EXP[i]); });
    gen = next;
  }
  const rem = new Array(count).fill(0);
  for (const byte of data) {
    const factor = byte ^ rem.shift();
    rem.push(0);
    for (let j = 0; j < count; j++) rem[j] ^= mul(gen[j + 1], factor);
  }
  return rem;
}

// The text's codewords: data then error correction, interleaved across the blocks
export function codewords(bytes, version) {
  const [ecCount, ...groups] = LEVEL_M[version];
  const blocks = groups.flatMap(([n, size]) => Array(n).fill(size));
  const capacity = blocks.reduce((a, b) => a + b, 0);
  // Mode 0100 (bytes), an 8-bit count, the bytes, up to 4 zero bits, zeros to a whole byte, then the pad bytes
  const bits = [];
  const put = (value, length) => { for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1); };
  put(0b0100, 4);
  put(bytes.length, 8);
  for (const b of bytes) put(b, 8);
  put(0, Math.min(4, capacity * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) data.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; data.length < capacity; pad ^= 0xec ^ 0x11) data.push(pad);
  // Split into blocks, add each block's error correction, then interleave column by column
  let at = 0;
  const dataBlocks = blocks.map((size) => data.slice(at, (at += size)));
  const ecBlocks = dataBlocks.map((block) => reedSolomon(block, ecCount));
  const out = [];
  for (let i = 0; i < Math.max(...blocks); i++) for (const block of dataBlocks) if (i < block.length) out.push(block[i]);
  for (let i = 0; i < ecCount; i++) for (const block of ecBlocks) out.push(block[i]);
  return out;
}

const MASKS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];

// The 15 format bits for level M (00) and a mask: 5 bits, 10 of BCH check, XOR 101010000010010
export function formatBits(mask) {
  const data = (0b00 << 3) | mask;
  let rem = data;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  return ((data << 10) | rem) ^ 0x5412;
}

// How hard a masked code is to read (the standard's four penalty rules); the lowest is used
function penalty(m) {
  const n = m.length;
  let score = 0;
  const line = (get) => {
    for (let i = 0; i < n; i++) {
      let run = 1;
      for (let j = 1; j <= n; j++) {
        if (j < n && get(i, j) === get(i, j - 1)) run++;
        else { if (run >= 5) score += run - 2; run = 1; }
      }
      // Finder-like 1011101 with 4 light either side
      for (let j = 0; j + 11 <= n; j++) {
        const s = Array.from({ length: 11 }, (_, k) => (get(i, j + k) ? 1 : 0)).join('');
        if (s === '10111010000' || s === '00001011101') score += 40;
      }
    }
  };
  line((r, c) => m[r][c]);
  line((c, r) => m[r][c]);
  for (let r = 0; r + 1 < n; r++) for (let c = 0; c + 1 < n; c++) {
    const v = m[r][c];
    if (m[r][c + 1] === v && m[r + 1][c] === v && m[r + 1][c + 1] === v) score += 3;
  }
  const dark = m.flat().filter(Boolean).length;
  score += Math.floor(Math.abs(dark * 20 - n * n * 10) / (n * n)) * 10;
  return score;
}

export function qr(text) {
  const bytes = [...new TextEncoder().encode(text)];
  const version = [1, 2, 3, 4, 5].find((v) => {
    const [, ...groups] = LEVEL_M[v];
    return 4 + 8 + bytes.length * 8 <= groups.reduce((a, [k, s]) => a + k * s, 0) * 8;
  });
  if (!version) throw new Error(`"${text}" is too long for this QR code (84 bytes at most)`);
  const size = 17 + 4 * version;
  const modules = Array.from({ length: size }, () => Array(size).fill(false));
  const fixed = Array.from({ length: size }, () => Array(size).fill(false));
  const set = (x, y, dark) => { modules[y][x] = dark; fixed[y][x] = true; };

  // The three finder squares, each with its light separator
  for (const [fx, fy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
    for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) {
      const x = fx + dx, y = fy + dy;
      if (x < 0 || y < 0 || x >= size || y >= size) continue;
      const d = Math.max(Math.abs(dx), Math.abs(dy));
      set(x, y, d !== 2 && d !== 4);
    }
  }
  // The timing lines
  for (let i = 8; i < size - 8; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); }
  // The alignment squares (not over the finders)
  const at = ALIGNMENT[version];
  for (const ay of at) for (const ax of at) {
    if ((ax === 6 && ay === 6) || (ax === 6 && ay === at[at.length - 1]) || (ay === 6 && ax === at[at.length - 1])) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(ax + dx, ay + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
  }
  // Keep the format areas (drawn after masking) and the dark module out of the data
  const drawFormat = (bits) => {
    const bit = (i) => ((bits >>> i) & 1) === 1;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  drawFormat(0);

  // The codewords, two columns at a time in a zigzag from the bottom right, skipping column 6
  const bits = codewords(bytes, version).flatMap((cw) => Array.from({ length: 8 }, (_, i) => ((cw >>> (7 - i)) & 1) === 1));
  for (let i = 0; i < REMAINDER_BITS[version]; i++) bits.push(false);
  let k = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let v = 0; v < size; v++) {
      const y = upward ? size - 1 - v : v;
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        if (!fixed[y][x] && k < bits.length) modules[y][x] = bits[k++];
      }
    }
  }

  // Try each mask, keep the one the standard scores best
  let best = null;
  for (let mask = 0; mask < 8; mask++) {
    const masked = modules.map((row, y) => row.map((dark, x) => (fixed[y][x] ? dark : dark !== MASKS[mask](x, y))));
    const saved = modules.map((row) => [...row]);
    modules.splice(0, size, ...masked);
    drawFormat(formatBits(mask));
    const score = penalty(modules);
    if (!best || score < best.score) best = { score, matrix: modules.map((row) => [...row]) };
    modules.splice(0, size, ...saved);
  }
  return best.matrix;
}

// The code as SVG path data, one unit per module, offset by the quiet zone
export function qrPath(matrix, quiet = 4) {
  let d = '';
  matrix.forEach((row, y) => row.forEach((dark, x) => { if (dark) d += `M${x + quiet} ${y + quiet}h1v1h-1z`; }));
  return d;
}
