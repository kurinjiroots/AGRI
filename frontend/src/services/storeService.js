import { get, request } from './http.js';

// Store name, currency, delivery fees, categories and the payment mode of the current shop,
// or of `store` when named ('agro' or 'hills')
export const getStore = (store) => (store ? request('/store', { store }) : get('/store'));
// Can this product be delivered to the pincode, when, and for how much?
export const checkPincode = (pincode, productId, qty = 1) => get(`/shipping/check?${new URLSearchParams({ pincode, product: productId, qty })}`);
