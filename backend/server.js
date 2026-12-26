require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const fs = require('fs');
const path = require('path');

if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET is not set. Copy backend/.env.example to backend/.env and fill it in.');
  process.exit(1);
}
if (!process.env.MONGODB_URI) {
  console.error('MONGODB_URI is not set. Add the address of your MongoDB database to backend/.env (see .env.example).');
  process.exit(1);
}

const { connect } = require('./src/config/db');
const { URLS, SHOP, SHOPS, localUrls } = require('./src/config/sites');
const { importShop, unauthorized, scrub } = require('./src/config/importShop');

// The live server runs one shop (SHOP); a computer the store is developed on, and the tests, both
async function start() {
  // A shop's database filled once from the one both shops shared (IMPORT_FROM, config/importShop.js)
  if (process.env.IMPORT_FROM) {
    if (!SHOP) {
      console.error('IMPORT_FROM is set but SHOP is not: say in backend/.env which shop this app runs (agro or hills).');
      process.exit(1);
    }
    try {
      const result = await importShop({ shop: SHOP });
      if (result.made) {
        const counts = Object.entries(result.made).filter(([, n]) => n).map(([name, n]) => `${n} ${name}`).join(', ');
        console.log(`The ${SHOP} shop's database (${result.to}) is filled from ${result.from}, which is left as it was: ${counts || 'nothing to copy'}`);
        for (const note of result.notes) console.log(`  (${note})`);
      }
    } catch (err) {
      const why = unauthorized(err)
        ? 'the database user in MONGODB_URI or IMPORT_FROM may not use one of the two databases (it needs readWrite on its own and read on the other; DEPLOY.md)'
        : scrub(err.message);
      console.error(`Could not fill the ${SHOP} shop's database from IMPORT_FROM: ${why}`);
      process.exit(1);
    }
  }
  // The database first: everything else reads from it
  try {
    await connect();
  } catch (err) {
    console.error(`Could not connect to MongoDB (MONGODB_URI in backend/.env): ${scrub(err.message)}`);
    process.exit(1);
  }
  await require('./src/config/bootstrap')();

  const { app, DIST_DIR, APPS } = require('./src/app');
  const payments = require('./src/services/paymentService');
  // Orders not paid within 15 minutes are checked with the payment gateway and cancelled, every
  // minute (UNPAID_CHECK_SECONDS: more often, for the tests)
  require('./src/services/orderService').watchUnpaid(Number(process.env.UNPAID_CHECK_SECONDS) || 60);
  // Reminders of carts and wishlists left behind, looked for every 10 minutes (REMINDER_CHECK_SECONDS:
  // more often, for the tests)
  require('./src/services/reminderService').watch(Number(process.env.REMINDER_CHECK_SECONDS) || 600);
  // Parcels sent with Delhivery or Shadowfax asked about every 30 minutes: an order they have
  // delivered is marked delivered (TRACKING_CHECK_SECONDS: more or less often)
  require('./src/services/trackingService').watch(Number(process.env.TRACKING_CHECK_SECONDS) || 1800);
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Server running on port ${port}  (payments: ${payments.PROVIDER}, database: MongoDB${SHOP ? `, the ${SHOP} shop only` : ''})`);
    const local = localUrls(port);
    for (const [site, url] of Object.entries(URLS)) console.log(`  ${site.padEnd(6)} ${url.padEnd(34)} locally: ${local[site]}`);
    if (payments.PROVIDER === 'mock') console.warn('PAYMENT_PROVIDER=mock: test payments only, no real money is collected.');
    // Each shop takes payments with its own keys or the shared ones (paymentService)
    for (const store of SHOPS) payments.configError(store).then((problem) => { if (problem) console.warn(`Payments are not configured in the ${store} shop: ${problem}`); }).catch(() => {});
    const missing = APPS.filter((name) => !fs.existsSync(path.join(DIST_DIR, name, 'index.html')));
    if (missing.length) console.warn(`Not built yet: ${missing.join(', ')}. Run "npm run build", or use "npm run dev" for development.`);
  });
}

start();
