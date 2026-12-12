// Search engines and link previews (Google, WhatsApp, Facebook). Every shop page is sent with its
// own title, description, canonical address, preview picture and Google product data, written
// into the page by the server so they are there before any script runs; the app asks for the
// same (GET /api/meta) when a visitor moves to another page. Also each domain's robots.txt, and
// each shop's sitemap.xml and product feed (product-feed.xml, for Google Shopping, Facebook,
// Instagram and Bing). The admin and seller panels and the API stay out of search (app.js).
//
// The shop pages are the routes in frontend/src/App.jsx. A new public page there also goes in
// PAGES below, otherwise it is sent as "not found" (404) to search engines.
const fs = require('fs');
const path = require('path');
const { URLS } = require('./config/sites');
const Setting = require('./models/settingModel');
const Product = require('./models/productModel');
const Category = require('./models/categoryModel');
const Banner = require('./models/bannerModel');

const DIST_DIR = path.join(__dirname, '..', '..', 'frontend', 'dist');

// Pages for shoppers that search engines should list (titles are "<title> – <shop name>")
const PAGES = { '/categories': 'All categories', '/about': 'About us', '/terms': 'Terms and policies', '/delivery': 'Delivery policy', '/returns': 'Returns and refunds' };
// What those pages say, for search results (`name` is the shop's)
const ABOUT_PAGE = {
  '/terms': (name) => `Delivery, payment, returns and privacy at ${name}.`,
  '/delivery': (name) => `Where ${name} delivers, what delivery costs, when your order is sent and how to follow it.`,
  '/returns': (name) => `Cancelling an order, and returns and refunds at ${name}: contact Customer support and a return is made once we approve it.`,
};
// A shopper's own pages: shown to them, kept out of search
const PRIVATE = {
  '/cart': 'Your cart', '/wishlist': 'Your wishlist', '/checkout': 'Checkout', '/login': 'Sign in',
  '/register': 'Create an account', '/account': 'Your account', '/unsubscribe': 'Unsubscribe from offers', '/confirm-email': 'Confirm your email',
};
const PRIVATE_PREFIX = [[/^\/order\/[^/]+(\/invoice)?$/, 'Your order'], [/^\/pay\/mock\/[^/]+$/, 'Payment'], [/^\/review\/[^/]+$/, 'Review what you bought']];

// ---- Text ----

