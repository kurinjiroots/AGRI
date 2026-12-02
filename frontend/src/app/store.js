import { configureStore } from '@reduxjs/toolkit';
import store from '../slices/storeSlice.js';
import products from '../slices/productSlice.js';
import cart, { CART_KEY, COUPON_KEY, PINCODE_KEY } from '../slices/cartSlice.js';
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

export const reduxStore = configureStore({
  reducer: {
    store, products, cart, wishlist, account, orders, support, seller, adminSellers,
    adminAuth, adminDashboard, adminProducts, adminCategories, adminOrders, adminCustomers, adminSupport, adminBanners, adminSettings,
  },
});

// Keep the cart and the wishlist across visits
// `write` turns the value into the text that is stored (JSON unless told otherwise)
function persist(key, select, write = JSON.stringify) {
  let saved = select(reduxStore.getState());
  reduxStore.subscribe(() => {
    const value = select(reduxStore.getState());
    if (value === saved) return;
    saved = value;
    try {
      localStorage.setItem(key, write(value));
    } catch { /* storage unavailable: it lasts for this visit only */ }
  });
}
persist(CART_KEY, (state) => state.cart.items);
persist(COUPON_KEY, (state) => state.cart.coupon);
persist(WISHLIST_KEY, (state) => state.wishlist.ids);
persist(PINCODE_KEY, (state) => state.cart.pincode, (value) => value);
