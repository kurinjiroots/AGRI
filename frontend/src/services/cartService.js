import { post } from './http.js';

// items: [{ id, qty }]. The server answers with current prices, stock-capped quantities and totals.
// `pincode` is where it is going, for the delivery charge; it may be empty.
export const priceCart = (items, pincode) => post('/cart', { items, pincode });
