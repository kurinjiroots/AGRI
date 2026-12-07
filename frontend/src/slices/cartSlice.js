// Cart: { [key]: quantity }, kept in the browser. The server prices it.
// The key is the product's id, or "<id>:<size>" for one of the pack sizes of a product that has
// them (see cartKey). `coupon` is a discount code the shopper typed, or one of their offers the shop
// applied for them (`couponAuto`); the server says if it applies. `couponDeclined` are the offers they
// took off in this visit: those are not applied for them again.
// A signed-in customer's cart is also kept with their account (app/accountSync.js), so it comes back
// when they sign in again; signing out empties it here, so the next person on this device starts afresh.
import { createSelector, createSlice } from '@reduxjs/toolkit';
import * as cartService from '../services/cartService.js';
import { logout } from './accountSlice.js';
import { thunk } from './helpers.js';

export const CART_KEY = 'cart';
export const COUPON_KEY = 'coupon';
export const COUPON_AUTO_KEY = 'coupon_auto';
export const DECLINED_KEY = 'coupon_declined'; // kept for the visit only (sessionStorage)

// The cart key of a product, in a pack size or not
export const cartKey = (id, variant) => (variant === null || variant === undefined || variant === '' ? String(id) : `${id}:${variant}`);
const fromKey = (key) => {
  const [id, variant] = String(key).split(':');
  return variant === undefined ? { id: Number(id) } : { id: Number(id), variant: Number(variant) };
};
// The key of a line the server priced
export const lineKey = (line) => cartKey(line.product.id, line.product.variant_id);

function readSaved(key, fallback, storage = () => localStorage) {
  try {
    const saved = JSON.parse(storage().getItem(key));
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
// pincode last given and the discount code, if one was entered. `pricedFor` is the shopper signed
// in when it was asked (null: nobody), as the offers are theirs.
export const priceCart = thunk('cart/price', async (arg, { getState }) => {
  const { cart, account } = getState();
  const priced = await cartService.priceCart(selectCartList(getState()), cart.pincode, cart.coupon);
  return { ...priced, pricedFor: account.customer ? account.customer.id : null };
});

const emptied = (state) => {
  state.items = {};
  state.coupon = '';
  state.couponAuto = false;
  state.couponDeclined = [];
  state.priced = null;
  state.changed = false;
  state.changes = [];
};

const savedCart = readSaved(CART_KEY, {});
const cartSlice = createSlice({
  name: 'cart',
  initialState: {
    items: savedCart && typeof savedCart === 'object' ? savedCart : {},
    pincode: readSavedPincode(), // where it is going, for the delivery charge
    coupon: typeof readSaved(COUPON_KEY, '') === 'string' ? readSaved(COUPON_KEY, '') : '',
    couponAuto: readSaved(COUPON_AUTO_KEY, false) === true,
    couponDeclined: [].concat(readSaved(DECLINED_KEY, [], () => sessionStorage)).filter((c) => typeof c === 'string'),
    priced: null, // { lines, subtotal, discount, coupon, shipping, total } from the server
    error: null,
    changed: false, // the server had to change the cart (sold out, less stock than requested)
    changes: [], // and what it changed: [{ name, unit, wanted, kept, why }] (orderService.priceCart)
    requestId: null,
  },
  reducers: {
    // Editing the cart dismisses the "your cart was updated" notice
    addItem: (state, { payload: { id, variant, qty = 1 } }) => {
      const key = cartKey(id, variant);
      state.items[key] = (state.items[key] || 0) + qty;
      state.changed = false;
      state.changes = [];
    },
    setQty: (state, { payload: { id, variant, qty } }) => {
      const key = cartKey(id, variant);
      if (qty > 0) state.items[key] = qty;
      else delete state.items[key];
      state.changed = false;
      state.changes = [];
    },
    setPincode: (state, { payload }) => {
      state.pincode = payload || '';
    },
    // A code the shopper typed or tapped, or '' when they take the code off
    setCoupon: (state, { payload }) => {
      const code = String(payload || '').trim().toUpperCase();
      if (!code && state.coupon && state.couponAuto && !state.couponDeclined.includes(state.coupon)) state.couponDeclined.push(state.coupon);
      if (code) state.couponDeclined = state.couponDeclined.filter((c) => c !== code);
      state.coupon = code;
      state.couponAuto = false;
    },
    // One of their offers, applied for them (the best one for this cart)
    autoApplyCoupon: (state, { payload }) => {
      state.coupon = String(payload || '').trim().toUpperCase();
      state.couponAuto = true;
    },
    // An offer applied for them that no longer applies: taken off quietly
    dropAutoCoupon: (state) => {
      if (!state.couponAuto) return;
      state.coupon = '';
      state.couponAuto = false;
    },
    // Replace the cart with what the server says is actually available (a priced cart, as checkout
    // answers when it changed)
    cartAdjusted: (state, { payload: cart }) => {
      state.items = fromLines(cart.lines);
      state.changed = true;
      state.changes = cart.changes || [];
    },
    clearCart: emptied,
    // The cart as it is to be from now on (the one kept with the account, or both put together)
    setCartItems: (state, { payload: items }) => {
      state.items = items;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(logout.fulfilled, emptied)
      .addCase(logout.rejected, emptied)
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
          state.changes = payload.changes || [];
        }
      })
      .addCase(priceCart.rejected, (state, { meta, payload }) => {
        if (state.requestId !== meta.requestId) return;
        state.error = payload;
      });
  },
});

export const { addItem, setQty, setPincode, setCoupon, autoApplyCoupon, dropAutoCoupon, cartAdjusted, clearCart, setCartItems } = cartSlice.actions;
export default cartSlice.reducer;
