// /api — public storefront, checkout and orders
const express = require('express');
const { requireCustomer } = require('../middleware/auth');
const { enquiryLimiter } = require('../middleware/rateLimit');
const store = require('../controllers/storeController');
const orders = require('../controllers/orderController');
const reviews = require('../controllers/reviewController');
const enquiries = require('../controllers/enquiryController');
const payments = require('../services/paymentService');

const router = express.Router();

router.get('/store', store.store);
router.get('/products', store.products);
router.get('/brands', store.brands);
router.get('/products/:slug', store.product);
// Reviews: anyone can read the approved ones; buyers write theirs from their account
router.get('/products/:slug/reviews', reviews.list);
router.get('/reviews', reviews.latest);
// A bulk enquiry about a product (anyone, signed in or not)
router.post('/enquiries', enquiryLimiter, enquiries.create);
router.post('/cart', store.priceCart);
router.get('/shipping/check', store.checkPincode);
// The town and state of a PIN code, for the address forms
router.get('/pincodes/:pincode', store.pincode);
// The unsubscribe link of offer emails (no sign-in: the link is signed)
router.post('/unsubscribe', require('../controllers/accountController').unsubscribe);

// Paying requires a signed-in customer
router.post('/checkout', requireCustomer, orders.checkout);
router.get('/orders/:token', orders.show);
router.get('/orders/:token/track', orders.track);
router.post('/orders/:token/pay', requireCustomer, orders.pay);

if (payments.PROVIDER === 'mock') router.post('/pay/mock/:token', orders.mockPay);

module.exports = router;
