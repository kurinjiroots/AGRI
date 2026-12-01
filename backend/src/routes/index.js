// Everything under /api
const express = require('express');
const csrf = require('../middleware/csrf');
const { loadCustomer } = require('../middleware/auth');
const { onlyOn } = require('../middleware/site');
const { notFound } = require('../middleware/errorHandler');

const router = express.Router();

router.use(csrf);
// The admin API answers only on the admin domain, the seller API only on the seller domain
router.use('/admin', onlyOn('admin'), require('./adminRoutes'));
router.use('/seller', onlyOn('seller'), require('./sellerRoutes'));
router.use(loadCustomer);
router.use('/account', require('./accountRoutes'));
router.use(require('./storeRoutes'));
router.use(notFound);

module.exports = router;
