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
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SpaOutlinedIcon from '@mui/icons-material/SpaOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { fetchProduct } from '../slices/productSlice.js';
import { addItem } from '../slices/cartSlice.js';
import { ProductGrid, WishButton } from '../components/ProductCard.jsx';
import ProductGallery from '../components/ProductGallery.jsx';
import QuantityInput from '../components/QuantityInput.jsx';
import { PincodeCheck } from '../components/Delivery.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { discountOf } from '../utils/format.js';
import { listProducts } from '../services/productService.js';
import { eyebrowSx, SectionHeading } from '../components/boutique/parts.jsx';
import { displayFont } from '../theme.js';
import { brand } from '../brand.js';

// Kurinji Roots' boutique look (brand.js): a larger serif title under its collection, stock as a
// coloured dot, a few promises under the button, and more from the same collection below
const boutique = brand.style === 'boutique';

// The stock line: a coloured dot and a few words
function Stock({ stock }) {
  const [colour, text] = stock < 1 ? ['#9a8f9f', 'Sold out'] : stock <= 5 ? ['#d08a1f', `Only ${stock} left`] : ['#3f8a5a', 'In stock'];
  return (
    <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }} data-stock>
      <Box sx={{ width: 9, height: 9, borderRadius: '50%', bgcolor: colour, boxShadow: `0 0 0 4px ${colour}22` }} />
      <Typography variant="body2" sx={{ fontWeight: 600, color: colour }}>{text}</Typography>
    </Stack>
  );
}

// Other products from the same collection
function MoreFromCollection({ product }) {
  const [products, setProducts] = useState(null);
  const collection = product.top_category_slug || product.parent_category_slug || product.category_slug;
  useEffect(() => {
    let live = true;
    setProducts(null);
    (collection ? listProducts({ category: collection }) : listProducts({ sort: 'newest' }))
      .then((list) => { if (live) setProducts(list.filter((p) => p.id !== product.id).slice(0, 4)); })
      .catch(() => { if (live) setProducts([]); });
    return () => { live = false; };
  }, [collection, product.id]);
  if (!products || products.length === 0) return null;
  return (
    <Box component="section" sx={{ mt: { xs: 8, md: 12 } }}>
      <SectionHeading eyebrow={product.top_category_name || product.category_name || 'From the hills'} title="You may also like" />
      <ProductGrid products={products} />
    </Box>
  );
}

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

      <Box sx={{ display: 'grid', gap: { xs: 2.5, md: boutique ? 8 : 5 }, gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, alignItems: 'start' }}>
        <ProductGallery product={product} />

        <Box>
          {product.brand && (
            <Link component={RouterLink} to={`/shop?brand=${encodeURIComponent(product.brand)}`} underline="hover" data-brand
              sx={{ display: 'inline-block', mb: 0.5, fontWeight: 700, fontSize: '.85rem', letterSpacing: '.08em', textTransform: 'uppercase' }}>{product.brand}</Link>
          )}
          {boutique && product.category_name && <Typography sx={{ ...eyebrowSx, mb: 1 }}>{product.category_name}</Typography>}
          <Typography variant="h1" sx={boutique ? { mb: 1.5, fontSize: { xs: '2rem', md: '2.75rem' }, fontWeight: 600, lineHeight: 1.1 } : { mb: 1 }}>{product.name}</Typography>
          <Typography sx={{ fontSize: '1.6rem', fontWeight: 700, color: boutique ? 'text.primary' : 'primary.dark' }}>
            {money(product.price)}
            {off > 0 && <Typography component="span" color="text.secondary" data-mrp sx={{ ml: 1, fontSize: '1.05rem', fontWeight: 400, textDecoration: 'line-through' }}>{money(product.mrp)}</Typography>}
            {off > 0 && <Box component="span" data-discount={off} sx={{ ml: 1, px: 1, py: 0.25, borderRadius: boutique ? 99 : 1.5, fontSize: '.85rem', fontWeight: 800, verticalAlign: 'middle', ...(boutique ? { px: 1.25, color: brand.secondary.contrastText, bgcolor: brand.secondary.main } : { color: '#fff', bgcolor: '#e4572e' }) }}>{boutique ? `Save ${off}%` : `${off}% OFF`}</Box>}
            {product.unit && <Typography component="span" color="text.secondary" sx={{ fontWeight: 400 }}> / {product.unit}</Typography>}
          </Typography>
          {product.seller_name && <Typography variant="body2" color="text.secondary" data-sold-by>Sold by <b>{product.seller_name}</b></Typography>}
          {off > 0 && <Typography variant="body2" data-saving sx={{ color: '#c2410c', fontWeight: 600 }}>You save {money(product.mrp - product.price)}</Typography>}
          {taxRate > 0 && (
            <Typography variant="body2" color="text.secondary" data-tax-line>
              {settings.tax_inclusive ? `Inclusive of ${taxRate}% ${settings.tax_label}` : `+ ${taxRate}% ${settings.tax_label}, added at checkout`}
            </Typography>
          )}

          {boutique ? <Box sx={{ my: 2 }}><Stock stock={product.stock} /></Box> : <Box sx={{ my: 1.5 }}>
            {product.stock < 1 && <Chip label="Out of stock" />}
            {product.stock > 5 && <Chip label="In stock" color="success" variant="outlined" size="small" />}
            {product.stock > 0 && product.stock <= 5 && <Chip label={`Only ${product.stock} left`} color="warning" size="small" />}
          </Box>}

          {product.stock > 0 && (available > 0 ? (
            <Stack direction="row" spacing={2} sx={{ alignItems: 'center', my: 2.5, flexWrap: 'wrap', rowGap: 1.5 }}>
              <QuantityInput value={qty} max={available} onChange={setQty} />
              <Button variant="contained" size="large" startIcon={<AddShoppingCartIcon />} onClick={addToCart} sx={boutique ? { flex: 1, minWidth: 200, py: 1.5 } : undefined}>Add to cart</Button>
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
          {boutique && (
            <Stack spacing={1.25} sx={{ mt: 3, p: 2.5, borderRadius: 4, bgcolor: brand.canvas }} data-promises>
              {[[SpaOutlinedIcon, 'Grown and made in the hills'], [LocalShippingOutlinedIcon, 'Packed fresh and sent with care'], [LockOutlinedIcon, 'Secure payment at checkout']].map(([Icon, text]) => (
                <Stack key={text} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}><Icon sx={{ color: 'primary.main', fontSize: 20 }} /><Typography variant="body2">{text}</Typography></Stack>
              ))}
            </Stack>
          )}

          <Collapse in={added} unmountOnExit>
            <Alert severity="success" action={<Button component={RouterLink} to="/cart" color="inherit" size="small">View cart</Button>}>
              Added to your cart.
            </Alert>
          </Collapse>

          {product.description && (
            <>
              <Divider sx={{ my: 3 }} />
              <Typography variant="h3" sx={boutique ? { mb: 1.25, fontSize: '1.3rem', fontWeight: 600 } : { mb: 1 }}>About this product</Typography>
              <Typography color="text.secondary" sx={{ whiteSpace: 'pre-line', ...(boutique && { lineHeight: 1.8, fontSize: '1.02rem' }) }}>{product.description}</Typography>
            </>
          )}
        </Box>
      </Box>
      {boutique && <MoreFromCollection product={product} />}
    </>
  );
}
