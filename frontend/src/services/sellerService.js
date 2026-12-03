// The seller panel's API. Every call except login needs a signed-in seller,
// and only ever touches that seller's own products, order lines and earnings.
import { del, get, post, put, queryOf } from './http.js';

export const getSeller = () => get('/seller/me');
export const login = (credentials) => post('/seller/login', credentials);
export const logout = () => post('/seller/logout');
export const changePassword = (current, next) => put('/seller/password', { current, next });
// Where the seller's parcels are picked up from: { pickup_pincode, pickup_city, pickup_state }
export const setPickup = (pickup) => put('/seller/pickup', pickup);
// Every place the seller's parcels are picked up from: { points, editable }. The house account gets
// the shop's points in both shops, which are set in the admin panel (editable: false).
export const listPickups = () => get('/seller/pickups');
// values: { name, address, pincode, city, state, is_default }
export const savePickup = (id, values) => (id ? put(`/seller/pickups/${id}`, values) : post('/seller/pickups', values));
export const removePickup = (id) => del(`/seller/pickups/${id}`);

export const getDashboard = () => get('/seller/dashboard');

// `form` is a FormData so it can carry the photos
// { q, page, limit } -> { rows, total, all, on_sale, page, limit }
export const listProducts = (params) => get(`/seller/products${queryOf(params)}`);
export const getProduct = (id) => get(`/seller/products/${id}`);
export const createProduct = (form) => post('/seller/products', form);
export const updateProduct = (id, form) => put(`/seller/products/${id}`, form);
export const deleteProduct = (id) => del(`/seller/products/${id}`);

// { status, q, page, limit } -> { rows, total, all, counts, page, limit }
export const listOrders = (params) => get(`/seller/orders${queryOf(params)}`);
// status: shipped, delivered, or processing to take a step back
export const setOrderStatus = (id, status) => put(`/seller/orders/${id}/status`, { status });

export const getEarnings = () => get('/seller/earnings');
