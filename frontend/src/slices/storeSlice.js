// Store info every page needs: name, currency, delivery fees, categories, home banners, payment mode
import { createSlice } from '@reduxjs/toolkit';
import * as storeService from '../services/storeService.js';
import { thunk } from './helpers.js';

export const fetchStore = thunk('store/fetch', () => storeService.getStore());

const storeSlice = createSlice({
  name: 'store',
  initialState: { settings: null, categories: [], brands: [], banners: [], paymentProvider: null, paymentTest: false, loaded: false, error: null },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchStore.fulfilled, (state, { payload }) => ({ ...payload, loaded: true, error: null }))
      .addCase(fetchStore.rejected, (state, { payload }) => {
        state.error = payload;
      });
  },
});

export default storeSlice.reducer;
