import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAdminOrder = thunk('adminOrders/fetchOne', (id) => adminService.getOrder(id));
export const setOrderStatus = thunk('adminOrders/setStatus', ({ id, status }) => adminService.setOrderStatus(id, status));
// Asks the payment provider again whether the order has been paid
export const verifyOrderPayment = thunk('adminOrders/verifyPayment', (id) => adminService.verifyOrderPayment(id));

// Shiprocket: both answer with the updated order
// `key` names the parcel (the order's `shipments`, one per pickup point)
export const createShipment = thunk('adminOrders/createShipment', ({ id, key }) => adminService.createShipment(id, key));
export const assignAwb = thunk('adminOrders/assignAwb', ({ id, key, courierId }) => adminService.assignAwb(id, key, courierId));
// Sent another way: the shop's own delivery, or a courier the shop booked itself
export const sendManually = thunk('adminOrders/sendManually', ({ id, ...body }) => adminService.sendManually(id, body));
// Booked directly with a delivery partner (Delhivery), on the shop's own account with it
export const bookDirect = thunk('adminOrders/bookDirect', ({ id, key, partner, location }) => adminService.bookDirect(id, key, partner, location));

// The list of orders is not kept here: the page asks the server for each page of it (admin/tableTools.jsx).
// All of these answer with the updated order
const orderUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id) state.detail.data = payload;
};

const adminOrderSlice = createSlice({
  name: 'adminOrders',
  initialState: { detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchAdminOrder, 'detail');
    builder.addCase(setOrderStatus.fulfilled, orderUpdated).addCase(verifyOrderPayment.fulfilled, orderUpdated)
      .addCase(createShipment.fulfilled, orderUpdated).addCase(assignAwb.fulfilled, orderUpdated).addCase(sendManually.fulfilled, orderUpdated).addCase(bookDirect.fulfilled, orderUpdated);
  },
});

export default adminOrderSlice.reducer;
