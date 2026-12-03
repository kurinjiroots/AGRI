// /api/seller — the seller panel. Everything except login and logout needs a signed-in seller.
// There is no signing up: the store opens seller accounts in the admin panel.
const express = require('express');
const { requireSeller } = require('../middleware/auth');
const { sellerLoginLimiter } = require('../middleware/rateLimit');
const { uploadImages } = require('../middleware/upload');
const seller = require('../controllers/sellerController');

const router = express.Router();

router.post('/login', sellerLoginLimiter, seller.login);
router.post('/logout', seller.logout);

router.use(requireSeller);

router.get('/me', seller.me);
router.put('/password', seller.changePassword);
router.put('/pickup', seller.notHouse, seller.setPickup);
router.get('/pickups', seller.pickups);
router.post('/pickups', seller.notHouse, seller.savePickup);
router.put('/pickups/:id', seller.notHouse, seller.savePickup);
router.delete('/pickups/:id', seller.notHouse, seller.removePickup);
router.get('/dashboard', seller.dashboard);

router.get('/products', seller.products);
router.get('/products/:id', seller.product);
router.post('/products', uploadImages, seller.createProduct);
router.put('/products/:id', uploadImages, seller.updateProduct);
router.delete('/products/:id', seller.removeProduct);

router.get('/orders', seller.notHouse, seller.orders);
router.put('/orders/:id/status', seller.notHouse, seller.setOrderStatus);

router.get('/earnings', seller.notHouse, seller.earnings);

module.exports = router;
