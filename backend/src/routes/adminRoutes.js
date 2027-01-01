// /api/admin — everything except login and logout requires a signed-in admin. A shop's own admin
// login (adminModel) works only on its shop: every route after adminShop answers 403 for the other
// shop, and sellers and the shops' logins are the main login's (mainAdmin).
const express = require('express');
const { requireAdmin, adminShop, mainAdmin } = require('../middleware/auth');
const { adminLoginLimiter } = require('../middleware/rateLimit');
const { uploadImage, uploadImages } = require('../middleware/upload');
const auth = require('../controllers/admin/authController');
const dashboard = require('../controllers/admin/dashboardController');
const products = require('../controllers/admin/productController');
const categories = require('../controllers/admin/categoryController');
const orders = require('../controllers/admin/orderController');
const customers = require('../controllers/admin/customerController');
const support = require('../controllers/admin/supportController');
const enquiries = require('../controllers/admin/enquiryController');
const sellers = require('../controllers/admin/sellerController');
const banners = require('../controllers/admin/bannerController');
const settings = require('../controllers/admin/settingsController');
const coupons = require('../controllers/admin/couponController');
const pickups = require('../controllers/admin/pickupController');
const notifications = require('../controllers/admin/notificationController');
const inbox = require('../controllers/admin/inboxController');
const reviews = require('../controllers/reviewController');
const stock = require('../controllers/admin/stockController');
const accounts = require('../controllers/admin/accountsController');
const logins = require('../controllers/admin/loginsController');

const router = express.Router();

router.post('/login', adminLoginLimiter, auth.login);
router.post('/logout', auth.logout);

router.use(requireAdmin);

router.get('/me', auth.me);
router.put('/password', auth.changePassword);

router.use(adminShop);

router.get('/dashboard', dashboard.show);
router.get('/dashboard/period', dashboard.period);

router.get('/products', products.list);
// Switched-off products deleted for good, with their orders (preview first)
router.get('/products/removal', products.removalPreview);
// JPEG copies of the main photos, for link previews (made by the panel in the browser)
router.get('/products/share-pictures', products.sharePicturesNeeded);
router.post('/products/:id/share-picture', uploadImage, products.saveSharePicture);
router.post('/products/delete', products.remove);
router.get('/products/:id', products.show);
router.put('/products/:id/approval', products.setApproval);
router.put('/products/:id/active', products.setActive);
router.put('/products/:id/featured', products.setFeatured);
router.put('/products/:id/free-delivery', products.setFreeDelivery);
// The store's own change to its price, stock and photos (which photos the website shows, too)
router.put('/products/:id/store-change', uploadImages, products.storeChange);

// Sellers sell in either shop and are paid for both: the main login looks after them
router.get('/sellers', mainAdmin, sellers.list);
router.post('/sellers', mainAdmin, sellers.create);
router.get('/sellers/:id', mainAdmin, sellers.show);
// What a seller sold on the days asked for, split up: commission, GST and what is theirs
router.get('/sellers/:id/split', mainAdmin, sellers.split);
router.put('/sellers/:id', mainAdmin, sellers.update);
router.post('/sellers/:id/payouts', mainAdmin, sellers.payout);
router.put('/sellers/:id/approval', mainAdmin, sellers.setApproval);

// Each shop's own admin and seller-panel logins (the main login only)
router.get('/logins', mainAdmin, logins.list);
router.post('/logins', mainAdmin, logins.create);
router.put('/logins/:panel/:id/password', mainAdmin, logins.setPassword);
router.delete('/logins/:panel/:id', mainAdmin, logins.remove);

router.get('/categories', categories.list);
router.post('/categories', categories.create);
router.put('/categories/:id', categories.rename);
router.put('/categories/:id/active', categories.setActive);

router.get('/orders', orders.list);
router.get('/orders/counts', orders.counts);
// Test orders only (paid with the gateway's test keys): listed, then deleted, all or one by one
router.get('/orders/tests', orders.testOrders);
router.post('/orders/tests/delete', orders.removeTests);
router.delete('/orders/:id', orders.removeTest);
// An order taken by phone, WhatsApp or at the counter and sent by courier: priced as it is filled in, then placed
router.post('/orders/offline/quote', orders.offlineQuote);
router.post('/orders/offline', orders.createOffline);
router.get('/orders/:id', orders.show);
router.put('/orders/:id/status', orders.setStatus);
router.post('/orders/:id/verify', orders.verifyPayment);
router.post('/orders/:id/shipment', orders.createShipment);
router.post('/orders/:id/shipment/awb', orders.assignAwb);
router.post('/orders/:id/shipment/manual', orders.sendManually);
router.post('/orders/:id/shipment/direct', orders.bookDirect);
router.put('/orders/:id/shipment/choice', orders.chooseShipping);
router.put('/orders/:id/shipment/packing', orders.packParcel);
router.post('/orders/:id/shipment/cancel', orders.cancelBooking);
router.put('/orders/:id/shipment/tracking', orders.changeTracking);
router.get('/orders/:id/shipment/label', orders.partnerLabel);
router.get('/orders/:id/shipment/track', orders.trackShipment);
router.get('/orders/:id/rates', orders.rates);

