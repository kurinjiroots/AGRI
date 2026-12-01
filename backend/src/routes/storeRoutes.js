// /api — public storefront, checkout and orders
const express = require('express');
const { requireCustomer } = require('../middleware/auth');
const store = require('../controllers/storeController');
const orders = require('../controllers/orderController');
const payments = require('../services/paymentService');

const router = express.Router();

router.get('/store', store.store);
router.get('/products', store.products);
router.get('/products/:slug', store.product);
router.post('/cart', store.priceCart);
router.get('/shipping/check', store.checkPincode);

// Paying requires a signed-in customer
router.post('/checkout', requireCustomer, orders.checkout);
router.get('/orders/:token', orders.show);
router.get('/orders/:token/track', orders.track);
router.post('/orders/:token/pay', requireCustomer, orders.pay);

if (payments.PROVIDER === 'mock') router.post('/pay/mock/:token', orders.mockPay);

module.exports = router;
