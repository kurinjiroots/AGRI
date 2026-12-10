// Pickup points through the admin API (pickupModel): the shop's own in the shop being managed
// (req.store; the panel shows them under Settings › Shipping, set in the seller panel with the shop's
// own account), or with ?seller=<id> one seller's (under Sellers).
const Pickup = require('../../models/pickupModel');
const Seller = require('../../models/sellerModel');

const MAX_POINTS = 20;

// Whose points: a seller's (?seller=<id>), else the shop's in req.store. null for an unknown
// seller. The house account's products are the shop's own, so its points are the shop's. Sellers
// are the main login's to look after: a shop's own login has only its shop's points.
async function ownerOf(req) {
  const sellerId = Number(req.query.seller) || null;
  if (!sellerId) return { owner: Pickup.shopOf(req.store), shop: true };
  const seller = await Seller.findById(sellerId);
  if (!seller || (req.shopOnly && !seller.house)) return null;
  return seller.house ? { owner: Pickup.shopOf(req.store), shop: true } : { owner: Pickup.sellerOf(seller.id), shop: false };
}

exports.list = async (req, res) => {
  const found = await ownerOf(req);
  if (!found) return res.status(404).json({ error: 'Seller not found' });
  res.json(await Pickup.list(found.owner));
};

// POST /api/admin/pickups, PUT /api/admin/pickups/:id
// { name, address, pincode, city, state, location (the shop's: its name in Shiprocket), is_default }
exports.save = async (req, res) => {
  const found = await ownerOf(req);
  if (!found) return res.status(404).json({ error: 'Seller not found' });
  const id = req.params.id ? Number(req.params.id) : null;
  if (id && !(await Pickup.findOwned(id, found.owner))) return res.status(404).json({ error: 'Pickup point not found' });
  if (!id && (await Pickup.list(found.owner)).length >= MAX_POINTS) return res.status(422).json({ error: `Up to ${MAX_POINTS} pickup points` });
  const { values, errors } = Pickup.read(req.body || {}, { shop: found.shop });
  if (Object.keys(errors).length) return res.status(422).json({ error: 'Please check the pickup point', errors });
  res.status(id ? 200 : 201).json(await Pickup.save(found.owner, id, values));
};

// Its products ship from the main point from then on
exports.remove = async (req, res) => {
  const found = await ownerOf(req);
  if (!found) return res.status(404).json({ error: 'Seller not found' });
  if (!(await Pickup.findOwned(Number(req.params.id), found.owner))) return res.status(404).json({ error: 'Pickup point not found' });
  const kept = await Pickup.keepLast(found.owner);
  if (kept) return res.status(422).json({ error: kept });
  res.json({ ok: true, moved: await Pickup.remove(found.owner, Number(req.params.id)) });
};
