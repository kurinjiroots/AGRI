import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { api, formatMoney } from './api.js';

// ---- Store info (name, currency, categories) ----

const StoreContext = createContext(null);
export const useStore = () => useContext(StoreContext);

export function StoreProvider({ children }) {
  const [store, setStore] = useState(null);
  const [error, setError] = useState(null);

  const reload = useCallback(() => api('/store').then(setStore).catch(setError), []);
  useEffect(() => { reload(); }, [reload]);

  useEffect(() => {
    if (store) document.title = store.settings.store_name;
  }, [store]);

  const value = useMemo(() => store && {
    ...store,
    money: (minor) => formatMoney(minor, store.settings.currency),
    reload,
  }, [store, reload]);

  if (error && !store) return <div className="page-message">Could not load the store. Please refresh the page.</div>;
  if (!value) return <div className="page-message">Loading…</div>;
  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

// ---- Customer account ----

const AccountContext = createContext(null);
export const useAccount = () => useContext(AccountContext);

export function AccountProvider({ children }) {
  // undefined = still checking, null = signed out
  const [customer, setCustomer] = useState(undefined);

  useEffect(() => {
    api('/account').then((r) => setCustomer(r.customer)).catch(() => setCustomer(null));
  }, []);

  const value = useMemo(() => {
    const signIn = (path) => async (body) => {
      const result = await api(path, { method: 'POST', body });
      setCustomer(result.customer);
    };
    return {
      customer,
      login: signIn('/account/login'),
      register: signIn('/account/register'),
      logout: async () => {
        await api('/account/logout', { method: 'POST' }).catch(() => {});
        setCustomer(null);
      },
      // The server said the sign-in is no longer valid
      expire: () => setCustomer(null),
    };
  }, [customer]);

  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}

// Sign-in page address that returns the customer to `next` afterwards
export const signInPath = (next) => `/login?next=${encodeURIComponent(next)}`;

// ---- Cart: { [productId]: quantity }, kept in the browser ----

const CART_KEY = 'cart';
const CartContext = createContext(null);
export const useCart = () => useContext(CartContext);

function readCart() {
  try {
    const saved = JSON.parse(localStorage.getItem(CART_KEY));
    return saved && typeof saved === 'object' ? saved : {};
  } catch {
    return {};
  }
}

export function CartProvider({ children }) {
  const [items, setItems] = useState(readCart);

  useEffect(() => {
    try {
      localStorage.setItem(CART_KEY, JSON.stringify(items));
    } catch { /* storage unavailable: cart lasts for this visit only */ }
  }, [items]);

  const value = useMemo(() => ({
    items,
    count: Object.values(items).reduce((sum, qty) => sum + qty, 0),
    // [{ id, qty }] as the API expects it
    list: Object.entries(items).map(([id, qty]) => ({ id: Number(id), qty })),
    add: (id, qty = 1) => setItems((cart) => ({ ...cart, [id]: (cart[id] || 0) + qty })),
    setQty: (id, qty) => setItems((cart) => {
      const next = { ...cart };
      if (qty > 0) next[id] = qty;
      else delete next[id];
      return next;
    }),
    // Replace the cart with what the server says is actually available
    sync: (lines) => setItems(Object.fromEntries(lines.map((l) => [l.product.id, l.qty]))),
    clear: () => setItems({}),
  }), [items]);

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
