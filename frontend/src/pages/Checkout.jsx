import { useEffect, useRef, useState } from 'react';
import { addedPaymentInfo, startedCheckout } from '../utils/metaPixel.js';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Link from '@mui/material/Link';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import { useLoad, useMoney, usePricedCart } from '../hooks.js';
import { fetchAddresses, sessionExpired } from '../slices/accountSlice.js';
import { cartAdjusted, lineKey, priceCart, setPincode } from '../slices/cartSlice.js';
import CouponBox from '../components/CouponBox.jsx';
import OrdersClosed, { useOrdersOpen } from '../components/OrdersClosed.jsx';
import { checkout } from '../slices/orderSlice.js';
import { signInPath } from '../utils/format.js';
import { AddressDialog, AddressEntry, AddressHeading } from '../components/Address.jsx';
import { arrival, Parcels } from '../components/Delivery.jsx';
import { EmptyState, ErrorAlert, Loading, PageHeader, Panel, Totals } from '../components/ui.jsx';
import CartChanges from '../components/CartChanges.jsx';
import { splitLayout, stickySummary } from './Cart.jsx';
import { brand } from '../brand.js';

export const PENDING_ORDER_KEY = 'pendingOrder';

// Paying needs a signed-in customer; everyone else is sent to sign in first.
// While online orders are closed the page just says so, with a way to sign in: the admin's test
// customers can order all the same once they have.
export default function Checkout() {
  const { customer, checked } = useSelector((state) => state.account);
  const ordersOpen = useOrdersOpen();
  if (!ordersOpen) {
    return (
      <Box sx={{ maxWidth: 560, mx: 'auto' }}>
        <PageHeader title="Checkout" />
        <OrdersClosed />
        <Stack direction="row" spacing={1.5} sx={{ mt: 2.5 }}>
          <Button component={RouterLink} to="/cart" variant="contained">Back to your cart</Button>
          {checked && !customer && <Button component={RouterLink} to={signInPath('/checkout')} data-closed-sign-in>Sign in</Button>}
        </Stack>
      </Box>
    );
  }
  if (!checked) return <Loading />;
  if (!customer) return <Navigate to={signInPath('/checkout')} replace />;
  return <CheckoutForm account={customer} />;
}

// One entry from the address book as a choice: its delivery address and its billing address
function AddressChoice({ entry, selected, onSelect, onEdit }) {
  return (
    <Box component="label" data-choice={entry.id}
      sx={{
        display: 'flex', alignItems: 'flex-start', gap: 0.5, p: 1.5, pr: 2, borderRadius: 2, cursor: 'pointer',
        border: 2, borderColor: selected ? 'primary.main' : 'divider', bgcolor: selected ? brand.tintSoft : 'background.paper',
        transition: 'border-color .2s, background-color .2s', '&:hover': { borderColor: selected ? 'primary.main' : 'primary.light' },
      }}>
      <Radio name="address" checked={selected} onChange={onSelect} value={entry.id} sx={{ mt: -0.5 }} />
      <Box sx={{ flex: 1, minWidth: 0 }}>
        <AddressHeading address={entry} />
        <AddressEntry entry={entry} />
        <Button size="small" onClick={(event) => { event.preventDefault(); onEdit(); }} sx={{ mt: 1, ml: -0.75 }}>Edit</Button>
      </Box>
    </Box>
  );
}

