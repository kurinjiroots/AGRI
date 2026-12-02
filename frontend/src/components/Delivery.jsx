// Delivery to a pincode: the "can you deliver to me?" box on a product page, the pincode
// line in the cart, and the parcel tracking on an order.
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Collapse from '@mui/material/Collapse';
import InputBase from '@mui/material/InputBase';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ErrorOutlineIcon from '@mui/icons-material/ErrorOutlineOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import { useMoney } from '../hooks.js';
import { setPincode } from '../slices/cartSlice.js';
import * as storeService from '../services/storeService.js';
import { brand } from '../brand.js';

const SIX_DIGITS = /^\d{6}$/;

// "Delivery by 14 Oct" / "Delivery in about 4 days", from what the courier says
export const arrival = (delivery) => (delivery.etd ? `Delivery by ${delivery.etd}` : delivery.days ? `Delivery in about ${delivery.days} day${delivery.days === 1 ? '' : 's'}` : 'We deliver here');

// A pincode box with a button. `onCheck(pincode)` runs when six digits are entered.
function PincodeField({ value, onChange, onCheck, busy, button = 'Check' }) {
  const ready = SIX_DIGITS.test(value);
  return (
    <Stack component="form" direction="row" noValidate onSubmit={(event) => { event.preventDefault(); event.stopPropagation(); if (ready) onCheck(value); }}
      sx={{ alignItems: 'center', height: 44, pl: 1.5, pr: 0.5, borderRadius: 2.5, border: 1, borderColor: 'divider', bgcolor: 'background.paper', maxWidth: 320,
        transition: 'border-color .2s, box-shadow .2s', '&:focus-within': { borderColor: 'primary.main', boxShadow: `0 0 0 4px rgba(${brand.rgb.primary},.12)` } }}>
      <PlaceOutlinedIcon sx={{ color: 'text.secondary', mr: 1, fontSize: 20 }} />
      <InputBase name="pincode" value={value} onChange={(event) => onChange(event.target.value.replace(/\D/g, '').slice(0, 6))} placeholder="Enter PIN code"
        sx={{ flex: 1, fontWeight: 600, letterSpacing: '.06em' }} inputProps={{ 'aria-label': 'Delivery PIN code', inputMode: 'numeric', autoComplete: 'postal-code' }} />
      <Button type="submit" size="small" disabled={!ready || busy}>{busy ? 'Checking…' : button}</Button>
    </Stack>
  );
}

// The line that says how a pincode check came out
function Verdict({ result }) {
  const money = useMoney();
  if (result.serviceable === false) {
    return (
      <Stack direction="row" spacing={1} data-delivery="no" sx={{ alignItems: 'flex-start', color: 'error.main' }}>
        <ErrorOutlineIcon fontSize="small" sx={{ mt: '2px' }} /> <Typography variant="body2" sx={{ fontWeight: 600 }}>{result.message}</Typography>
      </Stack>
    );
  }
  return (
    <Stack direction="row" spacing={1} data-delivery="yes" sx={{ alignItems: 'flex-start', color: 'success.dark' }}>
      <CheckCircleOutlinedIcon fontSize="small" sx={{ mt: '2px' }} />
      <Typography variant="body2" sx={{ fontWeight: 600 }}>
        {result.live && !result.fallback ? arrival(result) : 'We deliver here'} to {result.pincode}
        <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {result.charge > 0 ? `delivery ${money(result.charge)}` : 'free delivery'}</Box>
      </Typography>
    </Stack>
  );
}

// On a product page: can this product be delivered to my pincode, when, and for how much?
// The pincode is remembered, so the cart can show the delivery charge too.
export function PincodeCheck({ product, qty = 1 }) {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cart.pincode);
  const [typed, setTyped] = useState(saved);
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);

  async function check(pincode) {
    setBusy(true);
    try {
      setResult(await storeService.checkPincode(pincode, product.id, qty, product.variant_id));
      dispatch(setPincode(pincode));
    } catch (err) {
      setResult({ serviceable: false, message: err.message });
    }
    setBusy(false);
  }

  // A remembered pincode is checked for each product without being asked
  useEffect(() => {
    setResult(null);
    if (SIX_DIGITS.test(saved)) check(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [product.id, product.variant_id]);

  return (
    <Box data-pincode-check sx={{ my: 2.5 }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, color: 'text.secondary' }}>
        <LocalShippingOutlinedIcon fontSize="small" /> <Typography variant="body2" sx={{ fontWeight: 600 }}>Check delivery to your PIN code</Typography>
      </Stack>
      <PincodeField value={typed} onChange={(value) => { setTyped(value); setResult(null); }} onCheck={check} busy={busy} />
      <Collapse in={!!result}><Box sx={{ mt: 1 }}>{result && <Verdict result={result} />}</Box></Collapse>
    </Box>
  );
}

