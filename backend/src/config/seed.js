// Sample catalogues, added once by bootstrap.js:
//  - Kurinji Roots (hills): its starting range of hill spices, tea and coffee, on every install,
//    the live server included, each with a photo (addHillsPhotos). The admin edits, prices,
//    replaces the photos of or deletes them as usual.
//  - Agro: a sample catalogue for development only; the live Agro shop starts empty.
// Prices are in paise (18000 = ₹180), weights in grams as packed.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { col, nextId, now, UPLOAD_DIR } = require('./db');
const { slugify, uniqueSlug } = require('../utils/helpers');

// Kurinji Roots' sample photos: backend/sample-photos/<product name as a web address>.jpg
const PHOTO_DIR = path.join(__dirname, '..', '..', 'sample-photos');

const AGRO_CATEGORIES = ['Seeds', 'Fertilizers', 'Crop Protection', 'Irrigation', 'Tools & Equipment', 'Animal Feed'];

// [category, name, unit, price, stock, featured, description]
const AGRO_PRODUCTS = [
  ['Seeds', 'Hybrid Tomato Seeds', '10 g pack', 3500, 120, 1, 'High-yield hybrid tomato variety with strong disease resistance. Suitable for open field and greenhouse growing.'],
  ['Seeds', 'Alfalfa Seeds', '5 kg bag', 14500, 60, 1, 'Certified alfalfa seed with a high germination rate. Ideal for forage production in hot climates.'],
  ['Seeds', 'Cucumber Seeds', '25 g pack', 4200, 80, 0, 'Early-maturing cucumber variety producing uniform, crisp fruit.'],
  ['Fertilizers', 'NPK 20-20-20 Fertilizer', '25 kg bag', 18500, 45, 1, 'Balanced water-soluble fertilizer for all growth stages. Suitable for drip irrigation and foliar feeding.'],
  ['Fertilizers', 'Organic Compost', '50 L bag', 4500, 200, 1, 'Fully matured organic compost that improves soil structure and water retention.'],
  ['Fertilizers', 'Urea 46% Nitrogen', '50 kg bag', 16000, 30, 0, 'Granular urea for fast nitrogen supply to field crops and vegetables.'],
  ['Crop Protection', 'Neem Oil Concentrate', '1 L bottle', 6800, 70, 0, 'Cold-pressed neem oil for use against common sucking pests on vegetables and fruit trees.'],
  ['Irrigation', 'Drip Irrigation Kit', '100 m set', 32000, 25, 1, 'Complete drip kit with main line, emitters, connectors and filter. Covers up to 500 m² of row crops.'],
  ['Irrigation', 'Garden Sprinkler', 'piece', 5500, 90, 0, 'Adjustable impact sprinkler with a 12 m throw radius.'],
  ['Tools & Equipment', 'Pruning Shears', 'piece', 7900, 55, 1, 'Hardened steel bypass shears with a comfortable grip, for branches up to 20 mm.'],
  ['Tools & Equipment', 'Knapsack Sprayer 16 L', 'piece', 21000, 18, 0, 'Manual pressure sprayer with padded straps and an adjustable brass nozzle.'],
  ['Animal Feed', 'Poultry Layer Feed', '50 kg bag', 13500, 40, 1, 'Complete balanced feed for laying hens with added calcium for strong shells.'],
];

const HILLS_CATEGORIES = ['Whole Spices', 'Spice Powders', 'Tea & Coffee', 'Honey'];

