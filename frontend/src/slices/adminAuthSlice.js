// The signed-in admin
import { createSlice } from '@reduxjs/toolkit';
import * as adminService from '../services/adminService.js';
import { thunk } from './helpers.js';

export const fetchAdmin = thunk('adminAuth/fetch', () => adminService.getAdmin());
export const adminLogin = thunk('adminAuth/login', (credentials) => adminService.login(credentials));
export const adminLogout = thunk('adminAuth/logout', () => adminService.logout());
export const changePassword = thunk('adminAuth/changePassword', ({ current, next }) => adminService.changePassword(current, next));

const signedIn = (state, { payload }) => {
  state.admin = payload;
  state.checked = true;
};
const signedOut = (state) => {
  state.admin = null;
  state.checked = true;
};

const adminAuthSlice = createSlice({
  name: 'adminAuth',
  // `checked` is false until the server has said whether an admin is signed in
  initialState: { admin: null, checked: false },
  reducers: {},
  extraReducers: (builder) => {
    builder
      .addCase(fetchAdmin.fulfilled, signedIn)
      .addCase(fetchAdmin.rejected, signedOut)
      .addCase(adminLogin.fulfilled, signedIn)
      .addCase(adminLogout.fulfilled, signedOut)
      .addCase(adminLogout.rejected, signedOut);
  },
});

export default adminAuthSlice.reducer;
