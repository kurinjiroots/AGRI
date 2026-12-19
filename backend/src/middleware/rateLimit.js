const { rateLimit } = require('express-rate-limit');

const WINDOW = { windowMs: 15 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false };

const adminLoginLimiter = rateLimit({
  ...WINDOW,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

// Only failed attempts count, so ordinary customer sign-ins are never blocked
const customerAuthLimiter = rateLimit({
  ...WINDOW,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// A customer who forgot their password asks for a link by email: every request counts, so no one
// sends a customer a pile of emails
const customerForgotLimiter = rateLimit({
  ...WINDOW,
  limit: 5,
  message: { error: 'Too many requests for a new password. Please wait 15 minutes and try again.' },
});

// Setting a new password with that link: only failed attempts count
const customerResetLimiter = rateLimit({
  ...WINDOW,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// Sellers have their own count, so a seller's mistyped passwords never lock the admin out.
// Only failed attempts count.
const sellerLoginLimiter = rateLimit({
  ...WINDOW,
  skipSuccessfulRequests: true,
  message: { error: 'Too many login attempts. Please wait 15 minutes and try again.' },
});

// A seller who forgot their password asks for a link by email: every request counts, so no one
// sends a seller a pile of emails
const sellerForgotLimiter = rateLimit({
  ...WINDOW,
  limit: 5,
  message: { error: 'Too many requests for a new password. Please wait 15 minutes and try again.' },
});

// Setting a new password with that link: only failed attempts count
const sellerResetLimiter = rateLimit({
  ...WINDOW,
  skipSuccessfulRequests: true,
  message: { error: 'Too many attempts. Please wait 15 minutes and try again.' },
});

// Bulk enquiries can be sent without signing in: a few an hour from one address is plenty for a
// real buyer asking about several products
const enquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false,
  message: { error: 'You have sent several enquiries already. Please wait an hour, or call us.' },
});

module.exports = { adminLoginLimiter, customerAuthLimiter, customerForgotLimiter, customerResetLimiter, sellerLoginLimiter, sellerForgotLimiter, sellerResetLimiter, enquiryLimiter };
