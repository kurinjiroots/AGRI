// A signed-in customer's cart and wishlist are kept with their account as well as in the browser,
// so they come back when they sign in again, on this device or another. Signing out empties both
// in the browser (cartSlice, wishlistSlice), so the next person on the device starts afresh.
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import * as accountService from '../services/accountService.js';
import { fetchAccount, login, logout, register, sessionExpired } from '../slices/accountSlice.js';
import { setCartItems } from '../slices/cartSlice.js';
import { setWishlist, takeWishAfterSignIn } from '../slices/wishlistSlice.js';

export const accountSync = createListenerMiddleware();

// The customer whose kept cart and wishlist are loaded: changes from then on go to their account
let keptFor = null;
// What the account was last sent (or had), so nothing is sent twice: JSON of { cart, wishlist }
let sent = null;

const savedOf = (state) => ({ cart: state.cart.items, wishlist: state.wishlist.ids });
// Each line at the larger of its quantities in the two carts
function joinCarts(here, kept) {
  const joined = { ...kept };
  for (const [key, qty] of Object.entries(here)) joined[key] = Math.max(qty, joined[key] || 0);
  return joined;
}

async function send(state, closing = false) {
  if (keptFor === null) return;
  const now = JSON.stringify(savedOf(state));
  if (now === sent) return;
  sent = now;
  try {
    await accountService.keepSaved(savedOf(state), closing);
  } catch {
    sent = null; // sent again with the next change
  }
}

// Signed in (or found signed in when the shop opens): what is kept with the account is loaded
accountSync.startListening({
  matcher: isAnyOf(fetchAccount.fulfilled, login.fulfilled, register.fulfilled),
  effect: async (action, api) => {
    const { customer } = action.payload || {};
    if (!customer || keptFor === customer.id) return;
    keptFor = null;
    let kept;
    try {
      kept = await accountService.getSaved();
    } catch {
      return; // tried again when they next sign in or open the shop
    }
    const { cart, wishlist } = api.getState();
    // Opening the shop while signed in: the account has the latest (every change here was sent to
    // it). Signing in: what was put in the cart before joins what was kept. Nothing kept yet: what
    // is here is kept from now on.
    const opening = fetchAccount.fulfilled.match(action);
    const items = kept.cart === null ? cart.items : opening ? kept.cart : joinCarts(cart.items, kept.cart);
    let ids = kept.wishlist === null ? wishlist.ids : opening ? kept.wishlist : [...new Set([...wishlist.ids, ...kept.wishlist])];
    // The heart they tapped before signing in
    const later = takeWishAfterSignIn();
    if (later && !ids.includes(later)) ids = [later, ...ids];
    sent = JSON.stringify({ cart: kept.cart, wishlist: kept.wishlist });
    keptFor = customer.id;
    api.dispatch(setCartItems(items));
    api.dispatch(setWishlist(ids));
    await send(api.getState());
  },
});

// Signed out, or the sign-in ran out: nothing more goes to the account
accountSync.startListening({
  matcher: isAnyOf(logout.pending, sessionExpired),
  effect: () => {
    keptFor = null;
    sent = null;
  },
});

// Each change to the cart or the wishlist goes to the account a moment later (several quick
// changes go together)
accountSync.startListening({
  predicate: (action, state, before) => keptFor !== null && (state.cart.items !== before.cart.items || state.wishlist.ids !== before.wishlist.ids),
  effect: async (action, api) => {
    api.cancelActiveListeners();
    await api.delay(400);
    await send(api.getState());
  },
});

// A change not sent yet when the page is closed still goes
export function sendOnClose(getState) {
  if (typeof window === 'undefined') return;
  window.addEventListener('pagehide', () => { send(getState(), true); });
}
