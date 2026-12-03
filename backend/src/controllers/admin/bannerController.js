// Home page banner carousel: each slide has an optional photo, text and buttons
const Banner = require('../../models/bannerModel');
const { removeImage } = require('../../middleware/upload');
const { text } = require('../../utils/helpers');

const MAX_POINTS = 5;
const MAX_BANNERS = 10;

// A page on this site ("/shop?category=seeds") or a full web address. Anything else,
// such as "javascript:", is refused because the link is shown to every visitor.
const isLink = (value) => /^\/(?!\/)/.test(value) || /^https?:\/\/\S+$/i.test(value);

const hasWords = (values) => !!(values.badge || values.title || values.text || values.points || values.button_text || values.button2_text);

// Reads and validates the slide form (sent as multipart, so every value is text). `image` is the
// slide's photo, if it has one: a photo with no words is a finished banner design, shown whole, and
// the main button's link is then where the picture itself goes (so it needs no button text).
function readBanner(body, image) {
  const points = String(body.points ?? '').split(/\r?\n/).map((line) => text(line, 120)).filter(Boolean);
  const values = {
    badge: text(body.badge, 60),
    title: text(body.title, 80),
    text: text(body.text, 240),
    points: points.join('\n'),
    button_text: text(body.button_text, 40),
    button_link: text(body.button_link, 300),
    button2_text: text(body.button2_text, 40),
    button2_link: text(body.button2_link, 300),
    text_place: body.text_place === 'below' ? 'below' : 'over',
    active: body.active === '0' || body.active === false ? 0 : 1,
  };
  const errors = {};
  const pictureOnly = !!image && !hasWords(values);
  if (points.length > MAX_POINTS) errors.points = `Use at most ${MAX_POINTS} lines`;
  for (const button of ['button', 'button2']) {
    const label = values[`${button}_text`];
    const link = values[`${button}_link`];
    if (label && !link) errors[`${button}_link`] = 'Choose where this button goes';
    else if (link && !isLink(link)) errors[`${button}_link`] = 'Start with / for a page on this site, or https:// for another site';
    else if (link && !label && !(pictureOnly && button === 'button')) errors[`${button}_text`] = 'Enter the text for this button';
  }
  return { values, errors };
}

const uploaded = (req) => (req.file ? req.file.filename : '');
const hasContent = (values, image) => !!image || hasWords(values);
const EMPTY = { error: 'Add a photo or some text', errors: { title: 'Add a photo or some text' } };

// The slides of the shop being managed (req.store)
exports.list = async (req, res) => res.json(await Banner.listAll(req.store));

exports.create = async (req, res) => {
  const { values, errors } = readBanner(req.body || {}, uploaded(req));
  const fail = (status, body) => {
    removeImage(uploaded(req));
    return res.status(status).json(body);
  };
  if (Object.keys(errors).length) return fail(422, { error: 'Please check the form', errors });
  if (!hasContent(values, uploaded(req))) return fail(422, EMPTY);
  if (await Banner.count(req.store) >= MAX_BANNERS) return fail(422, { error: `You can have up to ${MAX_BANNERS} banners. Delete one to add another.` });
  res.status(201).json(await Banner.create({ ...values, image: uploaded(req) }, req.store));
};

exports.update = async (req, res) => {
  const banner = await Banner.findInStore(Number(req.params.id), req.store);
  const body = req.body || {};
  // The photo it will have: a new one, none (removed), or the one it has
  const image = req.file ? req.file.filename : body.remove_image === '1' || !banner ? '' : banner.image;
  const { values, errors } = readBanner(body, image);
  const fail = (status, answer) => {
    removeImage(uploaded(req));
    return res.status(status).json(answer);
  };
  if (!banner) return fail(404, { error: 'Banner not found' });
  if (Object.keys(errors).length) return fail(422, { error: 'Please check the form', errors });

  if (!hasContent(values, image)) return fail(422, EMPTY);

  if (image !== banner.image) removeImage(banner.image);
  res.json(await Banner.update(banner.id, { ...values, image }));
};

exports.remove = async (req, res) => {
  const banner = await Banner.findInStore(Number(req.params.id), req.store);
  if (!banner) return res.status(404).json({ error: 'Banner not found' });
  await Banner.remove(banner.id);
  removeImage(banner.image);
  res.json({ ok: true });
};

// Body: { ids: [...] } with every banner once, in the order they should be shown
exports.reorder = async (req, res) => {
  const ids = Array.isArray((req.body || {}).ids) ? req.body.ids.map(Number) : [];
  const existing = (await Banner.listAll(req.store)).map((banner) => banner.id);
  const same = ids.length === existing.length && new Set(ids).size === ids.length && ids.every((id) => existing.includes(id));
  if (!same) return res.status(422).json({ error: 'The banner list changed. Reload the page and try again.' });
  await Banner.reorder(ids);
  res.json(await Banner.listAll(req.store));
};
