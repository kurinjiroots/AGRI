require('dotenv').config({ path: require('path').join(__dirname, '.env') });

const fs = require('fs');

if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET is not set. Copy backend/.env.example to backend/.env and fill it in.');
  process.exit(1);
}

require('./src/config/bootstrap')();
const path = require('path');
const { app, DIST_DIR, APPS } = require('./src/app');
const { URLS } = require('./src/config/sites');
const payments = require('./src/services/paymentService');

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Server running on port ${port}  (payments: ${payments.PROVIDER})`);
  for (const [site, url] of Object.entries(URLS)) console.log(`  ${site.padEnd(6)} ${url}   (locally: http://${site}.localhost:${port})`);
  if (payments.PROVIDER === 'mock') console.warn('PAYMENT_PROVIDER=mock: test payments only, no real money is collected.');
  if (payments.configError()) console.warn(`Payments are not configured: ${payments.configError()}`);
  const missing = APPS.filter((name) => !fs.existsSync(path.join(DIST_DIR, name, 'index.html')));
  if (missing.length) console.warn(`Not built yet: ${missing.join(', ')}. Run "npm run build", or use "npm run dev" for development.`);
});
