import { del, get, post, put, quietly } from './http.js';

export const getAccount = () => get('/account');
export const login = (credentials) => post('/account/login', credentials);
export const register = (details) => post('/account/register', details);
export const logout = () => post('/account/logout');
// profile: { name, phone, offers } (offers: they get offers and sale news; left as it is when missing)
export const updateProfile = (profile) => put('/account', profile);

// Address book. Each entry is a delivery address (name, phone, pincode, address, address2, landmark, city, state),
// its billing address (billing_same, or the same fields with billing_ in front), a label and is_default.
export const getAddresses = () => get('/account/addresses');
export const createAddress = (address) => post('/account/addresses', address);
export const updateAddress = (id, address) => put(`/account/addresses/${id}`, address);
export const deleteAddress = (id) => del(`/account/addresses/${id}`);
export const changePassword = (current, next) => put('/account/password', { current, next });
// A forgotten password: a link by email ({ ok, minutes }), whether the link still works ({ email }),
// and the new password with it ({ ok, customer }: signed in)
export const forgotPassword = (email) => post('/account/forgot-password', { email });
export const checkReset = (token) => post('/account/reset-password/check', { token });
export const resetPassword = (token, password) => post('/account/reset-password', { token, password });

// Confirming their email address: a new link to it, and the link's token checked
export const sendEmailConfirmation = () => post('/account/confirm-email/send');
export const confirmEmail = (token) => post('/account/confirm-email', { token });

// Their cart and wishlist as kept with the account: { cart, wishlist } (each null until first kept).
// Keeping them happens in the background (no progress bar); `closing`: the page is being closed.
export const getSaved = () => quietly('/account/saved');
export const keepSaved = (saved, closing = false) => quietly('/account/saved', { method: 'PUT', body: saved, keepalive: closing });
export const getMyOrders = () => get('/account/orders');
// The unsubscribe link of an offer email: c is the customer, t the token that signs the link;
// `what`: "reminders" for the link in a cart or wishlist reminder
export const unsubscribe = (c, t, what) => post('/unsubscribe', { c, t, ...(what ? { what } : {}) });

// Customer support. request: { topic, subject, body, order_id }
export const getSupportTickets = () => get('/account/support');
export const getSupportTicket = (id) => get(`/account/support/${id}`);
export const createSupportTicket = (request) => post('/account/support', request);
export const replySupportTicket = (id, body) => post(`/account/support/${id}/messages`, { body });
export const closeSupportTicket = (id) => post(`/account/support/${id}/close`);

// Reviews. What the customer bought in this shop, each with their review: [{ product, bought_at, review }]
export const getMyReviews = () => get('/account/reviews');
// One product they bought: { product, review, can_review }
export const getMyReview = (slug) => get(`/account/reviews/${encodeURIComponent(slug)}`);
// Writes or changes their review { rating, title, body }; it shows on the website once the store approves it
export const saveMyReview = (slug, review) => post(`/account/reviews/${encodeURIComponent(slug)}`, review);
