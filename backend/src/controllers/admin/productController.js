const Product = require('../../models/productModel');
const Category = require('../../models/categoryModel');
const { removeImage, MAX_PHOTOS } = require('../../middleware/upload');
const { toMinor, text } = require('../../utils/helpers');

// Reads and validates the product form, for a product sold in `store` (its category must be one of that shop's)
async function readProduct(body, store) {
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
    // Empty means "use the store's usual rate"
    tax_rate: String(body.tax_rate ?? '').trim() === '' ? null : Number(body.tax_rate),
    hsn: text(body.hsn, 20),
    brand: text(body.brand, 80),
    // In grams; empty means the store's usual parcel weight
    weight: String(body.weight ?? '').trim() === '' ? null : Math.round(Number(body.weight)),
    // The price it is marked down from. Empty means the product is not on offer.
    mrp: String(body.mrp ?? '').trim() === '' ? null : toMinor(body.mrp),
  };
  if (values.name.length < 2) errors.name = 'Enter a product name';
  if (values.price === null) errors.price = 'Enter a valid price';
  if (values.stock === null) errors.stock = 'Enter stock as a whole number';
  if (values.weight !== null && !(values.weight >= 1 && values.weight <= 100000)) errors.weight = 'Enter the weight in grams, or leave it empty';
  if (String(body.mrp ?? '').trim() !== '' && values.mrp === null) errors.mrp = 'Enter a valid amount, or leave it empty';
  else if (values.mrp !== null && values.price !== null && values.mrp < values.price) errors.mrp = 'The MRP cannot be lower than the price';
  if (values.tax_rate !== null && !(values.tax_rate >= 0 && values.tax_rate <= 100)) errors.tax_rate = 'Enter a rate between 0 and 100, or leave it empty';
  if (values.category_id && !await Category.findInStore(values.category_id, store)) errors.category_id = 'Choose one of this shop\'s categories';
  return { values, errors };
}

const uploaded = (req) => (req.files || []).map((file) => file.filename);
const discard = (filenames) => filenames.forEach(removeImage);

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
exports.readPhotos = readPhotos;

// The products of the shop being managed (req.store)
exports.list = async (req, res) => res.json(await Product.listAll(req.store));

exports.show = async (req, res) => {
  const product = await Product.findById(Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  res.json(product);
};

exports.create = async (req, res) => {
  const body = req.body || {};
  const added = uploaded(req);
  const { values, errors } = await readProduct(body, req.store);
  if (Object.keys(errors).length) {
    discard(added);
    return res.status(422).json({ error: 'Please check the form', errors });
  }
  const photos = readPhotos(body, [], added);
  discard(added.filter((name) => !photos.includes(name)));
  // Added to the shop being managed
  res.status(201).json(await Product.create({ ...values, store: req.store }, photos));
};

exports.update = async (req, res) => {
  const product = await Product.findById(Number(req.params.id));
  const body = req.body || {};
  const added = uploaded(req);
  const { values, errors } = await readProduct(body, product ? product.store : req.store);
  const photos = product ? readPhotos(body, product.images, added) : [];
  if (photos.length > MAX_PHOTOS) errors.images = `A product can have up to ${MAX_PHOTOS} photos`;
  if (!product || Object.keys(errors).length) {
    discard(added);
    if (!product) return res.status(404).json({ error: 'Product not found' });
    return res.status(422).json({ error: 'Please check the form', errors });
  }

  const saved = await Product.update(product.id, values, photos);
  // Files that are no longer one of the product's photos
  discard([...product.images, ...added].filter((name) => !photos.includes(name)));
  res.json(saved);
};

exports.remove = async (req, res) => {
  const product = await Product.findById(Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  await Product.remove(product.id);
  discard(product.images);
  res.json({ ok: true });
};

// Approve or reject a seller's product. Only approved products show in the store.
exports.setApproval = async (req, res) => {
  const product = await Product.findById(Number(req.params.id));
  if (!product) return res.status(404).json({ error: 'Product not found' });
  const approval = (req.body || {}).approval;
  if (!['approved', 'rejected', 'pending'].includes(approval)) return res.status(422).json({ error: 'Choose approve or reject' });
  const note = approval === 'rejected' ? text((req.body || {}).note, 300) : '';
  if (approval === 'rejected' && note.length < 3) return res.status(422).json({ error: 'Tell the seller why, so they can fix it' });
  await Product.setApproval(product.id, approval, note);
  res.json(await Product.findById(product.id));
};
