import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

// { sellers, commission }: every seller with their figures, and the store's usual commission
export const fetchSellers = thunk('adminSellers/fetchList', () => adminService.listSellers());
// The seller with their products, money and payouts
export const fetchSellerDetail = thunk('adminSellers/fetchOne', (id) => adminService.getSeller(id));
// Without an id a new seller is created. The list is loaded again afterwards.
export const saveSeller = thunk('adminSellers/save', async ({ id, ...values }, { dispatch }) => {
  const saved = await (id ? adminService.updateSeller(id, values) : adminService.createSeller(values));
  await dispatch(fetchSellers());
  return saved;
});
// The store's answer to a seller who signed up. The list is loaded again afterwards.
export const setSellerApproval = thunk('adminSellers/setApproval', async ({ id, approval }, { dispatch }) => {
  const saved = await adminService.setSellerApproval(id, approval);
  await dispatch(fetchSellers());
  return saved;
});
// Records money paid to the seller; answers with the seller as they stand now
export const recordPayout = thunk('adminSellers/payout', ({ id, amount, note }) => adminService.addSellerPayout(id, { amount, note }));

const detailUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id && payload.payouts) state.detail.data = payload;
};

const adminSellerSlice = createSlice({
  name: 'adminSellers',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchSellers, 'list');
    addLoad(builder, fetchSellerDetail, 'detail');
    builder.addCase(recordPayout.fulfilled, detailUpdated).addCase(saveSeller.fulfilled, detailUpdated).addCase(setSellerApproval.fulfilled, detailUpdated);
  },
});

export default adminSellerSlice.reducer;
