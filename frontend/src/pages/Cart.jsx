import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import LinearProgress from '@mui/material/LinearProgress';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import RemoveShoppingCartOutlinedIcon from '@mui/icons-material/RemoveShoppingCartOutlined';
import { useMoney, usePricedCart } from '../hooks.js';
import { lineKey, setQty } from '../slices/cartSlice.js';
import { ProductImage } from '../components/ProductCard.jsx';
import QuantityInput from '../components/QuantityInput.jsx';
import { CartPincode } from '../components/Delivery.jsx';
import CouponBox from '../components/CouponBox.jsx';
import OrdersClosed, { useOrdersOpen } from '../components/OrdersClosed.jsx';
import { EmptyState, ErrorAlert, Loading, PageHeader, Panel, Totals } from '../components/ui.jsx';
import CartChanges from '../components/CartChanges.jsx';
import { displayFont, panel } from '../theme.js';
import { brand } from '../brand.js';

// Kurinji Roots' boutique look (brand.js): open rows divided by hairlines, tall thumbnails
const boutique = brand.style === 'boutique';

// Two columns on desktop (content + summary that stays in view), stacked on phones
export const splitLayout = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1fr) 380px' }, alignItems: 'start' };
export const stickySummary = { position: { md: 'sticky' }, top: { md: 150 } };

