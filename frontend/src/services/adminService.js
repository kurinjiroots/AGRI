// Admin panel API. Every call except login needs a signed-in admin.
import { del, get, post, put, queryOf } from './http.js';

// Sign-in
export const getAdmin = () => get('/admin/me');
export const login = (credentials) => post('/admin/login', credentials);
export const logout = () => post('/admin/logout');
export const changePassword = (current, next) => put('/admin/password', { current, next });

export const getDashboard = () => get('/admin/dashboard');
// The sales figures for a period: days is 1, 7, 30, 90, 365, or 'all'
export const getDashboardPeriod = (days) => get(`/admin/dashboard/period?days=${encodeURIComponent(days)}`);

// Products. Sellers add and edit them in the seller panel; the admin approves them, switches them
// on and off and features them. Nothing is deleted here.
// Without `params` every product of the shop; with { q, category, show, seller, page, limit } one page
// of the list: { rows, total, all, on_sale, page, limit } (the lists' search, filters and pages)
export const listProducts = (params) => get(`/admin/products${queryOf(params)}`);
export const getProduct = (id) => get(`/admin/products/${id}`);
export const setProductActive = (id, active) => put(`/admin/products/${id}/active`, { active });
export const setProductFeatured = (id, featured) => put(`/admin/products/${id}/featured`, { featured });
export const setProductFreeDelivery = (id, on) => put(`/admin/products/${id}/free-delivery`, { free_delivery: on });

// Categories. Pass parentId to create a subcategory.
// Without `params` every category of the shop; with { q, page, limit } one page of the table
export const listCategories = (params) => get(`/admin/categories${queryOf(params)}`);
export const createCategory = (name, parentId) => post('/admin/categories', { name, parent_id: parentId || null });
// { name, seo_title, seo_description }: its name and its own title and description in Google
export const renameCategory = (id, values) => put(`/admin/categories/${id}`, values);
// Categories are never deleted: switched off, a category, those inside it and their products leave the shop
export const setCategoryActive = (id, active) => put(`/admin/categories/${id}/active`, { active });

// Orders and payments
// { filter, customer, q, page, limit } -> { rows, total, all, page, limit }
export const listOrders = (params) => get(`/admin/orders${queryOf(params)}`);
// How many orders are under each filter, and the value of those waiting
export const getOrderCounts = () => get('/admin/orders/counts');
export const getOrder = (id) => get(`/admin/orders/${id}`);
export const setOrderStatus = (id, status) => put(`/admin/orders/${id}/status`, { status });
export const verifyOrderPayment = (id) => post(`/admin/orders/${id}/verify`);

// Shipment with Shiprocket: enter the order there, then book a courier (which gives the tracking number)
// An order with products from several pickup points travels as one parcel per point (the order's
// `shipments`): `key` names the parcel.
export const createShipment = (id, key) => post(`/admin/orders/${id}/shipment`, { key });
// courierId: a courier from the order's rates (it is entered in Shiprocket first if need be);
// without it Shiprocket chooses
export const assignAwb = (id, key, courierId) => post(`/admin/orders/${id}/shipment/awb`, { key, ...(courierId ? { courier_id: courierId } : {}) });
// Sent without Shiprocket: { key, method: 'direct', note } or { key, method: 'other', courier, awb, tracking_url }
export const sendManually = (id, body) => post(`/admin/orders/${id}/shipment/manual`, body);
export const trackShipment = (id, awb) => get(`/admin/orders/${id}/shipment/track${queryOf({ awb })}`);
// What each courier would charge to send the order: one rate card per parcel (place it is sent from)
export const orderRates = (id) => get(`/admin/orders/${id}/rates`);
// { ok, message }: is Shiprocket set up and does its login work?
export const getShippingStatus = () => get('/admin/shipping/status');
// The pickup addresses saved in the Shiprocket account: [{ name, pincode, city, state, address }]
export const getPickupLocations = () => get('/admin/shipping/pickups');
// Pickup points: the shop's in the shop being managed, or with `seller` (an id) that seller's.
// values: { name, address, pincode, city, state, location (the shop's: its name in Shiprocket), is_default }
export const listPickups = (seller) => get(`/admin/pickups${queryOf({ seller })}`);
export const savePickup = (id, values, seller) => (id ? put : post)(`/admin/pickups${id ? `/${id}` : ''}${queryOf({ seller })}`, values);
// Answers { ok, moved }: how many products now ship from the main point
export const removePickup = (id, seller) => del(`/admin/pickups/${id}${queryOf({ seller })}`);
// What Shiprocket charges for one parcel: { serviceable, charge, courier, etd, days, options }
export const getShippingRate = (params) => get(`/admin/shipping/rate${queryOf(params)}`);
// The rate calculator: { from, to, weight (kg), length, breadth, height (cm), cod: '1'|'0', value (rupees) }.
// Answers every courier for the parcel, with its actual, volumetric and applicable weight.
export const calculateShipping = (params) => get(`/admin/shipping/calculator${queryOf(params)}`);