// { category, name, unit, price, mrp, stock, featured, hsn, weight, description }
const HILLS_PRODUCTS = [
  { category: 'Tea & Coffee', name: 'Nilgiri Tea Powder', unit: '250 g pack', price: 18000, mrp: 20000, stock: 60, featured: 1, hsn: '0902', weight: 280,
    description: 'Strong, bright CTC tea from estates high in the Nilgiris. Brews a full-bodied cup with a golden colour, made for milk tea.' },
  { category: 'Tea & Coffee', name: 'Hill Green Tea', unit: '100 g pack', price: 15000, mrp: 17500, stock: 40, featured: 0, hsn: '0902', weight: 130,
    description: 'Gently dried whole green tea leaves with a fresh, grassy taste. Steep for two to three minutes in water just off the boil.' },
  { category: 'Tea & Coffee', name: 'Filter Coffee Powder', unit: '250 g pack', price: 22000, mrp: 25000, stock: 50, featured: 1, hsn: '0901', weight: 280,
    description: 'Hill-grown coffee, freshly roasted and ground for the South Indian filter. A blend of coffee with a little chicory for a thick, rich decoction.' },
  { category: 'Tea & Coffee', name: 'Arabica Coffee Beans', unit: '250 g pack', price: 32000, mrp: 36000, stock: 30, featured: 0, hsn: '0901', weight: 280,
    description: 'Shade-grown Arabica, medium roasted in small batches. Smooth and mildly sweet. Whole beans, to grind just before brewing.' },
  { category: 'Whole Spices', name: 'Black Pepper', unit: '100 g pack', price: 12000, mrp: 14000, stock: 80, featured: 1, hsn: '0904', weight: 120,
    description: 'Bold, sun-dried black pepper from vines grown between coffee and silver oak. Sharp, aromatic heat, best freshly crushed.' },
  { category: 'Whole Spices', name: 'Green Cardamom', unit: '50 g pack', price: 16000, mrp: 18500, stock: 60, featured: 1, hsn: '0908', weight: 70,
    description: 'Plump green cardamom pods, cured to keep their colour and sweet, floral aroma. For tea, sweets, biryani and payasam.' },
  { category: 'Whole Spices', name: 'Clove', unit: '50 g pack', price: 7500, mrp: 9000, stock: 70, featured: 0, hsn: '0907', weight: 70,
    description: 'Hand-picked, sun-dried clove buds rich in oil, with a warm, sweet and pungent flavour.' },
  { category: 'Whole Spices', name: 'Nutmeg', unit: '100 g pack', price: 11000, mrp: 13000, stock: 50, featured: 1, hsn: '0908', weight: 120,
    description: 'Whole nutmeg, dried in the shell and shelled by hand. Grate a little into sweets, milk and curries for a warm, nutty aroma.' },
  { category: 'Whole Spices', name: 'Nutmeg Flower (Mace)', unit: '50 g pack', price: 16500, mrp: 19000, stock: 35, featured: 1, hsn: '0908', weight: 70,
    description: 'Jathipathri: the lacy red-gold covering of the nutmeg seed, carefully dried. Delicate and fragrant, for biryani, garam masala and sweets.' },
  { category: 'Whole Spices', name: 'Cinnamon Sticks', unit: '100 g pack', price: 11000, mrp: 12500, stock: 45, featured: 0, hsn: '0906', weight: 120,
    description: 'Thin-quilled cinnamon bark with a sweet, mellow flavour. For masala, tea, baking and desserts.' },
  { category: 'Spice Powders', name: 'Nutmeg Powder', unit: '50 g pack', price: 8000, mrp: 9500, stock: 50, featured: 0, hsn: '0908', weight: 70,
    description: 'Whole nutmeg, freshly ground in small batches. Ready to stir into milk, cakes, sauces and curries.' },
  { category: 'Spice Powders', name: 'Black Pepper Powder', unit: '100 g pack', price: 13000, mrp: 15000, stock: 60, featured: 0, hsn: '0904', weight: 120,
    description: 'Our hill black pepper, cleaned and finely ground. For rasam, eggs, soups and the table.' },
  { category: 'Spice Powders', name: 'Cardamom Powder', unit: '50 g pack', price: 17500, mrp: 20000, stock: 30, featured: 0, hsn: '0908', weight: 70,
    description: 'Green cardamom seeds ground without the husk, for sweets, tea and desserts without the work of pounding.' },
  { category: 'Honey', name: 'Wild Hill Honey', unit: '500 g jar', price: 35000, mrp: 40000, stock: 25, featured: 1, hsn: '0409', weight: 750,
    description: 'Raw, unprocessed honey gathered from forest hives in the hills. Thick and floral; it may crystallise in the cold, which is natural.' },
];

// Agro's sample, for an Agro shop with no products yet
async function seedAgro() {
  if (await col('products').countDocuments({ store: 'agro' })) return;
  const categoryIds = new Map();
  for (const [sort, name] of AGRO_CATEGORIES.entries()) {
    const id = await nextId('categories');
    await col('categories').insertOne({ id, name, slug: slugify(name), sort, parent_id: null, store: 'agro' });
    categoryIds.set(name, id);
  }
  for (const [category, name, unit, price, stock, featured, description] of AGRO_PRODUCTS) {
    await col('products').insertOne({
      id: await nextId('products'), category_id: categoryIds.get(category), name, slug: slugify(name), description, unit, price, stock,
      featured, active: 1, tax_rate: null, hsn: '', brand: '', mrp: null, seller_id: null, approval: 'approved', approval_note: '',
      weight: null, store: 'agro', images: [], image: null, created_at: now(),
    });
  }
}

// Kurinji Roots' starting range, for a Kurinji Roots shop that has no categories or products yet.
// Web addresses are unique across both shops, so a name Agro already uses gets a -2.
async function seedHills() {
  if (await col('products').countDocuments({ store: 'hills' }) || await col('categories').countDocuments({ store: 'hills' })) return false;
  const taken = (collection) => async (slug) => !!(await col(collection).findOne({ slug }));
  const categoryIds = new Map();
  for (const [sort, name] of HILLS_CATEGORIES.entries()) {
    const id = await nextId('categories');
    await col('categories').insertOne({ id, name, slug: await uniqueSlug(name, taken('categories')), sort, parent_id: null, store: 'hills' });
    categoryIds.set(name, id);
  }
  for (const p of HILLS_PRODUCTS) {
    await col('products').insertOne({
      id: await nextId('products'), category_id: categoryIds.get(p.category), name: p.name, slug: await uniqueSlug(p.name, taken('products')),
      description: p.description, unit: p.unit, price: p.price, mrp: p.mrp, stock: p.stock, featured: p.featured, active: 1,
      tax_rate: null, hsn: p.hsn, brand: 'Kurinji Roots', seller_id: null, approval: 'approved', approval_note: '',
      weight: p.weight, store: 'hills', images: [], image: null, created_at: now(),
    });
  }
  return true;
}

// Gives each Kurinji Roots sample product that still has no photo its sample photo, copied into
// the uploads like a photo added in the admin panel (so deleting it there leaves the original).
// A product the admin renamed is left alone. Returns how many got a photo.
async function addHillsPhotos() {
  let added = 0;
  for (const p of HILLS_PRODUCTS) {
    const source = path.join(PHOTO_DIR, `${slugify(p.name)}.jpg`);
    if (!fs.existsSync(source)) continue;
    const product = await col('products').findOne({ store: 'hills', name: p.name, seller_id: null, image: null });
    if (!product) continue;
    const filename = `${crypto.randomBytes(12).toString('hex')}.jpg`;
    fs.copyFileSync(source, path.join(UPLOAD_DIR, filename));
    await col('products').updateOne({ id: product.id }, { $set: { images: [filename], image: filename } });
    added++;
  }
  return added;
}

module.exports = { seedAgro, seedHills, addHillsPhotos, HILLS_PRODUCTS };
