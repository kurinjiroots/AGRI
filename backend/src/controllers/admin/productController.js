// Products in the admin panel. Sellers add and edit products (the shop's own ones through the
// "house" seller account, see bootstrap.js); the store approves or rejects them, switches them on
// and off, and chooses which are featured. The store can also change a product's price, stock and
// photos here, and choose which photos the website shows. The product form is read here for the seller panel.
const crypto = require('crypto');
const Product = require('../../models/productModel');
const Category = require('../../models/categoryModel');
const Seller = require('../../models/sellerModel');
const Removal = require('../../services/productRemovalService');
const { toMinor, text } = require('../../utils/helpers');
const { hsnFor, readHsn } = require('../../utils/hsn');
const { readList } = require('../../utils/listQuery');
const { removeImage, MAX_PHOTOS } = require('../../middleware/upload');
const { adminMay } = require('../../middleware/auth');

const MAX_SIZES = 10;

// SKU: the store's own code for the product (or pack size), e.g. KR-HON-500. Barcode: the number
// printed under the bars on the pack (EAN-13, UPC…). Kept in capitals, and used by only one product
// or size across both shops. Left empty, they are made automatically (productModel).
const readSku = (value) => text(value, 40).toUpperCase();
const readBarcode = (value) => text(value, 32).replace(/\s+/g, '').toUpperCase();
const SKU_PATTERN = /^[A-Z0-9][A-Z0-9._/-]*$/;
const BARCODE_PATTERN = /^[A-Z0-9-]{4,32}$/;
const skuProblem = (sku) => (!sku || SKU_PATTERN.test(sku) ? null : 'Use letters, numbers and - _ . / only');
const barcodeProblem = (code) => (!code || BARCODE_PATTERN.test(code) ? null : 'Enter the barcode number (4 to 32 letters or digits)');

// The pack sizes from the form (`variants`: a list, or that list as JSON when the form sends
// photos too): [{ id?, label, price, mrp, stock, weight, sku, barcode }]. Returns { sizes, error }. A size keeps
// its id, so orders placed for it still find it; a new one gets an id of its own.
function readSizes(raw) {
  let list = raw;
  if (typeof list === 'string') {
    try { list = list.trim() ? JSON.parse(list) : []; } catch { return { sizes: [], error: 'The pack sizes could not be read' }; }
  }
  if (!Array.isArray(list)) return { sizes: [] };
  const rows = list.filter((row) => row && (text(row.label, 40) || String(row.price ?? '').trim()));
  if (rows.length > MAX_SIZES) return { sizes: [], error: `A product can have up to ${MAX_SIZES} sizes` };
  const sizes = [];
  const used = new Set();
  for (const [i, row] of rows.entries()) {
    const n = i + 1;
    const label = text(row.label, 40);
    const price = toMinor(row.price);
    const mrpTyped = String(row.mrp ?? '').trim();
    const mrp = mrpTyped === '' ? null : toMinor(row.mrp);
    const stockTyped = String(row.stock ?? '').trim();
    const weightTyped = String(row.weight ?? '').trim();
    const weight = weightTyped === '' ? null : Math.round(Number(weightTyped));
    const sku = readSku(row.sku);
    const barcode = readBarcode(row.barcode);
    if (!label) return { sizes: [], error: `Size ${n}: enter its name, e.g. 100 g` };
    if (sizes.some((s) => s.label.toLowerCase() === label.toLowerCase())) return { sizes: [], error: `Size ${n}: "${label}" is listed twice` };
    if (price === null || price <= 0) return { sizes: [], error: `Size ${n} (${label}): enter a valid price` };
    if (mrpTyped !== '' && mrp === null) return { sizes: [], error: `Size ${n} (${label}): enter a valid MRP, or leave it empty` };
    if (mrp !== null && mrp < price) return { sizes: [], error: `Size ${n} (${label}): the MRP cannot be lower than the price` };
    if (!/^\d+$/.test(stockTyped)) return { sizes: [], error: `Size ${n} (${label}): enter stock as a whole number` };
    if (weight !== null && !(weight >= 1 && weight <= 100000)) return { sizes: [], error: `Size ${n} (${label}): enter the weight in grams, or leave it empty` };
    const skuError = skuProblem(sku);
    if (skuError) return { sizes: [], error: `Size ${n} (${label}): SKU: ${skuError.toLowerCase()}` };
    const barcodeError = barcodeProblem(barcode);
    if (barcodeError) return { sizes: [], error: `Size ${n} (${label}): ${barcodeError.toLowerCase()}` };
    if (sku && sizes.some((s) => s.sku === sku)) return { sizes: [], error: `Size ${n} (${label}): SKU ${sku} is already used by another size` };
    if (barcode && sizes.some((s) => s.barcode === barcode)) return { sizes: [], error: `Size ${n} (${label}): barcode ${barcode} is already used by another size` };
    let id = Number(row.id);
    if (!Number.isInteger(id) || id < 1 || used.has(id)) id = crypto.randomInt(100000, 2 ** 31);
    used.add(id);
    sizes.push({ id, label, price, mrp, stock: Number(stockTyped), weight, sku, barcode });
  }
  return { sizes };
}

