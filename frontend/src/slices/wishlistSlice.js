// Wishlist: product ids the shopper saved for later, kept in the browser like the cart
import { createSlice } from '@reduxjs/toolkit';
import * as productService from '../services/productService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const WISHLIST_KEY = 'wishlist';

function readSavedWishlist() {
  try {
    const saved = JSON.parse(localStorage.getItem(WISHLIST_KEY));
    return Array.isArray(saved) ? saved.filter((id) => Number.isInteger(id)) : [];
  } catch {
    return [];
  }
}

export const selectWishlistIds = (state) => state.wishlist.ids;
export const selectIsWished = (id) => (state) => state.wishlist.ids.includes(id);

// Loads the saved products with their current price and stock
export const fetchWishlist = thunk('wishlist/fetch', (arg, { getState }) => {
  const ids = selectWishlistIds(getState());
  return ids.length ? productService.listProducts({ ids: ids.join(',') }) : [];
});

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
  },
  extraReducers: (builder) => addLoad(builder, fetchWishlist, 'products'),
});

export const { toggleWish, removeWish } = wishlistSlice.actions;
export default wishlistSlice.reducer;
