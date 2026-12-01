// The signed-in customer's support requests
import { createSlice } from '@reduxjs/toolkit';
import * as accountService from '../services/accountService.js';
import { logout } from './accountSlice.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchSupportTickets = thunk('support/fetchList', () => accountService.getSupportTickets());
export const fetchSupportTicket = thunk('support/fetchOne', (id) => accountService.getSupportTicket(id));
// These three answer with the request and its whole conversation
export const createSupportTicket = thunk('support/create', (request) => accountService.createSupportTicket(request));
export const replySupportTicket = thunk('support/reply', ({ id, body }) => accountService.replySupportTicket(id, body));
export const closeSupportTicket = thunk('support/close', (id) => accountService.closeSupportTicket(id));

const ticketUpdated = (state, { payload }) => {
  if (state.detail.data && state.detail.data.id === payload.id) state.detail.data = payload;
};
const initialState = () => ({ list: idle(), detail: idle() });

const supportSlice = createSlice({
  name: 'support',
  initialState: initialState(),
  reducers: {},
  extraReducers: (builder) => {
    addLoad(builder, fetchSupportTickets, 'list');
    addLoad(builder, fetchSupportTicket, 'detail');
    builder
      .addCase(replySupportTicket.fulfilled, ticketUpdated)
      .addCase(closeSupportTicket.fulfilled, ticketUpdated)
      // The next person to sign in must not see these
      .addCase(logout.fulfilled, initialState)
      .addCase(logout.rejected, initialState);
  },
});

export default supportSlice.reducer;