// The product (other than `selfId`) that already uses one of these SKUs or barcodes, as
// { name, sku?, barcode? }, or null
async function takenCode(typedSkus, typedBarcodes, selfId) {
  const skus = typedSkus.filter(Boolean);
  const barcodes = typedBarcodes.filter(Boolean);
  if (!skus.length && !barcodes.length) return null;
  const clash = await Product.usingCodes(skus, barcodes, selfId);
  if (!clash) return null;
  const codes = [clash, ...(clash.variants || [])];
  const sku = skus.find((code) => codes.some((c) => c.sku === code));
  return sku ? { name: clash.name, sku } : { name: clash.name, barcode: barcodes.find((code) => codes.some((c) => c.barcode === code)) };
}

// Reads and validates the product form, for a product sold in `store` (its category must be one
// of that shop's). `selfId` is the product being edited, so its own SKUs do not count as taken.
// The other names typed (commas, semicolons or new lines between them), each once and at most 200 characters
function otherNames(typed) {
  const seen = new Set();
  const names = text(typed, 400).split(/[,;\n\u060C\u3001]+/).map((n) => n.replace(/\s+/g, ' ').trim()).filter((n) => {
    const key = n.toLowerCase();
    if (!n || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
  let joined = '';
  for (const n of names) if ((joined ? joined.length + 2 : 0) + n.length <= 200) joined = joined ? `${joined}, ${n}` : n;
  return joined;
}

async function readProduct(body, store, selfId = null) {
  const errors = {};
  const values = {
    name: text(body.name, 150),
    category_id: Number(body.category_id) || null,
    unit: text(body.unit, 60),
    description: text(body.description, 5000),
    price: toMinor(body.price),
    stock: /^\d+$/.test(String(body.stock ?? '').trim()) ? Number(body.stock) : null,
    featured: body.featured === '1' || body.featured === true ? 1 : 0,
    active: body.active === '0' || body.active === false ? 0 : 1,
    // Every product has its own rate (GST slabs differ from product to product)
    tax_rate: String(body.tax_rate ?? '').trim() === '' ? null : Number(body.tax_rate),
    sku: readSku(body.sku),
    barcode: readBarcode(body.barcode),
    // Without spaces or dots ("3808 92" is "380892"); left empty, its kind's is filled in below
    hsn: readHsn(body.hsn).code,
    // Without punctuation left in front from a copied label (": Tropical Agro" is "Tropical Agro")
    brand: text(body.brand, 80).replace(/^[\s:;,.|-]+/, ''),
    // In grams; empty means the store's usual parcel weight
    weight: String(body.weight ?? '').trim() === '' ? null : Math.round(Number(body.weight)),
    // The price it is marked down from. Empty means the product is not on offer.
    mrp: String(body.mrp ?? '').trim() === '' ? null : toMinor(body.mrp),
  };
  // Its title and description in Google, when the form sends them (empty: made automatically)
  if (body.seo_title !== undefined) values.seo_title = text(body.seo_title, 120).replace(/\s+/g, ' ');
  if (body.seo_description !== undefined) values.seo_description = text(body.seo_description, 320).replace(/\s+/g, ' ');
  // Its other names, when the form sends them: "மிளகு, Milagu", each once, in the order typed
  if (body.other_names !== undefined) values.other_names = otherNames(body.other_names);
  // With pack sizes, the price, MRP, stock and unit come from the sizes (productModel)
  const { sizes, error: sizeError } = readSizes(body.variants);
  values.variants = sizes;
  if (sizeError) errors.variants = sizeError;
  if (values.name.length < 2) errors.name = 'Enter a product name';
  if (!sizes.length && values.price === null) errors.price = 'Enter a valid price';
  if (!sizes.length && values.stock === null) errors.stock = 'Enter stock as a whole number';
  // With sizes, each size has its own SKU and barcode (made automatically when left empty)
  if (sizes.length) Object.assign(values, { price: 0, stock: 0, mrp: null, sku: '', barcode: '' });
  else {
    const skuError = skuProblem(values.sku);
    if (skuError) errors.sku = skuError;
    const barcodeError = barcodeProblem(values.barcode);
    if (barcodeError) errors.barcode = barcodeError;
  }
  if (values.weight !== null && !(values.weight >= 1 && values.weight <= 100000)) errors.weight = 'Enter the weight in grams, or leave it empty';
  if (!sizes.length && String(body.mrp ?? '').trim() !== '' && values.mrp === null) errors.mrp = 'Enter a valid amount, or leave it empty';
  else if (values.mrp !== null && values.price !== null && values.mrp < values.price) errors.mrp = 'The MRP cannot be lower than the price';
  const hsnError = readHsn(body.hsn).error;
  if (hsnError) errors.hsn = hsnError;
  if (values.tax_rate === null) errors.tax_rate = 'Choose the tax rate for this product';
  else if (!(values.tax_rate >= 0 && values.tax_rate <= 100)) errors.tax_rate = 'Enter a rate between 0 and 100';
  // No other product or size may use the same SKU or barcode
  if (!errors.sku && !errors.barcode && !errors.variants) {
    const skus = sizes.length ? sizes.map((size) => size.sku) : [values.sku];
    const barcodes = sizes.length ? sizes.map((size) => size.barcode) : [values.barcode];
    const taken = await takenCode(skus, barcodes, selfId);
    if (taken) {
      const message = taken.sku ? `SKU ${taken.sku} is already used by "${taken.name}"` : `Barcode ${taken.barcode} is already used by "${taken.name}"`;
      if (sizes.length) errors.variants = message;
      else errors[taken.sku ? 'sku' : 'barcode'] = message;
    }
  }
  if (values.category_id && !await Category.findInStore(values.category_id, store)) errors.category_id = 'Choose one of this shop\'s categories';
  // No HSN code typed: the one its kind has (utils/hsn.js: from its category, name and description),
  // where that is clear. A typed code is kept as it is.
  else if (!values.hsn) values.hsn = (hsnFor({ ...values, ...(await Category.namesOf(values.category_id)) }) || {}).code || '';
  return { values, errors };
}

// The photos the product should end up with, in the order the form shows them.
// The form sends `order`: a JSON list where a saved photo is its file name and a newly
// chosen one is "new:0", "new:1"… (its place among the uploaded files).
// Saved names are only accepted if they are this product's own photos.
function readPhotos(body, saved, added) {
  let order;
  try { order = JSON.parse(body.order || 'null'); } catch { order = null; }
  // No order sent: keep what is there and add the new ones after it
  if (!Array.isArray(order)) order = [...saved, ...added.map((name, index) => `new:${index}`)];
  const photos = [];
  for (const entry of order) {
    const fresh = /^new:(\d+)$/.exec(String(entry));
    const name = fresh ? added[Number(fresh[1])] : (saved.includes(entry) ? entry : null);
    if (name && !photos.includes(name)) photos.push(name);
  }
  return photos;
}

// The seller panel reads its product form the same way
exports.readProduct = readProduct;
exports.otherNames = otherNames;
exports.readPhotos = readPhotos;

// The products of the shop being managed (req.store), or with ?seller=<id> one seller's (in
// either shop; only in the shop being managed for a shop's own login). ?q searches them, ?category and ?show filter them (see Product.search); with
// ?page (and ?limit) the answer is one page: { rows, total, all, on_sale, page, limit }.
exports.list = async (req, res) => {
  const sellerId = Number(req.query.seller) || null;
  const chosen = sellerId && await Seller.findById(sellerId);
  // The house account's products are the shop's own (those of no seller)
  let scope = chosen ? { owner: Seller.ownerOf(chosen), ...(chosen.house ? { stores: Seller.storesOf(chosen) } : {}) } : sellerId ? { seller: sellerId } : { store: req.store };
  if (req.shopOnly) scope = chosen ? { owner: Seller.ownerOf(chosen), stores: [req.store] } : { store: req.store };
  res.json(await Product.search({ ...scope, category: req.query.category, show: req.query.show }, readList(req.query)));
};

// One product, with its category and seller names and whether it has been ordered
const detail = async (id) => {
  const product = await Product.findShown(id);
  return product && { ...product, ordered: await Product.isOrdered(id) };
};
// The product :id, when this login may work on it (a shop's own login: its shop's only), else null
const mayChange = async (req) => {
  const product = await Product.findById(Number(req.params.id));
  return adminMay(req, product) ? product : null;
};

// Deleting switched-off products for good, with every order that has any of them (test products and
// test orders): first what would go (?ids=1,2; all the switched-off ones without it), then the
// deletion itself, which the admin confirms by typing DELETE. See services/productRemovalService.js.
const idsOf = (value) => [...new Set(String(value ?? '').split(',').map(Number).filter((n) => Number.isInteger(n) && n > 0))];
exports.removalPreview = async (req, res) => {
  res.json(await Removal.preview(req.store, req.query.ids === undefined ? null : idsOf(req.query.ids)));
};
exports.remove = async (req, res) => {
  const body = req.body || {};
  const ids = idsOf(Array.isArray(body.ids) ? body.ids.join(',') : body.ids);
  if (String(body.confirm || '').trim() !== 'DELETE') return res.status(422).json({ error: 'Type DELETE to confirm' });
  if (!ids.length) return res.status(422).json({ error: 'Choose the products to delete' });
  const done = await Removal.remove(req.store, ids);
  console.log(`[products] ${req.store}: deleted ${done.products} switched-off products and ${done.orders} orders`);
  res.json(done);
};

exports.show = async (req, res) => {
  const product = await detail(Number(req.params.id));
  if (!adminMay(req, product)) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
};

// Approve or reject a seller's product. Only approved products show in the store.
exports.setApproval = async (req, res) => {
  const product = await mayChange(req);
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const approval = (req.body || {}).approval;
  if (!['approved', 'rejected', 'pending'].includes(approval)) return res.status(422).json({ error: 'Choose approve or reject' });
  const note = approval === 'rejected' ? text((req.body || {}).note, 300) : '';
  if (approval === 'rejected' && note.length < 3) return res.status(422).json({ error: 'Tell the seller why, so they can fix it' });
  await Product.setApproval(product.id, approval, note);
  res.json(await detail(product.id));
};

const readSwitch = (value) => ([true, false, 1, 0].includes(value) ? !!value : null);

// PUT /products/:id/active { active }: on or off in the shop. Products are never deleted here; one
// that is off stays in the panels (and in orders) but shoppers cannot see or buy it.
exports.setActive = async (req, res) => {
  const on = readSwitch((req.body || {}).active);
  if (on === null) return res.status(422).json({ error: 'Choose on or off' });
  if (!await mayChange(req)) return res.status(404).json({ error: 'Product not found' });
  await Product.setActive(Number(req.params.id), on);
  res.json(await detail(Number(req.params.id)));
};

// PUT /products/:id/featured { featured }: shown on the shop's home page
exports.setFeatured = async (req, res) => {
  const on = readSwitch((req.body || {}).featured);
  if (on === null) return res.status(422).json({ error: 'Choose on or off' });
  if (!await mayChange(req)) return res.status(404).json({ error: 'Product not found' });
  await Product.setFeatured(Number(req.params.id), on);
  res.json(await detail(Number(req.params.id)));
};

// PUT /products/:id/free-delivery { free_delivery }: off, its delivery is always charged, even over
// the free-delivery amount or within the PIN code it is sent from (heavy rolls, say)
exports.setFreeDelivery = async (req, res) => {
  const on = readSwitch((req.body || {}).free_delivery);
  if (on === null) return res.status(422).json({ error: 'Choose on or off' });
  if (!await mayChange(req)) return res.status(404).json({ error: 'Product not found' });
  await Product.setFreeDelivery(Number(req.params.id), on);
  res.json(await detail(Number(req.params.id)));
};

// ---- The store's own change: price, stock and photos ----

// A price, MRP and stock typed in the admin panel (`row`), for the product or one of its sizes,
// `named` "Size 100 g: " or "". The stock is left as it is (null) when it is what the form started
// with (`stock_was`), so goods sold while the form was open are not put back.
function readPriceStock(row, named) {
  const price = toMinor(row.price);
  const mrpTyped = String(row.mrp ?? '').trim();
  const mrp = mrpTyped === '' ? null : toMinor(row.mrp);
  const stockTyped = String(row.stock ?? '').trim();
  const errors = {};
  if (price === null || price <= 0) errors.price = `${named}Enter a valid price`;
  if (mrpTyped !== '' && mrp === null) errors.mrp = `${named}Enter a valid MRP, or leave it empty`;
  else if (mrp !== null && price !== null && mrp < price) errors.mrp = `${named}The MRP cannot be lower than the price`;
  if (!/^\d+$/.test(stockTyped)) errors.stock = `${named}Enter stock as a whole number`;
  const was = String(row.stock_was ?? '').trim();
  const stock = errors.stock || stockTyped === was ? null : Number(stockTyped);
  return { values: { price, mrp, stock }, errors };
}

const readJson = (value, fallback) => {
  if (Array.isArray(value)) return value;
  try { return JSON.parse(value || 'null') ?? fallback; } catch { return fallback; }
};

// PUT /products/:id/store-change (a form, as the seller panel's: price, mrp, stock and stock_was, or
// for a product in sizes `variants`: [{ id, price, mrp, stock, stock_was }]; `order` and the files
// `images` for its photos (readPhotos); `hidden`: the photos of `order` kept off the website).
// The product keeps its approval: the store's own change needs none.
exports.storeChange = async (req, res) => {
  const product = await mayChange(req);
  const body = req.body || {};
  const added = (req.files || []).map((file) => file.filename);
  const discard = (names) => names.forEach(removeImage);
  if (!product) {
    discard(added);
    return res.status(404).json({ error: 'Product not found' });
  }
  const errors = {};
  const change = {};
  const sizes = product.variants || [];
  if (sizes.length) {
    const typed = readJson(body.variants, []);
    change.variants = [];
    for (const size of sizes) {
      const row = typed.find((t) => Number(t && t.id) === size.id);
      if (!row) continue;
      const read = readPriceStock(row, `${size.label}: `);
      const problem = Object.values(read.errors)[0];
      if (problem && !errors.variants) errors.variants = problem;
      change.variants.push({ id: size.id, ...read.values });
    }
  } else {
    const read = readPriceStock(body, '');
    Object.assign(errors, read.errors);
    Object.assign(change, read.values);
  }
  const photos = readPhotos(body, product.images || [], added);
  if (photos.length > MAX_PHOTOS) errors.images = `A product can have up to ${MAX_PHOTOS} photos`;
  // The photos kept off the website: saved ones by name, new ones as "new:0", "new:1"…
  const hiddenTyped = new Set(readJson(body.hidden, []).map((entry) => {
    const fresh = /^new:(\d+)$/.exec(String(entry));
    return fresh ? added[Number(fresh[1])] : String(entry);
  }));
  const hidden = photos.filter((name) => hiddenTyped.has(name));
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  await Product.storeChange(product.id, change, photos, hidden, req.admin ? req.admin.name || req.admin.email : '');
  discard([...(product.images || []), ...added].filter((name) => !photos.includes(name)));
  res.json(await detail(product.id));
};

// ---- The picture link previews show (productModel: sharePicture) ----
// The panels make a JPEG copy of each main photo that has none, in the browser, and send it here.

// Keeps the JPEG sent (field "image") as the copy of `product`'s main photo "of". Used by the admin
// and seller panels, each for the products it may change (`product` null: not one of them).
async function keepSharePicture(req, res, product) {
  const file = req.file;
  if (!file) return res.status(422).json({ error: 'Send the picture as a JPEG' });
  if (file.mimetype !== 'image/jpeg') {
    removeImage(file.filename);
    return res.status(422).json({ error: 'Send the picture as a JPEG' });
  }
  if (!product) {
    removeImage(file.filename);
    return res.status(404).json({ error: 'Product not found' });
  }
  const replaced = await Product.setSharePicture(product.id, text((req.body || {}).of, 200), file.filename);
  if (replaced === false) {
    removeImage(file.filename);
    return res.status(409).json({ error: 'The product has another main photo now' });
  }
  if (replaced) removeImage(replaced);
  res.json({ ok: true, share_image: file.filename });
}
exports.keepSharePicture = keepSharePicture;

// Every product, in either shop (only the shop's own, for a shop's own login), whose main photo has
// no copy yet: [{ id, image }]
exports.sharePicturesNeeded = async (req, res) => res.json(await Product.needingSharePicture(req.shopOnly ? { store: req.store } : {}));
exports.saveSharePicture = async (req, res) => keepSharePicture(req, res, await mayChange(req));
