// The drawings on the packs: each product in gold, as an engraving would show it, on a 300 × 300
// SVG drawing. Vector, so they print sharp at any pouch size. art(name) gives the <svg> markup.

const DEEP = '#1c1230';
const n = (v) => Math.round(v * 100) / 100;

// The gold, and mace's red gold, across each shape
const DEFS = `<defs>
  <linearGradient id="gold" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#9a6a12"/><stop offset=".38" stop-color="#d9a441"/><stop offset=".62" stop-color="#f2d38a"/><stop offset="1" stop-color="#d9a441"/>
  </linearGradient>
  <linearGradient id="goldDeep" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#7a5310"/><stop offset=".5" stop-color="#b8862e"/><stop offset="1" stop-color="#e0b65c"/>
  </linearGradient>
  <linearGradient id="mace" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0" stop-color="#9e2a1c"/><stop offset=".55" stop-color="#d8572a"/><stop offset="1" stop-color="#f0a646"/>
  </linearGradient>
</defs>`;

const vein = (d, width = 1.6, alpha = 0.5) => `<path d="${d}" fill="none" stroke="${DEEP}" stroke-opacity="${alpha}" stroke-width="${width}" stroke-linecap="round"/>`;

// A leaf from its foot at (x, y), `angle` degrees from upright; `outline`: drawn in a fine line only
export function leaf(x, y, length, width, angle, { fill = 'url(#gold)', outline = false } = {}) {
  const L = length;
  const w = width;
  const shape = `M0 0 C${n(-w)} ${n(-L * 0.22)} ${n(-w * 0.78)} ${n(-L * 0.74)} 0 ${n(-L)} C${n(w * 0.78)} ${n(-L * 0.74)} ${n(w)} ${n(-L * 0.22)} 0 0Z`;
  let veins = vein(`M0 ${n(-L * 0.03)} Q${n(w * 0.08)} ${n(-L * 0.5)} 0 ${n(-L * 0.93)}`, outline ? 0.9 : 1.8);
  for (let k = 1; k <= 4; k++) {
    const t = k / 5.2;
    const reach = w * 0.6 * Math.sin(Math.PI * Math.min(t + 0.12, 0.92));
    for (const side of [-1, 1]) veins += vein(`M${n(w * 0.04)} ${n(-L * t)} Q${n(side * reach * 0.5)} ${n(-L * (t + 0.02))} ${n(side * reach)} ${n(-L * (t + 0.1))}`, outline ? 0.6 : 1.1);
  }
  const body = outline
    ? `<path d="${shape}" fill="none" stroke="#d9a441" stroke-width="1.2"/>${veins.replaceAll(DEEP, '#d9a441')}`
    : `<path d="${shape}" fill="${fill}"/>${veins}`;
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)})">${body}</g>`;
}

// Tea: two leaves and a bud, as tea is plucked
function tea() {
  return `<path d="M162 292 C166 232 140 162 150 94" fill="none" stroke="url(#gold)" stroke-width="5" stroke-linecap="round"/>
    ${leaf(156, 206, 122, 40, 56)}${leaf(149, 152, 116, 38, -57)}${leaf(150, 98, 82, 15, 2)}`;
}

// One garlic bulb, its foot at (0, 86), with the cloves' lines and the roots
function bulb() {
  const shape = 'M-5 -110 C-10 -78 -80 -58 -86 2 C-91 54 -46 86 0 86 C46 86 91 54 86 2 C80 -58 10 -78 5 -110 Z';
  const neck = 'M-5 -108 L-4 -140 Q0 -146 4 -140 L5 -108 Z';
  const lines = ['M0 -100 C-30 -60 -52 10 -36 84', 'M0 -100 C30 -60 52 10 36 84', 'M0 -100 C-8 -40 -10 30 -4 86',
    'M0 -96 C-56 -50 -80 18 -64 62', 'M0 -96 C56 -50 80 18 64 62'].map((d) => vein(d, 1.5, 0.42)).join('');
  const roots = ['M-14 86 q-4 12 -12 20', 'M-6 88 q-2 14 -4 22', 'M4 88 q4 12 2 22', 'M12 86 q6 10 12 18', 'M-1 88 q1 10 0 16']
    .map((d) => `<path d="${d}" fill="none" stroke="#d9a441" stroke-width="1.6" stroke-linecap="round"/>`).join('');
  return `<path d="${neck}" fill="url(#goldDeep)"/><path d="${shape}" fill="url(#gold)"/>${lines}${vein('M-3 -108 L-2 -136', 1, 0.4)}${roots}`;
}

