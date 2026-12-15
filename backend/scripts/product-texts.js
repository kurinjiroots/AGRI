// Changes the words of a shop's products at once: name, description, other names, and the
// product's title and description in Google. The new words are in a JSON file, a list of
//   { "store": "hills", "slug": "nilgiris-pepper", "name": "...", "description": "...",
//     "other_names": "...", "seo_title": "...", "seo_description": "..." }
// (only the fields given are changed; the product is found by its web address, `slug`, which
// stays as it is). Run on the server, in the backend folder:
//   node scripts/product-texts.js scripts/texts/<file>.json            shows what would change
//   node scripts/product-texts.js scripts/texts/<file>.json --apply    changes it
// Before changing anything it writes the words as they were to DATA_DIR/backups/; that file, given
// in the same way with --apply, puts them back. Each field is checked as the product form checks
// it (the same lengths; other names each once). Approval and everything else stay as they are.
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });
const fs = require('fs');
const path = require('path');
const { connect, close, col, now, DATA_DIR } = require('../src/config/db');
const { otherNames } = require('../src/controllers/admin/productController');

const text = (value, max) => String(value ?? '').trim().slice(0, max);
// The form's limits (controllers/admin/productController.js, readProduct)
const FIELDS = {
  name: (v) => text(v, 150),
  description: (v) => text(v, 5000),
  other_names: (v) => otherNames(v),
  seo_title: (v) => text(v, 120).replace(/\s+/g, ' '),
  seo_description: (v) => text(v, 320).replace(/\s+/g, ' '),
};
const short = (value) => {
  const one = String(value ?? '').replace(/\s+/g, ' ').trim();
  return one.length > 90 ? `${one.slice(0, 87)}...` : one || '(empty)';
};

async function main() {
  const [file, flag] = process.argv.slice(2);
  if (!file) {
    console.log('Usage: node scripts/product-texts.js <file.json> [--apply]');
    process.exitCode = 1;
    return;
  }
  const apply = flag === '--apply';
  const rows = JSON.parse(fs.readFileSync(path.resolve(file), 'utf8'));
  if (!Array.isArray(rows)) throw new Error('The file must hold a list of products');

  await connect();
  try {
    const changes = [];
    const missing = [];
    for (const row of rows) {
      const product = await col('products').findOne({ store: row.store, slug: row.slug });
      if (!product) {
        missing.push(`${row.store}/${row.slug}`);
        continue;
      }
      const set = {};
      const was = { store: row.store, slug: row.slug };
      for (const [field, clean] of Object.entries(FIELDS)) {
        if (row[field] === undefined) continue;
        const next = clean(row[field]);
        if (field === 'name' && next.length < 2) throw new Error(`${row.slug}: the name is too short`);
        if (next === (product[field] || '')) continue;
        set[field] = next;
        was[field] = product[field] || '';
      }
      if (Object.keys(set).length) changes.push({ product, set, was });
    }

    for (const { product, set, was } of changes) {
      console.log(`\n${product.name}  (/product/${product.slug})`);
      for (const field of Object.keys(set)) console.log(`  ${field}:\n    was: ${short(was[field])}\n    now: ${short(set[field])}`);
    }
    if (missing.length) console.log(`\nNot found, left out: ${missing.join(', ')}`);
    if (!changes.length) {
      console.log('\nNothing to change: the products already have these words.');
      return;
    }
    if (!apply) {
      console.log(`\n${changes.length} product(s) would change. Nothing has been saved: run again with --apply to save.`);
      return;
    }

    // The words as they were, to put them back with this same script
    // (a new file each time, never over an earlier one: two runs can fall in the same second)
    const dir = path.join(DATA_DIR, 'backups');
    fs.mkdirSync(dir, { recursive: true });
    const stamp = now().replace(/[: ]/g, '-');
    let backup;
    for (let n = 1; ; n++) {
      backup = path.join(dir, `product-texts-${stamp}${n > 1 ? `-${n}` : ''}.json`);
      try {
        fs.writeFileSync(backup, `${JSON.stringify(changes.map((c) => c.was), null, 2)}\n`, { flag: 'wx' });
        break;
      } catch (err) {
        if (err.code !== 'EEXIST') throw err;
      }
    }
    for (const { product, set } of changes) {
      await col('products').updateOne({ id: product.id }, { $set: { ...set, updated_at: now() } });
    }
    console.log(`\nSaved: ${changes.length} product(s) changed. The shop shows the new words now.`);
    console.log(`To undo: node scripts/product-texts.js ${backup} --apply`);
  } finally {
    await close();
  }
}

main().catch((err) => {
  console.error(`Stopped: ${err.message}`);
  process.exitCode = 1;
});
