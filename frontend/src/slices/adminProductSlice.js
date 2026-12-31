import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';
import { fetchStore } from './storeSlice.js';

// Every product of the shop, for choosing from (the banner form). The product list page asks the
// server for each page of its list instead (admin/tableTools.jsx).
export const fetchAdminProducts = thunk('adminProducts/fetchList', () => adminService.listProducts());
export const fetchAdminProduct = thunk('adminProducts/fetchOne', (id) => adminService.getProduct(id));
// The store's decisions on a product: its approval, on or off in the shop, featured. Each answers
// with the product as it now is. (The shop's brands follow what is on sale, so they are reloaded.)
export const setProductApproval = thunk('adminProducts/setApproval', async ({ id, approval, note }, { dispatch }) => {
  const saved = await adminService.setProductApproval(id, approval, note);
  dispatch(fetchStore());
  return saved;
});
export const setProductActive = thunk('adminProducts/setActive', async ({ id, active }, { dispatch }) => {
  const saved = await adminService.setProductActive(id, active);
  dispatch(fetchStore());
  return saved;
});
export const setProductFeatured = thunk('adminProducts/setFeatured', ({ id, featured }) => adminService.setProductFeatured(id, featured));
export const setProductFreeDelivery = thunk('adminProducts/setFreeDelivery', ({ id, on }) => adminService.setProductFreeDelivery(id, on));
// Its price, stock and photos, changed by the store (the shop's prices follow, so they are reloaded)
export const saveProductChange = thunk('adminProducts/saveChange', async ({ id, form }, { dispatch }) => {
  const saved = await adminService.saveProductChange(id, form);
  dispatch(fetchStore());
  return saved;
});

const adminProductSlice = createSlice({
  name: 'adminProducts',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchAdminProducts, 'list');
    addLoad(builder, fetchAdminProduct, 'detail');
    // The product page shows the product as the decision left it
    builder.addMatcher(
      (action) => [setProductApproval, setProductActive, setProductFeatured, setProductFreeDelivery, saveProductChange].some((done) => done.fulfilled.match(action)),
      (state, { payload }) => {
        if (state.detail.data && state.detail.data.id === payload.id) state.detail.data = payload;
      },
    );
  },
});

export default adminProductSlice.reducer;
