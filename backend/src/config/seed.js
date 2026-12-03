// Sample catalogues, added once by bootstrap.js:
//  - Kurinji Roots (hills): a range of hill spices, tea and coffee, each with a photo (addHillsPhotos),
//    while developing only. The live shop started with it too and, on 3 Dec 2026, asked for every
//    product it had to go, to sell its own range (clearHillsProducts). Its home page banner is its own
//    design (addHillsBanner).
//  - Kurinji Roots Agro: a range of farm supplies with photos and pack sizes. A new install gets
//    it while developing (seedAgro); the live Agro shop, which started with the first, thinner
//    sample, has it brought up to date once (refreshAgroSample), with two banner slides.
// Prices are in paise (18000 = ₹180), weights in grams as packed.
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { col, nextId, now, UPLOAD_DIR } = require('./db');
const { slugify, uniqueSlug } = require('../utils/helpers');
const Product = require('../models/productModel');
const Banner = require('../models/bannerModel');
const { removeImage } = require('../middleware/upload');

// The sample photos: backend/sample-photos/<product name as a web address>.jpg for Kurinji Roots,
// sample-photos/agro/ for Agro (with its banner photos)
const PHOTO_DIR = path.join(__dirname, '..', '..', 'sample-photos');

const AGRO_CATEGORIES = ['Seeds', 'Fertilizers', 'Crop Protection', 'Irrigation', 'Tools & Equipment', 'Animal Feed'];

