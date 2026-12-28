// Sending an order's parcels, on the admin panel's order page and in the seller panel. The shop's
// own parcels (admin panel, and the shop's own account in the seller panel) go through Shiprocket
// on the shop's wallet, by the shop's own delivery, or with a courier the shop booked itself; a
// seller sends their own parcels by their own delivery or with a courier they booked themselves.
//
// `api` does the work on the server, each call answering with the order as it is now (the page
// shows it from there): { createShipment(key), assignAwb(key, courierId), sendManually(key, body),
// rates(), track(awb) }, and in the admin panel bookDirect(key, partner, location), partnerLocations(partner)
// and partnerLabel(awb) for a delivery partner booked directly (Delhivery, Shadowfax: order.sending.partners; 'cheapest' books the one that asks least). A shop that does not use
// Shiprocket (order.sending.shiprocket false) is offered no Shiprocket booking.
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import { formatMoney, formatWeight } from '../utils/format.js';
import { Parcels, Tracking } from '../components/Delivery.jsx';
import { Panel } from '../components/ui.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { CourierList, calculatorLink } from './RateCalculator.jsx';
import { ManualForm, SendChoice, methodsWith } from './ShipManually.jsx';

const placeLine = (place) => [place.pincode, [place.city, place.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');
// On its way: booked with a courier (a tracking number), or delivered by hand
const onItsWay = (x) => !!x.awb || x.method === 'direct';
const byHand = (x) => x.method === 'direct' || x.method === 'other';

// What each courier would charge to send this order, worked out on the server from the order
// itself: its products' weights (or as packed, with its box, when that was entered: `onPack(parcel,
// body)` saves it, throwing the server's error), the pickup PIN code (the shop's, or a seller's) and
// the delivery PIN code. One rate card per parcel. `auto`: work it out as soon as the page opens.
// `onShipWith(parcel, courier)` books one of the shop's parcels with a courier chosen from its card
// (when the order can be shipped); `booking` while it does. `request` ({ key }) is a parcel's
// "Choose courier": the rates are worked out if they are not yet and the page goes to that parcel.
// `calculator`: each parcel links to the admin panel's rate calculator. A parcel a delivery partner
// can be booked for directly (Delhivery, Shadowfax) shows what each partner charges, the cheaper
// marked, booked with `onShipDirect(parcel, key)`. `onRates(rates)` hears the rates each time they
// are worked out. `waiting`: why nothing can be booked yet (the order is still to be approved).
// `choosing`: the order is still to be approved, so picking a courier chooses it (booked on approval).
export function OrderRates({ order, load: fetchRates, auto, onShipWith = null, onShipDirect = null, onPack = null, booking = false, request = null, calculator = false, onRates = null, waiting = null, choosing = false }) {
  const money = (minor) => formatMoney(minor, order.currency);
  const [rates, setRates] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [goTo, setGoTo] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      const found = await fetchRates();
      setRates(found);
      onRates?.(found);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }, [fetchRates]);
  // Worked out again when a parcel is booked, so its card says with whom
  // …and when a courier or pickup point is chosen, as the prices are from where each courier collects,
  // and when a parcel's packed weight or box is saved
  const packedAs = (x) => (x.packed ? [x.packed.weight, x.packed.length, x.packed.breadth, x.packed.height].join('x') : '');
  const bookedNow = (order.shipments || []).map((x) => `${x.awb}:${x.choice ? `${x.choice.method}:${x.choice.pickup_id}` : ''}:${packedAs(x)}`).join();
  const choiceAt = (key) => ((order.shipments || []).find((x) => x.key === key) || {}).choice || null;
  const shown = rates !== null;
  useEffect(() => { if (auto || shown) load(); }, [auto, order.id, bookedNow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!request) return;
    setGoTo(request.key);
    if (!shown) load();
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rates || !goTo) return;
    document.querySelector(`[data-order-rate-key="${goTo}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setGoTo(null);
  }, [rates, goTo]);

  const parcels = rates ? rates.parcels : [];
  const priced = parcels.filter((p) => p.card && p.card.serviceable && p.card.couriers.length);
  const cheapest = priced.length === parcels.length && parcels.length ? priced.reduce((sum, p) => sum + p.card.couriers[0].charge, 0) : null;
  // The delivery partners booked directly: the cheaper one for each of the shop's parcels, when
  // more than one prices it
  const compared = parcels.filter((p) => p.direct && Object.values(p.direct).filter((q) => q.serviceable).length > 1);
  const partnerBest = compared.length && compared.length === parcels.filter((p) => p.direct).length
    ? { charge: compared.reduce((sum, p) => sum + p.direct[p.cheapest].charge, 0), names: [...new Set(compared.map((p) => rates.partners?.[p.cheapest]?.name || p.cheapest))].join(' and ') } : null;

  return (
    <Panel data-order-panel="rates">
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: rates || error ? 2 : 0 }}>
        <Box>
          <Typography variant="h2">Courier rates</Typography>
          <Typography variant="body2" color="text.secondary">
            What each courier charges to send this order, from each parcel's weight (as packed, once entered), its box and the pickup and delivery PIN codes. Prepaid.
          </Typography>
        </Box>
        <Button variant={rates ? 'text' : 'outlined'} disabled={busy} onClick={load} startIcon={<CalculateOutlinedIcon />} sx={{ flexShrink: 0 }} data-order-rates-load>
          {busy ? 'Working out…' : rates ? 'Check again' : 'Check courier rates'}
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {rates && (
        <Stack spacing={2.5} data-order-rates={parcels.length}>
          {waiting && <Alert severity="info" data-rates-waiting>{waiting}</Alert>}
          {rates.test && <Alert severity="warning" data-test-mode>Delivery is in test and no Shiprocket login is set, so these couriers and rates are made up. The real ones show once the server has the Shiprocket API login.</Alert>}
          {Object.entries(rates.partners || {}).filter(([, partner]) => partner.made_up).map(([key, partner]) => (
            <Alert key={key} severity="warning" data-partner-made-up={key}>
              No {partner.name} login is set, so {partner.name}&rsquo;s PIN code checks and prices are made up, and booking it only pretends (tracking numbers start with TEST).
            </Alert>
          ))}
          {/* Real rates (none made up), but booking pretends */}
          {rates.testBooking && !rates.test && !Object.values(rates.partners || {}).some((partner) => partner.made_up) && (
            <Alert severity="info" data-test-booking>Delivery is in test (Settings › Online orders): these rates are real, but booking a courier here only pretends. Nothing is booked or charged, and the tracking number starts with TEST.</Alert>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }} data-order-rates-summary>
            <Chip variant="outlined" label={<>Customer paid for delivery: <b>{rates.charged ? money(rates.charged) : 'Free'}</b></>} />
            {cheapest !== null && <Chip color="success" variant="outlined" label={<>Cheapest courier{parcels.length > 1 ? 's' : ''} now: <b>{money(cheapest)}</b></>} data-cheapest={cheapest} />}
            {partnerBest && <Chip color="success" variant="outlined" label={<>Cheaper booked directly: <b>{partnerBest.names} {money(partnerBest.charge)}</b></>} data-cheapest-partner={partnerBest.charge} />}
            {parcels.length > 1 && <Chip variant="outlined" label={`${parcels.length} parcels: one from each place the items are sent from`} />}
          </Stack>
          {parcels.map((parcel) => (
            <Box key={`${parcel.from.seller_id || 'shop'}-${parcel.from.pickup_id || ''}`} data-order-rate-parcel={parcel.from.seller_id || 'shop'} data-order-rate-point={parcel.from.point || ''} data-order-rate-key={parcel.key || undefined}
              sx={{ border: 1, borderColor: parcel.booked ? 'success.light' : 'divider', borderRadius: 2.5, overflow: 'hidden', scrollMarginTop: 80 }}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ p: 2, bgcolor: 'action.hover', justifyContent: 'space-between', alignItems: { md: 'flex-start' } }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700 }}>
                    From {parcel.from.name || 'the shop'}{parcel.from.point ? ` · ${parcel.from.point}` : ''}{parcel.from.seller_id ? ' (seller)' : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {placeLine(parcel.from) || 'No pickup PIN code'} → {placeLine(rates.to)}
                  </Typography>
                  <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.25, '& li': { fontSize: '.88rem' } }}>
                    {parcel.items.map((item) => (
                      <li key={`${item.name}-${item.unit}`}>
                        {item.qty} × {item.name}{item.unit ? ` (${item.unit})` : ''}: {formatWeight(item.weight)}
                        {item.guessed && <Typography component="span" variant="body2" sx={{ color: 'warning.main' }}> (no weight on the product: the store's usual weight is used)</Typography>}
                      </li>
                    ))}
                  </Box>
                  <PackedSize parcel={parcel} money={money} busy={booking} onSave={!parcel.booked && !parcel.in_shiprocket && parcel.key && onPack ? (body) => onPack(parcel, body) : null} />
                  {parcel.in_shiprocket && onPack && (
                    <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }} data-packed-in-shiprocket>
                      It is in Shiprocket already, with this weight: change its weight and box in Shiprocket before booking the courier.
                    </Typography>
                  )}
                </Box>
                {calculator && /^\d{6}$/.test(parcel.from.pincode || '') && (
                  <Button component={RouterLink} to={calculatorLink({ from: parcel.from.pincode, to: rates.to.pincode, grams: parcel.weight, value: parcel.value, dims: parcel.dims })}
                    size="small" variant="outlined" sx={{ flexShrink: 0 }} data-open-calculator>Open in rate calculator</Button>
                )}
              </Stack>
              {parcel.booked && (
                <Alert severity="success" icon={<LocalShippingOutlinedIcon />} sx={{ m: 2, mb: 0 }} data-parcel-booked={parcel.booked.courier || parcel.booked.method}>
                  {parcel.booked.method === 'direct' ? 'On its way with your own delivery.' : (
                    <>{parcel.booked.method === 'other' ? 'Sent with' : 'Booked with'} <b>{parcel.booked.courier || 'a courier'}</b>{parcel.booked.charge !== null && parcel.booked.charge !== undefined ? ` for ${money(parcel.booked.charge)}` : ''}. Tracking number {parcel.booked.awb}.</>
                  )}
                </Alert>
              )}
              {!parcel.booked && parcel.key && onShipWith && parcel.card && parcel.card.serviceable && (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }} data-ship-with-hint>
                  {choosing ? <>Choose the courier for this parcel: it is booked when you approve the order, with its pickup arranged.</>
                    : <>Choose the courier for this parcel: &ldquo;Ship with this&rdquo; enters it in Shiprocket and books that courier.</>}
                </Typography>
              )}
              {parcel.from.seller_id && onShipWith && (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }} data-seller-parcel-note>
                  The seller sends this parcel themselves, so these rates are for reference only.
                </Typography>
              )}
              {parcel.error ? <Alert severity="warning" sx={{ m: 2 }}>{parcel.error}</Alert>
                : !parcel.card ? null
                : !parcel.card.serviceable ? <Alert severity="error" sx={{ m: 2 }}>No courier delivers from {parcel.from.pincode} to {rates.to.pincode}{parcel.card.message ? `: ${parcel.card.message}` : ''}.</Alert>
                  : <>
                    {parcel.card_from && <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }} data-card-from>Shiprocket collects it from {parcel.card_from.point} ({parcel.card_from.pincode}): these prices are from there.</Typography>}
                    <CourierList card={parcel.card} busy={booking} bookedId={parcel.booked && parcel.booked.method === 'shiprocket' ? parcel.booked.courier_id ?? null : null}
                      pickLabel={choosing ? 'Choose this' : 'Ship with this'} chosenId={choiceAt(parcel.key)?.method === 'shiprocket' ? choiceAt(parcel.key).courier_id ?? null : null}
                      onPick={!parcel.booked && parcel.key && onShipWith ? (courier) => onShipWith(parcel, courier) : null} />
                  </>}
              {Object.entries(parcel.direct || {}).map(([key, quote]) => (
                <PartnerQuote key={key} partner={key} name={rates.partners?.[key]?.name || key} quote={quote} parcel={parcel} to={rates.to} money={money} busy={booking}
                  cheapest={parcel.cheapest === key && Object.values(parcel.direct).filter((q) => q.serviceable).length > 1}
                  choosing={choosing} chosen={choiceAt(parcel.key)?.method === key}
                  onShip={!parcel.booked && parcel.key && onShipDirect ? () => onShipDirect(parcel, key) : null} />
              ))}
            </Box>
          ))}
          <Typography variant="body2" color="text.secondary">
            {onPack ? <>The weights are the products&rsquo; weights until a parcel&rsquo;s packed weight and box are entered (&ldquo;Enter packed weight &amp; box&rdquo;): its rates are then worked out again from them, and the courier is booked with them. Couriers charge for the heavier of the weight and the box&rsquo;s volumetric weight (L × B × H ÷ 5000).</>
              : <>The weights are the products&rsquo; weights, or as packed when the admin panel has them. Packing in a bigger box? {calculator ? 'Open the rate calculator and add the box size' : 'Add the box size in the admin panel’s rate calculator'}: couriers charge for the volumetric weight when it is more.</>}
          </Typography>
        </Stack>
      )}
    </Panel>
  );
}

// What a delivery partner booked directly charges for one parcel (Delhivery, Shadowfax: its own
// price for the shop's account), booked with it by `onShip`. `cheapest`: it asks less than the others.
// `choosing`: picking it chooses it, booked on approval; `chosen`: it is the one chosen.
function PartnerQuote({ partner, name, quote, parcel, to, money, busy, onShip, cheapest = false, choosing = false, chosen = false }) {
  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} data-partner-quote={partner} data-quote-charge={quote.serviceable ? quote.charge : 'no'} data-quote-cheapest={cheapest ? 'yes' : undefined}
      sx={{ px: 2, py: 1.5, borderTop: 1, borderColor: 'divider', alignItems: { sm: 'center' }, justifyContent: 'space-between', ...(cheapest ? { bgcolor: 'rgba(46, 125, 50, 0.06)' } : {}) }}>
      <Box sx={{ minWidth: 0 }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography sx={{ fontWeight: 600 }}>{name}, booked directly</Typography>
          {cheapest && <Chip size="small" color="success" label="Cheapest" />}
          {chosen && <Chip size="small" color="primary" label="Chosen" data-partner-chosen={partner} />}
          <Chip size="small" variant="outlined" label={`Your ${name} account`} />
        </Stack>
        <Typography variant="body2" color="text.secondary">
          {quote.error ? quote.error : !quote.serviceable ? quote.message || `${name} does not deliver from ${parcel.from.pincode} to ${to.pincode}`
            : [quote.from && quote.from.elsewhere ? `collected from ${quote.from.point} (${quote.from.pincode})` : null, quote.zone_name, `charged for ${(quote.chargeable / 1000).toFixed(2)} kg`, quote.days ? `about ${quote.days} day${quote.days === 1 ? '' : 's'}${quote.etd ? ` (by ${quote.etd})` : ''}` : null, quote.service].filter(Boolean).join(' · ')}
        </Typography>
      </Box>
      {quote.serviceable && (
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
          <Typography sx={{ fontWeight: 700, fontSize: '1.02rem' }}>{money(quote.charge)}</Typography>
          {onShip && <Button size="small" variant={cheapest ? 'contained' : 'outlined'} disabled={busy} onClick={onShip} startIcon={<LocalShippingOutlinedIcon />} sx={{ whiteSpace: 'nowrap' }} data-ship-direct={`${partner}:${parcel.key}`}>{choosing ? `Choose ${name}` : `Ship with ${name}`}</Button>}
        </Stack>
      )}
    </Stack>
  );
}

// A parcel's weight, as its products weigh or as packed, with its box: entered here before it is
// booked (`onSave(body)`: { weight (grams), length, breadth, height (cm) }, all empty for its
// products' weight again; it throws the server's error, with its field errors). Its rates are then
// worked out again. Couriers charge for the heavier of the weight and the box's volumetric weight.
const kgOf = (grams) => String(Number((grams / 1000).toFixed(3)));
const volumetricOf = (sides) => (sides.every((side) => side > 0) ? Math.round(((sides[0] * sides[1] * sides[2]) / 5000) * 1000) : 0);
// What the form sends: the weight in grams (as typed when it is not a number, for the server to refuse), the sides in cm
function packingBody(form) {
  const weight = form.weight.trim();
  return { weight: weight === '' ? '' : Number.isFinite(Number(weight)) ? Math.round(Number(weight) * 1000) : weight, length: form.length.trim(), breadth: form.breadth.trim(), height: form.height.trim() };
}
function PackedSize({ parcel, money, busy, onSave }) {
  const packed = parcel.packed || null;
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const side = (name) => (packed && packed[name] ? String(packed[name]) : '');
  const open = () => {
    setErrors({});
    setForm({ weight: kgOf(packed && packed.weight ? packed.weight : parcel.weight), length: side('length'), breadth: side('breadth'), height: side('height') });
  };
  async function save(body) {
    setSaving(true);
    setErrors({});
    try {
      await onSave(body);
      setForm(null);
    } catch (err) {
      setErrors(err.data?.errors || {});
    }
    setSaving(false);
  }
  const volumetric = form ? volumetricOf([form.length, form.breadth, form.height].map((value) => Number(value) || 0)) : 0;
  const typed = form ? (Number(form.weight) || 0) * 1000 : 0;
  const box = parcel.dims ? `${parcel.dims.length} × ${parcel.dims.breadth} × ${parcel.dims.height} cm` : '';
  const field = (name, label, width) => (
    <TextField size="small" label={label} value={form[name]} onChange={(event) => setForm((all) => ({ ...all, [name]: event.target.value }))}
      error={name === 'weight' ? !!errors.weight : !!errors.box} sx={{ width }} slotProps={{ htmlInput: { inputMode: 'decimal', 'data-packed-field': name } }} />
  );
  return (
    <Box sx={{ mt: 1 }} data-packed={packed ? 'yes' : 'no'}>
      <Typography variant="body2" data-packed-line>
        {packed ? <>Products <b>{formatWeight(parcel.product_weight)}</b> · packed <b>{formatWeight(parcel.weight)}</b></> : <>Parcel weight <b>{formatWeight(parcel.weight)}</b></>}
        {box ? <> · box <b>{box}</b> (volumetric {formatWeight(parcel.volumetric || 0)})</> : null}
        {parcel.card ? <> · charged as <b>{(parcel.card.weight.applicable / 1000).toFixed(2)} kg</b></> : null}
        {' '}· value <b>{money(parcel.value)}</b>
        {onSave && !form && (
          <Button size="small" onClick={open} sx={{ ml: 1, py: 0 }} data-packed-edit={parcel.key}>{packed ? 'Change packed weight & box' : 'Enter packed weight & box'}</Button>
        )}
      </Typography>
      {form && (
        <Box component="form" onSubmit={(event) => { event.preventDefault(); save(packingBody(form)); }} data-packed-form={parcel.key}
          sx={{ mt: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2, bgcolor: 'background.paper' }}>
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, alignItems: 'center' }}>
            {field('weight', 'Packed weight (kg)', 150)}
            <Typography variant="body2" color="text.secondary" sx={{ ml: 1 }}>Box (cm)</Typography>
            {field('length', 'Length', 90)}
            <Typography color="text.secondary">×</Typography>
            {field('breadth', 'Breadth', 90)}
            <Typography color="text.secondary">×</Typography>
            {field('height', 'Height', 90)}
          </Stack>
          <Typography variant="body2" color={errors.weight || errors.box ? 'error' : 'text.secondary'} sx={{ mt: 1 }} data-packed-help>
            {errors.weight || errors.box || (volumetric
              ? `The box's volumetric weight is ${formatWeight(volumetric)}: couriers charge for ${typed > volumetric ? 'the packed weight, as it is more' : 'the volumetric weight, as it is more'}.`
              : 'The weight with the box and packing. Add the box size too: couriers charge for its volumetric weight (L × B × H ÷ 5000) when that is more.')}
          </Typography>
          <Stack direction="row" sx={{ mt: 1.5, flexWrap: 'wrap', gap: 1 }}>
            <Button type="submit" size="small" variant="contained" disabled={saving || busy} data-packed-save>{saving ? 'Saving…' : 'Save and check the rates'}</Button>
            <Button size="small" disabled={saving} onClick={() => setForm(null)}>Cancel</Button>
            {packed && <Button size="small" color="inherit" disabled={saving || busy} onClick={() => save({ weight: '', length: '', breadth: '', height: '' })} data-packed-clear>Use the products&rsquo; weight</Button>}
          </Stack>
        </Box>
      )}
    </Box>
  );
}

