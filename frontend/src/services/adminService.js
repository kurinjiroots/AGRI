// Admin panel API. Every call except login needs a signed-in admin.
import { del, get, post, put, queryOf } from './http.js';
import { currentStore } from '../site.js';

// Sign-in
export const getAdmin = () => get('/admin/me');
export const login = (credentials) => post('/admin/login', credentials);
export const logout = () => post('/admin/logout');
export const changePassword = (current, next) => put('/admin/password', { current, next });

export const getDashboard = () => get('/admin/dashboard');
// The sales figures for a period: days is 1, 7, 30, 90, 365, or 'all'
// `range`: the days of Custom ({ from, to }), when `days` is 'custom'
export const getDashboardPeriod = (days, range) => get(`/admin/dashboard/period${queryOf({ days, ...(days === 'custom' && range ? range : {}) })}`);

// Products. Sellers add and edit them in the seller panel; the admin approves them, switches them
// on and off and features them. Nothing is deleted here.
// Without `params` every product of the shop; with { q, category, show, seller, page, limit } one page
// of the list: { rows, total, all, on_sale, page, limit } (the lists' search, filters and pages)
export const listProducts = (params) => get(`/admin/products${queryOf(params)}`);
// Switched-off products deleted for good, with every order that has any of them: what would go
// ({ products, chosen, orders }; `ids` the chosen ones, all when not given), then the deletion
export const productRemoval = (ids) => get(`/admin/products/removal${ids ? `?ids=${ids.join(',')}` : ''}`);
export const deleteProducts = (ids, confirm) => post('/admin/products/delete', { ids, confirm });
export const getProduct = (id) => get(`/admin/products/${id}`);
export const setProductActive = (id, active) => put(`/admin/products/${id}/active`, { active });
export const setProductFeatured = (id, featured) => put(`/admin/products/${id}/featured`, { featured });
export const setProductFreeDelivery = (id, on) => put(`/admin/products/${id}/free-delivery`, { free_delivery: on });
// The store's own change to a product's price, stock and photos (a FormData: see admin/StoreChange.jsx)
export const saveProductChange = (id, form) => put(`/admin/products/${id}/store-change`, form);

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
// `book`: approving from the order's page also books its parcels as chosen there (with their pickups)
export const setOrderStatus = (id, status, book = false) => put(`/admin/orders/${id}/status`, { status, ...(book ? { book: true } : {}) });
// How one of the order's parcels is booked once it is approved: { key, method, courier_id, courier,
// pickup_id, location }, or { key } alone for the shop's usual way
export const chooseShipping = (id, body) => put(`/admin/orders/${id}/shipment/choice`, body);
// The packed weight and box of one of the order's parcels: { key, weight (grams), length, breadth, height (cm) }
export const packParcel = (id, body) => put(`/admin/orders/${id}/shipment/packing`, body);
// Cancels the courier booking of one of the order's parcels (`hereOnly`: cancelled in the courier's own panel already, only freed here)
// A parcel booked with a delivery partner given the tracking number of a booking made in its own panel: { key, awb, tell }
export const changeTracking = (id, body) => put(`/admin/orders/${id}/shipment/tracking`, body);
export const cancelBooking = (id, key, hereOnly = false) => post(`/admin/orders/${id}/shipment/cancel`, { key, ...(hereOnly ? { here_only: true } : {}) });
export const verifyOrderPayment = (id) => post(`/admin/orders/${id}/verify`);
// Test orders only (paid with the gateway's test keys; the server refuses any other): the shop's
// list, deleting those listed, or one
export const listTestOrders = () => get('/admin/orders/tests');
// Free delivery for one customer's orders (on: true or false)
export const setFreeDelivery = (id, on) => put(`/admin/customers/${id}/free-delivery`, { on });
// A new password the shop sets for a customer, emailed to them when `email` is true: { ok, emailed, logged, email_error }
export const setCustomerPassword = (id, password, email) => put(`/admin/customers/${id}/password`, { password, email });
export const deleteTestOrders = (ids) => post('/admin/orders/tests/delete', { ids });
export const deleteTestOrder = (id) => del(`/admin/orders/${id}`);

