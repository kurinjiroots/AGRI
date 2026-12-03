import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';
import { fetchStore } from './storeSlice.js';

// Every product of the shop, for choosing from (the banner form). The product list page asks the
// server for each page of its list instead (admin/tableTools.jsx).
export const fetchAdminProducts = thunk('adminProducts/fetchList', () => adminService.listProducts());
export const fetchAdminProduct = thunk('adminProducts/fetchOne', (id) => adminService.getProduct(id));
// `form` is a FormData. Without an id a new product is created.
export const saveProduct = thunk('adminProducts/save', async ({ id, form }, { dispatch }) => {
  const saved = await (id ? adminService.updateProduct(id, form) : adminService.createProduct(form));
  // The store's list of brands may have gained one
  dispatch(fetchStore());
  return saved;
});
// The store's verdict on a seller's product
export const setProductApproval = thunk('adminProducts/setApproval', async ({ id, approval, note }, { dispatch }) => {
  const saved = await adminService.setProductApproval(id, approval, note);
  dispatch(fetchStore());
  return saved;
});
export const deleteProduct = thunk('adminProducts/delete', (id) => adminService.deleteProduct(id));

const adminProductSlice = createSlice({
  name: 'adminProducts',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchAdminProducts, 'list');
    addLoad(builder, fetchAdminProduct, 'detail');
    builder
      // The edit form must not open with the values from before the save
      .addCase(saveProduct.fulfilled, (state) => {
        state.detail = idle();
      })
      .addCase(deleteProduct.fulfilled, (state, { meta }) => {
        if (state.list.data) state.list.data = state.list.data.filter((p) => p.id !== meta.arg);
      });
  },
});

export default adminProductSlice.reducer;
