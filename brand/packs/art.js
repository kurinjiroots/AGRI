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
  <linearGradient id="jade" x1="0" y1="1" x2="1" y2="0">
    <stop offset="0" stop-color="#3f6b22"/><stop offset=".45" stop-color="#7fa83e"/><stop offset=".75" stop-color="#bfd47a"/><stop offset="1" stop-color="#8fb34a"/>
  </linearGradient>
  <linearGradient id="brew" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#c47a2a"/><stop offset=".6" stop-color="#8a4a14"/><stop offset="1" stop-color="#5e2f0c"/>
  </linearGradient>
  <linearGradient id="dust" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#6e4218"/><stop offset="1" stop-color="#3b2010"/>
  </linearGradient>
  <linearGradient id="chai" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0" stop-color="#e6b77c"/><stop offset="1" stop-color="#b07a42"/>
  </linearGradient>
  <linearGradient id="clay" x1="0" y1="0" x2="1" y2="0">
    <stop offset="0" stop-color="#7a2e16"/><stop offset=".35" stop-color="#c2602f"/><stop offset=".6" stop-color="#d98450"/><stop offset="1" stop-color="#8e3a1a"/>
  </linearGradient>
  <linearGradient id="bark" x1="0" y1="0" x2="0" y2="1">
    <stop offset="0" stop-color="#b8692e"/><stop offset=".5" stop-color="#8a4418"/><stop offset="1" stop-color="#5e2a0e"/>
  </linearGradient>
  <linearGradient id="lilac" x1="0" y1="1" x2="0" y2="0">
    <stop offset="0" stop-color="#4a3aa8"/><stop offset=".55" stop-color="#8a78e0"/><stop offset="1" stop-color="#cfc4fa"/>
  </linearGradient>
  <radialGradient id="nutCut" cx=".5" cy=".5" r=".5">
    <stop offset="0" stop-color="#f4dca0"/><stop offset=".7" stop-color="#e2b866"/><stop offset="1" stop-color="#b8862e"/>
  </radialGradient>
