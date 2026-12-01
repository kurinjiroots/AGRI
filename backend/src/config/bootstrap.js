// First-run setup: default settings, the first admin account and a sample catalogue.
// Runs at every start (server.js) once the database is connected; each part only acts once.
const bcrypt = require('bcryptjs');
const { col } = require('./db');
const Setting = require('../models/settingModel');
const Admin = require('../models/adminModel');
const Banner = require('../models/bannerModel');

module.exports = async function bootstrap() {
  await Setting.ensureDefaults();

  // The admin account named in .env is created if it does not exist yet. An account that
  // already exists is left alone, so a password changed in the admin panel is never reset.
  const email = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  if (email && process.env.ADMIN_PASSWORD) {
    if (!(await Admin.findByEmail(email))) {
      await Admin.create(email, bcrypt.hashSync(process.env.ADMIN_PASSWORD, 12));
      console.log(`Admin account created for ${email}`);
    }
  } else if ((await Admin.count()) === 0) {
    console.warn('No admin account exists. Set ADMIN_EMAIL and ADMIN_PASSWORD in .env and restart.');
  }

  // The home page starts with one banner. On a store that had the earlier single banner,
  // its text and photo are carried over. Runs once, so deleting every banner stays deleted.
  if (!(await Setting.get('banners_ready'))) {
    if ((await Banner.count('agro')) === 0) {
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
    if ((await Banner.count('hills')) === 0) {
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

  // Sample catalogue so a fresh install is not empty while developing. Runs once, and never on
  // the live server (NODE_ENV=production), whose shops start with only what the admin adds.
  if (process.env.NODE_ENV !== 'production' && !(await Setting.get('seeded'))) {
    await require('./seed')();
    await Setting.set('seeded', '1');
  }
};
