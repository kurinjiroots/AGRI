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
const PHOTO = require('./config/photo-sizes.json');
const { plainDescription, descriptionHtml } = require('./utils/description');
const Names = require('./utils/productNames');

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
  '/forgot-password': 'Forgot your password', '/reset-password': 'Choose a new password',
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
// The page's first big picture, for the browser to start loading with the page instead of after
// the app has started: the same copies and sizes as the app's <img> (frontend/src/utils/photos.js),
// so the picture is loaded once
const sizedPhoto = (image, width) => `/uploads/w/${width}/${encodeURIComponent(image)}`;
const srcsetOf = (image) => PHOTO.widths.map((w) => `${sizedPhoto(image, w)} ${w}w`).join(', ');
const firstPicture = (image, kind) => ({ href: sizedPhoto(image, 640), imagesrcset: srcsetOf(image), imagesizes: PHOTO.sizes[kind] });
// The returns policy as the Returns page puts it (frontend/src/pages/Policies.jsx), for Google's
// product results: a problem is reported within 7 days of delivery and the item goes back by
// courier once approved, free for the customer when the mistake is the shop's
const RETURN_DAYS = 7;
const returnPolicy = (base) => ({
  '@type': 'MerchantReturnPolicy', applicableCountry: 'IN', returnPolicyCategory: 'https://schema.org/MerchantReturnFiniteReturnWindow',
  merchantReturnDays: RETURN_DAYS, returnMethod: 'https://schema.org/ReturnByMail',
  itemDefectReturnFees: 'https://schema.org/FreeReturn', customerRemorseReturnFees: 'https://schema.org/ReturnFeesCustomerResponsibility',
  merchantReturnLink: `${base}/returns`,
});

// What delivering one of `product` costs (paise) when that is known without a PIN code, as the
// cart charges it (shippingService.quote): nothing from the free-delivery amount the admin sets
// (Settings › Shipping), unless the product is never delivered free; below it, the shop's fixed
// fee when delivery is charged that way. Null with live courier rates, which depend on the weight
// and the PIN code.
// With free delivery on every order (Settings › Shipping), nothing for a product that can be delivered free.
function knownDelivery(settings, product) {
  if (!product.no_free_delivery && settings.free_delivery_all) return 0;
  if (!product.no_free_delivery && settings.free_shipping_over > 0 && product.price >= settings.free_shipping_over) return 0;
  return settings.delivery_mode === 'flat' ? settings.shipping_fee : null;
}
const shippingTo = (paise, currency) => ({
  '@type': 'OfferShippingDetails', shippingDestination: { '@type': 'DefinedRegion', addressCountry: 'IN' },
  shippingRate: { '@type': 'MonetaryAmount', value: paise / 100, currency },
});

// ---- What each page is ----

// A product's other names, as a list: those typed in its form ("மிளகு, Milagu" is ["மிளகு",
// "Milagu"]), or else its active ingredient and its kind in Tamil (utils/productNames)
const otherNamesOf = Names.namesOf;

