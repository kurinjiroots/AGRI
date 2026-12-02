// Cart: { [key]: quantity }, kept in the browser. The server prices it.
// The key is the product's id, or "<id>:<size>" for one of the pack sizes of a product that has
// them (see cartKey). `coupon` is a discount code the shopper typed; the server says if it applies.
import { createSelector, createSlice } from '@reduxjs/toolkit';
import * as cartService from '../services/cartService.js';
import { thunk } from './helpers.js';

export const CART_KEY = 'cart';
export const COUPON_KEY = 'coupon';

// The cart key of a product, in a pack size or not
export const cartKey = (id, variant) => (variant === null || variant === undefined || variant === '' ? String(id) : `${id}:${variant}`);
const fromKey = (key) => {
  const [id, variant] = String(key).split(':');
  return variant === undefined ? { id: Number(id) } : { id: Number(id), variant: Number(variant) };
};
// The key of a line the server priced
export const lineKey = (line) => cartKey(line.product.id, line.product.variant_id);

function readSaved(key, fallback) {
  try {
    const saved = JSON.parse(localStorage.getItem(key));
    return saved ?? fallback;
  } catch {
    return fallback;
  }
}

// The pincode the customer last checked delivery for, kept across visits
export const PINCODE_KEY = 'pincode';
function readSavedPincode() {
  try {
    const saved = localStorage.getItem(PINCODE_KEY) || '';
    return /^\d{6}$/.test(saved) ? saved : '';
  } catch {
    return '';
  }
}

const fromLines = (lines) => Object.fromEntries(lines.map((l) => [lineKey(l), l.qty]));

export const selectCartItems = (state) => state.cart.items;
// [{ id, variant?, qty }] as the API expects it
export const selectCartList = createSelector(selectCartItems, (items) =>
  Object.entries(items).map(([key, qty]) => ({ ...fromKey(key), qty })));
export const selectCartCount = createSelector(selectCartItems, (items) =>
  Object.values(items).reduce((sum, qty) => sum + qty, 0));
// How many of a product (in a size) are in the cart
export const selectInCart = (id, variant) => (state) => state.cart.items[cartKey(id, variant)] || 0;

// Asks the server for current prices and totals for the cart, with the delivery charge to the
// pincode last given and the discount code, if one was entered
export const priceCart = thunk('cart/price', (arg, { getState }) => {
  const { cart } = getState();
  return cartService.priceCart(selectCartList(getState()), cart.pincode, cart.coupon);
});

const savedCart = readSaved(CART_KEY, {});
const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: savedCart && typeof savedCart === 'object' ? savedCart : {},
    pincode: readSavedPincode(), // where it is going, for the delivery charge
    coupon: typeof readSaved(COUPON_KEY, '') === 'string' ? readSaved(COUPON_KEY, '') : '',
    priced: null, // { lines, subtotal, discount, coupon, shipping, total } from the server
    error: null,
    changed: false, // the server had to change the cart (sold out, less stock than requested)
    requestId: null,
  },
  reducers: {
    // Editing the cart dismisses the "your cart was updated" notice
    addItem: (state, { payload: { id, variant, qty = 1 } }) => {
      const key = cartKey(id, variant);
      state.items[key] = (state.items[key] || 0) + qty;
      state.changed = false;
    },
    setQty: (state, { payload: { id, variant, qty } }) => {
      const key = cartKey(id, variant);
      if (qty > 0) state.items[key] = qty;
      else delete state.items[key];
      state.changed = false;
    },
    setPincode: (state, { payload }) => {
      state.pincode = payload || '';
    },
    setCoupon: (state, { payload }) => {
      state.coupon = String(payload || '').trim().toUpperCase();
    },
    // Replace the cart with what the server says is actually available
    cartAdjusted: (state, { payload: lines }) => {
      state.items = fromLines(lines);
      state.changed = true;
    },
    clearCart: (state) => {
      state.items = {};
      state.coupon = '';
      state.priced = null;
      state.changed = false;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(priceCart.pending, (state, { meta }) => {
        state.requestId = meta.requestId;
      })
      .addCase(priceCart.fulfilled, (state, { meta, payload }) => {
        if (state.requestId !== meta.requestId) return;
        state.priced = payload;
        state.error = null;
        if (payload.adjusted) {
          state.items = fromLines(payload.lines);
          state.changed = true;
        }
      })
      .addCase(priceCart.rejected, (state, { meta, payload }) => {
        if (state.requestId !== meta.requestId) return;
        state.error = payload;
      });
  },
});

export const { addItem, setQty, setPincode, setCoupon, cartAdjusted, clearCart } = cartSlice.actions;
export default cartSlice.reducer;
