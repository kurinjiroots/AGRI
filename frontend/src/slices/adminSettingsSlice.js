import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { fetchStore } from './storeSlice.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchSettings = thunk('adminSettings/fetch', () => adminService.getSettings());
// Saves, then refreshes the store info so the new name, currency and fees show everywhere
export const saveSettings = thunk('adminSettings/save', async (values, { dispatch }) => {
  const result = await adminService.saveSettings(values);
  await dispatch(fetchStore());
  return result;
});

const adminSettingsSlice = createSlice({
  name: 'adminSettings',
  initialState: { values: idle() },
  reducers: {},
  extraReducers: (builder) => addLoad(builder, fetchSettings, 'values'),
});

export default adminSettingsSlice.reducer;
