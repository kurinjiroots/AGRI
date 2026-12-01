import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAdminSupportTickets = thunk('adminSupport/fetchList', (status) => adminService.listSupportTickets(status));
export const fetchAdminSupportTicket = thunk('adminSupport/fetchOne', (id) => adminService.getSupportTicket(id));
// Both answer with the request and its whole conversation
export const replyAdminSupportTicket = thunk('adminSupport/reply', ({ id, body }) => adminService.replySupportTicket(id, body));
export const setSupportStatus = thunk('adminSupport/setStatus', ({ id, status }) => adminService.setSupportStatus(id, status));

const ticketUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id) state.detail.data = payload;
};

const adminSupportSlice = createSlice({
  name: 'adminSupport',
  initialState: { list: idle(), detail: idle() },
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchAdminSupportTickets, 'list');
    addLoad(builder, fetchAdminSupportTicket, 'detail');
    builder.addCase(replyAdminSupportTicket.fulfilled, ticketUpdated).addCase(setSupportStatus.fulfilled, ticketUpdated);
  },
});

export default adminSupportSlice.reducer;
