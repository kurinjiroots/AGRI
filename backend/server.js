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
const { SEPARATE, MARK } = require('./src/config/separate');

// Both shops in one app on one database (a computer the store is developed on, the tests), or one
// shop's app on its own database (SHOP), started by src/front.js when the shops run apart
async function start() {
  // The database first: everything else reads from it
  try {
    await connect();
  } catch (err) {
    console.error(`Could not connect to MongoDB (MONGODB_URI in backend/.env): ${err.message}`);
    process.exit(1);
  }
  // A shop's app runs only on its own database once it is made (config/separate.js, by src/front.js)
  if (SHOP && !(await require('./src/models/settingModel').get(MARK))) {
    console.error(`The ${SHOP} shop's own database is not made yet. Start the server with SEPARATE_SHOPS=1 (src/front.js), which makes it.`);
    process.exit(1);
  }
  await require('./src/config/bootstrap')();

  const { app, DIST_DIR, APPS } = require('./src/app');
  const payments = require('./src/services/paymentService');
  // Orders not paid within 15 minutes are checked with the payment gateway and cancelled, every
  // minute (UNPAID_CHECK_SECONDS: more often, for the tests)
  require('./src/services/orderService').watchUnpaid(Number(process.env.UNPAID_CHECK_SECONDS) || 60);
  const started = () => {
    if (payments.PROVIDER === 'mock') console.warn('PAYMENT_PROVIDER=mock: test payments only, no real money is collected.');
    // Each shop takes payments with its own keys or the shared ones (paymentService)
    for (const store of SHOPS) payments.configError(store).then((problem) => { if (problem) console.warn(`Payments are not configured in the ${store} shop: ${problem}`); }).catch(() => {});
    const missing = APPS.filter((name) => !fs.existsSync(path.join(DIST_DIR, name, 'index.html')));
    if (missing.length) console.warn(`Not built yet: ${missing.join(', ')}. Run "npm run build", or use "npm run dev" for development.`);
  };

  if (SHOP && typeof process.send === 'function') {
    // Started by src/front.js: on a port of its own that only this computer reaches, told to the
    // front, which passes the shop's visits on to it. Stops when the front does.
    process.on('disconnect', () => process.exit(0));
    const server = app.listen(0, '127.0.0.1', () => {
      console.log(`The ${SHOP} shop's app is running on its own database (payments: ${payments.PROVIDER})`);
      process.send({ ready: server.address().port });
      started();
    });
    return;
  }
  const port = Number(process.env.PORT) || 3000;
  app.listen(port, () => {
    console.log(`Server running on port ${port}  (payments: ${payments.PROVIDER}, database: MongoDB${SHOP ? `, the ${SHOP} shop only` : ''})`);
    const local = localUrls(port);
    for (const [site, url] of Object.entries(URLS)) console.log(`  ${site.padEnd(6)} ${url.padEnd(34)} locally: ${local[site]}`);
    started();
  });
}

// SEPARATE_SHOPS=1 (the live server): each shop as an app of its own, behind a front that sends each
// visit to its shop's app (src/front.js); if the shops' databases cannot be made, as one app
if (SEPARATE && !SHOP) require('./src/front').start({ fallback: start });
else start();