// Shipment with Shiprocket: enter the order there, then book a courier (which gives the tracking number)
// An order with products from several pickup points travels as one parcel per point (the order's
// `shipments`): `key` names the parcel.
// pickupId: the pickup point Shiprocket collects it from (else Shiprocket's own, else the parcel's)
export const createShipment = (id, key, pickupId = null) => post(`/admin/orders/${id}/shipment`, { key, ...(pickupId ? { pickup_id: pickupId } : {}) });
// courierId: a courier from the order's rates (it is entered in Shiprocket first if need be);
// without it Shiprocket chooses
export const assignAwb = (id, key, courierId, pickupId = null) => post(`/admin/orders/${id}/shipment/awb`, { key, ...(courierId ? { courier_id: courierId } : {}), ...(pickupId ? { pickup_id: pickupId } : {}) });
// Sent without Shiprocket: { key, method: 'direct', note } or { key, method: 'other', courier, awb, tracking_url }
export const sendManually = (id, body) => post(`/admin/orders/${id}/shipment/manual`, body);
// Booked directly with a delivery partner ('delhivery'), on the shop's own account with
// it: key names the parcel
export const bookDirect = (id, key, partner, location = null, pickupId = null) => post(`/admin/orders/${id}/shipment/direct`, { key, partner, ...(location ? { location } : {}), ...(pickupId ? { pickup_id: pickupId } : {}) });
// The shipping label of a parcel booked with a delivery partner: downloads the PDF to print
export async function downloadLabel(id, awb) {
  const res = await fetch(`/api/admin/orders/${id}/shipment/label${queryOf({ awb })}`, { headers: { 'X-Requested-With': 'fetch', 'X-Store': currentStore() }, credentials: 'same-origin' });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || 'Could not get the label. Please try again.');
  }
  const url = URL.createObjectURL(await res.blob());
  const link = Object.assign(document.createElement('a'), { href: url, download: `label-${awb}.pdf` });
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}
export const trackShipment = (id, awb) => get(`/admin/orders/${id}/shipment/track${queryOf({ awb })}`);
// What each courier would charge to send the order: one rate card per parcel (place it is sent from)
export const orderRates = (id) => get(`/admin/orders/${id}/rates`);
// { ok, message }: is Shiprocket set up and does its login work?
export const getShippingStatus = () => get('/admin/shipping/status');
// Whether the server sends the shop's paid orders to its Meta Pixel (Settings › Meta ads)
export const getMetaStatus = () => get('/admin/meta/status');
// { ok, test, message }: is a delivery partner ('delhivery') set up for the shop, and does its login work?
export const getPartnerStatus = (partner) => get(`/admin/shipping/partner/${partner}/status`);
// The pickup locations of the shop's account with a delivery partner: { locations: [{ name, pincode, city, active, saved }], listed, login }
export const getPartnerLocations = (partner) => get(`/admin/shipping/partner/${partner}/locations`);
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
// The couriers of the shop's Shiprocket account that collect from its main pickup point:
// { from, test, couriers: [{ id, name, mode, missing }] }
export const getCouriers = () => get('/admin/shipping/couriers');
// The rate calculator: { from, to, weight (kg), length, breadth, height (cm), cod: '1'|'0', value (rupees) }.
// Answers every courier for the parcel, with its actual, volumetric and applicable weight.
export const calculateShipping = (params) => get(`/admin/shipping/calculator${queryOf(params)}`);

