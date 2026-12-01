import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAdminOrders = thunk('adminOrders/fetchList', (filter) => adminService.listOrders(filter));
export const fetchAdminOrder = thunk('adminOrders/fetchOne', (id) => adminService.getOrder(id));
export const setOrderStatus = thunk('adminOrders/setStatus', ({ id, status }) => adminService.setOrderStatus(id, status));
// Asks the payment provider again whether the order has been paid
export const verifyOrderPayment = thunk('adminOrders/verifyPayment', (id) => adminService.verifyOrderPayment(id));

// Shiprocket: both answer with the updated order
export const createShipment = thunk('adminOrders/createShipment', (id) => adminService.createShipment(id));
export const assignAwb = thunk('adminOrders/assignAwb', (id) => adminService.assignAwb(id));

// All of these answer with the updated order
const orderUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id) state.detail.data = payload;
};

const adminOrderSlice = createSlice({
  name: 'adminOrders',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchAdminOrders, 'list');
    addLoad(builder, fetchAdminOrder, 'detail');
    builder.addCase(setOrderStatus.fulfilled, orderUpdated).addCase(verifyOrderPayment.fulfilled, orderUpdated)
      .addCase(createShipment.fulfilled, orderUpdated).addCase(assignAwb.fulfilled, orderUpdated);
  },
});

export default adminOrderSlice.reducer;
