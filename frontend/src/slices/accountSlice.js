// The signed-in customer and their orders
import { createSlice } from '@reduxjs/toolkit';
import * as accountService from '../services/accountService.js';
import { addLoad, idle, thunk } from './helpers.js';

export const fetchAccount = thunk('account/fetch', () => accountService.getAccount());
export const login = thunk('account/login', (credentials) => accountService.login(credentials));
export const register = thunk('account/register', (details) => accountService.register(details));
export const logout = thunk('account/logout', () => accountService.logout());
export const updateProfile = thunk('account/updateProfile', (profile) => accountService.updateProfile(profile));
// The new password from a forgotten-password link: it signs them in
export const resetPassword = thunk('account/resetPassword', ({ token, password }) => accountService.resetPassword(token, password));
export const changePassword = thunk('account/changePassword', ({ current, next }) => accountService.changePassword(current, next));
export const fetchMyOrders = thunk('account/fetchOrders', () => accountService.getMyOrders());

// "Continue with Google" leaves the shop for Google's page and comes back signed in, so the shop
// opens afresh. It is noted for this tab (for a quarter of an hour) so that coming back counts as
// signing in, not as opening the shop: the cart put together before joins the one kept with the
// account (app/accountSync.js) instead of being replaced by it.
const GOOGLE_KEY = 'google_sign_in';
export function markGoogleSignIn() {
  try {
    sessionStorage.setItem(GOOGLE_KEY, String(Date.now()));
  } catch { /* storage unavailable: the kept cart is loaded as on opening the shop */ }
}
// Whether this tab is coming back from signing in with Google (taken: it counts once)
export function takeGoogleSignIn() {
  try {
    const at = Number(sessionStorage.getItem(GOOGLE_KEY));
    sessionStorage.removeItem(GOOGLE_KEY);
    return at > 0 && Date.now() - at < 15 * 60 * 1000;
  } catch {
    return false;
  }
}

// Address book. Every change answers with the saved address and reloads the list,
// because saving one address can move the "default" mark off another.
export const fetchAddresses = thunk('account/fetchAddresses', () => accountService.getAddresses());
const addressChange = (type, run) => thunk(type, async (arg, { dispatch }) => {
  const result = await run(arg);
  await dispatch(fetchAddresses());
  return result;
});
// Without an id a new address is created
export const saveAddress = addressChange('account/saveAddress', ({ id, ...address }) =>
  (id ? accountService.updateAddress(id, address) : accountService.createAddress(address)));
export const deleteAddress = addressChange('account/deleteAddress', (id) => accountService.deleteAddress(id));

const signedIn = (state, { payload }) => {
  state.customer = payload.customer;
  state.checked = true;
};
const signedOut = (state) => {
  state.customer = null;
  state.checked = true;
  state.orders = idle();
  state.addresses = idle();
};

const accountSlice = createSlice({
  name: 'account',
  // `checked` is false until the server has said whether anyone is signed in
  initialState: { customer: null, checked: false, orders: idle(), addresses: idle() },
  reducers: {
    // The server said the sign-in is no longer valid
    sessionExpired: signedOut,
  },
  extraReducers: (builder) => {
    builder
      .addCase(fetchAccount.fulfilled, signedIn)
      .addCase(fetchAccount.rejected, signedOut)
      .addCase(login.fulfilled, signedIn)
      .addCase(register.fulfilled, signedIn)
      .addCase(resetPassword.fulfilled, signedIn)
      .addCase(updateProfile.fulfilled, signedIn)
      .addCase(logout.fulfilled, signedOut)
      .addCase(logout.rejected, signedOut);
    addLoad(builder, fetchMyOrders, 'orders');
    addLoad(builder, fetchAddresses, 'addresses');
  },
});

export const { sessionExpired } = accountSlice.actions;
export default accountSlice.reducer;
