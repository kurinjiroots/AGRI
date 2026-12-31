// First-run setup: default settings, the first admin account and the sample catalogues.
// Runs at every start (server.js) once the database is connected; each part only acts once.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { col } = require('./db');
const { SHOP, SHOPS } = require('./sites');
const Setting = require('../models/settingModel');
const Admin = require('../models/adminModel');
const Banner = require('../models/bannerModel');
const Product = require('../models/productModel');
const Seller = require('../models/sellerModel');

// When the store asked for every Kurinji Roots product it had to go (UTC, as created_at is kept)
const HILLS_CLEARED_BEFORE = '2026-12-03 07:40:00';

module.exports = async function bootstrap() {
  await Setting.ensureDefaults();
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();

  // The fresh start before opening (freshStart.js): everything but the banners and settings goes,
  // and the store gets its own admin and seller-panel logins. Once, on the live server and on a
  // computer the store is developed on alike. (An earlier, live-only plan used `fresh_start_done`.)
  // Never in an app that runs one shop (SHOP): its database is that shop's alone (or filled from
  // the shared one long after, config/importShop.js).
  if (!(await Setting.get('store_emptied'))) {
    const gone = SHOP ? null : await require('./freshStart').freshStart(email);
    if (gone) console.log(`Fresh start: deleted ${Object.entries(gone).map(([name, count]) => `${count} ${name}`).join(', ')}; admin and seller-panel logins made`);
    await Setting.set('store_emptied', '1');
  }

  // Each shop has its own customers (customerModel): an account from before then gets its shop
  const placed = await require('../models/customerModel').giveEachAShop();
  if (placed) console.log(`Customers: ${placed} account(s) from before each shop had its own customers given their shop`);
  // Carts and wishlists kept before each had its own time of change (for the reminders)
  await require('../models/customerModel').dateSavedParts();

  // Emails and WhatsApp messages: offers a restart cut short are marked stopped, old log entries go
  await require('../services/notifyService').tidy();
  // Each shop sends from its own mailboxes and WhatsApp number once it has them (else the shared ones)
  for (const shop of SHOPS) {
    const mail = require('../services/mailService').status(shop);
    const chat = require('../services/whatsappService').status(shop);
    const offers = mail.senders.offers;
    const whose = (state) => (state.shopOwn ? 'its own' : 'shared');
    const offersLine = offers.ready ? `registration and offers from ${offers.from}` : `registration and offers off (${offers.error})`;
    console.log(`Notifications (${shop}): email ${mail.mode === 'log' ? 'logged only (MAIL_MODE=log)' : mail.ready ? `${whose(mail)}, orders from ${mail.from}, ${offersLine}` : `off (${mail.error})`}; WhatsApp ${chat.mode === 'log' ? 'logged only (WHATSAPP_MODE=log)' : chat.ready ? `on (${whose(chat)} number)` : 'off (no WhatsApp number in .env)'}`);
    const inbox = require('../services/inboxService').status(shop);
    console.log(`Sales inbox (${shop}): ${inbox.ready ? `${inbox.address} (${whose(inbox)})` : `off (${inbox.error})`}`);
  }

  // The admin account named in .env is created if it does not exist yet, except the one the fresh
  // start replaced (its email is kept as `admin_replaced`). An account that already exists is left
  // alone, so a password changed in the admin panel is never reset. An app that runs one shop (SHOP)
  // has that shop's own logins: there it is made only in a new database, with no admin at all.
  if (email && process.env.ADMIN_PASSWORD) {
    if (!(await Admin.findByEmail(email)) && (await Setting.get('admin_replaced')) !== email && !(SHOP && (await Admin.count()) > 0)) {
      await Admin.create(email, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12));
      console.log(`Admin account created for ${email}`);
    }
  } else if ((await Admin.count()) === 0) {
    console.warn('No admin account exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env and restart.');
  }

  // The home page starts with one banner. On a store that had the earlier single banner,
  // its text and photo are carried over. Runs once, so deleting every banner stays deleted.
  if (!(await Setting.get('banners_ready'))) {
    if (SHOPS.includes('agro') && (await Banner.count('agro')) === 0) {
      const store = await Setting.all('agro');
      const old = async (key, fallback) => (await Setting.get(`banner_${key}`)) ?? fallback;
      await Banner.create({
        image: await old('image', ''),
        badge: await old('badge', 'Trusted farm supplies'),
        title: (await old('title', '')) || store.store_name,
        text: (await old('text', '')) || store.tagline,
        points: await old('points', 'Fast delivery to your door\nSeeds, fertilizers, tools and feed in one place\nSecure card payment and order tracking'),
        button_text: await old('button_text', 'Shop all products'),
        button_link: await old('button_link', '/shop'),
        button2_text: await old('button2_text', ''),
        button2_link: await old('button2_link', ''),
        active: 1,
      });
    }
    await Setting.set('banners_ready', '1');
  }

  // The Kurinji Roots shop ('hills') starts with a banner of its own. Runs once, like the one above.
  if (!(await Setting.get('hills_banners_ready'))) {
    if (SHOPS.includes('hills') && (await Banner.count('hills')) === 0) {
      const hills = await Setting.all('hills');
      await Banner.create({
        image: '', badge: 'From the hills', title: hills.store_name, text: hills.tagline,
        points: 'Grown and made in the hills\nFresh from the farm to your door\nSecure payment and order tracking',
        button_text: 'Shop all products', button_link: '/shop', button2_text: '', button2_link: '', active: 1,
      }, 'hills');
    }
    await Setting.set('hills_banners_ready', '1');
  }

  // The hills shop was first called "Agrinanban Hills" and is now Kurinji Roots. A name and
  // starter banner still as first given are renamed; anything the admin changed is left alone.
  if (!(await Setting.get('hills_named_kurinji'))) {
    if ((await Setting.get('store_name', 'hills')) === 'Agrinanban Hills') await Setting.set('store_name', 'Kurinji Roots', 'hills');
    await col('banners').updateMany({ store: 'hills', title: 'Agrinanban Hills' }, { $set: { title: 'Kurinji Roots' } });
    await Setting.set('hills_named_kurinji', '1');
  }

  // The business is Kurinji Roots, and its farm-supplies shop Kurinji Roots Agro. An Agro shop name
  // or banner title still one of the old ones ("Agrinanban", or the placeholder "Green Harvest")
  // takes the new name; anything the admin chose is left alone. Runs once.
  if (!(await Setting.get('agro_named_kurinji'))) {
    const OLD = ['Agrinanban', 'Green Harvest'];
    if (OLD.includes(await Setting.get('store_name', 'agro'))) await Setting.set('store_name', 'Kurinji Roots Agro', 'agro');
    await col('banners').updateMany({ store: { $in: ['agro', null] }, title: { $in: OLD } }, { $set: { title: 'Kurinji Roots Agro' } });
    await Setting.set('agro_named_kurinji', '1');
  }

  // Other names (the keywords people search for a product by) for the products that had none, or
  // had sentences in their box (asked for on 27 Dec 2026: "IN Both shops Google keyword missing for
  // some products need to add"): those found for each one (productKeywords.js) go into its own Other
  // names box, after any names already typed, its approval left as it is. Runs once, so names
  // changed or emptied in the product form afterwards stay as the shop leaves them.
  if (!(await Setting.get('product_keywords_added'))) {
    const changed = await require('./productKeywords').fillNames(SHOPS);
    if (changed.length) console.log(`Other names added to ${changed.length} product(s): ${changed.join(', ')}`);
    await Setting.set('product_keywords_added', '1');
  }

  // Orders placed while checkout saved no currency (a bug, fixed 2 Dec 2026) get the store's. Their
  // payment can then be confirmed: the check compares the paid currency with the order's.
  for (const store of SHOPS) {
    const { currency } = await Setting.all(store);
    const fixed = await col('orders').updateMany({ $and: [
      // An order from before there were two shops has none: it is Agro's
      { store: store === 'agro' ? { $in: ['agro', null] } : store },
      { $or: [{ currency: null }, { currency: { $exists: false } }] },
    ] }, { $set: { currency } });
    if (fixed.modifiedCount) console.log(`Orders: currency (${currency}) added to ${fixed.modifiedCount} ${store} order(s) that had none`);
  }

  const { seedAgro, refreshAgroSample, refreshAgroBanners, seedHills, addHillsPhotos, clearHillsProducts, addHillsBanner } = require('./seed');

  // Kurinji Roots sells its own range, added in the seller panel (the house account). Every product
  // the shop had when the store asked for them all to go (3 Dec 2026), the sample range included, is
  // deleted once; one that had been ordered is switched off instead (seed.js). Products added since
  // stay. A shop that was never given the sample range (a new install) has nothing to clear.
  if (!(await Setting.get('hills_products_cleared'))) {
    if (SHOPS.includes('hills') && await Setting.get('hills_seeded')) {
      const { deleted, switchedOff } = await clearHillsProducts(HILLS_CLEARED_BEFORE);
      if (deleted || switchedOff) console.log(`Kurinji Roots: ${deleted} earlier product(s) deleted, ${switchedOff} that had been ordered switched off`);
    }
    await Setting.set('hills_products_cleared', '1');
  }

  // Kurinji Roots' own banner design goes first on its home page (seed.js). Runs once, so a slide
  // the admin deletes stays deleted.
  if (!(await Setting.get('hills_banner_design'))) {
    if (SHOPS.includes('hills') && await addHillsBanner(await Setting.all('hills'))) console.log('Kurinji Roots: its banner design added to the home page');
    await Setting.set('hills_banner_design', '1');
  }

  // While developing, Kurinji Roots starts with a sample range of hill spices, tea, coffee and honey
  // (seed.js), so the shop is not empty. Runs once, into an empty shop, and never on a live server
  // (NODE_ENV=production), whose shop has what is added in the seller panel.
  if (process.env.NODE_ENV !== 'production' && !(await Setting.get('hills_seeded'))) {
    if (SHOPS.includes('hills') && await seedHills()) console.log('Kurinji Roots: sample products added');
    await Setting.set('hills_seeded', '1');
  }

  // ...with a photo each (backend/sample-photos). Runs once; a shop seeded before the photos
  // existed gets them here too. Photos the admin removes or replaces later stay as the admin left them.
  if (process.env.NODE_ENV !== 'production' && !(await Setting.get('hills_photos_added'))) {
    const added = SHOPS.includes('hills') ? await addHillsPhotos() : 0;
    if (added) console.log(`Kurinji Roots: ${added} sample photos added`);
    await Setting.set('hills_photos_added', '1');
  }

  // Agro's range (seed.js), so a fresh install is not empty while developing. Runs once, and never
  // on a new live server (NODE_ENV=production), whose Agro shop starts with what the admin adds.
  if (process.env.NODE_ENV !== 'production' && !(await Setting.get('seeded'))) {
    if (SHOPS.includes('agro')) await seedAgro();
    await Setting.set('seeded', '1');
  }

  // An Agro shop that started with the first, thin sample (the live one did) has it brought up to
  // the range: photos, pack sizes, MRP and full details. Only products still exactly as first added
  // change. The first banner slide gets its photo, and a second slide follows. Runs once.
  if (!(await Setting.get('agro_sample_refreshed'))) {
    const { updated, added } = SHOPS.includes('agro') ? await refreshAgroSample() : {};
    const slides = SHOPS.includes('agro') ? await refreshAgroBanners() : 0;
    if (updated || added || slides) console.log(`Kurinji Roots Agro: ${updated} sample products updated, ${added} added, ${slides} banner slide(s) with photos`);
    await Setting.set('agro_sample_refreshed', '1');
  }

  // Each category page's title and description in Google (config/categoryWords.js), into the
  // category's own boxes where the shop has typed nothing; after the sample shops are made, so a
  // fresh install's categories get them too. Runs once, so words changed or emptied in Admin ›
  // Categories afterwards stay as the shop leaves them.
  if (!(await Setting.get('category_words_added'))) {
    const changed = await require('./categoryWords').fillCategories(SHOPS);
    if (changed.length) console.log(`Google words added to ${changed.length} categor${changed.length === 1 ? 'y' : 'ies'}: ${changed.join(', ')}`);
    await Setting.set('category_words_added', '1');
  }

  // The store's own login to the seller panel: the "house" seller (sellerModel), with which the shop's
  // own products (those of no seller) are added and edited. The admin panel only approves products
  // and switches them on and off. Made once, signing in with the admin's email and password when no
  // seller uses that email; otherwise with a password nobody knows, to be set in Admin → Sellers.
  if (!(await Seller.findHouse())) {
    const admin = email && await Admin.findByEmail(email);
    const login = admin && !(await Seller.findByEmail(email))
      ? { email, hash: admin.password_hash }
      : { email: 'shop@kurinjiroots.com', hash: bcrypt.hashSync(crypto.randomBytes(24).toString('hex'), 12) };
    if (await Seller.findByEmail(login.email)) {
      console.warn('Seller panel: no house account made, as a seller already uses ' + login.email);
    } else {
      const name = (await Setting.get('store_name', SHOP || 'hills')) || 'Kurinji Roots';
      await Seller.create({ name, contact_name: '', email: login.email, commission_rate: 0, approval: 'approved', house: true }, login.hash);
      console.log('Seller panel: house account made for the shop’s own products, signing in as ' + login.email);
    }
  }

  // Each seller sells in the shops the store assigns (sellerModel); those from before get the shops
  // of their products. Changes nothing once every seller has theirs.
  const assigned = await Seller.giveStores();
  if (assigned) console.log(`Sellers: ${assigned} seller(s) from before given the shops they sell in`);

  // Pickup points (pickupModel): each shop's pickup address and each seller's from before become
  // their "Main" point. Makes nothing once every address has one.
  const points = await require('../models/pickupModel').fromSingleAddresses();
  if (points) console.log(`Pickup points: ${points} made from the pickup addresses set before`);

  // Every product has a SKU and a barcode. Products from before they were asked for, and the
  // samples above, get theirs made here (productModel). Products that have them are not touched.
  const coded = await Product.fillMissingCodes();
  if (coded) console.log(`${coded} product(s) given a SKU and barcode`);

  // Every product has its HSN code for the invoice: one without gets its kind's (utils/hsn.js), where
  // that is clear. A code the shop typed is never changed.
  const hsn = await Product.fillMissingHsn();
  if (hsn) console.log(`${hsn} product(s) given the HSN code of their kind`);

  // The Stock page's records were made trying it out (asked for on 31 Dec 2026: "Stock Section remove
  // all data those are sample on both shops"): its loose stock and packing materials, its packings
  // and the whole list of movements go, once (stockModel.clearSamplesOnce). Each product's stock
  // count stays as it is. A new install has nothing to clear, and anything added later stays.
  const cleared = await require('../models/stockModel').clearSamplesOnce();
  if (cleared && (cleared.items || cleared.packings || cleared.moves)) console.log(`Stock: ${cleared.items} stock item(s), ${cleared.packings} packing(s) and ${cleared.moves} movement(s) made while trying it out removed`);
};