// Kurinji Roots Agro's range. `sizes` are its pack sizes, [label, price, mrp, stock, weight] each;
// a product without them has one unit, price, mrp, stock and weight. `was` is the product of the
// first sample it replaces. No brand is given: the admin adds the real maker's.
const AGRO_PRODUCTS = [
  { category: 'Seeds', was: 'Hybrid Tomato Seeds', name: 'Hybrid Tomato Seeds', featured: 1, hsn: '1209',
    sizes: [['10 g packet', 45000, 52000, 80, 30], ['50 g packet', 195000, 230000, 30, 80]],
    description: 'A vigorous hybrid tomato that sets firm, round, deep-red fruit of about 80–100 g each. The fruit keeps and travels well, so it suits the kitchen garden and the market alike.\n\n• Semi-determinate plants, first picking about 65–70 days after transplanting\n• Grows in the open field or under a poly house\n• 10 g raises a nursery of about 2,500 seedlings\n\nHow to sow: raise seedlings in trays or a raised nursery bed and transplant them at 25–30 days, 60 × 45 cm apart. Stake the plants as they grow.' },
  { category: 'Seeds', was: 'Alfalfa Seeds', name: 'Carrot Seeds', featured: 1, hsn: '1209',
    sizes: [['50 g packet', 18000, 22000, 60, 70], ['250 g packet', 79000, 95000, 25, 280]],
    description: 'A Nantes-type carrot for cool weather, the kind grown across the Nilgiris. Smooth, cylindrical roots 15–18 cm long, bright orange right to the core, and sweet.\n\n• Ready to pull in about 90–100 days\n• On the plains sow from August to February; in the hills almost all year round\n• 50 g sows about 100 square metres\n\nHow to sow: sow straight into loose, stone-free soil in rows 30 cm apart, cover lightly and keep moist until the seedlings come up. Thin them to 5–7 cm apart.' },
  { category: 'Seeds', was: 'Cucumber Seeds', name: 'Hybrid Cucumber Seeds', featured: 0, hsn: '1209',
    unit: '10 g packet', price: 38000, mrp: 45000, stock: 70, weight: 30,
    description: 'A hybrid slicing cucumber with straight, glossy green fruit, 18–20 cm long, crisp and never bitter.\n\n• First harvest about 40–45 days after sowing\n• Climbs well on a trellis or pandal, or grows along the ground\n• About 350 seeds in a 10 g packet\n\nHow to sow: sow two seeds per pit, 2 cm deep, with the pits 1 m apart. Give the vines support and water regularly once they flower.' },
  { category: 'Seeds', name: 'Hybrid Chilli Seeds', featured: 0, hsn: '1209',
    unit: '10 g packet', price: 52000, mrp: 60000, stock: 60, weight: 30,
    description: 'A high-yielding hybrid chilli with long, slender fruit that turn from green to a glossy red. Pungent, and good both fresh and dried.\n\n• First green picking about 60–65 days after transplanting\n• Bushy plants that keep fruiting over a long season\n• 10 g raises about 1,500 seedlings\n\nHow to sow: raise seedlings in a nursery and transplant them at 35–40 days, 60 × 45 cm apart. Water lightly and often, and never let the beds stay waterlogged.' },
  { category: 'Fertilizers', was: 'NPK 20-20-20 Fertilizer', name: 'NPK 19:19:19 Water-Soluble Fertilizer', featured: 1, hsn: '3105',
    sizes: [['1 kg pack', 19000, 22500, 100, 1050], ['5 kg pack', 89000, 105000, 40, 5100], ['25 kg bag', 415000, 480000, 12, 25300]],
    description: 'A balanced fertilizer with equal parts nitrogen, phosphorus and potassium (19% each) that dissolves completely in water, so it is safe for drip systems and foliar sprays.\n\n• For vegetables, fruit crops, flowers and plantation crops\n• Feeds the plant evenly through early growth and the leafy stage\n• Dissolves fully, leaving nothing to block drippers\n\nHow to use: as a foliar spray, 5 g per litre of water; through drip, 3–5 kg per acre at a time. Follow your crop\'s feeding schedule, and do not mix it with calcium fertilizers.' },
  { category: 'Fertilizers', was: 'Organic Compost', name: 'Vermicompost', featured: 1, hsn: '3101',
    sizes: [['5 kg bag', 19900, 25000, 120, 5100], ['25 kg bag', 74900, 90000, 40, 25200]],
    description: 'Rich, crumbly organic manure made by earthworms from cow dung and farm waste, then sieved and cured. It feeds the soil, keeps it loose and helps it hold water.\n\n• For vegetables, fruit trees, potted plants, lawns and terrace gardens\n• No smell, and ready to use\n• Works alongside any fertilizer\n\nHow to use: in pots, mix two or three handfuls into the top soil every month; in beds, 1–2 kg per square metre before planting; for trees, 2–5 kg around the base.' },
  { category: 'Fertilizers', was: 'Urea 46% Nitrogen', name: 'Neem Cake Powder', featured: 0, hsn: '2306',
    sizes: [['1 kg pack', 9900, 12000, 80, 1050], ['5 kg bag', 34900, 42000, 50, 5100]],
    description: 'Pure neem seed cake, what is left after cold-pressing neem oil, ground to a fine powder. An organic manure that feeds the soil slowly and helps keep soil insects and nematodes away from the roots.\n\n• For vegetables, flowers, fruit trees and potted plants\n• Releases its nutrients slowly\n• Mixes well with compost or vermicompost\n\nHow to use: in pots, mix 50–100 g into the soil every month; in beds, 250 g per square metre before planting; for trees, 1–2 kg around the base.' },
  { category: 'Crop Protection', was: 'Neem Oil Concentrate', name: 'Cold-Pressed Neem Oil', featured: 1, hsn: '1515',
    sizes: [['250 ml bottle', 18000, 22000, 80, 300], ['1 L bottle', 59000, 70000, 50, 1100]],
    description: 'Pure neem oil, cold-pressed from neem seeds, with its natural bitter smell. The traditional organic way to keep aphids, whiteflies, mealybugs and mites off vegetables, flowers and fruit trees.\n\n• Plant-based, for organic growing\n• A thick oil that sets in the cold: stand the bottle in warm water before use\n\nHow to use: mix 5 ml of neem oil and 1–2 ml of liquid soap into 1 litre of water, shake well and spray both sides of the leaves in the evening, every 7–10 days.' },
  { category: 'Crop Protection', name: 'Yellow Sticky Traps', featured: 0, hsn: '3926',
    unit: 'pack of 10', price: 24900, mrp: 29900, stock: 100, weight: 250,
    description: 'Bright yellow cards coated on both sides with a long-lasting glue. Whiteflies, aphids, leaf miners, thrips and fungus gnats are drawn to the colour and stick to it, so you catch them and see as soon as they arrive.\n\n• 10 traps of about 20 × 30 cm, sticky on both sides\n• Weatherproof: for open fields, poly houses and indoors\n• No chemicals\n\nHow to use: peel off the paper and hang the traps just above the crop, 10–15 per acre in the field or one every 2–3 metres in a poly house. Replace them when they are covered.' },
  { category: 'Irrigation', was: 'Drip Irrigation Kit', name: 'Drip Irrigation Kit', featured: 1, hsn: '8424',
    unit: 'kit for 100 plants', price: 249900, mrp: 299900, stock: 25, weight: 4500,
    description: 'Everything you need to water up to 100 plants drop by drop, on a terrace, in a kitchen garden or a small nursery. The water goes straight to the roots, so you use far less of it and fewer weeds come up.\n\nIn the box:\n• 50 m of 16 mm lateral pipe and 20 m of 4 mm micro tube\n• 100 adjustable drippers (0–40 litres an hour) with stakes\n• Screen filter, tap adapter, joiners, tees, elbows, end caps and a hole punch\n\nRuns from a tap or an overhead tank, and fits together by hand: no tools or glue needed.' },
  { category: 'Irrigation', was: 'Garden Sprinkler', name: 'Brass Impact Sprinkler', featured: 0, hsn: '8424',
    unit: '½ inch', price: 44900, mrp: 54900, stock: 60, weight: 350,
    description: 'The classic "tik-tik" impact sprinkler in solid brass. It waters evenly in a full or part circle up to 10 m around it, for lawns, vegetable plots, nurseries and dusty yards.\n\n• ½ inch (15 mm) male thread, fits standard risers\n• Adjustable arc and spray distance\n• Brass body and nozzle that do not rust\n\nWorks best at 1.5–3 kg/cm² of water pressure. Mount it on a riser 60–90 cm above the crop.' },
  { category: 'Tools & Equipment', was: 'Pruning Shears', name: 'Pruning Shears', featured: 1, hsn: '8201',
    unit: 'piece', price: 44900, mrp: 55000, stock: 55, weight: 250,
    description: 'Sharp bypass pruning shears for clean cuts on roses, shrubs, fruit trees and vegetable plants. A clean cut heals faster and keeps disease out.\n\n• Hardened, rust-resistant steel blades that cut branches up to 20 mm thick\n• Cushioned, non-slip grips and a strong return spring\n• Safety lock to keep the blades closed\n\nWipe the blades clean after use and oil the pivot now and then.' },
  { category: 'Tools & Equipment', was: 'Knapsack Sprayer 16 L', name: 'Knapsack Sprayer 16 L', featured: 0, hsn: '8424',
    unit: 'piece', price: 145000, mrp: 175000, stock: 18, weight: 4200,
    description: 'A manual knapsack sprayer with a 16-litre tank, for crops, orchards, nurseries and gardens. Work the side lever as you walk to keep the pressure up.\n\n• 16 L tank with a wide filling mouth and strainer\n• Brass lance with adjustable and flat-fan nozzles\n• Padded shoulder straps; the lever fits either side\n\nRinse the tank and lance with clean water after every use, and wear gloves and a mask while spraying.' },
  { category: 'Tools & Equipment', name: 'Garden Hand Tool Set', featured: 0, hsn: '8201',
    unit: 'set of 3', price: 39900, mrp: 49900, stock: 40, weight: 600,
    description: 'Three sturdy tools for pots, beds and terrace gardens: a trowel for digging and planting, a fork for loosening soil and lifting weeds, and a three-pronged cultivator for breaking up hard soil and mixing in manure.\n\n• Strong steel heads with a rust-resistant coating\n• Comfortable wooden handles\n• A hole in each handle to hang them up' },
  { category: 'Animal Feed', was: 'Poultry Layer Feed', name: 'Poultry Layer Feed', featured: 1, hsn: '2309',
    sizes: [['10 kg bag', 48000, 55000, 40, 10200], ['50 kg bag', 219000, 245000, 20, 50300]],
    description: 'A complete, balanced feed for laying hens from about 18 weeks old. Its protein, energy, vitamins and minerals keep the birds laying steadily, and extra calcium makes for strong shells.\n\n• Mash, ready to feed: no mixing needed\n• For country (desi) birds and commercial layers alike\n\nHow to feed: about 110–120 g per bird a day, with clean water always within reach. Store the bag in a cool, dry place, off the floor.' },
  { category: 'Animal Feed', name: 'Dairy Cattle Feed', featured: 0, hsn: '2309',
    sizes: [['25 kg bag', 74900, 85000, 30, 25200], ['50 kg bag', 145000, 165000, 20, 50300]],
    description: 'Balanced feed pellets for cows and buffaloes in milk, made from grains, oil cakes and brans with added minerals and vitamins. It helps keep milk yield and fat steady and the animals in good health.\n\n• Pellets: easy to feed, with little waste\n• Also for pregnant and growing animals\n\nHow to feed: about 400 g for every litre of milk, plus 1–1.5 kg a day for upkeep, along with green and dry fodder. Bring it into the diet over a week.' },
];

