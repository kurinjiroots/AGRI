// The two shops of the logos: their names, the line beneath, and their colours (the sites' own,
// frontend/src/brand.js). Used by build.js (the logo files) and pack.js (the logo packs).
const SHOPS = {
  hills: {
    folder: 'kurinji-roots', title: 'Kurinji Roots', tag: 'FROM THE HILLS', sprig: false, site: 'kurinjiroots.com',
    ink: '#5b3d8f', deep: '#3e2866', accent: '#d9a441', tagInk: '#9a6a12', bg: '#f8f4ec',
    dark: { bg: '#2b1d47', ink: '#f8f4ec', tag: '#ecc56f' },
  },
  agro: {
    folder: 'kurinji-roots-agro', title: 'Kurinji Roots Agro', tag: 'AGRO  ·  FARM SUPPLIES', sprig: true, site: 'agro.kurinjiroots.com',
    ink: '#0f766e', deep: '#134e4a', accent: '#84cc16', tagInk: '#4d7c0f', bg: '#f3f7f6',
    dark: { bg: '#0b3b38', ink: '#f3f7f6', tag: '#a3e635' },
  },
};

// The colours as the logo packs list them: [name, hex, what it is for]
SHOPS.hills.palette = [
  ['Kurinji violet', '#5b3d8f', 'the monogram; the main colour'],
  ['Deep violet', '#3e2866', 'the name'],
  ['Night violet', '#2b1d47', 'dark backgrounds'],
  ['Honey gold', '#d9a441', 'the bloom and the fine lines'],
  ['Dark gold', '#9a6a12', 'the line beneath the name; small text'],
  ['Light gold', '#ecc56f', 'the line beneath the name on dark backgrounds'],
  ['Cream', '#f8f4ec', 'light backgrounds'],
];
SHOPS.agro.palette = [
  ['Agro teal', '#0f766e', 'the monogram; the main colour'],
  ['Deep teal', '#134e4a', 'the name'],
  ['Night teal', '#0b3b38', 'dark backgrounds'],
  ['Sprout green', '#84cc16', 'the sprig and the fine lines'],
  ['Dark green', '#4d7c0f', 'the line beneath the name; small text'],
  ['Lime', '#a3e635', 'the line beneath the name on dark backgrounds'],
  ['Mist', '#f3f7f6', 'light backgrounds'],
];

module.exports = { SHOPS };