</defs>`;

// The same scatter on every run, so the packs are made the same each time
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const shine = (cx, cy, rx, ry, angle = 0, alpha = 0.35) => `<ellipse cx="${n(cx)}" cy="${n(cy)}" rx="${n(rx)}" ry="${n(ry)}" fill="#fff6dc" opacity="${alpha}" transform="rotate(${angle} ${n(cx)} ${n(cy)})"/>`;
// Steam rising from (x, y), in soft gold curls
const steam = (x, y, height, alpha = 0.5) => `<path d="M${x} ${y} c-10 ${n(-height * 0.18)} 10 ${n(-height * 0.32)} 0 ${n(-height * 0.5)} s10 ${n(-height * 0.32)} 0 ${n(-height * 0.5)}" fill="none" stroke="#f2d38a" stroke-opacity="${alpha}" stroke-width="3" stroke-linecap="round"/>`;
// A cup handle: a gold ring from (x1, y1) to (x2, y2), bowed out to the right
const handle = (x1, y1, x2, y2, reach) => {
  const d = `M${x1} ${y1} C${x1 + reach} ${y1 - 6} ${x2 + reach} ${y2 + 4} ${x2} ${y2}`;
  return `<path d="${d}" fill="none" stroke="url(#goldDeep)" stroke-width="11" stroke-linecap="round"/><path d="${d}" fill="none" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/>`;
};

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

// Premium tea: a teapot with tea leaves on its side, steam from the spout, two leaves at its foot
function teapot() {
  const body = 'M78 214 C78 168 112 146 150 146 C188 146 222 168 222 214 C222 250 192 272 150 272 C108 272 78 250 78 214Z';
  const spout = 'M88 240 C64 238 52 212 38 176 C35 168 44 162 50 168 C62 194 74 208 94 208Z';
  return `${steam(42, 160, 76, 0.45)}${steam(56, 150, 56, 0.3)}
    ${handle(216, 182, 212, 244, 46)}
    <path d="${spout}" fill="url(#goldDeep)"/>${vein('M44 172 C58 200 70 216 90 222', 1.1, 0.35)}
    <path d="M110 266 L190 266 L184 282 L116 282Z" fill="url(#goldDeep)"/>
    <path d="${body}" fill="url(#gold)"/>
    ${vein('M82 196 Q150 182 218 196', 1.4, 0.45)}${vein('M80 234 Q150 250 220 234', 1.4, 0.45)}
    ${leaf(150, 232, 30, 10, -52, { fill: 'url(#goldDeep)' })}${leaf(150, 232, 34, 11, 0, { fill: 'url(#goldDeep)' })}${leaf(150, 232, 30, 10, 52, { fill: 'url(#goldDeep)' })}
    ${shine(112, 178, 18, 8, -32)}
    <ellipse cx="150" cy="148" rx="42" ry="7" fill="url(#goldDeep)"/>
    <path d="M112 148 C116 124 184 124 188 148Z" fill="url(#gold)"/>${vein('M118 140 Q150 132 182 140', 1, 0.35)}
    <path d="M144 128 L156 128 L154 118 L146 118Z" fill="url(#goldDeep)"/><circle cx="150" cy="112" r="8" fill="url(#gold)"/>${shine(147, 109, 3, 2, 0, 0.6)}
    ${leaf(214, 290, 56, 20, 64)}${leaf(210, 291, 44, 12, 26, { fill: 'url(#goldDeep)' })}${leaf(88, 291, 50, 18, -66, { fill: 'url(#goldDeep)' })}`;
}

// Tiny tea granules scattered over a mound: (x, y) the middle of its foot
function granules(rand, x, y, halfWidth, height, count) {
  let out = '';
  for (let i = 0; i < count; i++) {
    const u = rand() * 2 - 1;
    const top = height * (1 - u * u);
    const gx = x + u * halfWidth;
    const gy = y - rand() * top;
    const r = 1.6 + rand() * 2;
    out += `<circle cx="${n(gx)}" cy="${n(gy)}" r="${n(r)}" fill="${rand() < 0.5 ? 'url(#goldDeep)' : '#8a5a1e'}" stroke="${DEEP}" stroke-opacity=".4" stroke-width=".6"/>`;
  }
  return out;
}

// Premium dust tea: a gold scoop heaped with fine tea, a little spilled in front, a leaf
function dustTea() {
  const rand = seeded(7);
  const heap = 'M56 214 C72 158 184 156 200 214 C198 230 58 230 56 214Z';
  const spill = 'M40 286 C56 258 108 256 126 286Z';
  let loose = '';
  for (const [x, y] of [[136, 284], [146, 278], [158, 288], [131, 276], [170, 282], [152, 290]]) loose += `<circle cx="${x}" cy="${y}" r="2.4" fill="#8a5a1e" stroke="${DEEP}" stroke-opacity=".4" stroke-width=".6"/>`;
  return `${leaf(212, 292, 62, 22, 62)}${leaf(206, 292, 46, 12, 26, { fill: 'url(#goldDeep)' })}
    <path d="M190 214 L266 154" stroke="url(#goldDeep)" stroke-width="16" stroke-linecap="round"/>
    <path d="M196 208 L262 156" stroke="url(#gold)" stroke-width="6" stroke-linecap="round"/>
    <circle cx="258" cy="161" r="3.5" fill="${DEEP}"/>
    <path d="M54 214 C56 270 200 270 202 214Z" fill="url(#gold)"/>${shine(84, 236, 14, 6, 20)}
    <path d="${heap}" fill="url(#dust)"/>${granules(rand, 128, 222, 70, 58, 170)}
    <path d="M54 214 C56 232 200 232 202 214" fill="none" stroke="url(#gold)" stroke-width="4"/>
    <path d="${spill}" fill="url(#dust)"/>${granules(rand, 83, 286, 42, 28, 70)}${loose}`;
}

// Delight tea: a cup of tea on its saucer, steaming, a leaf and a bud beside it
function cupOfTea() {
  const cup = 'M84 160 C84 222 112 258 150 258 C188 258 216 222 216 160Z';
  return `${steam(126, 144, 70, 0.45)}${steam(150, 138, 86, 0.55)}${steam(174, 144, 64, 0.4)}
    <ellipse cx="150" cy="266" rx="112" ry="20" fill="url(#goldDeep)"/><ellipse cx="150" cy="261" rx="96" ry="14" fill="url(#gold)"/>
    ${vein('M70 262 Q150 280 230 262', 1, 0.3)}
    ${handle(212, 178, 204, 230, 42)}
    <path d="${cup}" fill="url(#gold)"/>
    ${vein('M88 190 Q150 206 212 190', 1.4, 0.45)}${vein('M94 212 Q150 228 206 212', 1, 0.3)}
    ${shine(108, 200, 8, 24, 10, 0.3)}
    <ellipse cx="150" cy="160" rx="66" ry="13" fill="url(#goldDeep)"/>
    <ellipse cx="150" cy="163" rx="59" ry="9.5" fill="url(#brew)"/>${shine(130, 161, 16, 2.6, 0, 0.4)}
    ${leaf(84, 270, 64, 23, -58)}${leaf(90, 268, 46, 11, -24, { fill: 'url(#goldDeep)' })}`;
}

// Green tea: a fresh shoot, three leaves and a bud, in green
function greenTea() {
  const jade = { fill: 'url(#jade)' };
  const drop = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}" fill="#eaf6d0" opacity=".55"/><circle cx="${x - r * 0.35}" cy="${y - r * 0.35}" r="${r * 0.35}" fill="#fff" opacity=".8"/>`;
  return `<path d="M156 294 C164 244 136 180 150 96" fill="none" stroke="url(#jade)" stroke-width="5" stroke-linecap="round"/>
    ${leaf(158, 248, 116, 40, 64, jade)}${leaf(151, 206, 124, 42, -60, jade)}${leaf(148, 156, 100, 34, 50, jade)}${leaf(150, 100, 76, 15, 4, jade)}
    ${drop(208, 214, 5)}${drop(92, 168, 4)}${drop(196, 128, 3.5)}`;
}