const clean = (text) => String(text ?? '').replace(/\s+/g, ' ').trim();
// At most `max` characters, cut at a word
function clip(text, max = 160) {
  const t = clean(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}
// "A", "A and B", "A, B and C"
const and = (names) => (names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`);
const attr = (text) => String(text).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

// The home page's title and description in search results: the admin's own (Settings › Google
// search), else made from the tagline and the top categories (`auto`, shown there as the default)
function homeText(settings, topNames) {
  const name = settings.store_name;
  const auto = {
    title: topNames.length ? `${name} – ${topNames.slice(0, 3).join(', ')}` : name,
    description: clip(`${clean(settings.tagline)}${topNames.length ? ` Shop ${and(topNames)} online.` : ''}`),
  };
  return { title: clean(settings.seo_title) || auto.title, description: clean(settings.seo_description) || auto.description, auto };
}
// The same for the admin panel, for one shop
async function home(store, settings) {
  const categories = await Category.allPublic(store);
  return homeText(settings || await Setting.all(store), categories.filter((c) => !c.parent_id).map((c) => c.name));
}

// ---- Addresses ----

const LOCAL = /(^|\.)localhost$|^127\.\d+\.\d+\.\d+$|^\[?::1\]?$/;
// The shop's address: its real domain (also when reached by the server's IP address), or the
// local address while developing
const baseUrl = (req, store) => (LOCAL.test(req.hostname) ? `${req.protocol}://${req.get('host')}` : URLS[store]);
const photo = (base, image) => (image ? `${base}/uploads/${encodeURIComponent(image)}` : '');
const hasFile = (store, file) => fs.existsSync(path.join(DIST_DIR, store, file));

// ---- What each page is ----

// `url` is the page's path with its query ("/shop?category=spices"). Returns the page's title,
// tags for the <head> and the HTTP status (404 for a page or product that does not exist).
async function describe(req, store, url) {
  const base = baseUrl(req, store);
  const { pathname, searchParams } = new URL(url, 'http://shop.local');
  const pathOnly = pathname.replace(/\/+$/, '') || '/';
  const settings = await Setting.all(store);
  const name = settings.store_name;
  const categories = await Category.allPublic(store);
  const topNames = categories.filter((c) => !c.parent_id).map((c) => c.name);

  const page = {
    status: 200, index: true, type: 'website', name, title: name, canonical: `${base}${pathOnly === '/' ? '/' : pathOnly}`,
    description: '', image: '', imageAlt: '', extra: [], jsonld: [],
  };
  const titled = (title) => `${title} – ${name}`;
  const notFound = () => Object.assign(page, { status: 404, index: false, title: titled('Page not found'), description: `This page is not at ${name}.` });
  const crumbs = (items) => ({
    '@context': 'https://schema.org', '@type': 'BreadcrumbList',
    itemListElement: items.map(([label, link], i) => ({ '@type': 'ListItem', position: i + 1, name: label, item: link })),
  });

  if (pathOnly === '/') {
    const { title, description } = homeText(settings, topNames);
    Object.assign(page, { title, description });
    // Google Search Console looks for its code on the home page
    page.verification = clean(settings.google_verification);
    const contact = {};
    if (settings.contact_email) contact.email = settings.contact_email;
    const phone = String(settings.contact_phone || '').replace(/\D/g, '');
    if (phone.length === 10) contact.telephone = `+91 ${phone}`;
    page.jsonld.push(
      {
        '@context': 'https://schema.org', '@type': 'WebSite', name, url: `${base}/`,
        potentialAction: { '@type': 'SearchAction', target: { '@type': 'EntryPoint', urlTemplate: `${base}/shop?q={search_term_string}` }, 'query-input': 'required name=search_term_string' },
      },
      {
        '@context': 'https://schema.org', '@type': 'OnlineStore', name, url: `${base}/`, description: page.description,
        ...(hasFile(store, 'icon-512.png') ? { logo: `${base}/icon-512.png` } : {}), ...contact,
      },
    );
  } else if (pathOnly === '/shop') {
    const q = clean(searchParams.get('q'));
    const slug = searchParams.get('category');
    const brandName = clean(searchParams.get('brand'));
    if (q) {
      // Search results change all the time: shown, not listed
      Object.assign(page, { index: false, title: titled(`Search results for “${q}”`), description: `Products at ${name} matching “${q}”.` });
      page.canonical = `${base}/shop?q=${encodeURIComponent(q)}`;
    } else if (slug) {
      const category = categories.find((c) => c.slug === slug);
      if (!category) return finish(notFound());
      const products = await Product.listPublic({ store, category: slug });
      const parent = categories.find((c) => c.id === category.parent_id);
      // Its own title and description for Google (Admin › Categories), else made from its products
      page.title = clean(category.seo_title) || titled(category.name);
      page.description = clean(category.seo_description) || clip(products.length
        ? `Buy ${category.name} online from ${name}: ${and(products.slice(0, 4).map((p) => p.name))}.`
        : `${category.name} from ${name}.`);
      page.canonical = `${base}/shop?category=${encodeURIComponent(slug)}`;
      const first = products.find((p) => p.image);
      if (first) Object.assign(page, { image: photo(base, first.image), imageAlt: first.name });
      page.jsonld.push(crumbs([
        [name, `${base}/`],
        ...(parent ? [[parent.name, `${base}/shop?category=${encodeURIComponent(parent.slug)}`]] : []),
        [category.name, page.canonical],
      ]));
    } else if (brandName) {
      page.title = titled(brandName);
      page.description = `${brandName} products at ${name}.`;
      page.canonical = `${base}/shop?brand=${encodeURIComponent(brandName)}`;
    } else {
      page.title = titled('All products');
      page.description = clip(`Shop all products at ${name}${topNames.length ? `: ${and(topNames)}` : ''}.`);
    }
  } else if (/^\/product\/[^/]+$/.test(pathOnly)) {
    let slug;
    try { slug = decodeURIComponent(pathOnly.slice('/product/'.length)); } catch { return finish(notFound()); }
    const p = await Product.findPublicBySlug(slug, store);
    if (!p) return finish(notFound());
    const sizes = p.variants || [];
    // A link to one of its pack sizes (?size=, as the product feed gives): that size's price and stock
    const chosen = sizes.find((size) => String(size.id) === searchParams.get('size'));
    const bought = chosen ? Product.inSize(p, chosen.id) : p;
    const price = (bought.price / 100).toFixed(2);
    const currency = settings.currency || 'INR';
    const images = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean).map((image) => photo(base, image));
    // Its own title and description for Google (the product form), else its name and description
    Object.assign(page, {
      // Link previews show the JPEG copy of the main photo, once a panel has made it (apps do not all show WebP)
      type: 'product', title: clean(p.seo_title) || titled(p.name), image: (Product.sharePicture(p) ? photo(base, Product.sharePicture(p)) : images[0]) || '', imageAlt: p.name,
      description: clean(p.seo_description) || clip(p.description) || `Buy ${p.name} online from ${name}.`,
      canonical: `${base}/product/${encodeURIComponent(p.slug)}`,
    });
    page.extra.push(['product:price:amount', price], ['product:price:currency', currency]);
    const availability = bought.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
    // Several pack sizes: the range of their prices; otherwise (or for the size linked to) the one price
    const offers = sizes.length > 1 && !chosen
      ? {
        '@type': 'AggregateOffer', url: page.canonical, priceCurrency: currency, offerCount: sizes.length, availability,
        lowPrice: (Math.min(...sizes.map((s) => s.price)) / 100).toFixed(2), highPrice: (Math.max(...sizes.map((s) => s.price)) / 100).toFixed(2),
      }
      : { '@type': 'Offer', url: page.canonical, priceCurrency: currency, price, availability, itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name } };
    page.jsonld.push({
      '@context': 'https://schema.org', '@type': 'Product', name: p.name, description: clean(p.description) || page.description,
      ...(images.length ? { image: images } : {}), sku: p.sku || String(p.id), ...(Product.isGtin(p.barcode) ? { gtin: p.barcode } : {}), brand: { '@type': 'Brand', name: p.brand || name },
      ...(p.category_name ? { category: p.category_name } : {}),
      // Stars from verified buyers' reviews
      ...(p.rating_count > 0 && p.rating ? { aggregateRating: { '@type': 'AggregateRating', ratingValue: p.rating, reviewCount: p.rating_count, bestRating: 5, worstRating: 1 } } : {}),
      offers,
    });
    page.jsonld.push(crumbs([
      [name, `${base}/`],
      ...(p.category_slug ? [[p.category_name, `${base}/shop?category=${encodeURIComponent(p.category_slug)}`]] : []),
      [p.name, page.canonical],
    ]));
  } else if (PAGES[pathOnly]) {
    page.title = titled(PAGES[pathOnly]);
    page.description = clip(pathOnly === '/about'
      ? `About ${name}. ${clean(settings.tagline)}`
      : ABOUT_PAGE[pathOnly] ? ABOUT_PAGE[pathOnly](name) : `Every category at ${name}: ${and(topNames)}.`);
  } else {
    const own = PRIVATE[pathOnly] || (PRIVATE_PREFIX.find(([pattern]) => pattern.test(pathOnly)) || [])[1];
    if (!own) return finish(notFound());
    Object.assign(page, { index: false, title: titled(own), description: `${own} at ${name}.` });
  }
  return finish(page);

  // Pages without a picture of their own use the shop's: its share picture with the logo
  // (frontend/public/<shop>/og-image.png), its first banner, or else a product's
  async function finish(done) {
    if (!done.image && hasFile(store, 'og-image.png')) Object.assign(done, { image: `${base}/og-image.png`, imageAlt: `${name} logo` });
    if (!done.image) {
      const banner = (await Banner.listActive(store)).find((b) => b.image);
      const product = banner ? null : await Product.anyWithPhoto(store);
      if (banner) Object.assign(done, { image: photo(base, banner.image), imageAlt: clean(banner.title) || name });
      else if (product) Object.assign(done, { image: photo(base, product.image), imageAlt: product.name });
    }
    if (!done.description) done.description = clip(settings.tagline) || name;
    return { status: done.status, title: done.title, tags: tagsFor(done) };
  }
}

