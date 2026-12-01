import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import RemoveShoppingCartOutlinedIcon from '@mui/icons-material/RemoveShoppingCartOutlined';
import { useMoney, usePricedCart } from '../hooks.js';
import { setQty } from '../slices/cartSlice.js';
import { ProductImage } from '../components/ProductCard.jsx';
import QuantityInput from '../components/QuantityInput.jsx';
import { CartPincode } from '../components/Delivery.jsx';
import { EmptyState, ErrorAlert, Loading, PageHeader, Panel, Totals } from '../components/ui.jsx';
import { displayFont, panel } from '../theme.js';
import { brand } from '../brand.js';

// Kurinji Roots' boutique look (brand.js): open rows divided by hairlines, tall thumbnails
const boutique = brand.style === 'boutique';

// Two columns on desktop (content + summary that stays in view), stacked on phones
export const splitLayout = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 360px' }, alignItems: 'start' };
export const stickySummary = { position: { md: 'sticky' }, top: { md: 150 } };

export default function Cart() {
  const dispatch = useDispatch();
  const money = useMoney();
  const items = useSelector((state) => state.cart.items);
  const currency = useSelector((state) => state.store.settings.currency);
  const liveRates = useSelector((state) => state.store.settings.delivery_mode) === 'shiprocket';
  const customer = useSelector((state) => state.account.customer);
  const { priced, error, changed } = usePricedCart();

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!priced) return <Loading />;

  if (priced.lines.length === 0) {
    return (
      <EmptyState icon={<RemoveShoppingCartOutlinedIcon />} title="Your cart is empty"
        text={changed ? 'The items in your cart are no longer available.' : 'Add some products to get started.'}
        to="/shop" action="Browse products" />
    );
  }

  return (
    <>
      <PageHeader title="Your cart" />
      {changed && <Alert severity="warning" sx={{ mb: 2 }}>Your cart was updated because some items are no longer available in the quantity you chose.</Alert>}
      <Box sx={{ ...splitLayout, ...(boutique && { gap: { xs: 4, md: 6 } }) }}>
        <Box sx={boutique ? { borderTop: 1, borderColor: 'divider' } : { ...panel, p: 0 }}>
          {priced.lines.map(({ product, qty, total }) => (
            <Stack key={product.id} data-cart-line direction="row" spacing={2}
              sx={{ alignItems: 'center', flexWrap: { xs: 'wrap', sm: 'nowrap' }, rowGap: 1.5,
                ...(boutique ? { py: 2.5, borderBottom: 1, borderColor: 'divider' } : { p: 2, '& + &': { borderTop: 1, borderColor: 'divider' } }) }}>
              <Box component={RouterLink} to={`/product/${product.slug}`}
                sx={{ width: boutique ? 88 : 76, aspectRatio: boutique ? '4 / 5' : '4 / 3', borderRadius: boutique ? 3 : 2, overflow: 'hidden', flexShrink: 0 }}>
                <ProductImage product={product} />
              </Box>
              {/* On phones the name takes the rest of the first row; quantity, total and remove go below */}
              <Box sx={{ flex: 1, minWidth: 0, flexBasis: { xs: 'calc(100% - 110px)', sm: 0 } }}>
                {boutique && product.category_name && <Typography sx={{ color: 'text.secondary', fontSize: '.7rem', fontWeight: 600, letterSpacing: '.16em', textTransform: 'uppercase', mb: 0.25 }}>{product.category_name}</Typography>}
                <Link component={RouterLink} to={`/product/${product.slug}`} underline="hover" color="text.primary"
                  sx={boutique ? { fontFamily: displayFont, fontWeight: 600, fontSize: '1.15rem' } : { fontWeight: 600 }}>{product.name}</Link>
                <Typography variant="body2" color="text.secondary">{money(product.price)}{product.unit && ` / ${product.unit}`}</Typography>
              </Box>
              <QuantityInput value={items[product.id] ?? qty} max={product.stock} label={`Quantity of ${product.name}`}
                onChange={(n) => dispatch(setQty({ id: product.id, qty: n }))} />
              <Typography sx={{ fontWeight: 700, minWidth: 96, textAlign: 'right', ml: 'auto' }}>{money(total)}</Typography>
              <IconButton aria-label={`Remove ${product.name}`} onClick={() => dispatch(setQty({ id: product.id, qty: 0 }))}><DeleteOutlinedIcon /></IconButton>
            </Stack>
          ))}
        </Box>

        <Panel component="aside" sx={{ ...stickySummary, ...(boutique && { bgcolor: brand.canvas, borderColor: 'transparent', borderRadius: 4 }) }}>
          <Typography variant="h2" sx={{ mb: 1.5 }}>Order summary</Typography>
          <Totals of={priced} currency={currency} />
          {/* With live courier rates, the charge depends on where it is going */}
          {liveRates && <CartPincode delivery={priced.delivery} />}
          <Button component={RouterLink} to="/checkout" variant="contained" size="large" fullWidth sx={{ mt: 2 }}>
            {customer ? 'Checkout' : 'Sign in to checkout'}
          </Button>
          <Button component={RouterLink} to="/shop" fullWidth sx={{ mt: 1 }}>Continue shopping</Button>
        </Panel>
      </Box>
    </>
  );
}
