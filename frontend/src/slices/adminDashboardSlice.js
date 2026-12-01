import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchDashboard = thunk('adminDashboard/fetch', () => adminService.getDashboard());

const adminDashboardSlice = createSlice({
  name: 'adminDashboard',
  initialState: { summary: idle() },
  reducers: {},
  extraReducers: (builder) => addLoad(builder, fetchDashboard, 'summary'),
});

export default adminDashboardSlice.reducer;