// The <head> tags for a page, as [tag, attributes, text]. Each carries data-seo, so the app can
// swap them for the next page's.
function tagsFor(page) {
  const meta = (key, content, kind = 'name') => content && ['meta', { [kind]: key, content }];
  return [
    meta('description', page.description),
    meta('robots', page.index ? 'index, follow, max-image-preview:large' : 'noindex, follow'),
    meta('google-site-verification', page.verification),
    ['link', { rel: 'canonical', href: page.canonical }],
    meta('og:site_name', page.name, 'property'),
    meta('og:locale', 'en_IN', 'property'),
    meta('og:type', page.type, 'property'),
    meta('og:title', page.title, 'property'),
    meta('og:description', page.description, 'property'),
    meta('og:url', page.canonical, 'property'),
    meta('og:image', page.image, 'property'),
    meta('og:image:alt', page.image && page.imageAlt, 'property'),
    ...page.extra.map(([key, value]) => meta(key, value, 'property')),
    meta('twitter:card', page.image ? 'summary_large_image' : 'summary'),
    meta('twitter:title', page.title),
    meta('twitter:description', page.description),
    meta('twitter:image', page.image),
    ...page.jsonld.map((data) => ['script', { type: 'application/ld+json' }, JSON.stringify(data)]),
  ].filter(Boolean);
}