router.get('/customers', customers.list);
router.get('/customers/:id', customers.show);
// Customers added, and their addresses, for orders taken by phone or WhatsApp (Offline sales)
router.post('/customers', customers.create);
router.post('/customers/:id/addresses', customers.saveAddress);
router.put('/customers/:id/addresses/:addressId', customers.saveAddress);
router.post('/customers/:id/remind', customers.remind);
router.put('/customers/:id/free-delivery', customers.freeDelivery);
router.put('/customers/:id/password', customers.setPassword);
router.get('/carts', customers.carts);

router.get('/support', support.list);
router.get('/support/:id', support.show);
router.post('/support/:id/messages', support.reply);
router.put('/support/:id/status', support.setStatus);

router.get('/enquiries', enquiries.list);
router.put('/enquiries/:id', enquiries.update);
router.delete('/enquiries/:id', enquiries.remove);

router.get('/settings', settings.show);
router.put('/settings', settings.update);
router.get('/shipping/status', settings.shippingStatus);
router.get('/meta/status', settings.metaStatus);
router.get('/shipping/partner/:partner/status', settings.partnerStatus);
router.get('/shipping/partner/:partner/locations', settings.partnerLocations);
router.get('/shipping/pickups', settings.pickupLocations);
// The shop's pickup points in the shop being managed, or with ?seller=<id> a seller's
router.get('/pickups', pickups.list);
router.post('/pickups', pickups.save);
router.put('/pickups/:id', pickups.save);
router.delete('/pickups/:id', pickups.remove);
router.get('/shipping/rate', settings.rate);
router.get('/shipping/calculator', settings.calculate);
router.get('/shipping/couriers', settings.couriers);

router.get('/coupons', coupons.list);
router.post('/coupons', coupons.create);
router.put('/coupons/:id', coupons.update);
router.delete('/coupons/:id', coupons.remove);
router.post('/coupons/:id/send', coupons.send);

// Emails and WhatsApp messages: which go out, tests, and the log
router.get('/notifications', notifications.show);
router.put('/notifications', notifications.save);
router.get('/notifications/log', notifications.log);
router.post('/notifications/test-email', notifications.testEmail);
router.post('/notifications/test-whatsapp', notifications.testWhatsApp);
// Offers sent to the customers who asked for them
router.get('/offers', notifications.offers);
router.post('/offers', notifications.sendOffer);
router.post('/offers/test', notifications.testOffer);
router.get('/offers/:id', notifications.offer);
// The sales mailbox: its emails, read and answered here
router.get('/inbox', inbox.list);
router.get('/inbox/unread', inbox.unread);
router.get('/inbox/message', inbox.message);
router.put('/inbox/message/seen', inbox.setSeen);
router.get('/inbox/attachment', inbox.attachment);
router.post('/inbox/send', inbox.send);

// Stock: loose stock and packing materials, the shop's own products, packing, stock taken out,
// counts and the record of every movement (each shop its own)
router.get('/stock', stock.show);
router.post('/stock/items', stock.createItem);
router.put('/stock/items/:id', stock.updateItem);
router.post('/stock/out', stock.takeOut);
router.post('/stock/count', stock.count);
router.put('/stock/cost', stock.setCost);
router.get('/stock/products', stock.products);
router.get('/stock/moves', stock.moves);
router.get('/stock/packing', stock.lastPacking);
router.post('/stock/packings', stock.pack);
router.delete('/stock/packings/:id', stock.unpack);
// Accounts: suppliers and their bills, sales outside the website, expenses, profit and loss
router.get('/accounts/options', accounts.options);
router.get('/accounts/report', accounts.report);
router.get('/suppliers', accounts.suppliers);
router.post('/suppliers', accounts.createSupplier);
router.put('/suppliers/:id', accounts.updateSupplier);
router.get('/purchases', accounts.purchases);
router.post('/purchases', accounts.createPurchase);
router.get('/purchases/:id', accounts.purchase);
router.put('/purchases/:id', accounts.updatePurchase);
router.delete('/purchases/:id', accounts.deletePurchase);
router.post('/purchases/:id/payments', accounts.payPurchase);
router.get('/sales', accounts.sales);
router.post('/sales', accounts.createSale);
router.get('/sales/:id', accounts.sale);
router.get('/sales/:id/invoice', accounts.saleInvoice);
router.delete('/sales/:id', accounts.deleteSale);
router.post('/sales/:id/payments', accounts.paySale);
router.get('/expenses', accounts.expenses);
router.get('/expenses/categories', accounts.expenseCategories);
router.post('/expenses', accounts.createExpense);
router.put('/expenses/:id', accounts.updateExpense);
router.delete('/expenses/:id', accounts.deleteExpense);

router.get('/reviews', reviews.adminList);
router.put('/reviews/:id', reviews.adminSetStatus);

router.get('/banners', banners.list);
router.post('/banners', uploadImage, banners.create);
router.put('/banners/order', banners.reorder);
router.put('/banners/:id', uploadImage, banners.update);
router.delete('/banners/:id', banners.remove);

module.exports = router;
