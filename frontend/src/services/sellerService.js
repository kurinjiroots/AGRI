// The seller panel's API. Every call except login needs a signed-in seller,
// and only ever touches that seller's own products, order lines and earnings.
import { del, get, post, put, queryOf } from './http.js';

export const getSeller = () => get('/seller/me');
export const login = (credentials) => post('/seller/login', credentials);
// details: { name, contact_name, email, phone, address, gstin, password }. The account works once the store approves it.
export const register = (details) => post('/seller/register', details);
export const logout = () => post('/seller/logout');
export const changePassword = (current, next) => put('/seller/password', { current, next });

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