// A star anise: eight pods round a middle, each with its seed
function starAnise(x, y, r, angle = 0) {
  let pods = '';
  for (let i = 0; i < 8; i++) {
    pods += `<g transform="rotate(${i * 45})"><path d="M0 0 C${n(-r * 0.24)} ${n(-r * 0.3)} ${n(-r * 0.2)} ${n(-r * 0.78)} 0 ${n(-r)} C${n(r * 0.2)} ${n(-r * 0.78)} ${n(r * 0.24)} ${n(-r * 0.3)} 0 0Z" fill="url(#bark)" stroke="${DEEP}" stroke-opacity=".35" stroke-width=".8"/>`
      + `<ellipse cy="${n(-r * 0.5)}" rx="${n(r * 0.08)}" ry="${n(r * 0.13)}" fill="#e0a85a"/></g>`;
  }
  return `<g transform="translate(${x} ${y}) rotate(${angle})">${pods}<circle r="${n(r * 0.14)}" fill="#5e2a0e"/></g>`;
}
// A cinnamon stick lying from its middle (x, y): a roll of bark, its curled end showing
function cinnamon(x, y, length, angle) {
  const h = 15;
  return `<g transform="translate(${x} ${y}) rotate(${angle})">
    <rect x="${-length / 2}" y="${-h / 2}" width="${length}" height="${h}" rx="3" fill="url(#bark)"/>
    ${vein(`M${-length / 2 + 6} -2 L${length / 2 - 8} -2`, 1, 0.3)}${vein(`M${-length / 2 + 14} 3 L${length / 2 - 18} 3`, 0.8, 0.25)}
    <ellipse cx="${length / 2}" cy="0" rx="4.5" ry="${h / 2}" fill="#d08a4c"/>
    <path d="M${length / 2} -4 a3 3 0 1 1 -1 6 a4.5 5 0 1 1 2 -9" fill="none" stroke="#5e2a0e" stroke-width="1.1"/></g>`;
}
// A green cardamom pod
function cardamom(x, y, angle, s = 1) {
  return `<g transform="translate(${x} ${y}) rotate(${angle}) scale(${s})"><path d="M0 -18 C13 -12 13 12 0 18 C-13 12 -13 -12 0 -18Z" fill="url(#jade)" stroke="${DEEP}" stroke-opacity=".35" stroke-width=".8"/>
    ${vein('M0 -15 Q3 0 0 15', 0.8, 0.3)}${vein('M-4 -11 Q-6 0 -4 11', 0.6, 0.25)}<path d="M0 -17 l0 -4" stroke="#5e7a2a" stroke-width="1.6" stroke-linecap="round"/></g>`;
}

