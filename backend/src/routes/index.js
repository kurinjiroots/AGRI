// Everything under /api
const express = require('express');
const csrf = require('../middleware/csrf');
const { loadCustomer } = require('../middleware/auth');
const { onlyOn } = require('../middleware/site');
const { notFound } = require('../middleware/errorHandler');

const router = express.Router();

// Email programs' one-click unsubscribe (List-Unsubscribe-Post) cannot send the header csrf asks
// for; it changes nothing but turning offers off for the customer the signed link names
router.post('/unsubscribe/one-click', require('../controllers/accountController').unsubscribeOneClick);
router.use(csrf);
// The admin API answers only on the admin domain, the seller API only on the seller domain
router.use('/admin', onlyOn('admin'), require('./adminRoutes'));
router.use('/seller', onlyOn('seller'), require('./sellerRoutes'));
router.use(loadCustomer);
router.use('/account', require('./accountRoutes'));
router.use(require('./storeRoutes'));
router.use(notFound);

module.exports = router;