// The brand as people search for it, without the company's legal words ("Tropical Agrosystem
// (India) Pvt. Ltd." is "Tropical Agrosystem", "Syngenta India" is "Syngenta", "Indofil
// Industries" is "Indofil"); '' when even that is too long to fit a title
function shortBrand(brand) {
  const words = clean(String(brand || '').split(/[(,]/)[0])
    .replace(/\b(pvt|private|ltd|limited|llp|inc|industries|chemicals|pesticides|sciences?|crop\s+care|plant)\b\.?/gi, ' ')
    .replace(/(\S)\s+india\b/gi, '$1 ')
    .replace(/\s+/g, ' ').trim();
  return words.length <= 20 ? words : '';
}
// What kind of product it is, from its category: "Herbicide / Weedicide" is "Herbicide", "Plant
// Growth Regulators(PGR)" is "Plant Growth Regulator", "fertilizer" is "Fertilizer"
function kindOf(category) {
  let kind = clean(String(category || '').split(/[/(]/)[0]);
  if (kind === kind.toLowerCase()) kind = kind.replace(/\b\w/g, (c) => c.toUpperCase());
  return kind.includes(' ') ? kind.replace(/([^s])s$/, '$1') : kind;
}
// A product's title in Google when it has none of its own (the product form): the brand before
// its name and the kind after it, each when the name does not say it already, then its first
// other name (or else the active ingredient its description gives), as long as Google shows the
// whole title (70 characters); a part that does not fit is left out ("Syngenta CURACRON
// Insecticide (Profenofos 50% EC) – Kurinji Agro")
function productTitle(p, titled) {
  const proper = (text) => (text === text.toLowerCase() ? text.replace(/(^|\s)(\S)/g, (m, space, c) => space + c.toUpperCase()) : text);
  const name = proper(clean(p.name));
  const says = (words) => words.toLowerCase().split(/\s+/).some((w) => w.length > 2 && name.toLowerCase().includes(w));
  const brand = proper(shortBrand(p.brand));
  const kind = kindOf(p.category_name);
  const branded = [brand && !says(brand) ? brand : '', name].filter(Boolean).join(' ');
  const full = [branded, kind && !says(kind) ? kind : ''].filter(Boolean).join(' ');
  const other = Names.typedNames(p)[0] || Names.ingredientOf(p);
  const withOther = (text) => (other && !text.toLowerCase().includes(other.toLowerCase()) ? `${text} (${other})` : '');
  // Too long with everything: the other name is searched for more than the kind, so the kind goes first
  return [withOther(full), withOther(branded), full, withOther(name)].filter(Boolean).map(titled).find((t) => t.length <= 70) || titled(name);
}

// `url` is the page's path with its query ("/shop?category=spices"). Returns the page's title,
// tags for the <head> and the HTTP status (404 for a page or product that does not exist); with
// `content`, also the page's words, pictures and links as plain HTML (`html`, see pageHtml).
async function describe(req, store, url, { content = false } = {}) {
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
    // What the page shows, for pageHtml (only worked out when asked for)
    body: null,
  };
  const currency = settings.currency || 'INR';
  const tops = categories.filter((c) => !c.parent_id);
  const categoryHref = (c) => `/shop?category=${encodeURIComponent(c.slug)}`;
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
    // The first slide of the banner is the first thing seen: asked for with the page as sent (in the app it is already on its way)
    if (content) {
      const [slide] = await Banner.listActive(store);
      if (slide && slide.image) page.preload = firstPicture(slide.image, PHOTO.home[store] || 'hero');
    }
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
    if (content) {
      const products = await Product.listPublic({ store, limit: 60 });
      page.body = {
        h1: name, lead: clean(settings.tagline),
        sections: [
          tops.length && { title: 'Shop by category', links: tops.map((c) => [c.name, categoryHref(c)]) },
          products.length && { title: 'Our products', products },
        ],
      };
    }
  } else if (pathOnly === '/shop') {
    const q = clean(searchParams.get('q'));
    const slug = searchParams.get('category');
    const brandName = clean(searchParams.get('brand'));
    if (q) {
      // Search results change all the time: shown, not listed
      Object.assign(page, { index: false, title: titled(`Search results for “${q}”`), description: `Products at ${name} matching “${q}”.` });
      page.canonical = `${base}/shop?q=${encodeURIComponent(q)}`;
    } else if (slug && slug.includes(',')) {
      // Several categories ticked together: shown, not listed (each category has its own page)
      const picked = [...new Set(slug.split(',').map((s) => s.trim()))].map((s) => categories.find((c) => c.slug === s)).filter(Boolean);
      if (!picked.length) return finish(notFound());
      const names = and(picked.map((c) => c.name));
      Object.assign(page, { index: false, title: titled(names), description: clip(`${names} from ${name}.`) });
      page.canonical = `${base}/shop`;
      if (content) page.body = { crumbs: [[name, '/'], ['All products', '/shop'], [names]], h1: names, lead: page.description, sections: [{ products: await Product.listPublic({ store, category: slug }) }] };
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
      const inside = categories.filter((c) => c.parent_id === category.id);
      page.body = {
        crumbs: [[name, '/'], ...(parent ? [[parent.name, categoryHref(parent)]] : []), [category.name]],
        h1: category.name, lead: clean(category.seo_description) || page.description,
        sections: [
          inside.length && { title: `Inside ${category.name}`, links: inside.map((c) => [c.name, categoryHref(c)]) },
          { title: products.length ? `${category.name} products` : `No ${category.name} products for now`, products },
        ],
      };
    } else if (brandName) {
      page.title = titled(brandName);
      page.description = `${brandName} products at ${name}.`;
      page.canonical = `${base}/shop?brand=${encodeURIComponent(brandName)}`;
      if (content) page.body = { crumbs: [[name, '/'], ['All products', '/shop'], [brandName]], h1: brandName, lead: page.description, sections: [{ products: await Product.listPublic({ store, brand: brandName }) }] };
    } else {
      page.title = titled('All products');
      page.description = clip(`Shop all products at ${name}${topNames.length ? `: ${and(topNames)}` : ''}.`);
      if (content) page.body = { crumbs: [[name, '/'], ['All products']], h1: 'All products', lead: page.description, sections: [{ products: await Product.listPublic({ store }) }] };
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
    const images = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean).map((image) => photo(base, image));
    // Without a title of its own: its brand, name, kind and first other name, as fit (productTitle)
    const others = otherNamesOf(p);
    const named = productTitle(p, titled);
    // Its own title and description for Google (the product form), else its name and description
    Object.assign(page, {
      // Link previews show the JPEG copy of the main photo, once a panel has made it (apps do not all show WebP)
      type: 'product', title: clean(p.seo_title) || named, image: (Product.sharePicture(p) ? photo(base, Product.sharePicture(p)) : images[0]) || '', imageAlt: p.name,
      description: clean(p.seo_description) || clip(plainDescription(p.description)) || `Buy ${p.name} online from ${name}.`,
      canonical: `${base}/product/${encodeURIComponent(p.slug)}`,
    });
    page.extra.push(['product:price:amount', price], ['product:price:currency', currency]);
    const firstPhoto = (p.images && p.images.length ? p.images : [p.image]).find(Boolean);
    if (content && firstPhoto) page.preload = firstPicture(firstPhoto, 'gallery');
    const availability = bought.stock > 0 ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock';
    // Delivery, when its charge is known (knownDelivery) and the same for each size the offer is for
    const charges = [...new Set((sizes.length > 1 && !chosen ? sizes.map((size) => Product.inSize(p, size.id)) : [bought]).map((one) => knownDelivery(settings, one)))];
    const shipping = charges.length === 1 && charges[0] !== null ? { shippingDetails: shippingTo(charges[0], currency) } : {};
    // Several pack sizes: the range of their prices; otherwise (or for the size linked to) the one price
    const offers = sizes.length > 1 && !chosen
      ? {
        '@type': 'AggregateOffer', url: page.canonical, priceCurrency: currency, offerCount: sizes.length, availability,
        lowPrice: (Math.min(...sizes.map((s) => s.price)) / 100).toFixed(2), highPrice: (Math.max(...sizes.map((s) => s.price)) / 100).toFixed(2),
        ...shipping, hasMerchantReturnPolicy: returnPolicy(base),
      }
      : { '@type': 'Offer', url: page.canonical, priceCurrency: currency, price, availability, itemCondition: 'https://schema.org/NewCondition', seller: { '@type': 'Organization', name }, ...shipping, hasMerchantReturnPolicy: returnPolicy(base) };
    page.jsonld.push({
      '@context': 'https://schema.org', '@type': 'Product', name: p.name, ...(others.length ? { alternateName: others } : {}),
      description: plainDescription(p.description) || page.description,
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
    if (content) {
      // Others from its category, so search engines also find their way from one product to the next
      const more = p.category_slug ? (await Product.listPublic({ store, category: p.category_slug, limit: 13 })).filter((other) => other.id !== p.id).slice(0, 12) : [];
      page.body = {
        crumbs: [[name, '/'], ...(p.category_slug ? [[p.category_name, `/shop?category=${encodeURIComponent(p.category_slug)}`]] : []), [p.name]],
        h1: p.name, product: { ...p, others }, sections: [more.length && { title: `More ${p.category_name || 'products'}`, products: more }],
      };
    }
  } else if (PAGES[pathOnly]) {
    page.title = titled(PAGES[pathOnly]);
    page.description = clip(pathOnly === '/about'
      ? `About ${name}. ${clean(settings.tagline)}`
      : ABOUT_PAGE[pathOnly] ? ABOUT_PAGE[pathOnly](name) : `Every category at ${name}: ${and(topNames)}.`);
    page.body = {
      crumbs: [[name, '/'], [PAGES[pathOnly]]], h1: PAGES[pathOnly], lead: page.description,
      // Every category, with those inside each
      sections: pathOnly === '/categories' ? tops.map((top) => ({
        title: top.name, href: categoryHref(top), links: categories.filter((c) => c.parent_id === top.id).map((c) => [c.name, categoryHref(c)]),
      })) : [],
    };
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
    const described = { status: done.status, title: done.title, tags: tagsFor(done) };
    // Pages kept out of search (not found, search results, a shopper's own) have no words to read
    if (content && done.index && done.body) described.html = pageHtml(done.body, { name, tops, currency, settings, categoryHref });
    return described;
  }
}

// ---- The page's words in the page as sent ----
// The app draws each page in the browser. Search engines read the page as it is sent first (and
// some read only that), so it also carries a plain copy of what the page shows: its heading, words,
// prices, pictures and links. It sits in the app's box under the loading screen, and the app
// replaces it as it starts (React empties #root), so visitors see the app as before; a search
// engine, or a browser without scripts, finds the same words and links.

const esc = attr;
function money(minor, currency) {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency }).format(minor / 100);
  } catch {
    return `${currency} ${(minor / 100).toFixed(2)}`;
  }
}
const linkList = (links) => `<ul>${links.map(([label, href]) => `<li><a href="${esc(href)}">${esc(label)}</a></li>`).join('')}</ul>`;
// A smaller copy (search engines are given the photo's own address in the product data and
// sitemap): the one the app shows in its place, as `kind` (config/photo-sizes.json), so a phone
// loads it once, not once for these words and again for the app
const picture = (image, alt, size, kind, eager) => (image
  ? `<img src="${esc(sizedPhoto(image, 640))}" srcset="${esc(srcsetOf(image))}" sizes="${esc(PHOTO.sizes[kind])}" alt="${esc(alt)}" width="${size}" height="${size}"${eager ? ' fetchpriority="high"' : ' loading="lazy"'}>`
  : '');