const tagHtml = ([tag, attrs, text]) => {
  const list = Object.entries(attrs).map(([key, value]) => ` ${key}="${attr(value)}"`).join('');
  // "<" never appears raw inside the script, so text in the data cannot end it
  return tag === 'script' ? `<script data-seo${list}>${text.replace(/</g, '\\u003c')}</script>` : `<${tag} data-seo${list}>`;
};

// The built page (frontend/dist/<shop>/index.html) with this page's title and tags in its <head>
function inject(shell, described) {
  const head = [`<title>${attr(described.title)}</title>`, ...described.tags.map(tagHtml)].join('\n    ');
  return shell.replace(/<title>[\s\S]*?<\/title>/, () => head);
}

// The built page, read again only when a new build replaces it
const shells = new Map();
function shell(store) {
  const file = path.join(DIST_DIR, store, 'index.html');
  let stat;
  try { stat = fs.statSync(file); } catch { return null; }
  const cached = shells.get(file);
  if (cached && cached.mtime === stat.mtimeMs) return cached.html;
  const html = fs.readFileSync(file, 'utf8');
  shells.set(file, { mtime: stat.mtimeMs, html });
  return html;
}

// ---- robots.txt and sitemap.xml ----

// `store` is the shop on this domain, or null for the panels and the API (kept out of search).
// The API under /api stays open on the shops: Google needs it to draw their pages.
function robots(req, store) {
  if (!store) return 'User-agent: *\nDisallow: /\n';
  return [
    'User-agent: *',
    ...['/cart', '/checkout', '/account', '/wishlist', '/order/', '/pay/', '/review/'].map((p) => `Disallow: ${p}`),
    'Allow: /',
    '',
    `Sitemap: ${baseUrl(req, store)}/sitemap.xml`,
    '',
  ].join('\n');
}

const xml = (text) => String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

// The day of a stored date ("2026-12-03"), kept as a date or as text
function day(value) {
  if (!value) return '';
  const text = value instanceof Date ? value.toISOString() : String(value);
  return /^\d{4}-\d{2}-\d{2}/.test(text) ? text.slice(0, 10) : '';
}
// The latest of some days, or undefined
const latest = (days) => days.filter(Boolean).sort().pop();

// The shop's home page (with its banner pictures), its pages, the categories with products (in
// them or in those inside them) and every product on sale, each with the day it last changed
async function sitemap(req, store) {
  const base = baseUrl(req, store);
  const categories = await Category.allPublic(store);
  const products = await Product.forSitemap(store);
  const banners = (await Banner.listActive(store)).filter((b) => b.image);
  const changed = (p) => day(p.updated_at || p.created_at);
  // A category's own products and those of the categories inside it
  const within = (category) => {
    const ids = new Set([category.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const c of categories) if (!ids.has(c.id) && ids.has(c.parent_id)) { ids.add(c.id); grew = true; }
    }
    return products.filter((p) => ids.has(p.category_id));
  };
  const listed = categories.map((c) => ({ category: c, items: within(c) })).filter(({ items }) => items.length);
  const newest = latest([...products.map(changed), ...banners.map((b) => day(b.updated_at || b.created_at))]);
  const entry = (loc, { lastmod, images = [], priority } = {}) => [
    '  <url>',
    `    <loc>${xml(loc)}</loc>`,
    lastmod && `    <lastmod>${lastmod}</lastmod>`,
    priority && `    <priority>${priority}</priority>`,
    ...images.map((image) => `    <image:image><image:loc>${xml(image)}</image:loc></image:image>`),
    '  </url>',
  ].filter(Boolean).join('\n');
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1">',
    entry(`${base}/`, { lastmod: newest, images: banners.map((b) => photo(base, b.image)), priority: '1.0' }),
    entry(`${base}/shop`, { lastmod: latest(products.map(changed)), priority: '0.8' }),
    entry(`${base}/categories`),
    ...listed.map(({ category, items }) => entry(`${base}/shop?category=${encodeURIComponent(category.slug)}`, { lastmod: latest(items.map(changed)), priority: '0.8' })),
    ...products.map((p) => entry(`${base}/product/${encodeURIComponent(p.slug)}`, {
      lastmod: changed(p) || undefined,
      images: (p.images && p.images.length ? p.images : [p.image]).filter(Boolean).map((image) => photo(base, image)),
      priority: '0.9',
    })),
    entry(`${base}/about`),
    entry(`${base}/terms`),
    entry(`${base}/delivery`),
    entry(`${base}/returns`),
    '</urlset>',
    '',
  ].join('\n');
}

