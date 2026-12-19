// /api/account — customer accounts
const express = require('express');
const { customerAuthLimiter, customerForgotLimiter, customerResetLimiter } = require('../middleware/rateLimit');
const account = require('../controllers/accountController');
const support = require('../controllers/supportController');
const reviews = require('../controllers/reviewController');

const router = express.Router();

router.get('/', account.me);
router.put('/', account.updateProfile);
router.put('/password', customerAuthLimiter, account.changePassword);
router.post('/register', customerAuthLimiter, account.register);
router.post('/login', customerAuthLimiter, account.login);
router.post('/logout', account.logout);
// A forgotten password: a link by email, whether the link still works, then a new password with it
router.post('/forgot-password', customerForgotLimiter, account.forgotPassword);
router.post('/reset-password/check', customerResetLimiter, account.checkReset);
router.post('/reset-password', customerResetLimiter, account.resetPassword);
// "Continue with Google": opened in the browser, and Google sends it back to the callback
router.get('/google', account.googleStart);
router.get('/google/callback', account.googleCallback);
router.post('/confirm-email', customerAuthLimiter, account.confirmEmail);
router.post('/confirm-email/send', account.sendEmailConfirmation);
router.get('/saved', account.saved);
router.put('/saved', account.save);
router.get('/orders', account.orders);

router.get('/addresses', account.addresses);
router.post('/addresses', account.createAddress);
router.put('/addresses/:id', account.updateAddress);
router.delete('/addresses/:id', account.deleteAddress);

// Reviews of what the customer bought; each waits for the store to approve it
router.get('/reviews', reviews.mine);
router.get('/reviews/:slug', reviews.mineFor);
router.post('/reviews/:slug', reviews.save);

router.get('/support', support.list);
router.post('/support', support.create);
router.get('/support/:id', support.show);
router.post('/support/:id/messages', support.reply);
router.post('/support/:id/close', support.close);

module.exports = router;
