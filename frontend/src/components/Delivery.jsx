// Delivery to a pincode: the "can you deliver to me?" box on a product page with how the charge
// is worked out, the pincode line in the cart, the parcels an order travels in, and the parcel
// tracking on an order.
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
import { formatWeight, placeOf } from '../utils/format.js';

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
        {result.live && !result.fallback ? arrival(result) : 'We deliver here'} to {result.to ? placeOf(result.to) : result.pincode}
        <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · {result.charge > 0 ? `delivery ${money(result.charge)}` : 'free delivery'}</Box>
      </Typography>
    </Stack>
  );
}

// One row of a delivery calculation: a label on the left, the value on the right
function Row({ label, children, strong = false }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'baseline', py: 0.75, '& + &': { borderTop: 1, borderColor: 'divider' } }}>
      <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{label}</Typography>
      <Typography variant="body2" component="div" sx={{ textAlign: 'right', fontWeight: strong ? 700 : 500, minWidth: 0, overflowWrap: 'anywhere' }}>{children}</Typography>
    </Stack>
  );
}

// "Kurinji Roots · Ooty, Tamil Nadu 643001"
const origin = (from) => [from.name, placeOf(from)].filter(Boolean).join(' · ');

// How the delivery charge for this product was worked out: where it is sent from and to, the
// parcel's weight, the courier, when it arrives, the charge, and free delivery
function Calculation({ result }) {
  const money = useMoney();
  const parcel = (result.parcels || [])[0];
  const live = result.live && !result.fallback && parcel;
  const to = result.to || { pincode: result.pincode };
  const each = result.item_weight;
  return (
    <Box data-delivery-calculation sx={{ mt: 1.5, px: 2, py: 1, borderRadius: 3, border: 1, borderColor: 'divider', bgcolor: 'background.paper', maxWidth: 440 }}>
      {result.from && placeOf(result.from) && <Row label="Ships from"><span data-ships-from>{origin(result.from)}</span></Row>}
      <Row label="Deliver to"><span data-deliver-to>{placeOf(to)}</span></Row>
      {live && result.weight > 0 && (
        <Row label="Parcel weight">
          {formatWeight(result.weight)}
          {result.qty > 1 && each ? <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> ({result.qty} × {formatWeight(each)})</Box> : null}
        </Row>
      )}
      {live && (
        <Row label="Courier">
          {parcel.courier || 'Courier'}
          {parcel.options > 1 && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}> · cheapest of {parcel.options}</Box>}
        </Row>
      )}
      {live && (parcel.etd || parcel.days) && (
        <Row label="Arrives">
          {parcel.days ? `In about ${parcel.days} day${parcel.days === 1 ? '' : 's'}` : ''}{parcel.days && parcel.etd ? ' · ' : ''}{parcel.etd ? `by ${parcel.etd}` : ''}
        </Row>
      )}
      <Row label="Delivery charge" strong>
        <span data-delivery-charge>
          {result.charge > 0 ? money(result.charge) : (
            <>
              <Box component="span" sx={{ color: 'success.dark' }}>Free</Box>
              {result.cost > 0 && <Box component="span" sx={{ ml: 0.75, color: 'text.secondary', fontWeight: 400, textDecoration: 'line-through' }}>{money(result.cost)}</Box>}
            </>
          )}
        </span>
      </Row>
      {result.free_over > 0 && (
        <Typography variant="caption" component="p" data-free-left sx={{ py: 0.75, borderTop: 1, borderColor: 'divider', color: result.free_left > 0 ? 'text.secondary' : 'success.dark' }}>
          {result.free_left > 0
            ? <>Free delivery on orders over {money(result.free_over)}: add <b>{money(result.free_left)}</b> more.</>
            : <>Free delivery: this order is over {money(result.free_over)}.</>}
        </Typography>
      )}
      {!result.weight_known && result.live && (
        <Typography variant="caption" component="p" color="text.secondary" sx={{ pb: 0.75 }}>Worked out at the usual parcel weight.</Typography>
      )}
    </Box>
  );
}

// On a product page: can this product be delivered to my pincode, when, and for how much, and how
// that is worked out (from the seller's or the shop's pickup PIN code to this one). The pincode is
// remembered, so the cart can show the delivery charge too.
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
      <Collapse in={!!result}>
        <Box sx={{ mt: 1 }}>
          {result && <Verdict result={result} />}
          {result && result.serviceable !== false && <Calculation result={result} />}
          {result && result.serviceable !== false && result.live && (
            <Typography variant="caption" component="p" color="text.secondary" sx={{ mt: 0.75 }}>The charge for your whole cart is worked out the same way at checkout.</Typography>
          )}
        </Box>
      </Collapse>
    </Box>
  );
}

