// The seller panel: who is signed in, and what they have loaded
import { createSlice } from '@reduxjs/toolkit';
import * as sellerService from '../services/sellerService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchSeller = thunk('seller/fetch', () => sellerService.getSeller());
export const sellerLogin = thunk('seller/login', (credentials) => sellerService.login(credentials));
export const sellerRegister = thunk('seller/register', (details) => sellerService.register(details));
export const sellerLogout = thunk('seller/logout', () => sellerService.logout());
export const changeSellerPassword = thunk('seller/changePassword', ({ current, next }) => sellerService.changePassword(current, next));

export const fetchSellerDashboard = thunk('seller/fetchDashboard', () => sellerService.getDashboard());
export const fetchSellerProducts = thunk('seller/fetchProducts', () => sellerService.listProducts());
export const fetchSellerProduct = thunk('seller/fetchProduct', (id) => sellerService.getProduct(id));
// `form` is a FormData. Without an id a new product is created.
export const saveSellerProduct = thunk('seller/saveProduct', ({ id, form }) => (id ? sellerService.updateProduct(id, form) : sellerService.createProduct(form)));
export const deleteSellerProduct = thunk('seller/deleteProduct', async (id, { dispatch }) => {
  const result = await sellerService.deleteProduct(id);
  await dispatch(fetchSellerProducts());
  return result;
});
export const fetchSellerOrders = thunk('seller/fetchOrders', () => sellerService.listOrders());
// Answers with the order as it is now
export const setSellerOrderStatus = thunk('seller/setOrderStatus', ({ id, status }) => sellerService.setOrderStatus(id, status));
export const fetchSellerEarnings = thunk('seller/fetchEarnings', () => sellerService.getEarnings());

const initialState = () => ({ seller: null, checked: false, dashboard: idle(), products: idle(), product: idle(), orders: idle(), earnings: idle() });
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
      .addCase(sellerLogout.fulfilled, signedOut)
      .addCase(sellerLogout.rejected, signedOut)
      .addCase(setSellerOrderStatus.fulfilled, (state, { payload }) => {
        if (state.orders.data) state.orders.data = state.orders.data.map((order) => (order.id === payload.id ? payload : order));
      });
    addLoad(builder, fetchSellerDashboard, 'dashboard');
    addLoad(builder, fetchSellerProducts, 'products');
    addLoad(builder, fetchSellerProduct, 'product');
    addLoad(builder, fetchSellerOrders, 'orders');
    addLoad(builder, fetchSellerEarnings, 'earnings');
  },
});

export default sellerSlice.reducer;
