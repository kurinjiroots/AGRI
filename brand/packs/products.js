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

// The same on every pack
export const COMMON = {
  packer: '[Name and full postal address of the packer / marketer]',
  fssai: '[14-digit FSSAI licence number]',
  shelfLife: '[__] months from the date of packing',
  care: { phone: '+91 86829 95445', email: 'info@kurinjiroots.com', site: 'kurinjiroots.com' },
  origin: 'India',
  storage: 'Store in a cool, dry place away from sunlight and moisture. Close the zip tightly after each use.',
};

const TEA_STORAGE = 'Store in a cool, dry place away from sunlight, moisture and strong smells. Close the zip tightly after each use.';
const BLACK_TEA_BREW = 'Bring a cup of water to the boil, add 1 teaspoon of tea and brew for 2 to 3 minutes. Add milk and sugar to taste, and strain.';

// kind: the food's true name, as the label law asks; art: the drawing on the front (art.js)
export const PRODUCTS = {
  'dried-hills-garlic': {
    name: 'Dried Hills Garlic', tamil: 'மலைப்பூண்டு', kind: 'Dried garlic', art: 'garlic',
    about: 'Traditional hill-grown garlic, carefully dried to keep its natural aroma and flavour.',
    useTitle: 'How to use', use: 'Add to curries, kuzhambu, rasam, soups, vegetable dishes and traditional recipes.',
    ingredients: 'Dried garlic (100%)',
    sizes: ['1 kg'],
  },
  'nilgiris-black-pepper': {
    name: 'Nilgiris Black Pepper', tamil: 'மிளகு', kind: 'Whole black pepper', art: 'pepper',
    about: 'Known for its sharp aroma and distinctive spicy taste: a kitchen essential for everyday cooking.',
    useTitle: 'How to use', use: 'Season curries, soups, rasam, marinades and vegetables. Crush or grind just before use for the best aroma.',
    ingredients: 'Black pepper (100%)',
    sizes: ['100 g', '250 g', '500 g', '1 kg'],
  },
  'nilgiris-nutmeg': {
    name: 'Nilgiris Nutmeg', tamil: 'ஜாதிக்காய்', kind: 'Whole nutmeg', art: 'nutmeg',
    about: 'Nutmeg, known as jathikai, is an aromatic spice with a rich fragrance and warm taste.',
    useTitle: 'How to use', use: 'Grate a little into biryani, curries, gravies, sweets, cakes, desserts and spice blends.',
    ingredients: 'Nutmeg (100%)',
    sizes: ['100 g'],
  },
  'nilgiris-mace': {
    name: 'Nilgiris Mace', tamil: 'ஜாதிபத்திரி', kind: 'Whole mace', art: 'mace',
    about: 'Mace is the delicate, aromatic outer covering of the nutmeg seed, with a warm fragrance and a mildly sweet, spicy flavour.',
    useTitle: 'How to use', use: 'Perfect for biryani, pulao, curries, gravies, masala blends and sweets.',
    ingredients: 'Mace (100%)',
    sizes: ['100 g'],
  },
  'premium-tea': {
    name: 'Premium Tea', kind: '[Type of tea, e.g. black tea, orthodox leaf]', art: 'tea',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['250 g', '500 g'],
  },
  'premium-dust-tea': {
    name: 'Premium Dust Tea', kind: 'Black tea, dust grade', art: 'tea',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['250 g', '500 g'],
  },
  'delight-tea': {
    name: 'Delight Tea', kind: '[Type of tea, e.g. black tea, CTC]', art: 'tea',
    useTitle: 'How to brew', use: BLACK_TEA_BREW, storage: TEA_STORAGE,
    ingredients: 'Tea (100%)',
    sizes: ['500 g', '1 kg'],
  },
  'green-tea': {
    name: 'Green Tea', kind: 'Green tea', art: 'tea',
    useTitle: 'How to brew', use: 'Use 1 teaspoon per cup. Pour water just off the boil (about 80 °C) and steep for 2 to 3 minutes.', storage: TEA_STORAGE,
    ingredients: 'Green tea (100%)',
    sizes: ['250 g', '500 g'],
  },
  'masala-tea': {
    name: 'Masala Tea', kind: 'Instant tea premix', art: 'tea',
    useTitle: 'How to make', use: 'Empty one sachet into a cup, add hot water and stir.', storage: TEA_STORAGE,
    ingredients: '[Ingredients in descending order of weight, with any allergens such as milk solids]',
    nutrition: true,
    sizes: ['250 g', '500 g'],
  },
};
