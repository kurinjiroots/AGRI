import { useEffect, useRef } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Button from '@mui/material/Button';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import { useLoad } from '../hooks.js';
import { fetchWishlist, selectWishlistIds } from '../slices/wishlistSlice.js';
import { ProductGrid, ProductGridSkeleton } from '../components/ProductCard.jsx';
import { EmptyState, ErrorAlert, Loading, PageHeader } from '../components/ui.jsx';
import { signInPath } from '../utils/format.js';

// The wishlist is a signed-in customer's (kept with their account): anyone else is asked to sign in
export default function Wishlist() {
  const { customer, checked } = useSelector((state) => state.account);
  if (!checked) return <Loading />;
  if (!customer) {
    return (
      <EmptyState icon={<FavoriteBorderIcon />} title="Sign in to see your wishlist"
        text="Your wishlist is kept with your account. Sign in or create one, then tap the heart on any product to save it here." to={`${signInPath('/wishlist')}&for=wishlist`} action="Sign in" />
    );
  }
  return <SavedProducts />;
}

function SavedProducts() {
  const dispatch = useDispatch();
  const ids = useSelector(selectWishlistIds);
  // Loaded once when the page opens; taking a product out just hides its card
  const { data, error } = useLoad(fetchWishlist, (state) => state.wishlist.products);

  // Loaded again, once, when products were added since (the wishlist kept with the account
  // arriving after the page opened). Products no longer on sale never come back, so it stops there.
  const askedFor = useRef('');
  useEffect(() => {
    if (!data || !ids.some((id) => !data.find((p) => p.id === id))) return;
    const key = ids.join(',');
    if (askedFor.current === key) return;
    askedFor.current = key;
    dispatch(fetchWishlist());
  }, [data, ids, dispatch]);

  if (ids.length === 0) {
    return (
      <EmptyState icon={<FavoriteBorderIcon />} title="Your wishlist is empty"
        text="Tap the heart on any product to save it here for later." to="/shop" action="Browse products" />
    );
  }

  // In the order they were saved, newest first. Products no longer on sale are left out.
  const products = data && ids.map((id) => data.find((p) => p.id === id)).filter(Boolean);

  return (
    <>
      <PageHeader title="My wishlist" subtitle={`${ids.length} saved ${ids.length === 1 ? 'product' : 'products'}`}
        action={<Button component={RouterLink} to="/cart" variant="outlined">Go to cart</Button>} />
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!products && !error && <ProductGridSkeleton count={Math.min(ids.length, 8)} />}
      {products && products.length === 0 && (
        <EmptyState icon={<FavoriteBorderIcon />} text="The products you saved are no longer available." to="/shop" action="Browse products" />
      )}
      {products && products.length > 0 && <ProductGrid products={products} reveal={false} moveToCart />}
    </>
  );
}
