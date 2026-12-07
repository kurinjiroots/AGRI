import { configureStore } from '@reduxjs/toolkit';
import store from '../slices/storeSlice.js';
import products from '../slices/productSlice.js';
import cart, { CART_KEY, COUPON_AUTO_KEY, COUPON_KEY, DECLINED_KEY, PINCODE_KEY } from '../slices/cartSlice.js';
import wishlist, { WISHLIST_KEY } from '../slices/wishlistSlice.js';
import account from '../slices/accountSlice.js';
import orders from '../slices/orderSlice.js';
import support from '../slices/supportSlice.js';
import adminSupport from '../slices/adminSupportSlice.js';
import seller from '../slices/sellerSlice.js';
import adminSellers from '../slices/adminSellerSlice.js';
import adminAuth from '../slices/adminAuthSlice.js';
import adminDashboard from '../slices/adminDashboardSlice.js';
import adminProducts from '../slices/adminProductSlice.js';
import adminCategories from '../slices/adminCategorySlice.js';
import adminOrders from '../slices/adminOrderSlice.js';
import adminCustomers from '../slices/adminCustomerSlice.js';
import adminBanners from '../slices/adminBannerSlice.js';
import adminSettings from '../slices/adminSettingsSlice.js';
import { SIGNED_IN_KEY, accountSync, watchTabs } from './accountSync.js';

export const reduxStore = configureStore({
  reducer: {
    store, products, cart, wishlist, account, orders, support, seller, adminSellers,
    adminAuth, adminDashboard, adminProducts, adminCategories, adminOrders, adminCustomers, adminSupport, adminBanners, adminSettings,
  },
  // A signed-in customer's cart and wishlist are kept with their account too
  middleware: (defaults) => defaults().prepend(accountSync.middleware),
});
watchTabs(reduxStore);

// Keep the cart and the wishlist across visits
// `write` turns the value into the text that is stored (JSON unless told otherwise); `storage`
// is localStorage unless told otherwise (sessionStorage: for this visit only)
function persist(key, select, write = JSON.stringify, storage = () => localStorage) {
  let saved = select(reduxStore.getState());
  reduxStore.subscribe(() => {
    const value = select(reduxStore.getState());
    if (value === saved) return;
    saved = value;
    try {
      storage().setItem(key, write(value));
    } catch { /* storage unavailable: it lasts for this visit only */ }
  });
}
persist(CART_KEY, (state) => state.cart.items);
persist(COUPON_KEY, (state) => state.cart.coupon);
persist(COUPON_AUTO_KEY, (state) => state.cart.couponAuto);
persist(DECLINED_KEY, (state) => state.cart.couponDeclined, JSON.stringify, () => sessionStorage);
persist(WISHLIST_KEY, (state) => state.wishlist.ids);
persist(PINCODE_KEY, (state) => state.cart.pincode, (value) => value);
// Who is signed in, for the shop's other tabs, once the server has said: their id, or '' for nobody
persist(SIGNED_IN_KEY, (state) => (state.account.checked ? String(state.account.customer ? state.account.customer.id : '') : null), (value) => value);
