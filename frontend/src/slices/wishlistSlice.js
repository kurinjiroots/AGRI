// Wishlist: product ids the customer saved for later. Only a signed-in customer has one: it is kept
// in the browser and with their account (app/accountSync.js), and emptied here when they sign out.
import { createSlice } from '@reduxjs/toolkit';
import * as productService from '../services/productService.js';
import { logout } from './accountSlice.js';
import { addLoad, idle, thunk } from './helpers.js';

export const WISHLIST_KEY = 'wishlist';
// A product a shopper tapped the heart on before signing in: added once they have (for this visit)
const WISH_LATER_KEY = 'wish_after_sign_in';

function readSavedWishlist() {
  try {
    const saved = JSON.parse(localStorage.getItem(WISHLIST_KEY));
    return Array.isArray(saved) ? saved.filter((id) => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export function wishAfterSignIn(id) {
  try {
    sessionStorage.setItem(WISH_LATER_KEY, String(id));
  } catch { /* storage unavailable: they tap the heart again */ }
}
// The product waiting to be added (taken: it is added once), or null
export function takeWishAfterSignIn() {
  try {
    const id = Number(sessionStorage.getItem(WISH_LATER_KEY));
    sessionStorage.removeItem(WISH_LATER_KEY);
    return Number.isInteger(id) && id > 0 ? id : null;
  } catch {
    return null;
  }
}

export const selectWishlistIds = (state) => state.wishlist.ids;
export const selectIsWished = (id) => (state) => state.wishlist.ids.includes(id);

// Loads the saved products with their current price and stock
export const fetchWishlist = thunk('wishlist/fetch', (arg, { getState }) => {
  const ids = selectWishlistIds(getState());
  return ids.length ? productService.listProducts({ ids: ids.join(',') }) : [];
});

const emptied = (state) => {
  state.ids = [];
  state.products = idle();
};

const wishlistSlice = createSlice({
  name: 'wishlist',
  initialState: { ids: readSavedWishlist(), products: idle() },
  reducers: {
    toggleWish: (state, { payload: id }) => {
      state.ids = state.ids.includes(id) ? state.ids.filter((saved) => saved !== id) : [id, ...state.ids];
    },
    removeWish: (state, { payload: id }) => {
      state.ids = state.ids.filter((saved) => saved !== id);
    },
    // The wishlist as it is to be from now on (the one kept with the account, or both put together)
    setWishlist: (state, { payload: ids }) => {
      state.ids = ids;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(logout.fulfilled, emptied).addCase(logout.rejected, emptied);
    addLoad(builder, fetchWishlist, 'products');
  },
});

export const { toggleWish, removeWish, setWishlist } = wishlistSlice.actions;
export default wishlistSlice.reducer;
