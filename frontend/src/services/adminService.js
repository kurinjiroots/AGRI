// Admin panel API. Every call except login needs a signed-in admin.
import { del, get, post, put } from './http.js';

// Sign-in
export const getAdmin = () => get('/admin/me');
export const login = (credentials) => post('/admin/login', credentials);
export const logout = () => post('/admin/logout');
export const changePassword = (current, next) => put('/admin/password', { current, next });

export const getDashboard = () => get('/admin/dashboard');
// The sales figures for a period: days is 1, 7, 30, 90, 365, or 'all'
export const getDashboardPeriod = (days) => get(`/admin/dashboard/period?days=${encodeURIComponent(days)}`);

// Products. `form` is a FormData so it can carry the photo.
export const listProducts = () => get('/admin/products');
export const getProduct = (id) => get(`/admin/products/${id}`);
export const createProduct = (form) => post('/admin/products', form);
export const updateProduct = (id, form) => put(`/admin/products/${id}`, form);
export const deleteProduct = (id) => del(`/admin/products/${id}`);

// Categories. Pass parentId to create a subcategory.
export const listCategories = () => get('/admin/categories');
export const createCategory = (name, parentId) => post('/admin/categories', { name, parent_id: parentId || null });
export const renameCategory = (id, name) => put(`/admin/categories/${id}`, { name });
export const deleteCategory = (id) => del(`/admin/categories/${id}`);

// Orders and payments
export const listOrders = (filter) => get(`/admin/orders?filter=${encodeURIComponent(filter)}`);
// How many orders are under each filter, and the value of those waiting
export const getOrderCounts = () => get('/admin/orders/counts');
export const getOrder = (id) => get(`/admin/orders/${id}`);
export const setOrderStatus = (id, status) => put(`/admin/orders/${id}/status`, { status });
export const verifyOrderPayment = (id) => post(`/admin/orders/${id}/verify`);

// Shipment with Shiprocket: enter the order there, then book a courier (which gives the tracking number)
export const createShipment = (id) => post(`/admin/orders/${id}/shipment`);
export const assignAwb = (id) => post(`/admin/orders/${id}/shipment/awb`);
export const trackShipment = (id) => get(`/admin/orders/${id}/shipment/track`);
// { ok, message }: is Shiprocket set up and does its login work?
export const getShippingStatus = () => get('/admin/shipping/status');

export const listCustomers = () => get('/admin/customers');
export const getCustomer = (id) => get(`/admin/customers/${id}`);

// Sellers. values: { name, contact_name, email, phone, address, gstin, commission_rate, active, password }
export const listSellers = () => get('/admin/sellers');
export const getSeller = (id) => get(`/admin/sellers/${id}`);
export const createSeller = (values) => post('/admin/sellers', values);
export const updateSeller = (id, values) => put(`/admin/sellers/${id}`, values);
// approval: approved or rejected, for a seller who signed up on the site
export const setSellerApproval = (id, approval) => put(`/admin/sellers/${id}/approval`, { approval });
export const addSellerPayout = (id, payout) => post(`/admin/sellers/${id}/payouts`, payout);
// approval: approved, or rejected with a note telling the seller why
export const setProductApproval = (id, approval, note) => put(`/admin/products/${id}/approval`, { approval, note });

// Customer support. status: open, answered, closed, or '' for every request
export const listSupportTickets = (status) => get(`/admin/support?status=${encodeURIComponent(status || '')}`);
export const getSupportTicket = (id) => get(`/admin/support/${id}`);
export const replySupportTicket = (id, body) => post(`/admin/support/${id}/messages`, { body });
export const setSupportStatus = (id, status) => put(`/admin/support/${id}/status`, { status });

export const getSettings =() => get('/admin/settings');
export const saveSettings = (values) => put('/admin/settings', values);

// Home page banner carousel. `form` is a FormData so it can carry the slide's photo.
export const listBanners = () => get('/admin/banners');
export const createBanner = (form) => post('/admin/banners', form);
export const updateBanner = (id, form) => put(`/admin/banners/${id}`, form);
export const deleteBanner = (id) => del(`/admin/banners/${id}`);
// ids: every banner, in the order they should be shown
export const reorderBanners = (ids) => put('/admin/banners/order', { ids });

// Discount codes of the shop being managed (and those for both shops)
export const listCoupons = () => get('/admin/coupons');
export const createCoupon = (values) => post('/admin/coupons', values);
export const updateCoupon = (id, values) => put(`/admin/coupons/${id}`, values);
export const deleteCoupon = (id) => del(`/admin/coupons/${id}`);

// Product reviews of the shop being managed; `status`: published, hidden or '' for all
export const listReviews = (status = '') => get(`/admin/reviews?status=${encodeURIComponent(status)}`);
export const setReviewStatus = (id, status) => put(`/admin/reviews/${id}`, { status });