// Masala tea: a clay kulhad of milky tea, with star anise, cinnamon and cardamom round it
function masalaTea() {
  const kulhad = 'M92 164 L208 164 L190 262 C176 272 124 272 110 262Z';
  return `${steam(136, 150, 64, 0.45)}${steam(162, 146, 78, 0.5)}
    <path d="${kulhad}" fill="url(#clay)"/>
    ${vein('M96 186 Q150 196 204 186', 1.2, 0.35)}${vein('M104 232 Q150 242 196 232', 1.2, 0.35)}
    ${shine(112, 210, 6, 26, 8, 0.25)}
    <ellipse cx="150" cy="164" rx="58" ry="11" fill="#6b2812"/>
    <ellipse cx="150" cy="166" rx="51" ry="8" fill="url(#chai)"/>${shine(134, 165, 14, 2.2, 0, 0.45)}
    <ellipse cx="150" cy="164" rx="58" ry="11" fill="none" stroke="#e8a06a" stroke-width="2.4"/>
    ${cinnamon(212, 268, 96, -14)}${cinnamon(220, 284, 86, -6)}
    ${cardamom(232, 226, 30)}${cardamom(254, 238, 70, 0.9)}${cardamom(216, 244, -20, 0.85)}
    ${starAnise(72, 260, 34, 10)}`;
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

// A nutmeg cut in half: the pale marbled inside, a dark rim
function nutHalf(id, rx, ry) {
  const marble = ['M-40 -30 C-20 -20 -24 0 -6 4 S10 30 36 26', 'M-34 20 C-20 6 -2 18 8 -6 S24 -30 40 -24', 'M-20 -46 C-10 -30 8 -34 6 -14 S-8 14 4 44',
    'M18 -44 C10 -28 26 -16 20 0 S30 24 22 46', 'M-44 0 C-30 -8 -26 12 -12 26 S-20 40 -10 48'];
  return `<clipPath id="${id}"><ellipse rx="${rx}" ry="${ry}"/></clipPath>
    <ellipse rx="${rx + 4}" ry="${ry + 4}" fill="url(#goldDeep)"/>
    <ellipse rx="${rx}" ry="${ry}" fill="url(#nutCut)"/>
    <g clip-path="url(#${id})" transform="scale(${n(rx / 44)} ${n(ry / 52)})">${marble.map((d) => `<path d="${d}" fill="none" stroke="#8a4a14" stroke-opacity=".6" stroke-width="2.2" stroke-linecap="round"/>`).join('')}</g>
    <ellipse rx="${n(rx * 0.16)}" ry="${n(ry * 0.12)}" fill="#9a5a1a" opacity=".5"/>`;
}

// Nutmeg: a whole nutmeg, one cut in half, and a nutmeg leaf (the red mace is kept for the mace pack)
function nutmeg() {
  return `${leaf(88, 292, 178, 42, -22)}
    <g transform="translate(134 170) rotate(-16)">${seed('nut1', 56, 70, 'url(#gold)')}</g>
    <g transform="translate(224 228) rotate(18)">${nutHalf('nut3', 42, 52)}</g>`;
}

// A kurinji bell: a short tube flaring to five round lobes, from its foot at (x, y)
function bell(x, y, angle, s = 1) {
  const lobes = 'a2.4 3.2 0 0 1 4.8 0 '.repeat(5);
  return `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(angle)}) scale(${n(s)})">
    <path d="M-3 0 C-4 -9 -8 -16 -12 -22 ${lobes}C8 -16 4 -9 3 0Z" fill="url(#lilac)" stroke="${DEEP}" stroke-opacity=".35" stroke-width=".6"/>
    <ellipse cy="-21.5" rx="7.5" ry="2.2" fill="#2e2470" opacity=".75"/>
    ${vein('M0 -2 L0 -17', 0.7, 0.25)}<path d="M-4 2 L0 -5 L4 2Z" fill="url(#goldDeep)"/></g>`;
}
// A head of kurinji bells round (x, y), the middle ones last so they stand in front
function bloom(x, y, s = 1) {
  const angles = [-78, 78, -56, 56, -34, 34, -12, 12];
  let out = '';
  for (const a of angles) {
    const r = (a * Math.PI) / 180;
    out += bell(x + Math.sin(r) * 7 * s, y - Math.cos(r) * 7 * s, a, s * (1 - Math.abs(a) / 400));
  }
  out += `<ellipse cx="${n(x)}" cy="${n(y - 30 * s)}" rx="${n(4 * s)}" ry="${n(6.5 * s)}" fill="url(#lilac)" stroke="${DEEP}" stroke-opacity=".3" stroke-width=".6"/>`;
  return out + bell(x, y - 6 * s, 0, s * 1.05);
}

// Kurinji, the flower the brand is named for: a stem of blue-violet bells over gold leaves
function kurinji() {
  return `<path d="M150 296 C152 250 146 200 150 132" fill="none" stroke="url(#goldDeep)" stroke-width="5" stroke-linecap="round"/>
    <path d="M150 226 C132 214 112 200 98 176" fill="none" stroke="url(#goldDeep)" stroke-width="3.5" stroke-linecap="round"/>
    <path d="M150 210 C168 196 188 184 204 164" fill="none" stroke="url(#goldDeep)" stroke-width="3.5" stroke-linecap="round"/>
    ${leaf(150, 270, 78, 28, -64)}${leaf(150, 270, 78, 28, 64)}${leaf(150, 236, 60, 22, -40, { fill: 'url(#goldDeep)' })}${leaf(150, 232, 60, 22, 44, { fill: 'url(#goldDeep)' })}
    ${bloom(98, 176, 1)}${bloom(204, 164, 1.05)}${bloom(150, 132, 1.35)}`;
}

// Mace: a seed in its lace of mace, a loose blade of mace and a leaf
function mace() {
  return `${leaf(64, 292, 176, 40, -32, { fill: 'url(#goldDeep)' })}
    <g transform="translate(146 160)">${seed('mace1', 62, 78, 'url(#goldDeep)')}${aril(62, 78, 6)}</g>
    <g transform="translate(246 236) rotate(34) scale(.8)">${blade(4.5)}</g>`;
}

// The hills' produce together, for the common pouch that holds any of it: a tea shoot behind, a
// garlic bulb, a nutmeg in its lace of mace, and at the front a heap of peppercorns, a star anise
// and cardamom
function assorted() {
  const corns = [[118, 286, 9], [186, 286, 9], [134, 278, 10], [170, 278, 10], [152, 282, 10.5], [143, 264, 9.5], [161, 265, 9.5], [152, 250, 9]]
    .map(([x, y, r]) => corn(x, y, r)).join('');
  return `<path d="M152 256 C160 214 140 150 150 84" fill="none" stroke="url(#gold)" stroke-width="4.5" stroke-linecap="round"/>
    ${leaf(155, 200, 104, 36, 56)}${leaf(149, 156, 98, 34, -54)}${leaf(150, 90, 66, 13, 2)}
    <g transform="translate(82 200) scale(.62)">${bulb()}</g>
    <g transform="translate(224 230) rotate(12)">${seed('mix1', 38, 48, 'url(#goldDeep)')}${aril(38, 48, 4.5)}</g>
    ${starAnise(50, 270, 24, 12)}${cardamom(254, 280, 72, 0.9)}${cardamom(234, 289, 104, 0.8)}
    ${corns}`;
}

const ART = { tea, teapot, dustTea, cupOfTea, greenTea, masalaTea, garlic, pepper, nutmeg, mace, kurinji, assorted };
// Drawn a little larger, from the middle of the ground line, so they stand as tall as the others
const LARGER = { teapot: 1.18, dustTea: 1.1, cupOfTea: 1.12, masalaTea: 1.15, assorted: 1.06 };

export function art(name, attrs = '') {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 300 300" ${attrs}>${DEFS}<g transform="translate(150 292) scale(${LARGER[name] || 1}) translate(-150 -292)">${(ART[name] || tea)()}</g></svg>`;
}

// A corner sprig in a fine gold line, for the top of the pack
export function sprig(attrs = '') {
  const stem = 'M6 150 C40 120 70 90 120 40';
  const leaves = [[24, 134, 46, 16, -10], [44, 116, 50, 17, 75], [66, 96, 44, 15, -20], [86, 76, 48, 16, 70], [106, 56, 36, 12, 10]]
    .map(([x, y, l, w, a]) => leaf(x, y, l, w, a, { outline: true })).join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 160 160" ${attrs}><path d="${stem}" fill="none" stroke="#d9a441" stroke-width="1.2"/>${leaves}</svg>`;
}
