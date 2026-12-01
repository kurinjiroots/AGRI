import { get, post } from './http.js';

const orderPath = (token) => `/orders/${encodeURIComponent(token)}`;

// Creates the order and answers { token, url } with the payment page to send the customer to.
// details: { address_id, notes }; the address-book entry carries the delivery and the billing address
export const checkout = (details, items) => post('/checkout', { ...details, items });
export const getOrder = (token) => get(orderPath(token));
export const payOrder = (token) => post(`${orderPath(token)}/pay`);
// Test payments only
export const mockPay = (token) => post(`/pay/mock/${encodeURIComponent(token)}`);
// Where the parcel is: { status, url, events }
export const trackOrder = (token) => get(`${orderPath(token)}/track`);
