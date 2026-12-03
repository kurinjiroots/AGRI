import { del, get, post, put } from './http.js';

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
export const getMyOrders = () => get('/account/orders');
// The unsubscribe link of an offer email: c is the customer, t the token that signs the link
export const unsubscribe = (c, t) => post('/unsubscribe', { c, t });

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