// A parcel booked with a delivery partner given the tracking number of a booking made in the
// partner's own panel instead: `onSave({ awb, tell })` (throws the server's error, with its field
// errors); `shipped`: the order is marked shipped, so the customer can be emailed the new number
function NewTracking({ shipment, name, shipped, busy, onSave, onClose }) {
  const [awb, setAwb] = useState('');
  const [tell, setTell] = useState(true);
  const [error, setError] = useState('');
  async function save(event) {
    event.preventDefault();
    setError('');
    try {
      await onSave({ awb, tell: shipped && tell });
    } catch (err) {
      setError(err.data?.errors?.awb || err.message);
    }
  }
  return (
    <Box component="form" onSubmit={save} sx={{ mt: 1.5, p: 1.5, border: 1, borderColor: 'divider', borderRadius: 2 }} data-new-tracking={shipment.key}>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        Booked this parcel again in {name}&rsquo;s own panel? Enter its new tracking number: the parcel is tracked, and its label printed, with it. {shipment.awb} is kept as cancelled.
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: 1, alignItems: { sm: 'flex-start' } }}>
        <TextField size="small" label="New tracking number" value={awb} onChange={(event) => setAwb(event.target.value)} error={!!error} helperText={error || ' '} autoFocus
          slotProps={{ htmlInput: { maxLength: 48, 'data-new-awb': true } }} sx={{ minWidth: 260 }} />
        <Button type="submit" variant="contained" size="small" disabled={busy || !awb.trim()} sx={{ mt: { sm: 0.5 } }} data-new-tracking-save>Save</Button>
        <Button size="small" disabled={busy} onClick={onClose} sx={{ mt: { sm: 0.5 } }}>Cancel</Button>
      </Stack>
      {shipped && (
        <FormControlLabel control={<Checkbox size="small" checked={tell} onChange={(event) => setTell(event.target.checked)} />} label="Email the customer the new tracking number" data-new-tracking-tell />
      )}
    </Box>
  );
}

