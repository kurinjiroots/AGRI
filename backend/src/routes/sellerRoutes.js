// /api/seller — the seller panel. Everything except signing in and out, and setting a forgotten
// password, needs a signed-in seller.
// There is no signing up: the store opens seller accounts in the admin panel.
const express = require('express');
const { requireSeller } = require('../middleware/auth');
const { sellerLoginLimiter, sellerForgotLimiter, sellerResetLimiter } = require('../middleware/rateLimit');
const { uploadImage, uploadImages } = require('../middleware/upload');
const seller = require('../controllers/sellerController');

const router = express.Router();

router.post('/login', sellerLoginLimiter, seller.login);
router.post('/logout', seller.logout);
// A forgotten password: a link by email, then a new password with it
router.post('/forgot-password', sellerForgotLimiter, seller.forgotPassword);
router.post('/reset-password/check', sellerResetLimiter, seller.checkReset);
router.post('/reset-password', sellerResetLimiter, seller.resetPassword);

router.use(requireSeller);

router.get('/me', seller.me);
router.put('/me', seller.updateProfile);
router.put('/password', seller.changePassword);
router.put('/pickup', seller.notHouse, seller.setPickup);
// A seller's pickup points; the house account looks after the shop's, in each shop (?store=)
router.get('/pickups', seller.pickups);
router.post('/pickups', seller.savePickup);
router.put('/pickups/:id', seller.savePickup);
router.delete('/pickups/:id', seller.removePickup);
router.get('/shipping/pickups', seller.houseOnly, seller.shiprocketPickups);
router.get('/dashboard', seller.dashboard);
router.get('/dashboard/period', seller.dashboardPeriod);

router.get('/products', seller.products);
// HSN codes for the product form: the list to choose from, and the one a product's kind has
router.get('/hsn', seller.hsnCodes);
router.get('/hsn/suggest', seller.suggestHsn);
// JPEG copies of the main photos, for link previews (made by the panel in the browser)
router.get('/products/share-pictures', seller.sharePicturesNeeded);
router.post('/products/:id/share-picture', uploadImage, seller.saveSharePicture);
router.get('/products/:id', seller.product);
router.post('/products', uploadImages, seller.createProduct);
router.put('/products/:id', uploadImages, seller.updateProduct);
router.delete('/products/:id', seller.removeProduct);

// A seller's orders; for the house account, the orders with the shop's own items (both shops)
router.get('/orders', seller.orders);
router.get('/orders/:id', seller.order);
router.put('/orders/:id/status', seller.setOrderStatus);
// Sending one's own parcels: by hand, or with a courier booked directly (with its tracking number)
router.post('/orders/:id/shipment/manual', seller.sendManually);
router.get('/orders/:id/shipment/track', seller.trackShipment);
// The house account sends the shop's parcels as the admin panel does: through Shiprocket on the
// shop's wallet, with the couriers' rates, and can approve or cancel an order
router.post('/orders/:id/shipment', seller.houseOnly, seller.createShipment);
router.post('/orders/:id/shipment/awb', seller.houseOnly, seller.assignAwb);
router.get('/orders/:id/rates', seller.houseOnly, seller.orderRates);
router.put('/orders/:id/approve', seller.houseOnly, seller.approveOrder);
router.put('/orders/:id/cancel', seller.houseOnly, seller.cancelOrder);

router.get('/earnings', seller.notHouse, seller.earnings);
router.get('/earnings/split', seller.notHouse, seller.split);

module.exports = router;
