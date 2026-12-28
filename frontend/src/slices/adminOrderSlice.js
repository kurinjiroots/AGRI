import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAdminOrder = thunk('adminOrders/fetchOne', (id) => adminService.getOrder(id));
export const setOrderStatus = thunk('adminOrders/setStatus', ({ id, status, book = false }) => adminService.setOrderStatus(id, status, book));
// How a parcel is booked once the order is approved (chosen on its page before approving)
export const chooseShipping = thunk('adminOrders/chooseShipping', ({ id, ...body }) => adminService.chooseShipping(id, body));
// A parcel's packed weight and box, entered before it is booked
export const packParcel = thunk('adminOrders/packParcel', ({ id, ...body }) => adminService.packParcel(id, body));
// A parcel's courier booking cancelled, so it can be booked again
// A parcel given the tracking number of a booking made in the partner's own panel
export const changeTracking = thunk('adminOrders/changeTracking', ({ id, ...body }) => adminService.changeTracking(id, body));
export const cancelBooking = thunk('adminOrders/cancelBooking', ({ id, key, hereOnly }) => adminService.cancelBooking(id, key, hereOnly));
// Asks the payment provider again whether the order has been paid
export const verifyOrderPayment = thunk('adminOrders/verifyPayment', (id) => adminService.verifyOrderPayment(id));

// Shiprocket: both answer with the updated order
// `key` names the parcel (the order's `shipments`, one per pickup point)
export const createShipment = thunk('adminOrders/createShipment', ({ id, key, pickupId }) => adminService.createShipment(id, key, pickupId));
export const assignAwb = thunk('adminOrders/assignAwb', ({ id, key, courierId, pickupId }) => adminService.assignAwb(id, key, courierId, pickupId));
// Sent another way: the shop's own delivery, or a courier the shop booked itself
export const sendManually = thunk('adminOrders/sendManually', ({ id, ...body }) => adminService.sendManually(id, body));
// Booked directly with a delivery partner (Delhivery), on the shop's own account with it
export const bookDirect = thunk('adminOrders/bookDirect', ({ id, key, partner, location, pickupId }) => adminService.bookDirect(id, key, partner, location, pickupId));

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
      .addCase(createShipment.fulfilled, orderUpdated).addCase(assignAwb.fulfilled, orderUpdated).addCase(sendManually.fulfilled, orderUpdated).addCase(bookDirect.fulfilled, orderUpdated)
      .addCase(chooseShipping.fulfilled, orderUpdated)
      .addCase(packParcel.fulfilled, orderUpdated)
      .addCase(cancelBooking.fulfilled, orderUpdated)
      .addCase(changeTracking.fulfilled, orderUpdated);
  },
});

export default adminOrderSlice.reducer;