// The parcels sellers send of an order, for the admin: who sends each, and how far it has got
function SellerParcels({ shipments, api }) {
  if (!shipments || !shipments.length) return null;
  return (
    <Box data-seller-shipments={shipments.length} sx={{ mt: 2 }}>
      <Typography sx={{ fontWeight: 700, mb: 1 }}>Sent by sellers</Typography>
      <Stack spacing={1.5}>
        {shipments.map((shipment) => (
          <Box key={shipment.key} data-seller-shipment={shipment.key} sx={{ p: 2, borderRadius: 2.5, border: 1, borderColor: onItsWay(shipment) ? '#cfe0f7' : 'divider' }}>
            <Typography sx={{ fontWeight: 600 }}>{shipment.seller_name || 'A seller'}{shipment.point ? ` · ${shipment.point}` : ''}{shipment.city ? ` · ${shipment.city}` : ''}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere', mb: onItsWay(shipment) ? 1.5 : 0 }}>
              {shipment.items.map((item) => `${item.qty} × ${item.name}${item.unit ? ` (${item.unit})` : ''}`).join(', ')}
              {!onItsWay(shipment) && ' · not sent yet'}
            </Typography>
            {onItsWay(shipment) && <Tracking order={shipment} load={() => api.track(shipment.awb)} />}
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

const SELLER_METHODS = [['direct', 'Own delivery'], ['other', 'Other courier']];

// When a courier collects a parcel: "YYYY-MM-DD HH:MM" (or Shiprocket's date) as "Thu 24 Dec, 11:00 am"
export function pickupTime(text) {
  const at = new Date(String(text).trim().replace(' ', 'T'));
  if (Number.isNaN(at.getTime())) return text;
  return at.toLocaleString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
}

// What approving the order books for each of the shop's parcels not yet on its way, as chosen on its
// page (its `choice`, else the shop's way), priced from the courier rates once they are worked out:
// [{ key, point, method, courier, name, charge, price, from, problem, text }]. `courier`: who is booked
// (the cheaper partner once known); `from`: the pickup point it collects from, when not the parcel's
// own; `problem`: why it cannot be booked so, when the rates show it.
export function planOf(order, rates) {
  const partners = order.sending?.partners || [];
  const points = order.sending?.points || [];
  const usual = order.sending?.courier_points || {};
  const nameOf = (key) => (partners.find((p) => p.key === key) || {}).name || key;
  const plan = [];
  for (const shipment of order.shipments || []) {
    const choice = shipment.choice;
    if (onItsWay(shipment) || !choice || !choice.method) continue;
    const { method } = choice;
    const parcel = rates && (rates.parcels || []).find((p) => p.key === shipment.key);
    let key = method;
    let courier;
    let name;
    let charge = null;
    let problem = '';
    if (method === 'cheapest') {
      const list = Object.entries(parcel?.direct || {}).filter(([, q]) => q.serviceable).sort((a, b) => a[1].charge - b[1].charge);
      if (list.length) [key, charge] = [list[0][0], list[0][1].charge];
      courier = list.length ? nameOf(key) : 'the cheaper partner';
      name = list.length ? `${courier}, the cheaper partner` : `the cheaper of ${partners.map((p) => p.name).join(' and ')}`;
      if (parcel && parcel.direct && !list.length) problem = `Neither ${partners.map((p) => p.name).join(' nor ')} delivers this parcel`;
    } else if (method === 'shiprocket') {
      const found = choice.courier_id && (parcel?.card?.couriers || []).find((c) => c.id === choice.courier_id);
      courier = choice.courier_id ? choice.courier || 'the courier chosen' : 'Shiprocket';
      name = choice.courier_id ? `${courier} through Shiprocket` : order.sending?.courier_choice ? 'Shiprocket, with your usual courier' : 'Shiprocket, with the courier it chooses';
      if (found) charge = found.charge;
      if (parcel && parcel.card && !parcel.card.serviceable) problem = 'No Shiprocket courier delivers this parcel';
    } else {
      const quote = parcel?.direct?.[method];
      courier = nameOf(method);
      name = courier;
      if (quote && quote.serviceable) charge = quote.charge;
      else if (quote) problem = quote.error || quote.message || `${courier} does not deliver this parcel`;
    }
    const at = points.find((p) => p.id === (choice.pickup_id || usual[key] || shipment.pickup_id));
    const from = at && at.id !== shipment.pickup_id ? at.name : '';
    const price = charge !== null && charge !== undefined ? formatMoney(charge, order.currency) : '';
    plan.push({ key: shipment.key, point: shipment.point, method, courier, name, charge, price, from, problem,
      text: `${name}${price ? ` · ${price}` : ''}${from ? `, collected from ${from}` : ''}` });
  }
  return plan;
}

// "Approve and book …": approves the order from its page, which books each parcel as chosen
function ApproveButton({ plan, name, busy, onApprove, parcel }) {
  return (
    <Button variant="contained" color="success" disabled={busy} startIcon={<LocalShippingOutlinedIcon />} onClick={() => onApprove()} sx={{ flexShrink: 0 }} data-approve-book={parcel}>
      Approve and book {plan ? `${plan.courier}${plan.price ? ` · ${plan.price}` : ''}` : name}
    </Button>
  );
}

// The pickup point a courier collects one of the shop's parcels from, among the shop's (`points`:
// [{ id, name, pincode, city }]). `own`: the parcel's own point; `usual`: the courier's own
// (Settings › Shipping). Its prices and booking are from the point chosen.
function CollectFrom({ courier, name, points, value, own, usual, busy, parcel, onChange }) {
  return (
    <TextField select size="small" label={`${name} collects from`} value={points.some((p) => p.id === value) ? value : ''} disabled={busy}
      onChange={(event) => onChange(Number(event.target.value))} sx={{ minWidth: 260, maxWidth: 420 }}
      helperText="Its price and booking are from this pickup point" slotProps={{ htmlInput: { 'data-collect-from': `${courier}:${parcel}` } }}>
      {points.map((p) => (
        <MenuItem key={p.id} value={p.id} data-collect-option={p.id}>
          {p.name}{[p.city, p.pincode].filter(Boolean).length ? ` · ${[p.city, p.pincode].filter(Boolean).join(' ')}` : ''}
          {p.id === own ? ' (its own)' : p.id === usual ? ` (usual for ${name})` : ''}
        </MenuItem>
      ))}
    </TextField>
  );
}

// The pickup location a delivery partner collects a parcel from, among those of the shop's account
// with it (`found`: { locations: [{ name, pincode, city, active, saved }], listed }, null while
// loading). A name can be typed too, as the partner lists it. `value`: { name, pincode } or null.
function PickupLocation({ partner, name, found, value, busy, parcel, onChange }) {
  const options = found?.locations || [];
  const match = (text) => options.find((l) => l.name === text);
  const pick = (text) => { const option = match(text); onChange(option ? { name: option.name, pincode: option.pincode || '' } : { name: text, pincode: '' }); };
  const text = value ? value.name : '';
  const hint = !found ? `Loading your ${name} pickup locations…`
    : found.listed ? `The pickup locations in your ${name} account. A new one added there shows here.`
      : options.length ? `${name} did not give its list: these are the names you booked from before. Or type one exactly as ${name} lists it (Settings › Pickup locations there).`
        : `Type the name of the pickup location exactly as ${name} lists it (Settings › Pickup locations there). It is listed here after the first booking.`;
  return (
    <Autocomplete freeSolo size="small" options={options} disabled={busy} sx={{ maxWidth: 520 }} data-pickup-location={`${partner}:${parcel}`}
      value={match(text) || text || null} inputValue={text}
      getOptionLabel={(option) => (typeof option === 'string' ? option : option.name)}
      isOptionEqualToValue={(option, chosen) => option.name === (typeof chosen === 'string' ? chosen : chosen?.name)}
      getOptionDisabled={(option) => option.active === false}
      filterOptions={(list, { inputValue }) => (!inputValue || match(inputValue) ? list : list.filter((l) => `${l.name} ${l.city || ''} ${l.pincode || ''}`.toLowerCase().includes(inputValue.toLowerCase())))}
      onChange={(event, chosen) => pick(typeof chosen === 'string' ? chosen : chosen?.name || '')}
      onInputChange={(event, typed, reason) => { if (reason === 'input' || reason === 'clear') pick(typed); }}
      renderOption={({ key, ...props }, option) => (
        <li key={key} {...props} data-pickup-option={option.name}>
          <Box>
            <Typography variant="body2" sx={{ fontWeight: 600 }}>{option.name}</Typography>
            <Typography variant="caption" color="text.secondary">
              {[option.city, option.pincode].filter(Boolean).join(' ') || (option.saved ? 'Booked from before' : '')}{option.active === false ? ' · not active' : ''}
            </Typography>
          </Box>
        </li>
      )}
      renderInput={(params) => <TextField {...params} label={`${name} pickup location`} placeholder={`As in your ${name} account`} helperText={hint} />} />
  );
}

// The Shipment panel and, with Shiprocket, the Courier rates panel of an order. `canShip`: the
// order is paid and not cancelled. Its parcels are sent only once the shop has approved it (ready
// for shipment): till then the panel says so, and nothing can be booked. `shiprocket`: the shop's parcels (booked through Shiprocket,
// with the couriers' rates); without it, a seller's own (own delivery or another courier only).
// `calculator`: link to the admin panel's rate calculator. `onChanged()` runs after each change.
// `onApprove()`: approves the order from its page, booking each parcel as chosen here (the admin
// panel's order page); `onRates(rates)` hears the courier rates each time they are worked out.
export function OrderShipping({ order, api, canShip, shiprocket = true, calculator = false, onChanged, onApprove = null, onRates: tellRates = null }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(null); // the key of the parcel whose details are being corrected
  const [retracking, setRetracking] = useState(null); // the key of the parcel being given a new tracking number
  const [ratesRequest, setRatesRequest] = useState(null);
  // Each partner's pickup locations ({ [partner]: { locations, listed } }) and the one chosen for
  // each parcel ({ 'partner:parcel key': { name, pincode } })
  const [places, setPlaces] = useState({});
  const [picked, setPicked] = useState({});
  // The courier rates, once worked out: what each delivery partner asks for each parcel
  const [rates, setRates] = useState(null);
  const shipments = order.shipments || [];
  const several = shipments.length > 1;
  const booked = shipments.filter(onItsWay).length;
  const sellersToo = order.sellers_too ?? (order.items || []).some((item) => item.seller_id);
  const whose = shiprocket ? 'The shop’s items go' : 'Your items go';
  // The delivery partners that can be booked directly from here (the admin panel, once each is set
  // up for the shop): [{ key, name, usual, locations }]. With more than one, "Cheapest" books the
  // one that asks least, offered first when the shop charges delivery by the cheaper of them.
  const direct = shiprocket && api.bookDirect ? order.sending?.partners || [] : [];
  const withLocations = direct.filter((p) => p.locations !== false);
  const bothNames = direct.map((p) => p.name).join(' and ');
  // The shop's parcels can be booked through Shiprocket (while the shop uses it)
  const viaShiprocket = shiprocket && order.sending?.shiprocket !== false;
  const nameOf = (key) => (direct.find((p) => p.key === key) || {}).name || key;
  // The shop's pickup points, to choose where a courier collects a parcel, and each courier's own (Settings › Shipping)
  const points = order.sending?.points || [];
  const courierPoints = order.sending?.courier_points || {};
  // Booking without choosing a courier follows the shop's couriers and rule, once it has set them
  const yourCouriers = !!order.sending?.courier_choice;
  // Placed, not yet approved by the shop (a seller's order carries the whole order's status in `order_status`)
  const awaiting = (order.order_status ?? order.status) === 'processing';
  const toBook = canShip && !awaiting && shipments.some((x) => !onItsWay(x));
  // Still to be approved: the courier for each parcel is chosen now, and booked on approval
  const choosing = canShip && awaiting && !!api.chooseShipping && !!onApprove && (direct.length > 0 || viaShiprocket);
  // Every parcel of the shop's is on its way: only the couriers and tracking numbers are shown then
  const allOnItsWay = shipments.length > 0 && shipments.every(onItsWay);
  const partnerKeys = withLocations.map((p) => p.key).join(',');

  // The partners' pickup locations, once there is a parcel to book
  useEffect(() => {
    if (!(toBook || choosing) || !partnerKeys || !api.partnerLocations) return;
    let gone = false;
    for (const key of partnerKeys.split(',')) {
      api.partnerLocations(key).then((found) => { if (!gone) setPlaces((all) => ({ ...all, [key]: found })); }, () => { if (!gone) setPlaces((all) => ({ ...all, [key]: { locations: [], listed: false } })); });
    }
    return () => { gone = true; };
  }, [toBook, choosing, partnerKeys]); // eslint-disable-line react-hooks/exhaustive-deps

  // The pickup location a parcel is booked from with a partner: the one chosen here, else the
  // partner's location at the parcel's PIN code, else the shop's usual one, else the only one.
  // null: none, and the server uses the shop's usual one.
  function placeFor(partner, shipment) {
    const chosen = picked[`${partner}:${shipment.key}`];
    if (chosen !== undefined) return chosen.name.trim() ? chosen : null;
    const list = (places[partner]?.locations || []).filter((l) => l.active !== false);
    const usual = (direct.find((p) => p.key === partner) || {}).usual;
    const found = list.find((l) => l.pincode && l.pincode === shipment.pincode) || (usual && list.find((l) => l.name === usual)) || (list.length === 1 ? list[0] : null);
    return found ? { name: found.name, pincode: found.pincode || '' } : usual ? { name: usual, pincode: '' } : null;
  }

  // Runs one call to the server; its error is shown on the panel. Resolves to the order, or null.
  async function run(call) {
    setBusy(true);
    setError(null);
    try {
      const updated = await call();
      onChanged?.(updated);
      return updated;
    } catch (err) {
      setError(err.message);
      notifyError(err.message);
      return null;
    } finally {
      setBusy(false);
    }
  }

  // Booking the courier is the step Shiprocket charges for, so it asks first. An order sent from
  // several pickup points is booked parcel by parcel, and marked shipped once every one is.
  async function bookCourier(shipment) {
    const agreed = await confirmAction({
      title: several ? `Book a courier for the parcel from ${shipment.point || 'the shop'}?` : 'Book a courier for this order?',
      text: `${yourCouriers ? 'Your couriers and rule (Settings › Shipping) pick the courier; Shiprocket books it' : 'Shiprocket picks the courier'}, charges your Shiprocket wallet and arranges the pickup${several ? ' from this place' : ''}. ${several ? 'The order is marked shipped once every parcel is booked.' : 'The order is then marked shipped.'}`,
      confirmText: 'Book courier', icon: 'question', danger: false,
    });
    if (agreed) run(() => api.assignAwb(shipment.key, null, chosenPoint('shiprocket', shipment)));
  }

  // A courier chosen from a parcel's rates: the parcel is entered in Shiprocket if it is not yet
  // and booked with that courier, in one step
  async function shipWith(parcel, courier) {
    const agreed = await confirmAction({
      title: `Ship with ${courier.name}?`,
      text: `${courier.name} charges ${formatMoney(courier.charge, order.currency)}${courier.etd ? ` and expects to deliver by ${courier.etd}` : ''}. `
        + `The parcel${several ? ` from ${parcel.from.point || 'the shop'}` : ''} goes to Shiprocket, the courier is booked and charged to your Shiprocket wallet, and the pickup is arranged. `
        + (several ? 'The order is marked shipped once every parcel is booked.' : 'The order is then marked shipped.'),
      confirmText: `Book ${courier.name}`, icon: 'question', danger: false,
    });
    if (!agreed) return;
    const updated = await run(() => api.assignAwb(parcel.key, courier.id, chosenPoint('shiprocket', shipments.find((x) => x.key === parcel.key) || {})));
    const shipment = updated && (updated.shipments || []).find((x) => x.key === parcel.key);
    if (updated) notifySuccess(`Booked with ${shipment?.courier || courier.name}${shipment?.awb ? `. Tracking number ${shipment.awb}` : ''}`);
  }

  // How one of the shop's parcels is booked (its `choice`), chosen here: { method, courier_id, courier,
  // pickup_id, location }. Saved at once; the order's page shows it back.
  async function choose(shipment, body) {
    await run(() => api.chooseShipping({ key: shipment.key, ...body }));
  }
  // …and a pickup location as it is typed: saved once the typing stops, without holding up the page
  const typing = useRef({});
  function chooseLater(shipment, body) {
    clearTimeout(typing.current[shipment.key]);
    typing.current[shipment.key] = setTimeout(() => {
      api.chooseShipping({ key: shipment.key, ...body }).then((updated) => onChanged?.(updated), (err) => notifyError(err.message));
    }, 800);
  }
  // The pickup point a courier collects a parcel from: the one chosen here, else the courier's own, else the parcel's
  const chosenPoint = (key, shipment) => (shipment.choice && shipment.choice.method === key && shipment.choice.pickup_id) || null;
  const pointOf = (key, shipment) => chosenPoint(key, shipment) || courierPoints[key] || shipment.pickup_id;
  // A Shiprocket courier chosen from the rates before approving
  const chooseCourier = (parcel, courier) => choose({ key: parcel.key }, { method: 'shiprocket', courier_id: courier.id, courier: courier.name, pickup_id: chosenPoint('shiprocket', shipments.find((x) => x.key === parcel.key) || {}) });

  // What each delivery partner asks for one of the shop's parcels, from the courier rates, the
  // cheapest first: { best: { key, name, charge, days }, others: [...] }, or null before they are worked out
  function offerFor(shipment) {
    const parcel = rates && rates.parcels.find((p) => p.key === shipment.key);
    if (!parcel || !parcel.direct) return null;
    const list = Object.entries(parcel.direct).filter(([, q]) => q.serviceable).map(([key, q]) => ({ key, name: nameOf(key), charge: q.charge, days: q.days }))
      .sort((a, b) => a.charge - b.charge);
    return list.length ? { best: list[0], others: list.slice(1) } : { best: null, others: [] };
  }
  // The partner's pickup location to send, for one that has them (Delhivery); none for Shadowfax
  const placeWith = (partner, shipment) => (direct.find((p) => p.key === partner)?.locations === false ? null : placeFor(partner, shipment));

  // Booked with whichever delivery partner asks least for the parcel: the server asks each again
  // and books the cheaper on the shop's account with it
  async function shipCheapest(shipment) {
    const offer = offerFor(shipment);
    const best = offer && offer.best;
    const money = (minor) => formatMoney(minor, order.currency);
    const place = best ? placeWith(best.key, shipment) : null;
    const agreed = await confirmAction({
      title: several ? `Book the cheapest partner for the parcel from ${shipment.point || 'the shop'}?` : 'Book the cheapest partner for this order?',
      text: `${best ? `${best.name} asks least: ${money(best.charge)}${offer.others.length ? ` (${offer.others.map((o) => `${o.name} ${money(o.charge)}`).join(', ')})` : ''}. ` : ''}`
        + `${bothNames} are asked again now, and the parcel is booked with the cheaper on your account with it, which collects it from ${place ? `its pickup location “${place.name}”` : shipment.point || 'your pickup point'}. `
        + (several ? 'The order is marked shipped once every parcel is on its way.' : 'The order is then marked shipped.'),
      confirmText: best ? `Book ${best.name}` : 'Book the cheapest', icon: 'question', danger: false,
    });
    if (!agreed) return;
    const updated = await run(() => api.bookDirect(shipment.key, 'cheapest', place));
    const now = updated && (updated.shipments || []).find((x) => x.key === shipment.key);
    if (updated) notifySuccess(`Booked with ${now?.courier || 'the cheapest partner'}${now?.charge ? ` for ${money(now.charge)}` : ''}${now?.awb ? `. Tracking number ${now.awb}` : ''}`);
  }

  // Booked directly with a delivery partner (`partner`: delhivery, shadowfax), on the shop's own
  // account with it. `quote`: what it charges for the parcel, when known (from the courier rates).
  async function shipDirect(key, partner, point, quote = null) {
    const name = nameOf(partner);
    const shipment = shipments.find((x) => x.key === key) || { key };
    const place = placeWith(partner, shipment);
    // The courier rates priced it from the pickup point's PIN code: not shown for another one
    if (place && place.pincode && shipment.pincode && place.pincode !== shipment.pincode) quote = null;
    const priced = quote && quote.serviceable ? `${name}: ${formatMoney(quote.charge, order.currency)} (${[quote.zone_name, quote.days ? `about ${quote.days} days` : ''].filter(Boolean).join(', ')}). ` : '';
    const agreed = await confirmAction({
      title: several ? `Book ${name} for the parcel from ${point || 'the shop'}?` : `Book ${name} for this order?`,
      text: `${priced}The parcel is booked on your ${name} account and ${name} collects it from ${place ? `its pickup location “${place.name}”${place.pincode ? ` (${place.pincode})` : ''}` : point || 'your pickup point'}. `
        + (several ? 'The order is marked shipped once every parcel is on its way.' : 'The order is then marked shipped.'),
      confirmText: `Book ${name}`, icon: 'question', danger: false,
    });
    if (!agreed) return;
    const updated = await run(() => api.bookDirect(key, partner, place, chosenPoint(partner, shipment)));
    const now = updated && (updated.shipments || []).find((x) => x.key === key);
    if (updated) notifySuccess(`Booked with ${name}${now?.awb ? `. Tracking number ${now.awb}` : ''}`);
  }

  // A parcel's packed weight and box, saved before it is booked: its rates are then worked out again
  // from them. Throws the server's error, so the form shows its field errors.
  async function savePacking(parcel, body) {
    try {
      const updated = await api.pack(parcel.key, body);
      onChanged?.(updated);
      const now = (updated.shipments || []).find((x) => x.key === parcel.key);
      notifySuccess(now && now.packed ? 'Packed weight and box saved: the rates are worked out again from them' : 'The products’ weight is used again');
    } catch (err) {
      notifyError(err.message);
      throw err;
    }
  }

  // A courier booked by mistake: cancelled with the courier (or, cancelled in its own panel already,
  // freed here only), so the parcel can be booked again
  async function cancelBooked(shipment) {
    const name = shipment.courier || nameOf(shipment.method);
    const who = shipment.method === 'shiprocket' ? 'Shiprocket' : nameOf(shipment.method);
    const withCourier = shipment.cancel === 'courier';
    const after = order.status === 'shipped' ? ' The order goes back to Ready for shipment, and the customer is told the new tracking number once it is booked again.' : '';
    const agreed = await confirmAction({
      title: `Cancel the ${name} booking?`,
      text: withCourier
        ? `${who} is asked to cancel tracking number ${shipment.awb}${shipment.method === 'shiprocket' ? ' (the charge goes back to your Shiprocket wallet)' : ''}, and the parcel can then be booked again here.${after}`
        : `${who} cannot be asked from here: cancel tracking number ${shipment.awb} in ${who}’s own panel first. This frees the parcel here, to be booked again.${after}`,
      confirmText: withCourier ? 'Cancel booking' : 'Free it here', cancelText: 'Keep it',
    });
    if (!agreed) return;
    const done = () => notifySuccess(`The ${name} booking is cancelled: the parcel can be booked again`);
    // The order sent back still has the booking: not done, whatever the answer said
    const stillBooked = (updated) => !updated || !updated.id || (updated.shipments || []).some((x) => x.key === shipment.key && x.awb === shipment.awb);
    setBusy(true);
    setError(null);
    try {
      const updated = await api.cancelBooking(shipment.key, !withCourier);
      onChanged?.(updated);
      if (stillBooked(updated)) throw new Error(`${who} did not cancel it`);
      setBusy(false);
      done();
      return;
    } catch (err) {
      setBusy(false);
      // Not cancelled by the courier: maybe it was cancelled in the courier's own panel already
      const hereOnly = withCourier && await confirmAction({
        title: `${who} did not cancel it`,
        text: `${err.message}. If you have cancelled tracking number ${shipment.awb} in ${who}’s own panel already, free the parcel here only.`,
        confirmText: 'Free it here only', cancelText: 'Keep it',
      });
      if (!hereOnly) {
        setError(err.message);
        if (!withCourier) notifyError(err.message);
        return;
      }
    }
    const freed = await run(() => api.cancelBooking(shipment.key, true));
    if (freed && !stillBooked(freed)) done();
    else if (freed) {
      setError('The parcel was not freed. Please reload the page and try again.');
      notifyError('The parcel was not freed. Please reload the page and try again.');
    }
  }

  // A parcel booked again in the delivery partner's own panel given its new tracking number (the
  // customer emailed it, when `tell` and the order is shipped). Throws, so the form shows why.
  async function saveTracking(shipment, body) {
    setBusy(true);
    try {
      const updated = await api.changeTracking(shipment.key, body);
      onChanged?.(updated);
      const wanted = body.awb.replace(/\s+/g, '').toUpperCase();
      const now = ((updated && updated.shipments) || []).find((x) => x.key === shipment.key);
      if (!now || now.awb !== wanted) throw new Error('The new tracking number was not saved. Please reload the page and try again.');
      notifySuccess(`Tracking number changed to ${now.awb}${body.tell && order.status === 'shipped' ? ': the customer is emailed it' : ''}`);
      setRetracking(null);
    } catch (err) {
      notifyError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  async function label(awb) {
    try {
      await api.partnerLabel(awb);
    } catch (err) {
      notifyError(err.message);
    }
  }

  // Sent without Shiprocket (own delivery, or a courier booked directly), or corrected. Throws the
  // server's error, so the form shows its field errors.
  async function saveManual(shipment, body) {
    setBusy(true);
    setError(null);
    try {
      const updated = await api.sendManually(shipment.key, body);
      onChanged?.(updated);
      const saved = (updated.shipments || []).find((x) => x.key === shipment.key) || {};
      notifySuccess(editing ? 'Shipment details saved' : saved.method === 'direct' ? 'Marked as on its way with your own delivery' : `Sent with ${saved.courier}. Tracking number ${saved.awb}`);
      setEditing(null);
    } catch (err) {
      notifyError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }

  const state = awaiting && shipments.length && !shipments.some(onItsWay) ? (choosing ? `Choose how ${several ? 'each parcel is' : 'it is'} sent: approving the order books ${several ? 'them' : 'it'} so, with the pickup arranged.`
    : `Approve the order first: ${shiprocket ? 'its parcels can be sent' : 'you can send your items'} once it is ready for shipment.${shiprocket ? '' : ' The shop approves it.'}`)
    : !shipments.length ? (shiprocket ? 'Every item in this order is sent by its seller, so there is nothing for the shop to ship.' : 'Nothing of yours is left to send in this order.')
    : several ? `${whose} in ${shipments.length} parcels, one from each pickup point they are sent from. ${booked} of ${shipments.length} on their way.`
      : shipments[0].method === 'direct' ? 'On its way with your own delivery.'
        : shipments[0].awb ? `${shipments[0].method === 'other' ? 'Sent with' : 'Booked with'} ${shipments[0].courier || 'a courier'}. Tracking number ${shipments[0].awb}.`
          : shipments[0].shiprocket_shipment_id ? `In Shiprocket as shipment ${shipments[0].shiprocket_shipment_id}. Book a courier to get the tracking number.`
            : `Not sent yet. Parcel weight ${((shipments[0].weight || 0) / 1000).toFixed(2)} kg${sellersToo && shiprocket ? ' (the shop’s own items)' : ''}.`;

  return (
    <>
      {canShip && (
        <Panel data-order-panel="shipment" data-shipments={shipments.length}>
          <Box sx={{ mb: shipments.length ? 2 : 0 }}>
            <Typography variant="h2">Shipment</Typography>
            <Typography variant="body2" color="text.secondary" data-shipment-state>{state}</Typography>
          </Box>
          {error && <Alert severity="error" sx={{ mb: 2 }} data-shipment-error>{error}</Alert>}
          {(order.cancelled_bookings || []).length > 0 && (
            <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }} data-cancelled-bookings={order.cancelled_bookings.length}>
              Cancelled: {order.cancelled_bookings.map((x) => `${x.courier} ${x.awb}${x.with_courier ? '' : ' (in its own panel)'}`).join(', ')}.
            </Typography>
          )}
          <Stack spacing={1.5}>
            {shipments.map((shipment, index) => (
              <Box key={shipment.key} data-shipment={shipment.key} data-shipment-method={shipment.method || ''} sx={{ p: 2, borderRadius: 2.5, border: 1, borderColor: onItsWay(shipment) ? '#cfe0f7' : 'divider' }}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Typography sx={{ fontWeight: 600 }}>
                      {several ? `Parcel ${index + 1} · ` : ''}From {shipment.point || (shiprocket ? 'the shop' : 'your pickup point')}{shipment.city || shipment.pincode ? ` · ${[shipment.city, shipment.pincode].filter(Boolean).join(' ')}` : ''}
                    </Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                      {shipment.items.map((item) => `${item.qty} × ${item.name}${item.unit ? ` (${item.unit})` : ''}`).join(', ')}
                    </Typography>
                    <Typography variant="caption" color="text.secondary" data-shipment-detail>
                      {[`${formatWeight(shipment.weight || 0)}${shipment.packed && shipment.packed.weight ? ' packed' : ''}${shipment.dims ? `, box ${shipment.dims.length} × ${shipment.dims.breadth} × ${shipment.dims.height} cm` : ''}`, shipment.partner && shipment.partner_location && `${shipment.courier || nameOf(shipment.method)} pickup “${shipment.partner_location}”`, (viaShiprocket || shipment.method === 'shiprocket') && shipment.location && !byHand(shipment) && (!shipment.method || shipment.method === 'shiprocket') && `Shiprocket pickup “${shipment.location}”`,
                        shipment.awb ? (shipment.charge !== null && shipment.charge !== undefined ? `${shipment.courier || 'Courier'} chosen here for ${formatMoney(shipment.charge, order.currency)}` : null)
                          : shipment.shiprocket_shipment_id && !onItsWay(shipment) ? `In Shiprocket as ${shipment.shiprocket_shipment_id}` : null].filter(Boolean).join(' · ')}
                    </Typography>
                  </Box>
                  {/* Own delivery or another courier: their details can be corrected */}
                  {shipment.partner && shipment.awb && !shipment.awb.startsWith('TEST') && api.partnerLabel && (
                    <Button variant="outlined" size="small" onClick={() => label(shipment.awb)} startIcon={<DownloadOutlinedIcon />} sx={{ flexShrink: 0 }} data-partner-label={shipment.key}>{shipment.courier || 'Print'} label</Button>
                  )}
                  {shipment.partner && shipment.awb && api.changeTracking && retracking !== shipment.key && (
                    <Button variant="outlined" size="small" disabled={busy} onClick={() => setRetracking(shipment.key)} sx={{ flexShrink: 0 }} data-change-tracking={shipment.key}>Change tracking number</Button>
                  )}
                  {shipment.cancel && api.cancelBooking && (
                    <Button variant="outlined" color="error" size="small" disabled={busy} onClick={() => cancelBooked(shipment)} sx={{ flexShrink: 0 }} data-cancel-booking={shipment.key}>Cancel booking</Button>
                  )}
                  {onItsWay(shipment) && byHand(shipment) && editing !== shipment.key && (
                    <Button variant="outlined" size="small" disabled={busy} onClick={() => setEditing(shipment.key)} sx={{ flexShrink: 0 }} data-edit-shipment={shipment.key}>Edit details</Button>
                  )}
                </Stack>
                {shipment.choice && shipment.choice.error && !onItsWay(shipment) && (
                  <Alert severity="error" sx={{ mt: 1.5 }} data-choice-error={shipment.key}>Not booked when the order was approved: {shipment.choice.error.replace(/\.$/, '')}. Choose another courier or pickup point below.</Alert>
                )}
                {choosing && !onItsWay(shipment) && (() => {
                  const plan = planOf(order, rates).find((p) => p.key === shipment.key);
                  return (
                    <Alert severity={plan && plan.problem ? 'warning' : 'info'} icon={false} sx={{ mt: 1.5 }} data-choice-plan={shipment.key} data-plan-problem={plan && plan.problem ? 'yes' : undefined}>
                      {!plan ? <>Choose how it is sent: it is booked when you approve the order.</>
                        : plan.problem ? <>Chosen: <b>{plan.text}</b>. {plan.problem.replace(/\.$/, '')}, so approving cannot book it: choose another courier{points.length > 1 ? ' or pickup point' : ''}.</>
                          : <>When you approve the order: <b>{plan.text}</b>, with the pickup arranged.</>}
                    </Alert>
                  );
                })()}
                {!onItsWay(shipment) && (!awaiting || choosing) && (
                  <SendChoice shipment={shipment} busy={busy} onSave={saveManual} initial={shipment.choice?.method}
                    onMethod={choosing ? (method) => choose(shipment, { method }) : null}
                    methods={(direct.length || !viaShiprocket ? methodsWith(direct, viaShiprocket, !!order.sending?.cheapest) : shiprocket ? methodsWith([], true) : SELLER_METHODS)
                      .filter(([method]) => !choosing || (method !== 'direct' && method !== 'other'))}
                    partners={{
                      ...Object.fromEntries(direct.map(({ key, name, locations }) => [key, (
                      <Stack key={key} spacing={1.5}>
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                          {points.length > 1 && (
                            <CollectFrom courier={key} name={name} points={points} value={pointOf(key, shipment)} own={shipment.pickup_id} usual={courierPoints[key]} busy={busy} parcel={shipment.key}
                              onChange={(pickupId) => choose(shipment, { method: key, pickup_id: pickupId, location: placeWith(key, shipment) })} />
                          )}
                          {api.partnerLocations && locations !== false && (
                            <Box sx={{ flex: 1, minWidth: 0 }}>
                              <PickupLocation partner={key} name={name} found={places[key]} value={placeFor(key, shipment)} busy={busy} parcel={shipment.key}
                                onChange={(place) => { setPicked((all) => ({ ...all, [`${key}:${shipment.key}`]: place })); if (choosing) chooseLater(shipment, { method: key, pickup_id: chosenPoint(key, shipment), location: place }); }} />
                            </Box>
                          )}
                        </Stack>
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
                          {choosing
                            ? <ApproveButton plan={planOf(order, rates).find((p) => p.key === shipment.key && p.method === key)} name={name} busy={busy} onApprove={onApprove} parcel={shipment.key} />
                            : <Button variant="contained" disabled={busy} startIcon={<LocalShippingOutlinedIcon />} onClick={() => shipDirect(shipment.key, key, shipment.point)} sx={{ flexShrink: 0 }} data-book-direct={`${key}:${shipment.key}`}>Book with {name}</Button>}
                          <Typography variant="body2" color="text.secondary">On your {name} account: {name} collects it from {placeWith(key, shipment) ? `the pickup location chosen` : (points.find((p) => p.id === pointOf(key, shipment)) || {}).name || shipment.point || 'your pickup point'}{key === 'shadowfax' ? ', without a pickup request' : ', and the pickup is asked for'}. What {name} charges shows under Courier rates.</Typography>
                        </Stack>
                      </Stack>
                      )])),
                      ...(direct.length > 1 ? { cheapest: (() => {
                        const offer = offerFor(shipment);
                        const best = offer && offer.best;
                        const money = (minor) => formatMoney(minor, order.currency);
                        const located = best && withLocations.find((p) => p.key === best.key);
                        return (
                          <Stack spacing={1.5} data-cheapest-choice={shipment.key} data-cheapest-partner={best ? best.key : ''}>
                            {located && api.partnerLocations && (
                              <PickupLocation partner={best.key} name={best.name} found={places[best.key]} value={placeFor(best.key, shipment)} busy={busy} parcel={shipment.key}
                                onChange={(place) => setPicked((all) => ({ ...all, [`${best.key}:${shipment.key}`]: place }))} />
                            )}
                            <Typography variant="body2" data-cheapest-offer>
                              {!offer ? <>{bothNames} are asked what they charge for this parcel, and the cheaper one is booked. Their prices show under Courier rates.</>
                                : !best ? <>Neither {direct.map((p) => p.name).join(' nor ')} delivers this parcel (see Courier rates).</>
                                  : <><b>{best.name}</b> asks least: <b>{money(best.charge)}</b>{best.days ? `, about ${best.days} day${best.days === 1 ? '' : 's'}` : ''}{offer.others.length ? <> ({offer.others.map((o) => `${o.name} ${money(o.charge)}`).join(', ')})</> : <> (the only one that delivers here)</>}.</>}
                            </Typography>
                            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
                              {choosing
                                ? <ApproveButton plan={planOf(order, rates).find((p) => p.key === shipment.key && p.method === 'cheapest')} name={best ? best.name : 'the cheapest'} busy={busy || (offer && !best)} onApprove={onApprove} parcel={shipment.key} />
                                : <Button variant="contained" disabled={busy || (offer && !best)} startIcon={<LocalShippingOutlinedIcon />} onClick={() => shipCheapest(shipment)} sx={{ flexShrink: 0 }} data-book-cheapest={shipment.key}>
                                  {best ? `Book ${best.name} · ${money(best.charge)}` : 'Book the cheapest'}
                                </Button>}
                              <Typography variant="body2" color="text.secondary">Booked on your own account with it, from its own pickup point (Settings › Shipping). To book the other one, choose it above.</Typography>
                            </Stack>
                          </Stack>
                        );
                      })() } : {}),
                    }}
                    shiprocket={viaShiprocket && (
                    <Stack spacing={1.5}>
                      {points.length > 1 && !shipment.shiprocket_shipment_id && api.chooseShipping && (
                        <CollectFrom courier="shiprocket" name="Shiprocket" points={points} value={pointOf('shiprocket', shipment)} own={shipment.pickup_id} usual={courierPoints.shiprocket} busy={busy} parcel={shipment.key}
                          onChange={(pickupId) => choose(shipment, { method: 'shiprocket', pickup_id: pickupId, courier_id: shipment.choice?.method === 'shiprocket' ? shipment.choice.courier_id : null, courier: shipment.choice?.courier || '' })} />
                      )}
                      {choosing ? (
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ alignItems: { sm: 'center' } }}>
                          <ApproveButton plan={planOf(order, rates).find((p) => p.key === shipment.key && p.method === 'shiprocket')} name={shipment.choice?.courier || 'Shiprocket'} busy={busy} onApprove={onApprove} parcel={shipment.key} />
                          <Button variant="outlined" disabled={busy} onClick={() => setRatesRequest({ key: shipment.key })} data-choose-courier={shipment.key}>{shipment.choice?.courier_id ? 'Choose another courier' : 'Choose the courier'}</Button>
                          {shipment.choice?.courier_id && <Button disabled={busy} onClick={() => choose(shipment, { method: 'shiprocket', pickup_id: chosenPoint('shiprocket', shipment) })} data-courier-rule={shipment.key}>{yourCouriers ? 'Use my usual courier' : 'Let Shiprocket choose'}</Button>}
                        </Stack>
                      ) : (
                        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                          <Button variant="contained" disabled={busy} startIcon={<LocalShippingOutlinedIcon />} onClick={() => setRatesRequest({ key: shipment.key })} data-choose-courier={shipment.key}>Choose courier</Button>
                          {!shipment.shiprocket_shipment_id && <Button variant="outlined" disabled={busy} onClick={() => run(() => api.createShipment(shipment.key, chosenPoint('shiprocket', shipment)))} data-create-shipment={shipment.key}>Create shipment only</Button>}
                          {shipment.shiprocket_shipment_id && <Button variant="outlined" disabled={busy} onClick={() => bookCourier(shipment)} data-book-courier={shipment.key}>{yourCouriers ? 'Book my usual courier' : 'Let Shiprocket choose'}</Button>}
                        </Stack>
                      )}
                    </Stack>
                  )} />
                )}
                {editing === shipment.key && (
                  <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed', borderColor: 'divider' }}>
                    <ManualForm method={shipment.method} shipment={shipment} busy={busy} onSave={saveManual} onCancel={() => setEditing(null)} />
                  </Box>
                )}
                {shipment.pickup_note && <Alert severity="warning" sx={{ mt: 1.5 }} data-pickup-note={shipment.key}>{shipment.pickup_note}</Alert>}
                {/* When the courier collects it, and from where */}
                {onItsWay(shipment) && !byHand(shipment) && !shipment.pickup_note && (shipment.pickup_at || shipment.collect_point || shipment.method === 'shadowfax') && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }} data-pickup-at={shipment.key}>
                    {shipment.pickup_at ? <>Pickup booked for <b>{pickupTime(shipment.pickup_at)}</b></> : shipment.method === 'shadowfax' ? 'Shadowfax collects it without a pickup request' : 'Pickup asked for'}
                    {shipment.collect_point ? <>, from <b>{shipment.collect_point}</b></> : ''}.
                  </Typography>
                )}
                {/* Delivered, as the courier said when it was last asked (trackingService) */}
                {shipment.delivered_at && (
                  <Typography variant="body2" sx={{ mt: 1, color: 'success.dark', fontWeight: 600 }} data-delivered-at={shipment.key}>
                    {shipment.courier || 'The courier'} delivered it on {pickupTime(shipment.delivered_at)}.
                  </Typography>
                )}
                {retracking === shipment.key && (
                  <NewTracking shipment={shipment} name={nameOf(shipment.method)} shipped={order.status === 'shipped'} busy={busy}
                    onSave={(body) => saveTracking(shipment, body)} onClose={() => setRetracking(null)} />
                )}
                {onItsWay(shipment) && editing !== shipment.key && <Box sx={{ mt: 1.5 }}><Tracking order={shipment} load={() => api.track(shipment.awb)} /></Box>}
              </Box>
            ))}
          </Stack>
          <SellerParcels shipments={order.seller_shipments} api={api} />
          {/* How the delivery charge was worked out at checkout: one parcel per place it is sent from */}
          {shiprocket && !allOnItsWay && order.parcels && order.parcels.length > 0 && (
            <Box data-order-parcels sx={{ mt: 2 }}>
              <Parcels parcels={order.parcels} always courier title="Delivery charged for" />
              {order.parcels.some((p) => p.from && p.from.seller_id) && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Sellers send their own parcels. The shipments created here hold only the shop's own items.</Typography>
              )}
            </Box>
          )}
          {shipments.length > 0 && !awaiting && !shipments.some((x) => x.shiprocket_shipment_id || onItsWay(x)) && (
            <Typography variant="body2" color="text.secondary" data-shipment-hint sx={{ mt: 1.5 }}>
              {shiprocket ? (
                <>
                  {viaShiprocket && <>With <b>Shiprocket</b>, &ldquo;Choose courier&rdquo; shows what each courier charges for {several ? 'that parcel' : 'this order'}: pick one and it is sent to your Shiprocket account and booked with that courier, which gives the tracking number.
                  {' '}&ldquo;Create shipment only&rdquo; sends it to Shiprocket without booking{calculator ? <> (<Link component={RouterLink} to="/settings/delivery">Shipping settings</Link>)</> : ''}.</>}
                  {direct.length > 0 && <>{' '}{direct.map((p, i) => <span key={p.key}>{i ? ' and ' : ''}<b>{p.name}</b></span>)} book{direct.length === 1 ? 's' : ''} it on your own account with {direct.length === 1 ? 'it' : 'them'}, with the label to print here.</>}
                  {' '}<b>Own delivery</b> is for parcels you deliver yourself; <b>Other courier</b> for one you booked yourself (India Post, ST Courier…): type its name and tracking number.
                </>
              ) : (
                <>
                  <b>Own delivery</b> is for parcels you deliver yourself; <b>Other courier</b> for one you booked yourself (DTDC, India Post…): type its name and tracking number, and the customer can follow the parcel.
                </>
              )}
              {' '}The customer is told the order is on its way, with the courier and tracking number, once every parcel is.
            </Typography>
          )}
        </Panel>
      )}
      {/* The couriers' rates while something of the shop's is still to send: not once every parcel is on its way */}
      {shiprocket && order.status !== 'cancelled' && !['shipped', 'delivered'].includes(order.status) && !allOnItsWay && shipments.length > 0 && (
        <OrderRates order={order} load={api.rates} auto={canShip && (order.status === 'processing' || order.status === 'ready')} choosing={choosing}
          onShipWith={viaShiprocket ? (choosing ? chooseCourier : toBook ? shipWith : null) : null}
          onPack={canShip && api.pack ? savePacking : null}
          onShipDirect={direct.length ? (choosing ? (parcel, key) => choose({ key: parcel.key }, { method: key }) : toBook ? (parcel, key) => shipDirect(parcel.key, key, parcel.from.point, parcel.direct?.[key]) : null) : null}
          booking={busy} request={ratesRequest} calculator={calculator && viaShiprocket} onRates={(found) => { setRates(found); tellRates?.(found); }}
          waiting={canShip && awaiting && !choosing ? 'Approve the order first (the “Approve order” button at the top): once it is Ready for shipment, you can book a courier here or under Shipment.' : null} />
      )}
    </>
  );
}
