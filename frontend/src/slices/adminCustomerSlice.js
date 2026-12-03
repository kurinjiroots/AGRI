import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

// The customer together with their orders
export const fetchCustomer = thunk('adminCustomers/fetchOne', (id) => adminService.getCustomer(id));

const adminCustomerSlice = createSlice({
  name: 'adminCustomers',
  initialState: { detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchCustomer, 'detail');
  },
});

export default adminCustomerSlice.reducer;