const STYLE = '.seo-page{max-width:1100px;margin:0 auto;padding:24px 16px 48px;font:16px/1.6 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#2b2630}'
  + '.seo-page img{max-width:100%;height:auto;border-radius:8px}.seo-page ul.products{list-style:none;padding:0;display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(170px,1fr))}'
  + '.seo-page ul.products a{display:block;font-weight:600}.seo-page nav ul{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:6px 18px}.seo-page ol{list-style:none;padding:0;display:flex;flex-wrap:wrap;gap:8px}'
  + '.seo-page ol li+li::before{content:"›";margin-right:8px}.seo-page .photos{display:flex;flex-wrap:wrap;gap:12px}';

function pageHtml(body, { name, tops, currency, settings, categoryHref }) {
  const priceOf = (p) => `${(p.variants || []).length > 1 ? 'From ' : ''}${money(p.price, currency)}`;
  const productList = (products) => `<ul class="products">${products.map((p) => `<li><a href="/product/${esc(encodeURIComponent(p.slug))}">${picture(p.image, p.name, 200, 'card')}<span>${esc(p.name)}</span></a>`
    + `${otherNamesOf(p).length ? `<small>${esc(otherNamesOf(p).join(', '))}</small><br>` : ''}<span>${esc(priceOf(p))}</span></li>`).join('')}</ul>`;
  const parts = [];
  if (body.crumbs) {
    parts.push(`<nav aria-label="Breadcrumb"><ol>${body.crumbs.map(([label, href]) => `<li>${href ? `<a href="${esc(href)}">${esc(label)}</a>` : esc(label)}</li>`).join('')}</ol></nav>`);
  }
  parts.push(`<h1>${esc(body.h1)}</h1>`);
  const p = body.product;
  if (p) {
    const photos = (p.images && p.images.length ? p.images : [p.image]).filter(Boolean).slice(0, 4);
    const sizes = p.variants || [];
    parts.push(
      p.others.length ? `<p>Also called: ${esc(p.others.join(', '))}</p>` : '',
      p.brand ? `<p>Brand: ${esc(p.brand)}</p>` : '',
      p.rating_count > 0 && p.rating ? `<p>Rated ${esc(String(p.rating))} out of 5 by ${p.rating_count} ${p.rating_count === 1 ? 'buyer' : 'buyers'}</p>` : '',
      photos.length ? `<div class="photos">${photos.map((image, i) => picture(image, i ? `${p.name}, photo ${i + 1}` : p.name, i ? 160 : 480, i ? 'thumb' : 'gallery', !i)).join('')}</div>` : '',
      sizes.length
        ? `<h2>Pack sizes and prices</h2><ul>${sizes.map((size) => `<li>${esc(size.label)}: ${esc(money(size.price, currency))}${size.stock > 0 ? '' : ' (out of stock)'}</li>`).join('')}</ul>`
        : `<p>Price: ${esc(money(p.price, currency))}${p.unit ? ` for ${esc(p.unit)}` : ''}${p.stock > 0 ? ', in stock' : ', out of stock'}</p>`,
      p.description ? `<h2>About ${esc(p.name)}</h2>${descriptionHtml(p.description)}` : '',
    );
  }
  if (body.lead) parts.push(`<p>${esc(body.lead)}</p>`);
  for (const section of (body.sections || []).filter(Boolean)) {
    if (section.title) parts.push(`<h2>${section.href ? `<a href="${esc(section.href)}">${esc(section.title)}</a>` : esc(section.title)}</h2>`);
    if (section.links && section.links.length) parts.push(linkList(section.links));
    if (section.products && section.products.length) parts.push(productList(section.products));
  }
  const phone = clean(settings.contact_phone);
  const email = clean(settings.contact_email);
  return [
    '<div class="seo-page" data-seo-page>',
    `<style>${STYLE}</style>`,
    `<header><p><a href="/"><strong>${esc(name)}</strong></a></p><nav aria-label="Categories">${linkList([['All products', '/shop'], ...tops.map((c) => [c.name, categoryHref(c)]), ['About us', '/about']])}</nav></header>`,
    `<main>${parts.filter(Boolean).join('')}</main>`,
    `<footer><nav aria-label="Policies">${linkList(Object.entries(PAGES).map(([href, label]) => [label, href]))}</nav>`,
    phone || email ? `<p>${[phone && `Phone: ${esc(phone)}`, email && `Email: <a href="mailto:${esc(email)}">${esc(email)}</a>`].filter(Boolean).join(' · ')}</p>` : '',
    `<p>© ${new Date().getFullYear()} ${esc(name)}</p></footer>`,
    '</div>',
  ].join('');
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
    page.preload && ['link', { rel: 'preload', as: 'image', ...page.preload, fetchpriority: 'high' }],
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

// The built page (frontend/dist/<shop>/index.html) with this page's title and tags in its <head>,
// and its words (`html`) at the end of the app's box, after the loading screen
function inject(shell, described) {
  const head = [`<title>${attr(described.title)}</title>`, ...described.tags.map(tagHtml)].join('\n    ');
  const page = shell.replace(/<title>[\s\S]*?<\/title>/, () => head);
  if (!described.html) return page;
  // The app's box is the last element before </body>: its closing tag is the last </div> there
  return page.replace(/<\/div>(\s*)<\/body>/, (all, space) => `${described.html}</div>${space}</body>`);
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
  // Delivery for one of the item, when known (knownDelivery). Below the free-delivery amount with
  // live courier rates it depends on the PIN code: set on each platform instead.
  const delivery = (product) => { const paise = knownDelivery(settings, product); return paise === null ? null : amount(paise); };
  // The free-delivery amount the admin sets, for the products that can be delivered free
  // (none with free delivery on every order: each item says its delivery is free)
  const freeFrom = settings.free_shipping_over > 0 && !settings.free_delivery_all ? amount(settings.free_shipping_over) : null;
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
      // Google weighs the free-delivery amount against <g:price>, the MRP when it sells below it:
      // left out where the MRP reaches the amount and the price it sells at does not
      const freeFromShown = !p.no_free_delivery && !(reduced && one.mrp >= settings.free_shipping_over && one.price < settings.free_shipping_over) ? freeFrom : null;
      items.push([
        '    <item>',
        field('id', one.sku || (size ? `${p.id}-${size.id}` : String(p.id))),
        field('title', clip(size ? `${p.name} – ${size.label}` : p.name, 150)),
        // Its other names at the end, so a search in Tamil or by a local name finds it too
        field('description', `${plainDescription(p.description) || `${p.name} from ${name}.`}${otherNamesOf(p).length ? ` Also called: ${otherNamesOf(p).join(', ')}.` : ''}`.slice(0, 5000)),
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
        freeFromShown && `      <g:free_shipping_threshold>\n        <g:country>IN</g:country>\n        <g:price_threshold>${xml(freeFromShown)}</g:price_threshold>\n      </g:free_shipping_threshold>`,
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

module.exports = { describe, inject, shell, robots, sitemap, productFeed, clip, home, productTitle };