// Garlic: a large bulb, a smaller one behind it and one clove
function garlic() {
  const clove = 'M0 -34 C-16 -20 -20 12 -6 30 C0 36 8 34 12 26 C22 6 14 -22 0 -34 Z';
  return `<g transform="translate(96 196) scale(.7)" opacity=".92">${bulb()}</g>
    <g transform="translate(168 182)">${bulb()}</g>
    <g transform="translate(246 252) rotate(28)"><path d="${clove}" fill="url(#gold)"/>${vein('M0 -30 C-6 -10 -4 12 2 28', 1.2, 0.45)}</g>`;
}

// A point on a cubic curve
function onCurve([p0, p1, p2, p3], t) {
  const u = 1 - t;
  return [0, 1].map((i) => u ** 3 * p0[i] + 3 * u * u * t * p1[i] + 3 * u * t * t * p2[i] + t ** 3 * p3[i]);
}
function corn(x, y, r) {
  return `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="url(#gold)" stroke="${DEEP}" stroke-opacity=".45" stroke-width="1.2"/>`
    + `<path d="M${n(x - r * 0.55)} ${n(y + r * 0.1)} q${n(r * 0.4)} ${n(-r * 0.45)} ${n(r * 0.9)} ${n(-r * 0.2)}" fill="none" stroke="${DEEP}" stroke-opacity=".3" stroke-width=".9"/>`
    + `<circle cx="${n(x - r * 0.35)}" cy="${n(y - r * 0.38)}" r="${n(r * 0.2)}" fill="#fff6dc" opacity=".7"/>`;
}

// Black pepper: a spike of berries on its stem, a pepper leaf behind, loose peppercorns below
function pepper() {
  const stem = [[160, 78], [156, 130], [130, 190], [104, 252]];
  let berries = '';
  for (let i = 0; i < 17; i++) {
    const t = 0.05 + (i / 16) * 0.9;
    const [x, y] = onCurve(stem, t);
    const side = i % 2 ? 1 : -1;
    berries += corn(x + side * 8, y + side * 2, 11.5 - t * 3.5);
  }
  const loose = [[214, 262, 11], [238, 276, 10], [196, 282, 10], [258, 258, 9], [226, 248, 9]].map(([x, y, r]) => corn(x, y, r)).join('');
  return `${leaf(164, 80, 128, 58, 58)}${leaf(158, 84, 104, 46, -44, { fill: 'url(#goldDeep)' })}
    <path d="M150 64 C156 70 160 74 ${stem[0].join(' ')} C${stem[1].join(' ')} ${stem[2].join(' ')} ${stem[3].join(' ')}" fill="none" stroke="url(#goldDeep)" stroke-width="4" stroke-linecap="round"/>
    ${berries}${loose}`;
}