// "Add ₹120 more for free delivery", with a bar that fills up. Products the store has taken out
// of free delivery do not count towards it, and their delivery is always charged: the bar says which.
export function FreeDelivery({ priced }) {
  const money = useMoney();
  const threshold = useSelector((state) => state.store.settings.free_shipping_over);
  const delivery = priced.delivery || {};
  const excluded = delivery.excluded || [];
  const charged = excluded.length > 0 && (
    <Typography variant="caption" component="p" color="text.secondary" data-free-excluded sx={{ mt: 1 }}>
      Delivery is always charged for {excluded.join(', ')}.
    </Typography>
  );
  // Everything sent from the customer's own PIN code: free whatever the order comes to
  if (delivery.local) {
    return (
      <Stack direction="row" spacing={1} data-free-delivery="local" sx={{ mb: 2.5, p: 2, borderRadius: 3, bgcolor: '#eaf6ee', alignItems: 'center' }}>
        <LocalShippingOutlinedIcon sx={{ color: '#2f8f4e', fontSize: 20 }} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>You get free delivery: it is sent from your own PIN code</Typography>
      </Stack>
    );
  }
  // Free whatever the order comes to: for every order in the shop, or given to this customer
  // (only the products always charged are not)
  if (delivery.free_for && !(excluded.length && (delivery.free_goods ?? 1) <= 0)) {
    return (
      <Box data-free-delivery={delivery.free_for} sx={{ mb: 2.5, p: 2, borderRadius: 3, bgcolor: '#eaf6ee' }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
          <LocalShippingOutlinedIcon sx={{ color: '#2f8f4e', fontSize: 20 }} />
          <Typography variant="body2" sx={{ fontWeight: 600 }}>
            {delivery.free_for === 'customer' ? 'You get free delivery on every order' : 'Free delivery on every order'}{excluded.length ? ', for the rest' : ''}
          </Typography>
        </Stack>
        {charged}
      </Box>
    );
  }
  const goods = delivery.free_goods ?? priced.subtotal - (priced.discount || 0);
  // Nothing in the cart can go free: no bar to fill
  if (!threshold || (excluded.length && goods <= 0)) {
    return charged ? <Box data-free-delivery="none" sx={{ mb: 2.5, px: 2, py: 1, borderRadius: 3, bgcolor: brand.tintSoft }}>{charged}</Box> : null;
  }
  const left = threshold - goods;
  return (
    <Box data-free-delivery sx={{ mb: 2.5, p: 2, borderRadius: 3, bgcolor: left > 0 ? brand.tintSoft : '#eaf6ee' }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
        <LocalShippingOutlinedIcon sx={{ color: left > 0 ? 'primary.main' : '#2f8f4e', fontSize: 20 }} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>
          {left > 0 ? <>Add <b>{money(left)}</b> more for <b>free delivery</b></> : excluded.length ? 'You get free delivery on the rest' : 'You get free delivery'}
        </Typography>
      </Stack>
      <LinearProgress variant="determinate" value={Math.min(100, (goods / threshold) * 100)}
        sx={{ height: 7, borderRadius: 99, bgcolor: 'rgba(0,0,0,.07)', '& .MuiLinearProgress-bar': { borderRadius: 99, bgcolor: left > 0 ? 'primary.main' : '#2f8f4e' } }} />
      {charged}
    </Box>
  );
}

// "Secure payment · UPI, cards, net banking" under the checkout button
export function PaymentPromise() {
  return (
    <Stack direction="row" spacing={1} sx={{ mt: 2, alignItems: 'center', justifyContent: 'center', color: 'text.secondary' }}>
      <LockOutlinedIcon sx={{ fontSize: 16 }} />
      <Typography variant="caption">Secure payment · UPI, cards, net banking & wallets</Typography>
    </Stack>
  );
}

export default function Cart() {
  const dispatch = useDispatch();
  const money = useMoney();
  const items = useSelector((state) => state.cart.items);
  const currency = useSelector((state) => state.store.settings.currency);
  // Live courier rates (Shiprocket's or Delhivery's): the charge needs the customer's PIN code
  const liveRates = (useSelector((state) => state.store.settings.delivery_mode) || 'flat') !== 'flat';
  const customer = useSelector((state) => state.account.customer);
  const ordersOpen = useOrdersOpen();
  const { priced, error, changed, changes } = usePricedCart();

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!priced) return <Loading />;

  if (priced.lines.length === 0) {
    return (
      <>
        <CartChanges changed={changed} changes={changes} />
        <EmptyState icon={<RemoveShoppingCartOutlinedIcon />} title="Your cart is empty"
          text={changed ? 'The items in your cart are no longer available.' : 'Add some products to get started.'}
          to="/shop" action="Browse products" />
      </>
    );
  }

  const count = priced.lines.reduce((sum, l) => sum + l.qty, 0);
  return (
    <>
      <PageHeader title="Your cart" subtitle={`${count} ${count === 1 ? 'item' : 'items'}`} />
      <CartChanges changed={changed} changes={changes} />
      <Box sx={{ ...splitLayout, ...(boutique && { gap: { xs: 4, md: 6 } }) }}>
        <Box>
          <FreeDelivery priced={priced} />
          <Box sx={boutique ? { borderTop: 1, borderColor: 'divider' } : { ...panel, p: 0 }}>
            {priced.lines.map(({ product, qty, total }) => {
              const key = lineKey({ product });
              const size = { id: product.id, variant: product.variant_id };
              return (
                <Stack key={key} data-cart-line direction="row" spacing={2}
                  sx={{ alignItems: 'center', flexWrap: { xs: 'wrap', sm: 'nowrap' }, rowGap: 1.5,
                    ...(boutique ? { py: 2.5, borderBottom: 1, borderColor: 'divider' } : { p: 2, '& + &': { borderTop: 1, borderColor: 'divider' } }) }}>
                  <Box component={RouterLink} to={`/product/${product.slug}`}
                    sx={{ width: boutique ? 88 : 76, aspectRatio: boutique ? '4 / 5' : '4 / 3', borderRadius: boutique ? 3 : 2, overflow: 'hidden', flexShrink: 0 }}>
                    <ProductImage product={product} sizes="thumb" />
                  </Box>
                  {/* On phones the name takes the rest of the first row; quantity, total and remove go below */}
                  <Box sx={{ flex: 1, minWidth: 0, flexBasis: { xs: 'calc(100% - 110px)', sm: 0 } }}>
                    {boutique && product.category_name && <Typography sx={{ color: 'text.secondary', fontSize: '.7rem', fontWeight: 600, letterSpacing: '.16em', textTransform: 'uppercase', mb: 0.25 }}>{product.category_name}</Typography>}
                    <Link component={RouterLink} to={`/product/${product.slug}`} underline="hover" color="text.primary"
                      sx={boutique ? { fontFamily: displayFont, fontWeight: 600, fontSize: '1.15rem' } : { fontWeight: 600 }}>{product.name}</Link>
                    <Typography variant="body2" color="text.secondary">
                      {product.variant_label ? <Box component="span" data-line-size sx={{ fontWeight: 600, color: 'text.primary' }}>{product.variant_label} · </Box> : null}
                      {money(product.price)}{!product.variant_label && product.unit && ` / ${product.unit}`}
                    </Typography>
                  </Box>
                  <QuantityInput value={items[key] ?? qty} max={product.stock} label={`Quantity of ${product.name}`}
                    onChange={(n) => dispatch(setQty({ ...size, qty: n }))} />
                  <Typography sx={{ fontWeight: 700, minWidth: 96, textAlign: 'right', ml: 'auto' }}>{money(total)}</Typography>
                  <IconButton aria-label={`Remove ${product.name}`} onClick={() => dispatch(setQty({ ...size, qty: 0 }))}><DeleteOutlinedIcon /></IconButton>
                </Stack>
              );
            })}
          </Box>
          <Button component={RouterLink} to="/shop" sx={{ mt: 2 }}>← Continue shopping</Button>
        </Box>

        <Panel component="aside" sx={{ ...stickySummary, ...(boutique && { bgcolor: brand.canvas, borderColor: 'transparent', borderRadius: 4 }) }}>
          <Typography variant="h2" sx={{ mb: 2 }}>Order summary</Typography>
          <Box sx={{ mb: 2 }}><CouponBox result={priced.coupon} /></Box>
          <Totals of={priced} currency={currency} />
          {/* With live courier rates, the charge depends on where it is going */}
          {liveRates && <CartPincode delivery={priced.delivery} />}
          {ordersOpen ? (
            <>
              <Button component={RouterLink} to="/checkout" variant="contained" size="large" fullWidth sx={{ mt: 2, py: 1.4 }}>
                {customer ? 'Proceed to checkout' : 'Sign in to checkout'}
              </Button>
              <PaymentPromise />
            </>
          ) : <OrdersClosed sx={{ mt: 2 }} />}
        </Panel>
      </Box>
    </>
  );
}