// The Agro home page's banner slides, with their photos (sample-photos/agro/). The first is the
// slide bootstrap.js made, which keeps its own title and text (the shop's name and tagline).
const AGRO_BANNERS = [
  { photo: 'banner-farm.jpg', badge: 'Trusted farm supplies',
    points: 'Seeds, fertilizers, tools and feed in one place\nFast delivery to your farm or home\nSecure payment by UPI, card or net banking',
    button_text: 'Shop all products', button_link: '/shop', button2_text: 'Shop seeds', button2_link: '/shop?category=seeds' },
  { photo: 'banner-irrigation.jpg', badge: 'Save water, grow more', title: 'Drip irrigation made simple',
    text: 'Kits, sprinklers and fittings for farms, terraces and kitchen gardens. The water goes straight to the roots.', points: '',
    button_text: 'Shop irrigation', button_link: '/shop?category=irrigation', button2_text: '', button2_link: '' },
];

// The first Agro sample, as it was added: [category, name, unit, price, stock, featured, description].
// refreshAgroSample updates a product still exactly like one of these.
const FIRST_AGRO_SAMPLE = [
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

// Web addresses are unique across both shops: is this one in use?
const taken = (collection) => async (slug) => !!(await col(collection).findOne({ slug }));

// Copies a sample photo (`file`, in sample-photos) into the uploads under a new name, like a photo
// added in the admin panel, so deleting it there leaves the original. Null when there is no such file.
function copyPhoto(file) {
  const source = path.join(PHOTO_DIR, file);
  if (!fs.existsSync(source)) return null;
  const filename = `${crypto.randomBytes(12).toString('hex')}.jpg`;
  fs.copyFileSync(source, path.join(UPLOAD_DIR, filename));
  return filename;
}

const agroPhoto = (p) => copyPhoto(path.join('agro', `${slugify(p.name)}.jpg`));

// The id of the Agro category with this name, added at the end of the menu if there is none
async function agroCategory(name) {
  const found = await col('categories').findOne({ store: 'agro', name });
  if (found) return found.id;
  const id = await nextId('categories');
  const sort = await col('categories').countDocuments({ store: 'agro', parent_id: null });
  await col('categories').insertOne({ id, name, slug: await uniqueSlug(name, taken('categories')), sort, parent_id: null, store: 'agro' });
  return id;
}

// A product of the Agro range, as the product model takes it
const agroValues = (p, categoryId) => ({
  category_id: categoryId, name: p.name, description: p.description, unit: p.unit || '', price: p.price ?? 0, mrp: p.mrp ?? null,
  stock: p.stock ?? 0, weight: p.weight ?? null, featured: p.featured, active: 1, tax_rate: null, hsn: p.hsn, brand: '',
  variants: (p.sizes || []).map(([label, price, mrp, stock, weight]) => ({ id: crypto.randomInt(100000, 2 ** 31), label, price, mrp, stock, weight })),
  store: 'agro', seller_id: null, approval: 'approved',
});

async function addAgroProduct(p) {
  const photo = agroPhoto(p);
  await Product.create(agroValues(p, await agroCategory(p.category)), photo ? [photo] : []);
}

// Agro's range, for an Agro shop with no products yet. Returns whether it was added.
async function seedAgro() {
  if (await col('products').countDocuments({ store: 'agro' })) return false;
  for (const name of AGRO_CATEGORIES) await agroCategory(name);
  for (const p of AGRO_PRODUCTS) await addAgroProduct(p);
  return true;
}

// The first Agro sample was thin: short descriptions, and no photos, pack sizes or MRP. Each of its
// products still exactly as it was added (same name and description, not a seller's) becomes the
// product of the range that replaces it, with its photo, and the range's other products are added.
// Products the admin has edited, and all others, are left as they are. Returns { updated, added }.
async function refreshAgroSample() {
  let updated = 0;
  for (const p of AGRO_PRODUCTS.filter((x) => x.was)) {
    const first = FIRST_AGRO_SAMPLE.find((x) => x[1] === p.was);
    const product = first && await col('products').findOne({ store: 'agro', seller_id: null, name: p.was, description: first[6] });
    if (!product) continue;
    // It stays in its category, unless that has been deleted
    const inMenu = product.category_id && await col('categories').findOne({ id: product.category_id, store: 'agro' });
    const photo = agroPhoto(p);
    await Product.update(product.id, { ...agroValues(p, inMenu ? product.category_id : await agroCategory(p.category)), active: product.active ?? 1 },
      photo ? [photo] : product.images || []);
    if (p.name !== product.name) await col('products').updateOne({ id: product.id }, { $set: { slug: await uniqueSlug(p.name, taken('products')) } });
    updated++;
  }
  let added = 0;
  if (updated) {
    for (const p of AGRO_PRODUCTS.filter((x) => !x.was)) {
      if (await col('products').findOne({ store: 'agro', name: p.name })) continue;
      await addAgroProduct(p);
      added++;
    }
  }
  return { updated, added };
}

// The Agro shop's first banner slide (bootstrap.js), still with the points it was given, gets the
// banner photo and the new points and second button; its title and text stay. When it is the only
// slide showing, the second slide is added after it. Returns how many slides were changed or added.
const FIRST_AGRO_POINTS = 'Fast delivery to your door\nSeeds, fertilizers, tools and feed in one place\nSecure card payment and order tracking';
async function refreshAgroBanners() {
  const first = await col('banners').findOne({ store: 'agro', badge: 'Trusted farm supplies', points: FIRST_AGRO_POINTS });
  const [main, ...more] = AGRO_BANNERS;
  const image = first && copyPhoto(path.join('agro', main.photo));
  if (!image) return 0;
  const { photo, ...words } = main;
  await col('banners').updateOne({ id: first.id }, { $set: { ...words, image } });
  let changed = 1;
  if (await col('banners').countDocuments({ store: 'agro', active: 1, id: { $ne: first.id } })) return changed;
  for (const { photo: file, ...slide } of more) {
    const slideImage = copyPhoto(path.join('agro', file));
    if (!slideImage) continue;
    await Banner.create({ ...slide, image: slideImage, active: 1 }, 'agro');
    changed++;
  }
  return changed;
}

// Kurinji Roots' starting range, for a Kurinji Roots shop that has no categories or products yet.
// Web addresses are unique across both shops, so a name Agro already uses gets a -2.
async function seedHills() {
  if (await col('products').countDocuments({ store: 'hills' }) || await col('categories').countDocuments({ store: 'hills' })) return false;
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
    const product = await col('products').findOne({ store: 'hills', name: p.name, seller_id: null, image: null });
    const filename = product && copyPhoto(`${slugify(p.name)}.jpg`);
    if (!filename) continue;
    await col('products').updateOne({ id: product.id }, { $set: { images: [filename], image: filename } });
    added++;
  }
  return added;
}

