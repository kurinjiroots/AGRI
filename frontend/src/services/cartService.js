import { post } from './http.js';

// items: [{ id, variant?, qty }]. The server answers with current prices, stock-capped quantities
// and totals. `pincode` is where it is going, for the delivery charge; `coupon` a discount code.
// Either may be empty.
export const priceCart = (items, pincode, coupon) => post('/cart', { items, pincode, coupon });
