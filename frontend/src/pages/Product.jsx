import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Breadcrumbs from '@mui/material/Breadcrumbs';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Collapse from '@mui/material/Collapse';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import AddShoppingCartIcon from '@mui/icons-material/AddShoppingCart';
import { useLoad, useMoney } from '../hooks.js';
import { fetchProduct } from '../slices/productSlice.js';
import { addItem } from '../slices/cartSlice.js';
import { WishButton } from '../components/ProductCard.jsx';
import ProductGallery from '../components/ProductGallery.jsx';
import QuantityInput from '../components/QuantityInput.jsx';
import { PincodeCheck } from '../components/Delivery.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { discountOf } from '../utils/format.js';

export default function Product() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const money = useMoney();
  const cartItems = useSelector((state) => state.cart.items);
  const settings = useSelector((state) => state.store.settings);
  const { data: product, error, loading } = useLoad(fetchProduct, (state) => state.products.detail, slug);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setQty(1);
    setAdded(false);
  }, [slug]);

  if (loading && !product) return <Loading />;
  if (error) {
    return <EmptyState text={error.status === 404 ? 'This product is no longer available.' : error.message} to="/shop" action="Back to shop" />;
  }

  const inCart = cartItems[product.id] || 0;
  const off = discountOf(product);
  // The product's own tax rate, or the store's usual one
  const taxRate = settings.tax_enabled ? (product.tax_rate ?? settings.tax_rate) : 0;
  const available = product.stock - inCart;

  function addToCart() {
    dispatch(addItem({ id: product.id, qty: Math.max(1, Math.min(qty, available)) }));
    setAdded(true);
    setQty(1);
  }

  return (
    <>
      <Breadcrumbs sx={{ mb: 2 }}>
        <Link component={RouterLink} to="/shop" underline="hover" color="inherit">Shop</Link>
        {product.top_category_slug && (
          <Link component={RouterLink} to={`/shop?category=${product.top_category_slug}`} underline="hover" color="inherit">{product.top_category_name}</Link>
        )}
        {product.parent_category_slug && (
          <Link component={RouterLink} to={`/shop?category=${product.parent_category_slug}`} underline="hover" color="inherit">{product.parent_category_name}</Link>
        )}
        {product.category_slug && (
          <Link component={RouterLink} to={`/shop?category=${product.category_slug}`} underline="hover" color="inherit">{product.category_name}</Link>
        )}
      </Breadcrumbs>

      <Box sx={{ display: 'grid', gap: { xs: 2.5, md: 5 }, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, alignItems: 'start' }}>
        <ProductGallery product={product} />

        <Box>
          {product.brand && (
            <Link component={RouterLink} to={`/shop?brand=${encodeURIComponent(product.brand)}`} underline="hover" data-brand
              sx={{ display: 'inline-block', mb: 0.5, fontWeight: 700, fontSize: '.85rem', letterSpacing: '.08em', textTransform: 'uppercase' }}>{product.brand}</Link>
          )}
          <Typography variant="h1" sx={{ mb: 1 }}>{product.name}</Typography>
          <Typography sx={{ fontSize: '1.6rem', fontWeight: 700, color: 'primary.dark' }}>
            {money(product.price)}
            {off > 0 && <Typography component="span" color="text.secondary" data-mrp sx={{ ml: 1, fontSize: '1.05rem', fontWeight: 400, textDecoration: 'line-through' }}>{money(product.mrp)}</Typography>}
            {off > 0 && <Box component="span" data-discount={off} sx={{ ml: 1, px: 1, py: 0.25, borderRadius: 1.5, fontSize: '.85rem', fontWeight: 800, color: '#fff', bgcolor: '#e4572e', verticalAlign: 'middle' }}>{off}% OFF</Box>}
            {product.unit && <Typography component="span" color="text.secondary" sx={{ fontWeight: 400 }}> / {product.unit}</Typography>}
          </Typography>
          {product.seller_name && <Typography variant="body2" color="text.secondary" data-sold-by>Sold by <b>{product.seller_name}</b></Typography>}
          {off > 0 && <Typography variant="body2" data-saving sx={{ color: '#c2410c', fontWeight: 600 }}>You save {money(product.mrp - product.price)}</Typography>}
          {taxRate > 0 && (
            <Typography variant="body2" color="text.secondary" data-tax-line>
              {settings.tax_inclusive ? `Inclusive of ${taxRate}% ${settings.tax_label}` : `+ ${taxRate}% ${settings.tax_label}, added at checkout`}
            </Typography>
          )}

          <Box sx={{ my: 1.5 }}>
            {product.stock < 1 && <Chip label="Out of stock" />}
            {product.stock > 5 && <Chip label="In stock" color="success" variant="outlined" size="small" />}
            {product.stock > 0 && product.stock <= 5 && <Chip label={`Only ${product.stock} left`} color="warning" size="small" />}
          </Box>

          {product.stock > 0 && (available > 0 ? (
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', my: 2.5, flexWrap: 'wrap', rowGap: 1.5 }}>
              <QuantityInput value={qty} max={available} onChange={setQty} />
              <Button variant="contained" size="large" startIcon={<AddShoppingCartIcon />} onClick={addToCart}>Add to cart</Button>
              <WishButton product={product} size="large" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper' }} />
            </Stack>
          ) : (
            <Typography color="text.secondary" sx={{ my: 2 }}>All available stock is already in your cart.</Typography>
          ))}
          {/* Out of stock or all in the cart: it can still be saved for later */}
          {(product.stock < 1 || available <= 0) && (
            <WishButton product={product} size="large" sx={{ border: 1, borderColor: 'divider', bgcolor: 'background.paper', mb: 2 }} />
          )}

          <PincodeCheck product={product} qty={qty} />

          <Collapse in={added} unmountOnExit>
            <Alert severity="success" action={<Button component={RouterLink} to="/cart" color="inherit" size="small">View cart</Button>}>
              Added to your cart.
            </Alert>
          </Collapse>

          {product.description && (
            <>
              <Divider sx={{ my: 3 }} />
              <Typography variant="h3" sx={{ mb: 1 }}>About this product</Typography>
              <Typography color="text.secondary" sx={{ whiteSpace: 'pre-line' }}>{product.description}</Typography>
            </>
          )}
        </Box>
      </Box>
    </>
  );
}