// Every Kurinji Roots product added before `before` ('YYYY-MM-DD HH:MM:SS', UTC, like created_at):
// deleted with its photos, or, when it has been ordered, switched off instead and kept for the order
// records (products that have been ordered are never deleted). Its categories stay, to be renamed,
// used again or switched off in the admin panel. Returns how many were deleted and switched off.
async function clearHillsProducts(before) {
  const old = await col('products').find({ store: 'hills', $or: [{ created_at: { $lt: before } }, { created_at: null }] }).toArray();
  const ordered = new Set(old.length ? await col('orders').distinct('items.product_id', { 'items.product_id': { $in: old.map((p) => p.id) } }) : []);
  const gone = old.filter((p) => !ordered.has(p.id));
  if (gone.length) {
    const ids = gone.map((p) => p.id);
    await col('products').deleteMany({ id: { $in: ids } });
    await col('reviews').deleteMany({ product_id: { $in: ids } });
    gone.forEach((p) => (p.images || []).forEach(removeImage));
  }
  const kept = old.filter((p) => ordered.has(p.id) && p.active).map((p) => p.id);
  if (kept.length) await col('products').updateMany({ id: { $in: kept } }, { $set: { active: 0 } });
  return { deleted: gone.length, switchedOff: kept.length };
}

// Kurinji Roots' home page banner: the shop's own design (sample-photos/banner-kurinji-roots.jpg),
// a picture with its name already in it. So it is shown whole, with the starter slide's words and
// button under it (text_place 'below'), and the picture opens the shop too. `shop` is the shop's
// settings (its name and tagline). It goes first; the starter slide (bootstrap.js), if still as first
// given, is switched off, its words now under the picture (not deleted: Admin → Home banners can show it again).
const HILLS_STARTER_POINTS = 'Grown and made in the hills\nFresh from the farm to your door\nSecure payment and order tracking';
async function addHillsBanner(shop) {
  const image = copyPhoto('banner-kurinji-roots.jpg');
  if (!image) return false;
  const slide = await Banner.create({
    image, text_place: 'below', badge: 'From the hills', title: shop.store_name, text: shop.tagline, points: HILLS_STARTER_POINTS,
    button_text: 'Shop all products', button_link: '/shop', active: 1,
  }, 'hills');
  const others = (await Banner.listAll('hills')).filter((b) => b.id !== slide.id);
  await Banner.reorder([slide.id, ...others.map((b) => b.id)]);
  await col('banners').updateMany({ store: 'hills', badge: 'From the hills', image: '', points: HILLS_STARTER_POINTS }, { $set: { active: 0 } });
  return true;
}

module.exports = { seedAgro, refreshAgroSample, refreshAgroBanners, seedHills, addHillsPhotos, clearHillsProducts, addHillsBanner, HILLS_PRODUCTS, AGRO_PRODUCTS, AGRO_BANNERS, FIRST_AGRO_SAMPLE };
