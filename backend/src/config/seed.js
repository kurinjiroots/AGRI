const { slugify } = require('../utils/helpers');

const CATEGORIES = ['Seeds', 'Fertilizers', 'Crop Protection', 'Irrigation', 'Tools & Equipment', 'Animal Feed'];

// [category, name, unit, price, stock, featured, description]
const PRODUCTS = [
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

module.exports = function seed(db) {
  if (db.prepare('SELECT COUNT(*) AS n FROM products').get().n > 0) return;

  const insertCategory = db.prepare('INSERT OR IGNORE INTO categories (name, slug, sort) VALUES (?, ?, ?)');
  const insertProduct = db.prepare(`
    INSERT INTO products (category_id, name, slug, unit, price, stock, featured, description)
    VALUES ((SELECT id FROM categories WHERE name = ?), ?, ?, ?, ?, ?, ?, ?)
  `);

  db.transaction(() => {
    CATEGORIES.forEach((name, i) => insertCategory.run(name, slugify(name), i));
    for (const [category, name, unit, price, stock, featured, description] of PRODUCTS) {
      insertProduct.run(category, name, slugify(name), unit, price, stock, featured, description);
    }
  })();
};