// { q, page, limit } -> { rows, total, all, page, limit }
export const listCustomers = (params) => get(`/admin/customers${queryOf(params)}`);
export const getCustomer = (id) => get(`/admin/customers/${id}`);
// A customer added by the shop ({ name, phone, email }), and an entry added to (or changed in) a
// customer's address book, for an order taken by phone or WhatsApp (Offline sales › By courier)
export const createCustomer = (customer) => post('/admin/customers', customer);
export const saveCustomerAddress = (customerId, { id, ...values }) => (id ? put(`/admin/customers/${customerId}/addresses/${id}`, values) : post(`/admin/customers/${customerId}/addresses`, values));
// An order taken by phone, WhatsApp or at the counter and sent by courier: what it comes to while it
// is filled in, then placed ({ customer_id, address_id, items: [{ id, variant, qty, price }], shipping, method, payment_ref, notes, whatsapp_updates })
export const quoteOfflineOrder = (order) => post('/admin/orders/offline/quote', order);
export const createOfflineOrder = (order) => post('/admin/orders/offline', order);
// Signed-in customers' carts and wishlists (admin › Carts & wishlists), and a reminder of one
// (`what`: cart or wishlist) emailed to a customer now: { ok, logged, message, saved }
export const listCarts = () => get('/admin/carts');
export const remindCustomer = (id, what) => post(`/admin/customers/${id}/remind`, { what });

// Sellers. values: { name, contact_name, email, phone, address, gstin, commission_rate, active, password }
// { q, page, limit } -> { sellers: { rows, total, all, page, limit }, commission }
export const listSellers = (params) => get(`/admin/sellers${queryOf(params)}`);
export const getSeller = (id) => get(`/admin/sellers/${id}`);
// A seller's sales split for the days asked for ({ from, to }), with each item
export const getSellerSplit = (id, params) => get(`/admin/sellers/${id}/split${queryOf(params)}`);
export const createSeller = (values) => post('/admin/sellers', values);
export const updateSeller = (id, values) => put(`/admin/sellers/${id}`, values);
// approval: approved or rejected, for a seller who signed up on the site
export const setSellerApproval = (id, approval) => put(`/admin/sellers/${id}/approval`, { approval });
export const addSellerPayout = (id, payout) => post(`/admin/sellers/${id}/payouts`, payout);
// approval: approved, or rejected with a note telling the seller why
export const setProductApproval = (id, approval, note) => put(`/admin/products/${id}/approval`, { approval, note });

// Each shop's own admin and seller-panel logins (main admin login only). panel: admin or seller.
// -> { stores, admins: [{ id, email, stores, main, you }], sellers: [{ id, email, name, stores, main, active }] }
export const listLogins = () => get('/admin/logins');
export const createLogin = (values) => post('/admin/logins', values);
export const setLoginPassword = (panel, id, password) => put(`/admin/logins/${panel}/${id}/password`, { password });
export const removeLogin = (panel, id) => del(`/admin/logins/${panel}/${id}`);

// Customer support. status: open, answered, closed, or '' for every request
// { status, q, page, limit } -> { rows, total, all, page, limit }
export const listSupportTickets = (params) => get(`/admin/support${queryOf(params)}`);
export const getSupportTicket = (id) => get(`/admin/support/${id}`);
export const replySupportTicket = (id, body) => post(`/admin/support/${id}/messages`, { body });
export const setSupportStatus = (id, status) => put(`/admin/support/${id}/status`, { status });

// Bulk enquiries from the products' pages. status: new, contacted, closed, or '' for every one
// { status, q, page, limit } -> { rows, total, all, page, limit }
export const listEnquiries = (params) => get(`/admin/enquiries${queryOf(params)}`);
// { status?, note? }
export const updateEnquiry = (id, changes) => put(`/admin/enquiries/${id}`, changes);
export const deleteEnquiry = (id) => del(`/admin/enquiries/${id}`);

// JPEG copies of the products' main photos, for link previews (utils/sharePictures.js): those still
// to make, in either shop ([{ id, image }]), and one made (FormData: of, image)
export const sharePicturesNeeded = () => get('/admin/products/share-pictures');
export const saveSharePicture = (id, form) => post(`/admin/products/${id}/share-picture`, form);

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
// Emails a code for chosen customers to them: { sending: [names], skipped: [names] }
export const sendCoupon = (id) => post(`/admin/coupons/${id}/send`, {});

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

