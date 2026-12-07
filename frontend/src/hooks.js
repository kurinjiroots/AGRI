import { useCallback, useEffect, useMemo } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { keyOf } from './slices/helpers.js';
import { priceCart } from './slices/cartSlice.js';
import { categoryTree, formatMoney } from './utils/format.js';

const NOT_LOADED = { data: null, error: null, loading: true };

// Runs a load thunk for `arg` (again whenever `arg` changes) and returns its
// { data, error, loading, reload } from the slice state picked by `select`.
// Data loaded for a different `arg` is never returned.
export function useLoad(loadThunk, select, arg) {
  const dispatch = useDispatch();
  const key = keyOf(arg);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(() => dispatch(loadThunk(arg)), [dispatch, loadThunk, key]);
  useEffect(() => { reload(); }, [reload]);
  const state = useSelector(select);
  return { ...(state.key === key ? state : NOT_LOADED), reload };
}

// money(1250) -> "₹12.50" in the store's currency
export function useMoney() {
  const currency = useSelector((state) => state.store.settings.currency);
  return useCallback((minor) => formatMoney(minor, currency), [currency]);
}

// Top-level categories, each with its subcategories in `children`
export function useCategoryTree() {
  const categories = useSelector((state) => state.store.categories);
  return useMemo(() => categoryTree(categories), [categories]);
}

// Keeps the cart priced by the server: { priced, error, changed }. If the server had to
// change the cart, the slice updates the saved cart to match and sets `changed`.
export function usePricedCart() {
  const dispatch = useDispatch();
  const { items, pincode, coupon, priced, error, changed, changes } = useSelector((state) => state.cart);
  const shopper = useSelector((state) => state.account.customer?.id || '');
  // Priced again whenever the cart, the delivery pincode or the discount code changes, and on
  // signing in or out (some codes are for new or chosen customers, and the offers are theirs)
  const key = `${JSON.stringify(items)}|${pincode}|${coupon}|${shopper}`;
  useEffect(() => { dispatch(priceCart()); }, [dispatch, key]);
  return { priced, error, changed, changes };
}
