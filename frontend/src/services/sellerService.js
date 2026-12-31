// The seller panel's API. Every call except login needs a signed-in seller,
// and only ever touches that seller's own products, order lines and earnings.
import { del, get, post, put, queryOf } from './http.js';

export const getSeller = () => get('/seller/me');
export const login = (credentials) => post('/seller/login', credentials);
export const logout = () => post('/seller/logout');
export const changePassword = (current, next) => put('/seller/password', { current, next });
// My profile: { name, contact_name, phone, address, gstin, fssai } -> the seller as saved
export const updateProfile = (values) => put('/seller/me', values);
// A forgotten password: a link by email ({ ok, minutes }), whether the link still works ({ email }),
// and the new password with it ({ ok, seller }: signed in, unless the account is switched off)
export const forgotPassword = (email) => post('/seller/forgot-password', { email });
export const checkReset = (token) => post('/seller/reset-password/check', { token });
export const resetPassword = (token, password) => post('/seller/reset-password', { token, password });
// Where the seller's parcels are picked up from: { pickup_pincode, pickup_city, pickup_state }
export const setPickup = (pickup) => put('/seller/pickup', pickup);
// Every place the seller's parcels are picked up from: { points, editable }. The house account looks
// after the shop's points: `store` (hills or agro) picks the shop; without it, both shops' points.
export const listPickups = (store) => get(`/seller/pickups${queryOf({ store })}`);
// values: { name, address, pincode, city, state, is_default } (and `location`, the name in
// Shiprocket, for the shop's points)
export const savePickup = (id, values, store) => (id ? put(`/seller/pickups/${id}${queryOf({ store })}`, values) : post(`/seller/pickups${queryOf({ store })}`, values));
export const removePickup = (id, store) => del(`/seller/pickups/${id}${queryOf({ store })}`);
// The pickup addresses saved in the shop's Shiprocket account (each shop can have its own), to fill
// one of the shop's points in from (house account only)
export const getPickupLocations = (store) => get(`/seller/shipping/pickups${queryOf({ store })}`);

export const getDashboard = () => get('/seller/dashboard');
// The dashboard's figures for a period: days 1, 7, 30, 90, 365 or 'all'
// `range`: the days of Custom ({ from, to }), when `days` is 'custom'
export const getDashboardPeriod = (days, range) => get(`/seller/dashboard/period${queryOf({ days, ...(days === 'custom' && range ? range : {}) })}`);

// `form` is a FormData so it can carry the photos
// { q, page, limit } -> { rows, total, all, on_sale, page, limit }
export const listProducts = (params) => get(`/seller/products${queryOf(params)}`);
export const getProduct = (id) => get(`/seller/products/${id}`);
export const createProduct = (form) => post('/seller/products', form);
export const updateProduct = (id, form) => put(`/seller/products/${id}`, form);
export const deleteProduct = (id) => del(`/seller/products/${id}`);
// HSN codes: every code with what it is for ([{ code, name }]), and the one a product's kind has
// ({ store, category_id, name, description, tax_rate } -> { code, name }, both '' when not clear)
export const hsnCodes = () => get('/seller/hsn');
export const suggestHsn = (product) => get(`/seller/hsn/suggest${queryOf(product)}`);
// JPEG copies of the main photos, for link previews (utils/sharePictures.js): those still to make
// ([{ id, image }]), and one made (FormData: of, image)
export const sharePicturesNeeded = () => get('/seller/products/share-pictures');
export const saveSharePicture = (id, form) => post(`/seller/products/${id}/share-picture`, form);

// { status, q, page, limit } -> { rows, total, all, counts, page, limit }
export const listOrders = (params) => get(`/seller/orders${queryOf(params)}`);
// One order, with only the seller's items (the shop's, for the house account) and their parcels
// (`shipments`, each with its `key`)
export const getOrder = (id) => get(`/seller/orders/${id}`);
// status: shipped, delivered, or ready to take a step back
export const setOrderStatus = (id, status) => put(`/seller/orders/${id}/status`, { status });
// Sending one's own parcel without Shiprocket ({ key, method: 'direct', note } or { key, method:
// 'other', courier, awb, tracking_url }), and where a parcel is. Each answers with the order.
export const sendShipmentManually = (id, body) => post(`/seller/orders/${id}/shipment/manual`, body);
export const trackShipment = (id, awb) => get(`/seller/orders/${id}/shipment/track${queryOf({ awb })}`);
// The house account only: the shop's parcels through Shiprocket, as in the admin panel, the
// couriers' rates, and cancelling the order
export const createShipment = (id, key) => post(`/seller/orders/${id}/shipment`, { key });
export const assignAwb = (id, key, courierId) => post(`/seller/orders/${id}/shipment/awb`, { key, ...(courierId ? { courier_id: courierId } : {}) });
export const orderRates = (id) => get(`/seller/orders/${id}/rates`);
export const cancelOrder = (id) => put(`/seller/orders/${id}/cancel`);
// The house account approves a placed order: it is then ready for shipment
export const approveOrder = (id) => put(`/seller/orders/${id}/approve`);

export const getEarnings = () => get('/seller/earnings');
// The seller's sales split for the days asked for ({ from, to }), with each item
export const getEarningsSplit = (params) => get(`/seller/earnings/split${queryOf(params)}`);