// The parcels an order travels in, one for each place it is sent from (the shop or a seller), with
// what is in each, its weight, courier, arrival and charge. Shown only when there is more than one,
// or `always`.
export function Parcels({ parcels, always = false, title = 'Sent in' }) {
  const money = useMoney();
  if (!parcels || !parcels.length || (parcels.length < 2 && !always)) return null;
  return (
    <Box data-parcels={parcels.length} sx={{ mt: 1.5 }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>{title} {parcels.length} parcel{parcels.length === 1 ? '' : 's'}</Typography>
      <Stack spacing={1}>
        {parcels.map((parcel, index) => (
          <Box key={index} data-parcel={index} sx={{ p: 1.25, borderRadius: 2.5, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
              <Typography variant="body2" sx={{ fontWeight: 600, minWidth: 0, overflowWrap: 'anywhere' }}>From {origin(parcel.from)}</Typography>
              {parcel.charge !== undefined && <Typography variant="body2" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{parcel.serviceable === false ? 'Not delivered here' : money(parcel.charge)}</Typography>}
            </Stack>
            <Typography variant="caption" component="p" color="text.secondary">
              {parcel.items.map((item) => `${item.qty} × ${item.name}${item.unit ? ` (${item.unit})` : ''}`).join(', ')}
            </Typography>
            <Typography variant="caption" component="p" color="text.secondary">
              {[parcel.weight ? formatWeight(parcel.weight) : '', parcel.courier, parcel.days ? `about ${parcel.days} day${parcel.days === 1 ? '' : 's'}` : '', parcel.etd ? `by ${parcel.etd}` : ''].filter(Boolean).join(' · ')}
            </Typography>
          </Box>
        ))}
      </Stack>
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
      <Parcels parcels={delivery.parcels} />
    </Box>
  );
}

// A parcel the shop delivers itself (no courier, no tracking number), with its note for the customer
function OwnDelivery({ parcel, note }) {
  return (
    <Box data-tracking="direct" sx={{ p: 2, borderRadius: 3, bgcolor: '#eff6ff', border: '1px solid #cfe0f7' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
        <LocalShippingOutlinedIcon sx={{ color: 'info.main' }} />
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>On its way with our own delivery team{note ? ` · ${note}` : ''}</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{parcel.note || 'We are bringing it to you ourselves, so there is no tracking number.'}</Typography>
        </Box>
      </Stack>
    </Box>
  );
}

// A parcel sent with a courier the shop booked itself: its name and tracking number, and its own
// tracking page when the shop gave one (our tracking cannot follow it)
function OtherCourier({ parcel, note }) {
  return (
    <Box data-tracking={parcel.awb} data-tracking-courier={parcel.courier} sx={{ p: 2, borderRadius: 3, bgcolor: '#eff6ff', border: '1px solid #cfe0f7' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <LocalShippingOutlinedIcon sx={{ color: 'info.main' }} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{parcel.courier || 'Courier'} · {parcel.awb}</Typography>
            <Typography variant="body2" color="text.secondary">{note || (parcel.tracking_url ? 'Tracking number for your parcel' : `Track it on ${parcel.courier || 'the courier'}'s website with this number`)}</Typography>
          </Box>
        </Stack>
        {parcel.tracking_url && <Button component="a" href={parcel.tracking_url} target="_blank" rel="noreferrer" variant="outlined" size="small" data-courier-link>Track with {parcel.courier || 'the courier'}</Button>}
      </Stack>
    </Box>
  );
}

// On an order: the courier, the tracking number and, on request, where the parcel is. `order` is
// the order, or one parcel of it ({ method, awb, courier, tracking_url, note }); `note` says which
// parcel it is. `load()` fetches the tracking; it is the customer's or the admin's call.
export function Tracking({ order, ...rest }) {
  if (order.method === 'direct') return <OwnDelivery parcel={order} note={rest.note} />;
  if (order.method === 'other' && order.awb) return <OtherCourier parcel={order} note={rest.note} />;
  return <CourierTracking order={order} {...rest} />;
}

// A parcel booked through Shiprocket: where it is, asked for on request
function CourierTracking({ order, load, note }) {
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
            <Typography variant="body2" color="text.secondary">{shown ? shown.status : note || 'Tracking number for your parcel'}</Typography>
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
