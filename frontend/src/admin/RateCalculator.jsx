// The shipping rate calculator, as in Shiprocket's own: what each courier charges to send a parcel
// from one PIN code to another, with the weight it is charged for worked out the way couriers do
// (the heavier of the actual and the volumetric weight, rounded up to the next half kilogram).
import { useEffect, useMemo, useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import FlightTakeoffOutlinedIcon from '@mui/icons-material/FlightTakeoffOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import StarRoundedIcon from '@mui/icons-material/StarRounded';
import { useMoney } from '../hooks.js';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { formatWeight } from '../utils/format.js';
import { storeLabel, currentStore } from '../site.js';
import { brand } from '../brand.js';

// The same sums the server does (shiprocketService.chargeableWeight), so the weights show while typing.
// Sizes in cm, weights in grams.
const VOLUMETRIC_DIVISOR = 5000;
function weightsOf(form) {
  const actual = Math.round((Number(form.weight) || 0) * 1000);
  const sides = [form.length, form.breadth, form.height].map((side) => Number(side) || 0);
  const volumetric = sides.every((side) => side > 0) ? Math.round(((sides[0] * sides[1] * sides[2]) / VOLUMETRIC_DIVISOR) * 1000) : 0;
  return { actual, volumetric, applicable: Math.max(500, Math.ceil(Math.max(actual, volumetric) / 500) * 500) };
}
const kg = (grams) => `${(grams / 1000).toFixed(2)} kg`;

const EMPTY = { from: '', to: '', weight: '0.5', length: '', breadth: '', height: '', cod: false, value: '' };
const MODES = { air: { label: 'Air', icon: <FlightTakeoffOutlinedIcon fontSize="small" /> }, surface: { label: 'Surface', icon: <LocalShippingOutlinedIcon fontSize="small" /> } };

// "Nilgiris, Tamil Nadu", or just the PIN code when the place is not known
const placeLine = (place) => [place.city, place.state].filter(Boolean).join(', ');

function Place({ title, place }) {
  return (
    <Box sx={{ textAlign: 'center' }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', justifyContent: 'center', mb: 1 }}>
        <PlaceOutlinedIcon color="primary" fontSize="small" />
        <Typography sx={{ fontWeight: 700 }}>{title}</Typography>
      </Stack>
      <Box sx={{ px: 2, py: 1.5, borderRadius: 2.5, border: 1, borderStyle: 'dashed', borderColor: 'primary.light', bgcolor: brand.tintSoft, minHeight: 64, display: 'grid', placeItems: 'center' }}>
        {place && place.pincode ? (
          <Box>
            <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', letterSpacing: '.04em' }}>{place.pincode}</Typography>
            <Typography variant="body2" color="text.secondary">{placeLine(place) || 'Town not known yet'}</Typography>
          </Box>
        ) : <Typography variant="body2" color="text.secondary">Enter the PIN code</Typography>}
      </Box>
    </Box>
  );
}

// The couriers of a rate card (shiprocket.rateCard on the server), cheapest first, with tabs for
// all / air / surface. `cod`: the card is for cash on delivery, so its COD charges show.
// Used by the calculator and by an order's "Courier rates".
// Read out by screen readers, not shown
// Sizes in px: in sx a width or height of 1 is 100%
const visuallyHidden = { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0, p: 0, m: '-1px' };

// `onPick(courier)` adds a "Ship with this" button to each courier (an order's parcel, booked from
// its page), `busy` turning them off while one is being booked. `bookedId` marks the courier a
// parcel is already booked with.
// `pickLabel`: what picking a courier does ("Ship with this" books it; "Choose this" before the
// order is approved); `chosenId`: the courier chosen already, marked
export function CourierList({ card, cod = false, onPick = null, busy = false, bookedId = null, pickLabel = 'Ship with this', chosenId = null }) {
  const money = useMoney();
  const [mode, setMode] = useState('all');
  const couriers = card.couriers || [];
  const count = (m) => couriers.filter((c) => c.mode === m).length;
  const shown = mode === 'all' ? couriers : couriers.filter((c) => c.mode === mode);
  return (
    <>
      <Tabs value={mode} onChange={(event, value) => setMode(value)} sx={{ px: 1, borderBottom: 1, borderColor: 'divider' }}>
        <Tab value="all" label={`All (${couriers.length})`} />
        <Tab value="air" label={`Air (${count('air')})`} />
        <Tab value="surface" label={`Surface (${count('surface')})`} />
      </Tabs>
      {shown.length === 0 ? <Typography color="text.secondary" sx={{ p: 2 }}>No {MODES[mode].label.toLowerCase()} courier serves this route.</Typography> : (
        <Box sx={{ overflowX: 'auto', position: 'relative' }}>
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Courier</TableCell><TableCell>Delivery</TableCell><TableCell align="right">Charged for</TableCell>
                <TableCell align="right">Freight</TableCell>{cod && <TableCell align="right">COD charges</TableCell>}<TableCell align="right">Total</TableCell>
                {onPick && <TableCell align="right"><Box component="span" sx={visuallyHidden}>Book</Box></TableCell>}
              </TableRow>
            </TableHead>
            <TableBody>
              {shown.map((c) => (
                <TableRow key={`${c.id}-${c.name}`} hover data-courier={c.name} data-courier-allowed={c.allowed === false ? 'no' : 'yes'} selected={bookedId !== null && c.id === bookedId}
                  sx={c.allowed === false ? { '& td': { color: 'text.disabled' } } : undefined}>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600, color: c.allowed === false ? 'text.secondary' : undefined }}>{c.name}</Typography>
                    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5, mt: 0.5, alignItems: 'center' }}>
                      <Chip size="small" variant="outlined" icon={MODES[c.mode].icon} label={MODES[c.mode].label} />
                      {/* The one the shop's couriers and rule pick (Settings › Shipping › Couriers) */}
                      {c.id !== null && c.id === card.chosen && (card.limited || card.rule !== 'cheapest') && <Chip size="small" color="secondary" label="Your choice" data-courier-chosen />}
                      {c.allowed === false && <Chip size="small" variant="outlined" label="Not one of your couriers" data-courier-not-yours />}
                      {c.id !== null && c.id === card.cheapest && <Chip size="small" color="success" label="Cheapest" />}
                      {c.id !== null && c.id === card.fastest && <Chip size="small" color="info" label="Fastest" />}
                      {c.id !== null && c.id === card.recommended && <Chip size="small" color="primary" variant="outlined" label="Recommended" />}
                      {bookedId !== null && c.id === bookedId && <Chip size="small" color="success" label="Booked" data-courier-booked />}
                      {chosenId !== null && c.id === chosenId && <Chip size="small" color="primary" label="Chosen" data-courier-chosen />}
                      {c.rating ? <Stack direction="row" sx={{ alignItems: 'center', color: 'warning.main' }}><StarRoundedIcon fontSize="small" /><Typography variant="body2" sx={{ fontWeight: 600, color: 'text.secondary' }}>{c.rating.toFixed(1)}</Typography></Stack> : null}
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {c.etd || '—'}
                    {c.days ? <Typography variant="body2" color="text.secondary">{c.days} day{c.days === 1 ? '' : 's'}</Typography> : null}
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{kg(c.chargeable)}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(c.freight)}</TableCell>
                  {cod && <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(c.cod_charges)}</TableCell>}
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 700, fontSize: '1.02rem' }}>{money(c.charge)}</TableCell>
                  {onPick && (
                    <TableCell align="right">
                      {c.id !== null && (
                        <Button size="small" variant={c.id === (card.limited || card.rule !== 'cheapest' ? card.chosen : card.recommended) ? 'contained' : 'outlined'} disabled={busy} onClick={() => onPick(c)}
                          startIcon={<LocalShippingOutlinedIcon />} sx={{ whiteSpace: 'nowrap' }} data-ship-with={c.id}>{pickLabel}</Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>
      )}
    </>
  );
}

// The calculator's address for a parcel: /rate-calculator?from=…&to=…&weight=…&value=… fills the
// form and works the rates out at once (an order's "Open in rate calculator")
export const calculatorLink = ({ from, to, grams, value, dims = null }) => `/rate-calculator?${new URLSearchParams({
  from, to, weight: String(Math.max(grams, 1) / 1000), ...(value ? { value: (value / 100).toFixed(2) } : {}),
  ...(dims ? { length: String(dims.length), breadth: String(dims.breadth), height: String(dims.height) } : {}),
})}`;

export default function RateCalculator() {
  const money = useMoney();
  const currency = useSelector((state) => state.store.settings.currency) || 'INR';
  const [params] = useSearchParams();
  // Filled from the address when it comes from an order
  const given = useMemo(() => {
    const values = Object.fromEntries(['from', 'to', 'weight', 'value', 'length', 'breadth', 'height'].map((key) => [key, (params.get(key) || '').trim()]).filter(([, value]) => value));
    return values.from && values.to && values.weight ? values : null;
  }, [params]);
  const [form, setForm] = useState(() => (given ? { ...EMPTY, ...given } : EMPTY));
  const [shopPickup, setShopPickup] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  // Starts from the managed shop's main pickup PIN code
  useEffect(() => {
    let live = true;
    adminService.getSettings().then((settings) => {
      if (!live || !settings.pickup_pincode) return;
      setShopPickup(settings.pickup_pincode);
      setForm((current) => (current.from ? current : { ...current, from: settings.pickup_pincode }));
    }).catch(() => {});
    return () => { live = false; };
  }, []);

  // Come from an order: the details are filled in, so the rates show straight away
  useEffect(() => {
    if (!given) return undefined;
    let live = true;
    setForm({ ...EMPTY, ...given });
    setBusy(true);
    adminService.calculateShipping({ ...given, cod: '0' })
      .then((card) => { if (live) setResult(card); })
      .catch((err) => { if (live) { setErrors(err.data?.errors || {}); setError(err.message); } })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [given]);

  const weights = useMemo(() => weightsOf(form), [form]);
  const update = (event) => {
    const { name, value } = event.target;
    setForm({ ...form, [name]: value });
    const key = ['length', 'breadth', 'height'].includes(name) ? 'dimensions' : name;
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  };

  async function calculate(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const { cod, ...rest } = form;
      setResult(await adminService.calculateShipping({ ...rest, cod: cod ? '1' : '0' }));
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setResult(null);
    }
    setBusy(false);
  }

  function reset() {
    setForm({ ...EMPTY, from: shopPickup });
    setErrors({});
    setError(null);
    setResult(null);
  }

  const field = (name, label, props = {}) => (
    <TextField name={name} label={label} value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name] || props.helperText} {...props} />
  );
  const side = (name, label) => field(name, label, {
    error: !!errors.dimensions, helperText: undefined, placeholder: label,
    slotProps: { htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">cm</InputAdornment> } },
  });

  const couriers = result && result.couriers ? result.couriers : [];

  return (
    <>
      <PageHeader title="Rate calculator" subtitle="What each courier charges to send a parcel between two PIN codes, worked out the way Shiprocket does." />
      {result && result.test && <Alert severity="warning" sx={{ mb: 2.5 }} data-test-mode>Delivery is in test and no Shiprocket login is set, so these couriers and rates are made up. The real ones show once the server has the Shiprocket API login.</Alert>}

      <Box sx={{ display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.9fr) minmax(300px, 1fr)' }, mb: 2.5 }}>
        <Panel component="form" onSubmit={calculate} noValidate data-rate-calculator>
          {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
          <Box sx={{ display: 'grid', gap: 2.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
            {field('from', 'Pickup PIN code', {
              required: true, slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 6 } },
              helperText: shopPickup && form.from === shopPickup ? `The ${storeLabel(currentStore())} shop's pickup address` : 'Where the courier collects the parcel',
            })}
            {field('to', 'Delivery PIN code', { required: true, slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 6 } }, helperText: 'Where it goes' })}
            {field('weight', 'Actual weight', {
              required: true, helperText: 'The least chargeable weight is 0.5 kg',
              slotProps: { htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">kg</InputAdornment> } },
            })}
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.75 }}>Dimensions <Typography component="span" variant="body2" color="text.secondary">(optional)</Typography></Typography>
              <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: 'repeat(3, minmax(0, 1fr))' }}>
                {side('length', 'L')}
                {side('breadth', 'B')}
                {side('height', 'H')}
              </Box>
              <Typography variant="body2" color={errors.dimensions ? 'error' : 'text.secondary'} sx={{ mt: 0.5, fontSize: '.78rem' }}>
                {errors.dimensions || 'Length × breadth × height of the box, in cm'}
              </Typography>
            </Box>
            <Stack className="wide" direction="row" sx={{ flexWrap: 'wrap', gap: 1 }} data-weights>
              <Chip label={weights.volumetric ? <>Volumetric weight: <b>{kg(weights.volumetric)}</b></> : <>Volumetric weight: enter the box size</>} variant="outlined" />
              <Chip label={<>Applicable weight: <b>{kg(weights.applicable)}</b></>} color="primary" variant="outlined" data-applicable={weights.applicable} />
              <Typography variant="body2" color="text.secondary" sx={{ alignSelf: 'center' }}>
                Volumetric = L × B × H ÷ {VOLUMETRIC_DIVISOR}. Couriers charge for the heavier, rounded up to the next 0.5 kg.
              </Typography>
            </Stack>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600 }}>Payment type</Typography>
              <RadioGroup row name="cod" value={form.cod ? 'cod' : 'prepaid'} onChange={(event) => { setForm({ ...form, cod: event.target.value === 'cod' }); setErrors({ ...errors, value: undefined }); }}>
                <FormControlLabel value="prepaid" control={<Radio />} label="Prepaid" />
                <FormControlLabel value="cod" control={<Radio />} label="Cash on delivery" />
              </RadioGroup>
            </Box>
            {field('value', `Shipment value (${currency})`, {
              required: form.cod, helperText: form.cod ? 'Needed for cash on delivery: the courier collects it' : 'What is in the parcel. Optional when prepaid.',
              slotProps: { htmlInput: { inputMode: 'decimal' } },
            })}
          </Box>
          <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
            <Button type="submit" variant="contained" size="large" disabled={busy} startIcon={<CalculateOutlinedIcon />}>{busy ? 'Calculating…' : 'Calculate'}</Button>
            <Button size="large" onClick={reset}>Reset</Button>
          </Stack>
        </Panel>

        <Panel data-route-card>
          <Place title="Pickup location" place={result ? result.from : { pincode: /^\d{6}$/.test(form.from) ? form.from : '' }} />
          <Box sx={{ height: 40, mx: 'auto', width: 0, borderLeft: 2, borderStyle: 'dashed', borderColor: 'primary.light', my: 1 }} />
          <Place title="Delivery location" place={result ? result.to : { pincode: /^\d{6}$/.test(form.to) ? form.to : '' }} />
        </Panel>
      </Box>

      {result && (
        <Box sx={{ display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: { xs: '1fr', lg: 'minmax(240px, 300px) minmax(0, 1fr)' } }}>
          <Panel data-order-details>
            <Typography variant="h2" sx={{ mb: 1.5 }}>Order details</Typography>
            <Stack spacing={1.5} sx={{ '& dt': { color: 'text.secondary', fontSize: '.85rem' }, '& dd': { m: 0, fontWeight: 600 } }} component="dl">
              <div><dt>Pickup from</dt><dd>{result.from.pincode}{placeLine(result.from) && <Typography color="text.secondary" variant="body2">{placeLine(result.from)}</Typography>}</dd></div>
              <div><dt>Delivery to</dt><dd>{result.to.pincode}{placeLine(result.to) && <Typography color="text.secondary" variant="body2">{placeLine(result.to)}</Typography>}</dd></div>
              <div><dt>Payment</dt><dd>{result.cod ? 'Cash on delivery' : 'Prepaid'}</dd></div>
              <div><dt>Shipment value</dt><dd>{result.value ? money(result.value) : '—'}</dd></div>
              <div>
                <dt>Applicable weight</dt>
                <dd>
                  {kg(result.weight.applicable)}
                  <Typography color="text.secondary" variant="body2">
                    Actual {formatWeight(result.weight.actual)}{result.weight.volumetric ? `, volumetric ${formatWeight(result.weight.volumetric)}` : ''}
                    {result.dims ? ` (${result.dims.length} × ${result.dims.breadth} × ${result.dims.height} cm)` : ''}
                  </Typography>
                </dd>
              </div>
            </Stack>
          </Panel>

          <TablePanel data-couriers={couriers.length}>
            <Box sx={{ px: 2, pt: 2 }}>
              <Typography variant="h2">Serviceable couriers</Typography>
              <Typography variant="body2" color="text.secondary">{result.serviceable ? `${couriers.length} courier${couriers.length === 1 ? '' : 's'} can take this parcel, cheapest first.` : 'No courier can take this parcel.'}</Typography>
            </Box>
            {!result.serviceable ? (
              <Alert severity="error" sx={{ m: 2 }} data-unserviceable>No courier delivers from {result.from.pincode} to {result.to.pincode}{result.message ? `: ${result.message}` : ''}. Check the PIN codes, or try another pickup address.</Alert>
            ) : <CourierList key={JSON.stringify([result.from, result.to, result.weight, result.cod])} card={result} cod={result.cod} />}
          </TablePanel>
        </Box>
      )}
    </>
  );
}