// ---- Product feed ----

// Every product on sale, as a product feed in the Google Merchant Center format (RSS 2.0 with its
// g: fields), which Meta Commerce Manager (Facebook, Instagram, WhatsApp), Microsoft Merchant
// Center (Bing) and Pinterest read too: so the shop's products can show with their photo and price
// in Google Shopping and in those apps. A product in pack sizes is an item for each size, grouped
// by item_group_id, each linking to its page with that size chosen (?size=), so the price on the
// page is the item's. A product without a photo is left out: every platform turns those away.
async function productFeed(req, store) {
  const base = baseUrl(req, store);
  const settings = await Setting.all(store);
  const name = settings.store_name;
  const currency = settings.currency || 'INR';
  const amount = (minor) => `${(minor / 100).toFixed(2)} ${currency}`;
  // Delivery at the shop's fixed fee, free from the free-delivery amount (shippingService.js), for
  // one of the item. With live courier rates it depends on the PIN code: set on each platform instead.
  const delivery = (product) => (settings.delivery_mode === 'flat'
    ? amount(!product.no_free_delivery && settings.free_shipping_over > 0 && product.price >= settings.free_shipping_over ? 0 : settings.shipping_fee)
    : null);
  const field = (key, value) => (value === null || value === undefined || value === '' ? null : `      <g:${key}>${xml(value)}</g:${key}>`);
  const items = [];
  for (const p of await Product.forFeed(store)) {
    const images = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean);
    if (!images.length) continue;
    const link = `${base}/product/${encodeURIComponent(p.slug)}`;
    const kind = [p.top_category_name, p.parent_category_name, p.category_name].filter(Boolean).join(' > ');
    const sizes = p.variants || [];
    for (const size of sizes.length ? sizes : [null]) {
      const one = size ? Product.inSize(p, size.id) : p;
      const reduced = one.mrp > one.price;
      const shipping = delivery(one);
      items.push([
        '    <item>',
        field('id', one.sku || (size ? `${p.id}-${size.id}` : String(p.id))),
        field('title', clip(size ? `${p.name} – ${size.label}` : p.name, 150)),
        field('description', clean(p.description).slice(0, 5000) || `${p.name} from ${name}.`),
        field('link', size ? `${link}?size=${size.id}` : link),
        // The JPEG copy of the main photo where a panel has made one: not every app takes WebP
        field('image_link', photo(base, Product.sharePicture(p) || images[0])),
        ...images.slice(1, 11).map((image) => field('additional_image_link', photo(base, image))),
        field('availability', one.stock > 0 ? 'in_stock' : 'out_of_stock'),
        // Below its MRP: the MRP, and the price it sells at as the sale price
        field('price', amount(reduced ? one.mrp : one.price)),
        reduced ? field('sale_price', amount(one.price)) : null,
        field('condition', 'new'),
        field('brand', clean(p.brand) || name),
        // Only a real product barcode; the shop's own codes (starting 2) would be turned away
        Product.isGtin(one.barcode) ? field('gtin', one.barcode) : field('identifier_exists', 'no'),
        field('product_type', kind),
        size ? field('item_group_id', `P${p.id}`) : null,
        size ? field('size', size.label) : null,
        shipping && `      <g:shipping>\n        <g:country>IN</g:country>\n        <g:price>${xml(shipping)}</g:price>\n      </g:shipping>`,
        '    </item>',
      ].filter(Boolean).join('\n'));
    }
  }
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<rss version="2.0" xmlns:g="http://base.google.com/ns/1.0">',
    '  <channel>',
    `    <title>${xml(name)}</title>`,
    `    <link>${xml(`${base}/`)}</link>`,
    `    <description>${xml(clean(settings.tagline) || `Products from ${name}`)}</description>`,
    ...items,
    '  </channel>',
    '</rss>',
    '',
  ].join('\n');
}

module.exports = { describe, inject, shell, robots, sitemap, productFeed, clip, home };
