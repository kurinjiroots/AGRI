// What each pouch says. The words are the shop's own (its product pages), cut to what a pack
// needs; nothing here claims more than the shop does. A value in [square brackets] is not known
// yet: it is printed in magenta on the proofs, so no pack goes to print with it.
//
// Pouch sizes are common stand-up zip pouch sizes for each weight (width × height, mm, without the
// bottom gusset). Confirm them with the pouch maker: tea is bulky and may need the next size up.
export const POUCHES = {
  '100 g': { w: 120, h: 190, gusset: 35 },
  '250 g': { w: 150, h: 230, gusset: 40 },
  '500 g': { w: 180, h: 270, gusset: 50 },
  '1 kg': { w: 220, h: 320, gusset: 60 },
};

// The same on every pack. packer and gstin: the trade name, principal place of business and
// registration number on the shop's GST registration certificate (Form GST REG-06)
export const COMMON = {
  packer: 'Kurinji Roots Enterprises, 4/5/A, Manalvayal, Cherangode, The Nilgiris, Tamil Nadu 643220',
  gstin: '33BMMPV6909E1ZP',
  fssai: '[14-digit FSSAI licence number]',
  shelfLife: '[__] months from the date of packing',
  care: { phone: '+91 86829 95445', email: 'info@kurinjiroots.com', site: 'kurinjiroots.com' },
  origin: 'India',
  storage: 'Store in a cool, dry place away from sunlight and moisture. Close the zip tightly after each use.',
};

const TEA_STORAGE = 'Store in a cool, dry place away from sunlight, moisture and strong smells. Close the zip tightly after each use.';
const BLACK_TEA_BREW = 'Bring a cup of water to the boil, add 1 teaspoon of tea and brew for 2 to 3 minutes. Add milk and sugar to taste, and strain.';

// Each product's own colour, deep enough for the gold to shine on it: the top of the pouch, its
// middle and its foot
export const THEMES = {
  moss: { top: '#2f3619', mid: '#3f4822', deep: '#15180a' },
  onyx: { top: '#222226', mid: '#2f2e35', deep: '#0c0c0f' },
  cocoa: { top: '#3a2317', mid: '#4f3121', deep: '#1b0f09' },
  crimson: { top: '#5a0f19', mid: '#771824', deep: '#2a060b' },
  navy: { top: '#0f1f45', mid: '#1a2f60', deep: '#070e22' },
  teal: { top: '#0a383d', mid: '#0f4e55', deep: '#03181b' },
  violet: { top: '#2b1d47', mid: '#3a2860', deep: '#1c1230' },
  emerald: { top: '#0b3a29', mid: '#115238', deep: '#031a11' },
  plum: { top: '#46113f', mid: '#5e1a55', deep: '#1f071d' },
  midnight: { top: '#1b1838', mid: '#27234f', deep: '#0b0a1a' },
  royal: { top: '#3e2866', mid: '#5b3d8f', deep: '#1f1338' },
};

// kind: the food's true name, as the label law asks; art: the drawing on the front (art.js);
// theme: its colour (THEMES). common: a pouch for any product, its name and details on a
// label stuck or stamped on (front: the cream panel; back: the white box). Two of them: the
// kurinji flower on midnight blue, and the hills' produce together on the brand's violet.
// Every pouch is made at 250 g; add a size from POUCHES to a product's sizes to make it too.
export const PRODUCTS = {
  common: {
    common: true, name: 'Kurinji Roots', tamil: 'குறிஞ்சி ரூட்ஸ்', art: 'kurinji', theme: 'midnight',
    about: 'Named after the kurinji flower, which blooms on the hills once in twelve years. Spices and teas from the hills, packed for your kitchen.',
    sizes: ['250 g'],
  },
  'common-assorted': {
    common: true, name: 'Kurinji Roots', tamil: 'குறிஞ்சி ரூட்ஸ்', art: 'assorted', theme: 'royal',
    about: 'Spices and teas from the hills, packed for your kitchen.',
    sizes: ['250 g'],
  },
  'dried-hills-garlic': {
    name: 'Dried Hills Garlic', tamil: 'மலைப்பூண்டு', kind: 'Dried garlic', art: 'garlic', theme: 'moss',
    about: 'Traditional hill-grown garlic, carefully dried to keep its natural aroma and flavour.',
    useTitle: 'How to use', use: 'Add to curries, kuzhambu, rasam, soups, vegetable dishes and traditional recipes.',
    ingredients: 'Dried garlic (100%)',
    sizes: ['250 g'],
  },
  'hills-black-pepper': {
    name: 'Hills Black Pepper', tamil: 'மிளகு', kind: 'Whole black pepper', art: 'pepper', theme: 'onyx',
    about: 'Known for its sharp aroma and distinctive spicy taste: a kitchen essential for everyday cooking.',
    useTitle: 'How to use', use: 'Season curries, soups, rasam, marinades and vegetables. Crush or grind just before use for the best aroma.',
    ingredients: 'Black pepper (100%)',
    sizes: ['250 g'],
  },
  'hills-nutmeg': {
    name: 'Hills Nutmeg', tamil: 'ஜாதிக்காய்', kind: 'Whole nutmeg', art: 'nutmeg', theme: 'cocoa',
    about: 'Nutmeg, known as jathikai, is an aromatic spice with a rich fragrance and warm taste.',
    useTitle: 'How to use', use: 'Grate a little into biryani, curries, gravies, sweets, cakes, desserts and spice blends.',
    ingredients: 'Nutmeg (100%)',
    sizes: ['250 g'],
  },
  'hills-mace': {
    name: 'Hills Mace', tamil: 'ஜாதிபத்திரி', kind: 'Whole mace', art: 'mace', theme: 'crimson',
    about: 'Mace is the delicate, aromatic outer covering of the nutmeg seed, with a warm fragrance and a mildly sweet, spicy flavour.',
    useTitle: 'How to use', use: 'Perfect for biryani, pulao, curries, gravies, masala blends and sweets.',
    ingredients: 'Mace (100%)',
    sizes: ['250 g'],
  },
  'premium-tea': {
    name: 'Premium Tea', kind: '[Type of tea, e.g. black tea, orthodox leaf]', art: 'teapot', theme: 'navy',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['250 g'],
  },
  'premium-dust-tea': {
    name: 'Premium Dust Tea', kind: 'Black tea, dust grade', art: 'dustTea', theme: 'teal',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['250 g'],
  },
  'delight-tea': {
    name: 'Delight Tea', kind: '[Type of tea, e.g. black tea, CTC]', art: 'cupOfTea', theme: 'violet',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['250 g'],
  },
  'green-tea': {
    name: 'Green Tea', kind: 'Green tea', art: 'greenTea', theme: 'emerald',
    useTitle: 'How to brew', use: 'Use 1 teaspoon per cup. Pour water just off the boil (about 80 °C) and steep for 2 to 3 minutes.', storage: TEA_STORAGE,
    ingredients: 'Green tea (100%)',
    sizes: ['250 g'],
  },
  'masala-tea': {
    name: 'Masala Tea', kind: 'Instant tea premix', art: 'masalaTea', theme: 'plum',
    useTitle: 'How to make', use: 'Empty one sachet into a cup, add hot water and stir.', storage: TEA_STORAGE,
    ingredients: '[Ingredients in descending order of weight, with any allergens such as milk solids]',
    nutrition: true,
    sizes: ['250 g'],
  },
};
