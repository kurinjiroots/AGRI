// Checkout, the order page and payment
import { createSlice } from '@reduxjs/toolkit';
import * as orderService from '../services/orderService.js';
import { selectCartList } from './cartSlice.js';
import { addLoad, idle, keyOf, thunk } from './helpers.js';

// Places the order for the current cart. Resolves to { token, url } for the payment page.
// details: { address_id, notes }; the cart's discount code goes with it
export const checkout = thunk('orders/checkout', (details, { getState }) =>
  orderService.checkout({ ...details, coupon: getState().cart.coupon }, selectCartList(getState())));
// Loading an order makes the server re-check an unpaid one with the payment provider
export const fetchOrder = thunk('orders/fetchOne', (token) => orderService.getOrder(token));
// Resolves to { url } for the payment page
export const payOrder = thunk('orders/pay', (token) => orderService.payOrder(token));
export const mockPay = thunk('orders/mockPay', (token) => orderService.mockPay(token));

const orderSlice = createSlice({
  name: 'orders',
  initialState: { current: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchOrder, 'current');
    builder.addCase(mockPay.fulfilled, (state, { meta, payload }) => {
      state.current = { ...idle(), data: payload, key: keyOf(meta.arg) };
    });
  },
});

export default orderSlice.reducer;
