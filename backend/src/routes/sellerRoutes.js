// /api/seller — the seller panel. Everything except login and logout needs a signed-in seller.
const express = require('express');
const { requireSeller } = require('../middleware/auth');
const { sellerLoginLimiter } = require('../middleware/rateLimit');
const { uploadImages } = require('../middleware/upload');
const seller = require('../controllers/sellerController');

const router = express.Router();

router.post('/login', sellerLoginLimiter, seller.login);
router.post('/register', sellerLoginLimiter, seller.register);
router.post('/logout', seller.logout);

router.use(requireSeller);

router.get('/me', seller.me);
router.put('/password', seller.changePassword);
router.get('/dashboard', seller.dashboard);

router.get('/products', seller.products);
router.get('/products/:id', seller.product);
router.post('/products', uploadImages, seller.createProduct);
router.put('/products/:id', uploadImages, seller.updateProduct);
router.delete('/products/:id', seller.removeProduct);

router.get('/orders', seller.orders);
router.put('/orders/:id/status', seller.setOrderStatus);

router.get('/earnings', seller.earnings);

module.exports = router;
