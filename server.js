require('dotenv').config();

const fs = require('fs');
const path = require('path');
const express = require('express');
const helmet = require('helmet');
const cookieSession = require('cookie-session');

if (!process.env.SESSION_SECRET) {
  console.error('SESSION_SECRET is not set. Copy .env.example to .env and fill it in.');
  process.exit(1);
}

const { UPLOAD_DIR } = require('./src/db');
const payments = require('./src/payments');
const orders = require('./src/orders');

const app = express();
const isProd = process.env.NODE_ENV === 'production';
const CLIENT_DIR = path.join(__dirname, 'client', 'dist');

// Behind a reverse proxy in production, so secure cookies and req.protocol work
if (isProd) app.set('trust proxy', 1);

app.use(helmet({
  contentSecurityPolicy: {
    directives: { 'img-src': ["'self'", 'data:', 'blob:'], 'upgrade-insecure-requests': null },
  },
}));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d', fallthrough: false }));
app.use(express.json({ limit: '100kb' }));
app.use(cookieSession({
  name: 'session',
  keys: [process.env.SESSION_SECRET],
  httpOnly: true,
  sameSite: 'lax',
  secure: isProd,
  maxAge: 7 * 24 * 60 * 60 * 1000,
}));

// Payment provider notifications. The body is only used to find the order; the payment
// itself is confirmed with the provider before anything is marked paid.
app.post('/webhooks/payment', async (req, res) => {
  const order = orders.getOrderByToken(payments.tokenFromWebhook(req.body));
  if (order) await orders.refreshPayment(order);
  res.json({ received: true });
});

// Browsers cannot add this header to a cross-site request without CORS approval,
// so requiring it blocks cross-site request forgery against the API.
app.use('/api', (req, res, next) => {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method) || req.get('x-requested-with') === 'fetch') return next();
  res.status(403).json({ error: 'Forbidden' });
});

app.use('/api/admin', require('./src/adminApi'));
app.use('/api/account', require('./src/accountApi').router);
app.use('/api', require('./src/api'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Not found' }));

// Built React app; every other URL is handled by the client-side router
if (fs.existsSync(CLIENT_DIR)) {
  app.use(express.static(CLIENT_DIR, { index: false, maxAge: isProd ? '1d' : 0 }));
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    res.set('Cache-Control', 'no-cache').sendFile(path.join(CLIENT_DIR, 'index.html'));
  });
}

app.use((err, req, res, next) => {
  const status = err.status || err.statusCode || 500;
  if (status >= 500) console.error(err);
  res.status(status).json({ error: status >= 500 ? 'Something went wrong. Please try again.' : 'Invalid request' });
});

const port = Number(process.env.PORT) || 3000;
app.listen(port, () => {
  console.log(`Store running at http://localhost:${port}  (payments: ${payments.PROVIDER})`);
  if (payments.PROVIDER === 'mock') console.warn('PAYMENT_PROVIDER=mock: test payments only, no real money is collected.');
  if (payments.configError()) console.warn(`Payments are not configured: ${payments.configError()}`);
  if (!fs.existsSync(CLIENT_DIR)) console.warn('client/dist not found. Run "npm run build", or use "npm run dev" for development.');
});