// The wrinkled surface of a nutmeg, clipped to its outline
function seed(id, rx, ry, fill) {
  const lines = ['M-60 -30 C-40 -42 -20 -20 0 -34 S36 -30 60 -42', 'M-62 4 C-42 -8 -22 12 0 -2 S36 6 62 -6', 'M-58 38 C-36 26 -16 44 4 32 S34 40 58 28',
    'M-30 -76 C-38 -40 -24 -12 -34 20 S-28 54 -36 76', 'M4 -76 C12 -46 0 -16 10 12 S4 48 14 76', 'M36 -66 C42 -34 32 -8 42 20 S38 46 46 62'];
  return `<clipPath id="${id}"><ellipse rx="${rx}" ry="${ry}"/></clipPath>
    <ellipse rx="${rx}" ry="${ry}" fill="${fill}"/>
    <g clip-path="url(#${id})" transform="scale(${n(rx / 58)} ${n(ry / 72)})">${lines.map((d) => vein(d, 1.2, 0.32)).join('')}</g>
    <ellipse cx="${n(-rx * 0.32)}" cy="${n(-ry * 0.4)}" rx="${n(rx * 0.22)}" ry="${n(ry * 0.12)}" fill="#fff6dc" opacity=".35" transform="rotate(-30)"/>`;
}
// Mace as it grows: a red lace from the foot of the seed, following its curve up and over it
function aril(rx, ry, width = 4) {
  let out = '';
  for (const t of [-0.96, -0.68, -0.4, -0.13, 0.13, 0.4, 0.68, 0.96]) {
    out += `<path d="M${n(t * 5)} ${n(ry * 0.98)} C${n(t * rx * 1.28)} ${n(ry * 0.5)} ${n(t * rx * 1.2)} ${n(-ry * 0.5)} ${n(t * rx * 0.32)} ${n(-ry * 0.96)}" fill="none" stroke="url(#mace)" stroke-width="${n(width)}" stroke-linecap="round"/>`;
  }
  return out;
}
// A loose blade of mace: strands fanning out from one foot
function blade(width = 4) {
  let out = '';
  for (let i = 0; i < 7; i++) {
    const a = -0.62 + (i / 6) * 1.24;
    const tip = [Math.sin(a) * 62, -Math.cos(a) * 62];
    out += `<path d="M0 40 C${n(tip[0] * 0.2 - 6)} ${n(10)} ${n(tip[0] * 0.8 + 6)} ${n(tip[1] * 0.6)} ${n(tip[0])} ${n(tip[1])}" fill="none" stroke="url(#mace)" stroke-width="${n(width)}" stroke-linecap="round"/>`;
  }
  return out;
}

// Nutmeg: one seed bare, one still in its mace, and a nutmeg leaf
function nutmeg() {
  return `${leaf(92, 286, 210, 46, -24)}
    <g transform="translate(118 178) rotate(-16)">${seed('nut1', 58, 72, 'url(#gold)')}</g>
    <g transform="translate(214 206) rotate(14)">${seed('nut2', 42, 52, 'url(#goldDeep)')}${aril(42, 52, 3.6)}</g>`;
}

// Mace: a seed in its lace of mace, a loose blade of mace and a leaf
function mace() {
  return `${leaf(64, 292, 176, 40, -32, { fill: 'url(#goldDeep)' })}
    <g transform="translate(146 160)">${seed('mace1', 62, 78, 'url(#goldDeep)')}${aril(62, 78, 6)}</g>
    <g transform="translate(246 236) rotate(34) scale(.8)">${blade(4.5)}</g>`;
}

const ART = { tea, garlic, pepper, nutmeg, mace };

export function art(name, attrs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" ${attrs}>${DEFS}${(ART[name] || tea)()}</svg>`;
}

// A corner sprig in a fine gold line, for the top of the pack
export function sprig(attrs = '') {
  const stem = 'M6 150 C40 120 70 90 120 40';
  const leaves = [[24, 134, 46, 16, -10], [44, 116, 50, 17, 75], [66, 96, 44, 15, -20], [86, 76, 48, 16, 70], [106, 56, 36, 12, 10]]
    .map(([x, y, l, w, a]) => leaf(x, y, l, w, a, { outline: true })).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" ${attrs}><path d="${stem}" fill="none" stroke="#d9a441" stroke-width="1.2"/>${leaves}</svg>`;
}