// { q, page, limit } -> { rows, total, all, page, limit }
export const listCustomers = (params) => get(`/admin/customers${queryOf(params)}`);
export const getCustomer = (id) => get(`/admin/customers/${id}`);

// Sellers. values: { name, contact_name, email, phone, address, gstin, commission_rate, active, password }
// { q, page, limit } -> { sellers: { rows, total, all, page, limit }, commission }
export const listSellers = (params) => get(`/admin/sellers${queryOf(params)}`);
export const getSeller = (id) => get(`/admin/sellers/${id}`);
export const createSeller = (values) => post('/admin/sellers', values);
export const updateSeller = (id, values) => put(`/admin/sellers/${id}`, values);
// approval: approved or rejected, for a seller who signed up on the site
export const setSellerApproval = (id, approval) => put(`/admin/sellers/${id}/approval`, { approval });
export const addSellerPayout = (id, payout) => post(`/admin/sellers/${id}/payouts`, payout);
// approval: approved, or rejected with a note telling the seller why
export const setProductApproval = (id, approval, note) => put(`/admin/products/${id}/approval`, { approval, note });

// Customer support. status: open, answered, closed, or '' for every request
// { status, q, page, limit } -> { rows, total, all, page, limit }
export const listSupportTickets = (params) => get(`/admin/support${queryOf(params)}`);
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

// Emails and WhatsApp messages the store sends by itself (Settings › Notifications):
// { email, whatsapp (each { ready, mode, error, … }), events [{ key, label, when, to, channels, on }],
//   alerts { agro, hills }, templates, log }
export const getNotifications = () => get('/admin/notifications');
// One page of Recent messages: { q, page, limit, status, channel } → { rows, total, all, page, limit }
export const listNotificationLog = (params) => get(`/admin/notifications/log${queryOf(params)}`);
// { on: { <event>: { email, whatsapp } }, alerts: { agro, hills } }
export const saveNotifications = (values) => put('/admin/notifications', values);
// sender: the mailbox it is sent from, orders or offers (registration and offers)
export const testEmail = (to, sender = 'orders') => post('/admin/notifications/test-email', { to, sender });
export const testWhatsApp = (phone) => post('/admin/notifications/test-whatsapp', { phone });

// Offers sent to the customers of the shop being managed who asked for them:
// { offers, audience: { customers, email, whatsapp }, channels: { email, whatsapp } }
export const getOffers = () => get('/admin/offers');
export const getOffer = (id) => get(`/admin/offers/${id}`);
// offer: { title, message, code, link, email, whatsapp } (+ test_email, test_phone for a test)
export const testOffer = (offer) => post('/admin/offers/test', offer);
export const sendOffer = (offer) => post('/admin/offers', offer);

// The sales mailbox (Sales inbox), straight from the mail server. folder: inbox, sent, spam or trash.
// The list: { ready, address, error, folders, items, total, page, pages }
export const listInbox = (params) => get(`/admin/inbox${queryOf(params)}`);
export const getInboxUnread = () => get('/admin/inbox/unread');
export const getInboxMessage = (folder, uid) => get(`/admin/inbox/message${queryOf({ folder, uid })}`);
export const setInboxSeen = (folder, uid, seen) => put('/admin/inbox/message/seen', { folder, uid, seen });
export const inboxAttachmentUrl = (folder, uid, n) => `/api/admin/inbox/attachment${queryOf({ folder, uid, n })}`;
// { to, cc, subject, text, reply: { folder, uid } | null } → { sent, saved }
export const sendInboxEmail = (email) => post('/admin/inbox/send', email);

// Product reviews of the shop being managed; `status`: pending (waiting for approval), published,
// hidden or '' for all. The answer also has `counts`: { pending, published, hidden }
// { status, q, page, limit } -> { rows, total, all, page, limit }
export const listReviews = (params) => get(`/admin/reviews${queryOf(params)}`);
export const setReviewStatus = (id, status) => put(`/admin/reviews/${id}`, { status });