function CheckoutForm({ account }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const money = useMoney();
  const { paymentProvider, paymentTest, settings } = useSelector((state) => state.store);
  const { priced, error: cartError, changed, changes } = usePricedCart();
  // The checkout opened, for the shop's Meta Pixel: once, with the cart as first priced
  const told = useRef(false);
  useEffect(() => {
    if (told.current || !priced || !(priced.lines || []).length) return;
    told.current = true;
    startedCheckout(priced);
  }, [priced]);
  const { data: addresses, error: addressError } = useLoad(fetchAddresses, (state) => state.account.addresses);

  const [addressId, setAddressId] = useState(null);
  const [notes, setNotes] = useState('');
  // Updates about this order on WhatsApp too (to the delivery address's mobile number)
  const [whatsappUpdates, setWhatsappUpdates] = useState(true);
  const [dialog, setDialog] = useState(undefined); // undefined = closed, otherwise the entry to edit, or null for a new one
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Start from the customer's default, and recover if the chosen entry is deleted
  useEffect(() => {
    if (!addresses || addresses.some((a) => a.id === addressId)) return;
    setAddressId((addresses.find((a) => a.is_default) || addresses[0])?.id ?? null);
  }, [addresses, addressId]);

  // Delivery is priced to the address that is chosen
  const chosen = (addresses || []).find((a) => a.id === addressId);
  const chosenPincode = chosen ? chosen.pincode : null;
  useEffect(() => {
    if (chosenPincode !== null) dispatch(setPincode(chosenPincode));
  }, [dispatch, chosenPincode]);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    if (priced) addedPaymentInfo(priced);
    try {
      const { token, url } = await dispatch(checkout({ address_id: addressId, notes, whatsapp_updates: whatsappUpdates })).unwrap();
      // The cart is emptied once the order page confirms this order was paid
      try { localStorage.setItem(PENDING_ORDER_KEY, token); } catch { /* ignore */ }
      window.location.assign(url);
    } catch (err) {
      setBusy(false);
      if (err.status === 401) return dispatch(sessionExpired());
      // The discount code stopped applying (expired, used up): say why here, with the total without it
      if (err.status === 409 && err.data?.errors?.coupon) {
        setError(err.message);
        dispatch(priceCart());
        return;
      }
      if (err.status === 409 && err.data?.cart) {
        dispatch(cartAdjusted(err.data.cart));
        navigate('/cart');
        return;
      }
      setError(err.message);
    }
  }

  if (cartError) return <ErrorAlert>{cartError.message}</ErrorAlert>;
  if (addressError) return <ErrorAlert>{addressError.message}</ErrorAlert>;
  if (!priced || !addresses) return <Loading />;
  if (priced.lines.length === 0) return <><CartChanges changed={changed} changes={changes} /><EmptyState title="Your cart is empty" to="/shop" action="Browse products" /></>;

  const delivery = priced.delivery || {};
  // No courier goes to the chosen address…
  const undeliverable = !!addressId && delivery.serviceable === false;
  // …or the charge for it has not come back yet
  const waiting = !!addressId && (delivery.pending || (delivery.pincode !== undefined && delivery.pincode !== chosenPincode));

  return (
    <>
      <PageHeader title="Checkout" subtitle={<>Signed in as {account.email}. <Link component={RouterLink} to="/account">My account</Link></>} />
      <Box component="form" onSubmit={submit} noValidate sx={splitLayout}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          {/* Items that sold out (or ran low) since they went in the cart */}
          <CartChanges changed={changed} changes={changes} />

          <Panel>
            <Typography variant="h2" sx={{ mb: 0.5 }}>1. Delivery and billing address</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
              Choose where to send this order. Each saved address comes with its billing address.
            </Typography>
            {addresses.length === 0 ? (
              <>
                <Typography sx={{ mb: 1 }}>You have no saved address yet.</Typography>
                <Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog(null)}>Add an address</Button>
              </>
            ) : (
              <>
                <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
                  {addresses.map((a) => (
                    <AddressChoice key={a.id} entry={a} selected={a.id === addressId} onSelect={() => setAddressId(a.id)} onEdit={() => setDialog(a)} />
                  ))}
                </Box>
                <Button startIcon={<AddIcon />} onClick={() => setDialog(null)} sx={{ mt: 1.5, ml: -0.75 }}>Use a new address</Button>
              </>
            )}
          </Panel>

          <Panel>
            <Typography variant="h2" sx={{ mb: 2 }}>2. Order notes</Typography>
            <TextField name="notes" label="Anything we should know? (optional)" multiline rows={3} size="medium" value={notes} onChange={(event) => setNotes(event.target.value)} />
            <FormControlLabel sx={{ mt: 1.5, mr: 0 }}
              control={<Checkbox name="whatsapp_updates" checked={whatsappUpdates} onChange={(event) => setWhatsappUpdates(event.target.checked)} />}
              label={<Typography variant="body2">Send me updates about this order on WhatsApp{chosen?.phone ? ` (${chosen.phone})` : ''}, as well as by email</Typography>} />
          </Panel>
        </Stack>

        <Panel component="aside" sx={stickySummary}>
          <Typography variant="h2" sx={{ mb: 1 }}>Your order</Typography>
          {priced.lines.map(({ product, qty, total }) => (
            <Stack key={lineKey({ product })} direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <span>{qty} × {product.name}{product.variant_label && <Typography component="span" color="text.secondary"> ({product.variant_label})</Typography>}</span>
              <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{money(total)}</Box>
            </Stack>
          ))}
          <Box sx={{ mt: 2 }}><CouponBox result={priced.coupon} /></Box>
          <Box sx={{ mt: 1.5 }}><Totals of={priced} currency={settings.currency} /></Box>
          {undeliverable && <Alert severity="error" data-undeliverable sx={{ mt: 1.5 }}>{delivery.message}. Choose another address to continue.</Alert>}
          {delivery.serviceable && (delivery.etd || delivery.days) && (
            <Typography variant="body2" color="success.dark" data-delivery="yes" sx={{ mt: 1, fontWeight: 600, textAlign: 'right' }}>{arrival(delivery)} to {delivery.to && delivery.to.city ? `${delivery.to.city} ${delivery.pincode}` : delivery.pincode}</Typography>
          )}
          {/* Products from more than one place travel as separate parcels, each priced for its own route */}
          {!waiting && <Parcels parcels={delivery.parcels} />}
          <Button type="submit" variant="contained" size="large" fullWidth disabled={busy || !addressId || undeliverable || waiting} startIcon={<LockOutlinedIcon />} sx={{ mt: 2 }}>
            {busy ? 'Redirecting to payment…' : waiting ? 'Working out delivery…' : `Pay ${money(priced.total)}${paymentProvider === 'razorpay' ? '' : ' by card'}`}
          </Button>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5, textAlign: 'center' }}>
            {!addressId
              ? 'Add an address to continue.'
              : paymentProvider === 'mock'
                ? 'Test mode: no real payment will be taken.'
                : paymentProvider === 'razorpay'
                  ? `You will be taken to Razorpay to pay by card, UPI, net banking or wallet.${paymentTest ? ' Test mode: no real payment will be taken. Pay by UPI with the ID success@razorpay.' : ''}`
                  : 'You will be taken to our secure payment page to enter your card details.'}
          </Typography>
        </Panel>
      </Box>

      {/* Outside the checkout form, so saving an address never submits the order */}
      <AddressDialog open={dialog !== undefined} address={dialog || null} defaults={{ name: account.name, phone: account.phone }}
        onClose={() => setDialog(undefined)} onSaved={(saved) => setAddressId(saved.id)} />
    </>
  );
}
