import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

// The seller with their products, money and payouts
export const fetchSellerDetail = thunk('adminSellers/fetchOne', (id) => adminService.getSeller(id));
// Without an id a new seller is created
export const saveSeller = thunk('adminSellers/save', ({ id, ...values }) => (id ? adminService.updateSeller(id, values) : adminService.createSeller(values)));
// The store's answer to a seller who signed up
export const setSellerApproval = thunk('adminSellers/setApproval', ({ id, approval }) => adminService.setSellerApproval(id, approval));
// Records money paid to the seller; answers with the seller as they stand now
export const recordPayout = thunk('adminSellers/payout', ({ id, amount, note }) => adminService.addSellerPayout(id, { amount, note }));

const detailUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id && payload.payouts) state.detail.data = payload;
};

const adminSellerSlice = createSlice({
  name: 'adminSellers',
  initialState: { detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchSellerDetail, 'detail');
    builder.addCase(recordPayout.fulfilled, detailUpdated).addCase(saveSeller.fulfilled, detailUpdated).addCase(setSellerApproval.fulfilled, detailUpdated);
  },
});

export default adminSellerSlice.reducer;
