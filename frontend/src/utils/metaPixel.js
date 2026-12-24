// The shop's Meta Pixel, for Facebook and Instagram ads, when the shop has one (the admin panel's
// Settings › Meta ads: meta_pixel_id). It is started once the shop's settings are in
// (components/MetaPixel.jsx); until then, and in a shop without a pixel, every call here does nothing.
//
// Meta's own script records each page as the visitor moves around the shop (it follows the
// address, as Meta advises for a shop like this one). The shop's pages tell it the rest: products
// viewed (ViewContent), searches, added to the cart, checkout and paying (InitiateCheckout,
// AddPaymentInfo), purchases, new accounts (CompleteRegistration), bulk enquiries (Lead) and
// WhatsApp chats (Contact). Products are named by the ids the shop's product feed gives them
// (/product-feed.xml, backend/src/seo.js), so Meta matches them to the shop's catalogue.
//
// A purchase is also sent from the server when the shop has a Conversions API token
// (backend/src/services/metaService.js), with the same event id: Meta counts it once.

let on = false;
// The shop's currency (its settings), for the value of each event
let shopCurrency = 'INR';
// What the page told before the pixel started (a visitor from an ad landing on a product's page,
// while the shop's settings were still loading): sent once it starts
const early = [];

const rupees = (minor) => Number(((minor || 0) / 100).toFixed(2));

// The signed-in customer, for Meta to match the visitor to their Facebook or Instagram account
// (advanced matching: Meta's script hashes these before sending them)
function matchingOf(customer) {
  if (!customer) return undefined;
  const [first, ...rest] = String(customer.name || '').trim().split(/\s+/);
  const digits = String(customer.phone || '').replace(/\D/g, '').replace(/^0+/, '');
  const values = {
    em: String(customer.email || '').trim().toLowerCase(),
    ph: digits.length === 10 ? `91${digits}` : digits,
    fn: (first || '').toLowerCase(),
    ln: rest.join(' ').toLowerCase(),
    country: 'in',
  };
  return Object.fromEntries(Object.entries(values).filter(([, value]) => value));
}

// Loads Meta's script for the pixel and records the page the visitor came in on. Once only.
export function startPixel(id, customer = null, currency = 'INR') {
  if (on || typeof window === 'undefined' || !/^\d{10,20}$/.test(String(id || ''))) return;
  on = true;
  shopCurrency = currency || 'INR';
  // Meta's base code, as a module: the shop's pages allow no script written into the page
  /* eslint-disable prefer-rest-params */
  const fbq = function fbq() {
    if (fbq.callMethod) fbq.callMethod.apply(fbq, arguments);
    else fbq.queue.push(arguments);
  };
  /* eslint-enable prefer-rest-params */
  if (!window._fbq) window._fbq = fbq;
  Object.assign(fbq, { push: fbq, loaded: true, version: '2.0', queue: [] });
  window.fbq = fbq;
  const script = document.createElement('script');
  script.async = true;
  script.src = 'https://connect.facebook.net/en_US/fbevents.js';
  document.head.appendChild(script);
  const matching = matchingOf(customer);
  if (matching) fbq('init', String(id), matching);
  else fbq('init', String(id));
  fbq('track', 'PageView');
  for (const [event, data, eventId] of early.splice(0)) track(event, data, eventId);
}

// One of Meta's standard events, with its details. `eventId` lets Meta count it once when the
// server sends it too.
export function track(event, data = {}, eventId = null) {
  if (!on) {
    if (early.length < 20) early.push([event, data, eventId]);
    return;
  }
  if (!window.fbq) return;
  if (eventId) window.fbq('track', event, data, { eventID: eventId });
  else window.fbq('track', event, data);
}

// A product's id as the product feed gives it: its code (SKU), the code of the size chosen for a
// product that comes in sizes, else its id (with the size's)
export function productId(product, sizeId = null) {
  const size = sizeId !== null && sizeId !== undefined ? (product.variants || []).find((s) => s.id === Number(sizeId)) : null;
  if (size) return size.sku || `${product.id}-${size.id}`;
  return product.sku || String(product.id);
}
// The same for a line of an order (its code was kept when it was bought)
export const lineId = (line) => line.sku || (line.variant_id ? `${line.product_id}-${line.variant_id}` : String(line.product_id));

// A product's page. `size`: the pack size shown, for a product that comes in sizes.
export function viewedProduct(product, size, currency = shopCurrency) {
  const id = productId(product, size ? size.id : null);
  track('ViewContent', { content_ids: [id], content_type: 'product', content_name: product.name, content_category: product.category_name || undefined, value: rupees(size ? size.price : product.price), currency });
}

// Put in the cart: `qty` of the product, in `size` when it comes in sizes
export function addedToCart(product, size, qty, currency = shopCurrency) {
  const id = productId(product, size ? size.id : null);
  const price = size ? size.price : product.price;
  track('AddToCart', { content_ids: [id], content_type: 'product', content_name: product.name, contents: [{ id, quantity: qty }], value: rupees(price * qty), currency });
}

// A search on the shop page
export function searched(text) {
  if (String(text || '').trim()) track('Search', { search_string: String(text).trim() });
}

// The priced cart (orderService.priceCart's: lines of { product, qty }), as Meta takes it
function cartData(priced, currency) {
  const lines = priced.lines || [];
  const id = (line) => line.product.sku || (line.product.variant_id ? `${line.product.id}-${line.product.variant_id}` : String(line.product.id));
  return {
    content_ids: lines.map(id), content_type: 'product', contents: lines.map((line) => ({ id: id(line), quantity: line.qty, item_price: rupees(line.product.price) })),
    num_items: lines.reduce((sum, line) => sum + line.qty, 0), value: rupees(priced.total), currency,
  };
}
// The checkout page opened, and "Pay" pressed there
export const startedCheckout = (priced, currency = shopCurrency) => track('InitiateCheckout', cartData(priced, currency));
export const addedPaymentInfo = (priced, currency = shopCurrency) => track('AddPaymentInfo', cartData(priced, currency));

// An order paid for, on its page in the browser it was placed from. Its event id is the one the
// server sends it with (metaService.purchaseEvent).
export function purchased(order) {
  const items = order.items || [];
  track('Purchase', {
    content_ids: items.map(lineId), content_type: 'product', contents: items.map((line) => ({ id: lineId(line), quantity: line.quantity, item_price: rupees(line.price) })),
    num_items: items.reduce((sum, line) => sum + (line.quantity || 0), 0), value: rupees(order.total), currency: order.currency || 'INR', order_id: order.order_no,
  }, `purchase-${order.order_no}`);
}

// A new account, a bulk enquiry sent, a WhatsApp chat opened
export const registered = () => track('CompleteRegistration', { status: true });
export const enquired = () => track('Lead', { content_name: 'Bulk enquiry' });
export const contacted = () => track('Contact');
