import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchCustomers = thunk('adminCustomers/fetchList', () => adminService.listCustomers());
// The customer together with their orders
export const fetchCustomer = thunk('adminCustomers/fetchOne', (id) => adminService.getCustomer(id));

const adminCustomerSlice = createSlice({
  name: 'adminCustomers',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchCustomers, 'list');
    addLoad(builder, fetchCustomer, 'detail');
  },
});

export default adminCustomerSlice.reducer;
