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
const { URLS, STORES, localUrls } = require('./src/config/sites');

async function start() {
  // The database first: everything else reads from it
  try {
    await connect();
  } catch (err) {
    console.error(`Could not connect to MongoDB (MONGODB_URI in backend/.env): ${err.message}`);
    process.exit(1);
  }
  await require('./src/config/bootstrap')();

  const { app, DIST_DIR, APPS } = require('./src/app');
  const payments = require('./src/services/paymentService');
  const port = Number(process.env.PORT) || 3000;
  // Orders not paid within 15 minutes are checked with the payment gateway and cancelled, every
  // minute (UNPAID_CHECK_SECONDS: more often, for the tests)
  require('./src/services/orderService').watchUnpaid(Number(process.env.UNPAID_CHECK_SECONDS) || 60);
  app.listen(port, () => {
    console.log(`Server running on port ${port}  (payments: ${payments.PROVIDER}, database: MongoDB)`);
    const local = localUrls(port);
    for (const [site, url] of Object.entries(URLS)) console.log(`  ${site.padEnd(6)} ${url.padEnd(34)} locally: ${local[site]}`);
    if (payments.PROVIDER === 'mock') console.warn('PAYMENT_PROVIDER=mock: test payments only, no real money is collected.');
    // Each shop takes payments with its own keys or the shared ones (paymentService)
    for (const store of STORES) payments.configError(store).then((problem) => { if (problem) console.warn(`Payments are not configured in the ${store} shop: ${problem}`); }).catch(() => {});
    const missing = APPS.filter((name) => !fs.existsSync(path.join(DIST_DIR, name, 'index.html')));
    if (missing.length) console.warn(`Not built yet: ${missing.join(', ')}. Run "npm run build", or use "npm run dev" for development.`);
  });
}

start();
