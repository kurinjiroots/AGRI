// A signed-in customer's cart and wishlist are kept with their account as well as in the browser,
// so they come back when they sign in again, on this device or another. Signing out empties both
// in the browser (cartSlice, wishlistSlice), so the next person on the device starts afresh.
//
// Every tab of the shop in the browser shares the cart, the wishlist and who is signed in: a tab
// writes its changes to localStorage (app/store.js), and the others follow them here. Only the tab
// a change was made in sends it to the account, and only the part that changed, so a tab can never
// send back an older cart or wishlist than the account has.
import { createListenerMiddleware, isAnyOf } from '@reduxjs/toolkit';
import * as accountService from '../services/accountService.js';
import { fetchAccount, login, logout, register, resetPassword, sessionExpired, takeGoogleSignIn } from '../slices/accountSlice.js';
import { CART_KEY, setCartItems } from '../slices/cartSlice.js';
import { WISHLIST_KEY, setWishlist, takeWishAfterSignIn } from '../slices/wishlistSlice.js';

export const accountSync = createListenerMiddleware();

// Who is signed in, for the shop's other tabs: the customer's id, or '' for nobody (app/store.js)
export const SIGNED_IN_KEY = 'signed_in';

// The customer whose kept cart and wishlist are loaded: changes from then on go to their account
let keptFor = null;
// What the account was last sent (or had) of each, as JSON, so nothing is sent twice
const NOTHING_SENT = { cart: null, wishlist: null };
let sent = { ...NOTHING_SENT };
// True while this tab takes on a change made in another tab (that tab sends it)
let following = false;

const savedOf = (state) => ({ cart: state.cart.items, wishlist: state.wishlist.ids });
// Each line at the larger of its quantities in the two carts
function joinCarts(here, kept) {
  const joined = { ...kept };
  for (const [key, qty] of Object.entries(here)) joined[key] = Math.max(qty, joined[key] || 0);
  return joined;
}

// Sends the cart, the wishlist or both, whichever changed since the account last had them
async function send(state, closing = false) {
  if (keptFor === null) return;
  const now = savedOf(state);
  const changed = {};
  for (const part of ['cart', 'wishlist']) {
    const text = JSON.stringify(now[part]);
    if (text !== sent[part]) {
      changed[part] = now[part];
      sent[part] = text;
    }
  }
  if (!Object.keys(changed).length) return;
  try {
    await accountService.keepSaved(changed, closing);
  } catch {
    for (const part of Object.keys(changed)) sent[part] = null; // sent again with the next change
  }
}

// Signed in (or found signed in when the shop opens): what is kept with the account is loaded
accountSync.startListening({
  matcher: isAnyOf(fetchAccount.fulfilled, login.fulfilled, register.fulfilled, resetPassword.fulfilled),
  effect: async (action, api) => {
    const { customer } = action.payload || {};
    if (!customer || keptFor === customer.id) return;
    keptFor = null;
    // Signed in in another tab: that tab loads what is kept, and it reaches this tab like any
    // other change made there
    if (action.meta.arg && action.meta.arg.fromOtherTab) {
      keptFor = customer.id;
      sent = { ...NOTHING_SENT };
      return;
    }
    let kept;
    try {
      kept = await accountService.getSaved();
    } catch {
      return; // tried again when they next sign in or open the shop
    }
    const { cart, wishlist } = api.getState();
    // Opening the shop while signed in: the account has the latest (every change here was sent to
    // it). Signing in (also coming back from Google's page, which opens the shop afresh): what was
    // put in the cart before joins what was kept. Nothing kept yet: what is here is kept from now on.
    const opening = fetchAccount.fulfilled.match(action) && !takeGoogleSignIn();
    const items = kept.cart === null ? cart.items : opening ? kept.cart : joinCarts(cart.items, kept.cart);
    let ids = kept.wishlist === null ? wishlist.ids : opening ? kept.wishlist : [...new Set([...wishlist.ids, ...kept.wishlist])];
    // The heart they tapped before signing in
    const later = takeWishAfterSignIn();
    if (later && !ids.includes(later)) ids = [later, ...ids];
    sent = { cart: JSON.stringify(kept.cart), wishlist: JSON.stringify(kept.wishlist) };
    keptFor = customer.id;
    api.dispatch(setCartItems(items));
    api.dispatch(setWishlist(ids));
    await send(api.getState());
  },
});

// Signed out (here or, found when checking, in another tab), or the sign-in ran out: nothing more
// goes to the account
accountSync.startListening({
  matcher: isAnyOf(logout.pending, sessionExpired, fetchAccount.rejected),
  effect: () => {
    keptFor = null;
    sent = { ...NOTHING_SENT };
  },
});

// Each change made in this tab to the cart or the wishlist goes to the account a moment later
// (several quick changes go together)
accountSync.startListening({
  predicate: (action, state, before) => keptFor !== null && !following && (state.cart.items !== before.cart.items || state.wishlist.ids !== before.wishlist.ids),
  effect: async (action, api) => {
    api.cancelActiveListeners();
    await api.delay(400);
    await send(api.getState());
  },
});

const readJson = (text) => {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
};
const isCart = (value) => !!value && typeof value === 'object' && !Array.isArray(value);
const isWishlist = (value) => Array.isArray(value) && value.every((id) => Number.isInteger(id));

// Takes on the cart or the wishlist as another tab left it (that tab sends it to the account).
// Nothing stored (storage unavailable, or never written): this tab keeps what it has.
function follow(store, key, text) {
  const value = readJson(text);
  const state = store.getState();
  const cart = key === CART_KEY;
  if (cart ? !isCart(value) : !isWishlist(value)) return;
  const there = JSON.stringify(value);
  // The same as here: the last change was this tab's own, which this tab sends
  if (there === JSON.stringify(cart ? state.cart.items : state.wishlist.ids)) return;
  if (keptFor !== null) sent[cart ? 'cart' : 'wishlist'] = there;
  const action = cart ? setCartItems(value) : setWishlist(value);
  following = true;
  try {
    store.dispatch(action);
  } finally {
    following = false;
  }
}

// Someone else signed in, or nobody, in another tab: this tab asks the server who it is now
function checkWhoIsSignedIn(store, who) {
  const { account } = store.getState();
  if (!account.checked || who === null) return;
  if (who !== String(account.customer ? account.customer.id : '')) store.dispatch(fetchAccount({ fromOtherTab: true }));
}

function readStored(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

// Keeps this tab in step with the shop's other tabs, and sends a change not sent yet when the tab
// is put away or closed
export function watchTabs(store) {
  if (typeof window === 'undefined') return;
  window.addEventListener('storage', (event) => {
    if (event.key === CART_KEY || event.key === WISHLIST_KEY) follow(store, event.key, event.newValue);
    else if (event.key === SIGNED_IN_KEY) checkWhoIsSignedIn(store, event.newValue);
  });
  // A tab the browser paused while it was in the background may have missed changes
  const catchUp = () => {
    follow(store, CART_KEY, readStored(CART_KEY));
    follow(store, WISHLIST_KEY, readStored(WISHLIST_KEY));
    checkWhoIsSignedIn(store, readStored(SIGNED_IN_KEY));
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') catchUp();
    else send(store.getState(), true);
  });
  window.addEventListener('pageshow', (event) => { if (event.persisted) catchUp(); });
  window.addEventListener('pagehide', () => { send(store.getState(), true); });
}
