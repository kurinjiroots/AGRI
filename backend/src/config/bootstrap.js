// First-run setup: default settings, the first admin account and a sample catalogue.
const bcrypt = require('bcryptjs');
const { db } = require('./db');
const Setting = require('../models/settingModel');
const Admin = require('../models/adminModel');
const Banner = require('../models/bannerModel');

module.exports = function bootstrap() {
  Setting.ensureDefaults();

  // The admin account named in .env is created if it does not exist yet. An account that
  // already exists is left alone, so a password changed in the admin panel is never reset.
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (email && process.env.ADMIN_PASSWORD) {
    if (!Admin.findByEmail(email)) {
      Admin.create(email, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12));
      console.log(`Admin account created for ${email}`);
    }
  } else if (Admin.count() === 0) {
    console.warn('No admin account exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env and restart.');
  }

  // The home page starts with one banner. On a store that had the earlier single banner,
  // its text and photo are carried over. Runs once, so deleting every banner stays deleted.
  if (!Setting.get('banners_ready')) {
    if (Banner.count('agro') === 0) {
      const store = Setting.all('agro');
      const old = (key, fallback) => Setting.get(`banner_${key}`) ?? fallback;
      Banner.create({
        image: old('image', ''),
        badge: old('badge', 'Trusted farm supplies'),
        title: old('title', '') || store.store_name,
        text: old('text', '') || store.tagline,
        points: old('points', 'Fast delivery to your door\nSeeds, fertilizers, tools and feed in one place\nSecure card payment and order tracking'),
        button_text: old('button_text', 'Shop all products'),
        button_link: old('button_link', '/shop'),
        button2_text: old('button2_text', ''),
        button2_link: old('button2_link', ''),
        active: 1,
      });
    }
    Setting.set('banners_ready', '1');
  }

  // The Hills shop starts with a banner of its own. Runs once, like the one above.
  if (!Setting.get('hills_banners_ready')) {
    if (Banner.count('hills') === 0) {
      const hills = Setting.all('hills');
      Banner.create({
        image: '', badge: 'From the hills', title: hills.store_name, text: hills.tagline,
        points: 'Grown and made in the hills\nFresh from the farm to your door\nSecure payment and order tracking',
        button_text: 'Shop all products', button_link: '/shop', button2_text: '', button2_link: '', active: 1,
      }, 'hills');
    }
    Setting.set('hills_banners_ready', '1');
  }

  // The hills shop was first called "Agrinanban Hills" and is now Kurinji Roots. A name and
  // starter banner still as first given are renamed; anything the admin changed is left alone.
  if (!Setting.get('hills_named_kurinji')) {
    if (Setting.get('store_name', 'hills') === 'Agrinanban Hills') Setting.set('store_name', 'Kurinji Roots', 'hills');
    db.prepare("UPDATE banners SET title = 'Kurinji Roots' WHERE store = 'hills' AND title = 'Agrinanban Hills'").run();
    Setting.set('hills_named_kurinji', '1');
  }

  // Sample catalogue so a fresh install is not empty. Runs once.
  if (!Setting.get('seeded')) {
    require('./seed')(db);
    Setting.set('seeded', '1');
  }
};
