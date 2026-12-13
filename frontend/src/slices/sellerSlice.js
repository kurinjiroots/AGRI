// The seller panel: who is signed in, and what they have loaded
import { createSlice } from '@reduxjs/toolkit';
import * as sellerService from '../services/sellerService.js';
import { addLoad, idle, thunk } from './helpers.js';
import { makeSharePictures } from '../utils/sharePictures.js';

export const fetchSeller = thunk('seller/fetch', () => sellerService.getSeller());
export const sellerLogin = thunk('seller/login', (credentials) => sellerService.login(credentials));
export const sellerLogout = thunk('seller/logout', () => sellerService.logout());
export const changeSellerPassword = thunk('seller/changePassword', ({ current, next }) => sellerService.changePassword(current, next));
export const saveSellerProfile = thunk('seller/saveProfile', (values) => sellerService.updateProfile(values));
export const sellerResetPassword = thunk('seller/resetPassword', ({ token, password }) => sellerService.resetPassword(token, password));

export const fetchSellerDashboard = thunk('seller/fetchDashboard', () => sellerService.getDashboard());
export const fetchSellerProduct = thunk('seller/fetchProduct', (id) => sellerService.getProduct(id));
// `form` is a FormData. Without an id a new product is created. Its main photo's copy for link
// previews is made straight after (utils/sharePictures.js).
export const saveSellerProduct = thunk('seller/saveProduct', async ({ id, form }) => {
  const saved = await (id ? sellerService.updateProduct(id, form) : sellerService.createProduct(form));
  makeSharePictures(sellerService.sharePicturesNeeded, sellerService.saveSharePicture);
  return saved;
});
export const deleteSellerProduct = thunk('seller/deleteProduct', (id) => sellerService.deleteProduct(id));
// (The lists of products and orders are not kept here: each page of them is asked for as it is shown.)
// Answers with the order as it is now
export const setSellerOrderStatus = thunk('seller/setOrderStatus', ({ id, status }) => sellerService.setOrderStatus(id, status));
export const fetchSellerEarnings = thunk('seller/fetchEarnings', () => sellerService.getEarnings());

const initialState = () => ({ seller: null, checked: false, dashboard: idle(), product: idle(), earnings: idle() });
const signedIn = (state, { payload }) => ({ ...initialState(), seller: payload, checked: true });
const signedOut = () => ({ ...initialState(), checked: true });

const sellerSlice = createSlice({
  name: 'seller',
  // `checked` is false until the server has said whether a seller is signed in
  initialState: initialState(),
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchSeller.fulfilled, (state, { payload }) => { state.seller = payload; state.checked = true; })
      .addCase(fetchSeller.rejected, signedOut)
      .addCase(sellerLogin.fulfilled, signedIn)
      .addCase(sellerResetPassword.fulfilled, (state, { payload }) => (payload.seller ? signedIn(state, { payload: payload.seller }) : undefined))
      .addCase(saveSellerProfile.fulfilled, (state, { payload }) => { state.seller = payload; })
      .addCase(sellerLogout.fulfilled, signedOut)
      .addCase(sellerLogout.rejected, signedOut);
    addLoad(builder, fetchSellerDashboard, 'dashboard');
    addLoad(builder, fetchSellerProduct, 'product');
    addLoad(builder, fetchSellerEarnings, 'earnings');
  },
});

export default sellerSlice.reducer;
