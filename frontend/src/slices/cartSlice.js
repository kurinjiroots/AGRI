// Cart: { [productId]: quantity }, kept in the browser. The server prices it.
import { createSelector, createSlice } from '@reduxjs/toolkit';
import * as cartService from '../services/cartService.js';
import { thunk } from './helpers.js';

export const CART_KEY = 'cart';

function readSavedCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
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

const fromLines = (lines) => Object.fromEntries(lines.map((l) => [l.product.id, l.qty]));

export const selectCartItems = (state) => state.cart.items;
// [{ id, qty }] as the API expects it
export const selectCartList = createSelector(selectCartItems, (items) =>
  Object.entries(items).map(([id, qty]) => ({ id: Number(id), qty })));
export const selectCartCount = createSelector(selectCartItems, (items) =>
  Object.values(items).reduce((sum, qty) => sum + qty, 0));

// Asks the server for current prices and totals for the cart
// …and the delivery charge to the pincode that was last given
export const priceCart = thunk('cart/price', (arg, { getState }) => cartService.priceCart(selectCartList(getState()), getState().cart.pincode));

const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: readSavedCart(),
    pincode: readSavedPincode(), // where it is going, for the delivery charge
    priced: null, // { lines, subtotal, shipping, total } from the server
    error: null,
    changed: false, // the server had to change the cart (sold out, less stock than requested)
    requestId: null,
  },
  reducers: {
    // Editing the cart dismisses the "your cart was updated" notice
    addItem: (state, { payload: { id, qty = 1 } }) => {
      state.items[id] = (state.items[id] || 0) + qty;
      state.changed = false;
    },
    setQty: (state, { payload: { id, qty } }) => {
      if (qty > 0) state.items[id] = qty;
      else delete state.items[id];
      state.changed = false;
    },
    setPincode: (state, { payload }) => {
      state.pincode = payload || '';
    },
    // Replace the cart with what the server says is actually available
    cartAdjusted: (state, { payload: lines }) => {
      state.items = fromLines(lines);
      state.changed = true;
    },
    clearCart: (state) => {
      state.items = {};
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

export const { addItem, setQty, setPincode, cartAdjusted, clearCart } = cartSlice.actions;
export default cartSlice.reducer;