// In the cart's summary: where the order is going, so delivery can be priced before checkout
export function CartPincode({ delivery }) {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cart.pincode);
  const [typed, setTyped] = useState(saved);
  useEffect(() => { setTyped(saved); }, [saved]);

  return (
    <Box data-cart-pincode sx={{ mt: 2, pt: 2, borderTop: 1, borderColor: 'divider' }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>Deliver to</Typography>
      <PincodeField value={typed} onChange={setTyped} onCheck={(pincode) => dispatch(setPincode(pincode))} button={typed === saved && saved ? 'Saved' : 'Apply'} />
      {delivery.serviceable === false && <Box sx={{ mt: 1 }}><Verdict result={delivery} /></Box>}
      {delivery.serviceable && delivery.pincode && (delivery.etd || delivery.days) && (
        <Typography variant="body2" color="success.dark" data-delivery="yes" sx={{ mt: 1, fontWeight: 600 }}>{arrival(delivery)}{delivery.courier ? ` · ${delivery.courier}` : ''}</Typography>
      )}
      {delivery.pending && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Enter your PIN code to see the delivery charge, or continue: it is worked out at checkout.</Typography>}
    </Box>
  );
}

// On an order: the courier, the tracking number and, on request, where the parcel is.
// `load()` fetches the tracking; it is the customer's or the admin's call.
export function Tracking({ order, load }) {
  const [state, setState] = useState(null); // null, 'loading', { status, url, events } or { error }

  async function open() {
    setState('loading');
    try {
      setState(await load());
    } catch (err) {
      setState({ error: err.message });
    }
  }

  if (!order.awb) return null;
  const shown = state && state !== 'loading' && !state.error ? state : null;
  return (
    <Box data-tracking={order.awb} sx={{ p: 2, borderRadius: 3, bgcolor: '#eff6ff', border: '1px solid #cfe0f7' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <LocalShippingOutlinedIcon sx={{ color: 'info.main' }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }}>{order.courier || 'Courier'} · {order.awb}</Typography>
            <Typography variant="body2" color="text.secondary">{shown ? shown.status : 'Tracking number for your parcel'}</Typography>
          </Box>
        </Stack>
        <Stack direction="row" spacing={1}>
          {shown?.url && <Button component="a" href={shown.url} target="_blank" rel="noreferrer" size="small">Courier's page</Button>}
          <Button variant="outlined" size="small" disabled={state === 'loading'} onClick={open}>{state === 'loading' ? 'Checking…' : shown ? 'Refresh' : 'Track parcel'}</Button>
        </Stack>
      </Stack>
      {state?.error && <Typography variant="body2" color="error" sx={{ mt: 1 }}>{state.error}</Typography>}
      {shown && shown.events.length > 0 && (
        <Stack spacing={1} sx={{ mt: 2, pl: 0.5 }} data-tracking-events>
          {shown.events.map((event, index) => (
            <Stack key={index} direction="row" spacing={1.5}>
              <Box sx={{ width: 10, height: 10, mt: '6px', borderRadius: '50%', flexShrink: 0, bgcolor: index === 0 ? 'info.main' : '#b7c9e4' }} />
              <Box>
                <Typography variant="body2" sx={{ fontWeight: index === 0 ? 700 : 400 }}>{event.text}</Typography>
                <Typography variant="caption" color="text.secondary">{[event.date, event.place].filter(Boolean).join(' · ')}</Typography>
              </Box>
            </Stack>
          ))}
        </Stack>
      )}
      {shown && shown.events.length === 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>The courier has not scanned the parcel yet. <Link component="button" type="button" onClick={open}>Check again</Link></Typography>}
    </Box>
  );
}