// Stock (each shop its own). Something in stock is named by a reference: "item:4" (loose stock or a
// packing material), "product:12" or "product:12:3" (a pack size of the shop's own product).
// Quantities by weight are typed in kg and kept in grams; amounts are typed in rupees.
// { items, products, worth, packings, types }
export const getStock = () => get('/admin/stock');
// { name, kind: 'loose' | 'material', unit: 'kg' | 'pcs', low_at, stock, cost }
export const createStockItem = (values) => post('/admin/stock/items', values);
export const updateStockItem = (id, values) => put(`/admin/stock/items/${id}`, values);
// Taken out without being sold: { ref, qty, reason: 'sample' | 'own_use' | 'damaged', note, day }
export const takeOutStock = (values) => post('/admin/stock/out', values);
// What is really there: { ref, counted, note, day }
export const countStock = (values) => post('/admin/stock/count', values);
export const setStockCost = (ref, cost) => put('/admin/stock/cost', { ref, cost });
// The record of movements: { q, type, item, from, to, page, limit } -> { rows, total, all, page, limit }
export const listStockMoves = (params) => get(`/admin/stock/moves${queryOf(params)}`);
export const listStockProducts = (params) => get(`/admin/stock/products${queryOf(params)}`);
// What to suggest for packing a pack size: { last, grams_each }
export const getPackingSuggestion = (ref) => get(`/admin/stock/packing${queryOf({ ref })}`);
// { item_id, ref, packs, grams_each, used, materials: [{ item_id, qty }], note, day }
export const packStock = (values) => post('/admin/stock/packings', values);
export const undoPacking = (id) => del(`/admin/stock/packings/${id}`);

// Accounts: { methods, categories, types, currency, tax: { enabled, inclusive, rate } }
export const getAccountOptions = () => get('/admin/accounts/options');
// Profit and loss between two days, "YYYY-MM-DD" (this month when left out)
export const getAccountsReport = (from, to) => get(`/admin/accounts/report${queryOf({ from, to })}`);
export const listSuppliers = () => get('/admin/suppliers');
export const createSupplier = (values) => post('/admin/suppliers', values);
export const updateSupplier = (id, values) => put(`/admin/suppliers/${id}`, values);
// Suppliers' bills: { q, supplier, state: 'due' | 'paid', page, limit }
export const listPurchases = (params) => get(`/admin/purchases${queryOf(params)}`);
export const getPurchase = (id) => get(`/admin/purchases/${id}`);
// { supplier_id, bill_no, day, lines: [{ ref, qty, rate, gst_rate }], other, paid_now, method, note }
export const createPurchase = (values) => post('/admin/purchases', values);
export const updatePurchase = (id, values) => put(`/admin/purchases/${id}`, values);
export const deletePurchase = (id) => del(`/admin/purchases/${id}`);
// { amount, method, day, note }
export const payPurchase = (id, payment) => post(`/admin/purchases/${id}/payments`, payment);
// Sales outside the website: { q, kind: 'counter' | 'wholesale', state: 'due', page, limit }
export const listSales = (params) => get(`/admin/sales${queryOf(params)}`);
export const getSale = (id) => get(`/admin/sales/${id}`);
export const getSaleInvoice = (id) => get(`/admin/sales/${id}/invoice`);
// { kind, buyer_name, buyer_phone, buyer_gstin, buyer_address, inclusive, lines: [{ ref, qty, price, gst_rate }], paid_now, on_credit, method, day, note }
export const createSale = (values) => post('/admin/sales', values);
export const deleteSale = (id) => del(`/admin/sales/${id}`);
export const paySale = (id, payment) => post(`/admin/sales/${id}/payments`, payment);
// Expenses: { q, category, from, to, page, limit }
export const listExpenses = (params) => get(`/admin/expenses${queryOf(params)}`);
// What was spent on each kind of expense in the days asked for ({ from, to })
export const expenseCategories = (params) => get(`/admin/expenses/categories${queryOf(params)}`);
// { day, category, payee, amount, gst, method, bill_no, note }
export const createExpense = (values) => post('/admin/expenses', values);
export const updateExpense = (id, values) => put(`/admin/expenses/${id}`, values);
export const deleteExpense = (id) => del(`/admin/expenses/${id}`);
