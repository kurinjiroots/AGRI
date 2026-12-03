import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { changePassword } from '../slices/adminAuthSlice.js';
import { fetchSettings, saveSettings } from '../slices/adminSettingsSlice.js';
import { fetchStore } from '../slices/storeSlice.js';
import { INDIAN_STATES } from '../components/Address.jsx';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { formatWeight } from '../utils/format.js';
import { currentStore, storeLabel } from '../site.js';
import PasswordField from '../components/PasswordField.jsx';

// What in each section belongs to the shop being managed, and what both shops share
// (see PER_STORE in backend/src/models/settingModel.js)
const SHOP = storeLabel(currentStore());
const SCOPE = {
  store: <>The store name, tagline, contact email and phone are for the <b>{SHOP}</b> shop only. Currency, seller commission and invoice details are shared by both shops.</>,
  delivery: <>The delivery fee, free delivery limit and pickup address are for the <b>{SHOP}</b> shop only. The way delivery is charged and the usual parcel weight are shared by both shops.</>,
  tax: <>Tax settings are shared by both shops.</>,
};

const formGrid = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } };

const Message = ({ message }) => message && <Alert severity={message.type} sx={{ mb: 2 }}>{message.text}</Alert>;

// Says whether the Shiprocket login in .env works, with a button to try it again
// (in test mode too, so the login is known to work before test mode is switched off)
function ShiprocketStatus() {
  const [state, setState] = useState(null); // null while checking, then { ok, test, message, at }
  const check = async () => {
    setState(null);
    let answer;
    try {
      answer = await adminService.getShippingStatus();
    } catch (err) {
      answer = { ok: false, message: err.message };
    }
    setState({ ...answer, at: new Date() });
  };
  useEffect(() => { check(); }, []);
  return (
    <Alert severity={!state ? 'info' : !state.ok ? 'warning' : state.test ? 'info' : 'success'} data-shiprocket-status={!state ? 'checking' : !state.ok ? 'error' : state.test ? 'test' : 'ok'}
      action={<Button color="inherit" size="small" disabled={!state} onClick={check} sx={{ whiteSpace: 'nowrap' }}>{state ? 'Test connection' : 'Checking…'}</Button>}>
      {!state ? 'Checking the Shiprocket connection…' : state.ok || state.test ? state.message : `${state.message}. Until this is fixed the fallback delivery fee is charged and PIN codes are not checked.`}
      {state && <Typography variant="caption" sx={{ display: 'block', mt: 0.5, opacity: 0.75 }}>Checked at {state.at.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}</Typography>}
    </Alert>
  );
}

// The pickup addresses saved in Shiprocket, to choose the shop's from: picking one fills in its
// name exactly as Shiprocket knows it, with its PIN code, town and state
function PickupChooser({ onPick }) {
  const [state, setState] = useState(null); // null, 'loading', { list } or { error }
  async function load() {
    setState('loading');
    try {
      setState({ list: await adminService.getPickupLocations() });
    } catch (err) {
      setState({ error: err.message });
    }
  }
  return (
    <Box data-pickup-chooser className="wide">
      <Button variant="outlined" size="small" onClick={load} disabled={state === 'loading'}>{state === 'loading' ? 'Loading…' : 'Choose from my Shiprocket pickup addresses'}</Button>
      {state?.error && <Alert severity="warning" sx={{ mt: 1.5 }}>{state.error}</Alert>}
      {state?.list && state.list.length === 0 && <Alert severity="info" sx={{ mt: 1.5 }}>No pickup addresses in Shiprocket yet. Add one there under Settings → Pickup Addresses.</Alert>}
      {state?.list && state.list.length > 0 && (
        <Stack spacing={1} sx={{ mt: 1.5 }}>
          {state.list.map((pickup) => (
            <Stack key={pickup.name} direction="row" spacing={1.5} data-pickup-option={pickup.name}
              sx={{ alignItems: 'center', justifyContent: 'space-between', p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider' }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{pickup.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{[pickup.address, pickup.city, pickup.state, pickup.pincode].filter(Boolean).join(', ')}</Typography>
              </Box>
              <Button size="small" variant="contained" onClick={() => { onPick(pickup); setState(null); }}>Use this</Button>
            </Stack>
          ))}
        </Stack>
      )}
    </Box>
  );
}

// Tries a route: what Shiprocket would charge for one parcel from the pickup PIN code to another
function RateTester({ from, weight }) {
  const money = useMoney();
  const [to, setTo] = useState('');
  const [grams, setGrams] = useState(String(weight || 500));
  const [state, setState] = useState(null); // null, 'loading', a rate, or { error }
  async function check() {
    setState('loading');
    try {
      setState(await adminService.getShippingRate({ from, to, weight: grams }));
    } catch (err) {
      setState({ error: err.data?.errors ? Object.values(err.data.errors).join('. ') : err.message });
    }
  }
  const rate = state && state !== 'loading' && !state.error ? state : null;
  return (
    <Box data-rate-tester sx={{ mt: 3, p: 2, borderRadius: 2.5, bgcolor: 'action.hover' }}>
      <Typography sx={{ fontWeight: 600 }}>Try a delivery rate</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
        What Shiprocket charges for one parcel from your pickup PIN code{from ? ` (${from})` : ''} to another PIN code.
        For every courier, box sizes and cash on delivery, use the <Link component={RouterLink} to="/rate-calculator" sx={{ fontWeight: 600 }}>rate calculator</Link>.
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
        <TextField size="small" label="Deliver to PIN code" name="rate_to" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, '').slice(0, 6))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper' }} />
        <TextField size="small" label="Weight (grams)" name="rate_weight" value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper', maxWidth: { sm: 150 } }} />
        <Button variant="outlined" onClick={check} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} disabled={!/^\d{6}$/.test(from || '') || to.length !== 6 || state === 'loading'}>{state === 'loading' ? 'Asking Shiprocket…' : 'Check rate'}</Button>
      </Stack>
      {!/^\d{6}$/.test(from || '') && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Enter the pickup PIN code above first.</Typography>}
      {state?.error && <Alert severity="warning" sx={{ mt: 1.5 }}>{state.error}</Alert>}
      {rate && (
        <Alert severity={rate.serviceable ? 'success' : 'warning'} sx={{ mt: 1.5 }} data-rate-result={rate.serviceable ? 'yes' : 'no'}>
          {rate.serviceable
            ? <>{formatWeight(rate.weight)} from {rate.from} to {rate.to}{rate.city ? ` (${rate.city})` : ''}: <b>{money(rate.charge)}</b> with {rate.courier || 'a courier'}{rate.options > 1 ? `, the cheapest of ${rate.options}` : ''}{rate.days ? `, about ${rate.days} day${rate.days === 1 ? '' : 's'}` : ''}{rate.etd ? ` (by ${rate.etd})` : ''}.</>
            : <>No courier delivers from {rate.from} to {rate.to}.</>}
        </Alert>
      )}
    </Box>
  );
}

// `section` is the part of the settings to show: store, tax or delivery
function StoreSettings({ section }) {
  const { data: settings, error, loading } = useLoad(fetchSettings, (state) => state.adminSettings.values);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!settings || loading) return <Loading />;

  const initial = {
    legal_name: '', store_address: '', gstin: '', fssai: '', store_state: '', tax_label: 'GST',
    ...settings,
    tax_enabled: !!settings.tax_enabled,
    tax_inclusive: settings.tax_inclusive === false ? '0' : '1',
    commission_rate: String(settings.commission_rate ?? 0),
    delivery_mode: settings.delivery_mode || 'flat',
    pickup_pincode: settings.pickup_pincode || '',
    pickup_location: settings.pickup_location || 'Primary',
    pickup_city: settings.pickup_city || '',
    pickup_state: settings.pickup_state || '',
    default_weight: String(settings.default_weight ?? 500),
    // Each row of the rates list, as typed
    tax_rates: (settings.tax_rates || []).map((entry) => ({ name: entry.name, rate: String(entry.rate) })),
    shipping_fee: (settings.shipping_fee / 100).toFixed(2),
    free_shipping_over: (settings.free_shipping_over / 100).toFixed(2),
  };
  return <StoreSettingsForm initial={initial} section={section} />;
}

// All the settings are saved together; the form only shows the fields of one section
function StoreSettingsForm({ initial, section }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      // The old store-wide rate is no longer set here: each product has its own
      const values = { ...form };
      delete values.tax_rate;
      await dispatch(saveSettings(values)).unwrap();
      // The store reads these too (prices, tax lines), so it picks up the change at once
      dispatch(fetchStore());
      setMessage({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  const setRate = (index, change) => setForm({ ...form, tax_rates: form.tax_rates.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  const live = form.delivery_mode === 'shiprocket';

  // Contact details set in the server's .env are used everywhere and cannot be changed here:
  // they show as read-only, with one note above them
  const fromEnv = (name) => (form.contact_from_env || []).includes(name);
  const anyFromEnv = (form.contact_from_env || []).length > 0;
  const field = (name, label, hint, className) => (
    <TextField name={name} label={label} size="medium" className={className} value={form[name] ?? ''} onChange={update}
      disabled={fromEnv(name)} error={!!errors[name]} helperText={errors[name] || (fromEnv(name) ? null : hint)} />
  );

  return (
    <Panel component="form" onSubmit={submit} noValidate>
      <Message message={message} />
      <Typography variant="body2" color="text.secondary" data-settings-scope sx={{ mb: 3, pb: 2.5, borderBottom: 1, borderColor: 'divider' }}>{SCOPE[section]}</Typography>
      {section === 'store' && (
        <>
      <Typography variant="h2" sx={{ mb: anyFromEnv ? 0.5 : 2 }}>Store</Typography>
      {anyFromEnv && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          The greyed-out contact details are set on the server (in its .env file) and used by both shops.
        </Typography>
      )}
      <Box sx={formGrid}>
        {field('store_name', 'Store name', null, 'wide')}
        {field('tagline', 'Tagline', 'Shown on the home page', 'wide')}
        {field('contact_email', 'Contact email')}
        {field('contact_phone', 'Contact phone')}
        {field('whatsapp', 'WhatsApp number', 'Shoppers chat with you from the green button on every page. Empty uses the contact phone.')}
        {field('sales_email', 'Sales email', 'For bulk and business orders, shown in the footer and on the About page')}
        {field('currency', 'Currency', '3-letter code, e.g. INR')}
        {field('commission_rate', 'Seller commission (%)', "The store's share of what a seller sells, unless the seller has their own rate")}
      </Box>
      <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Invoice details</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        The store is the seller of its own products, so these are printed as "Sold by" on their invoices, with the phone and email above.
        Sellers' invoices carry the details given in Admin → Sellers. An invoice keeps the details it was issued with.
      </Typography>
      <Box sx={formGrid}>
        {field('legal_name', 'Registered business name', 'As on your GST registration. Empty uses the store name', 'wide')}
        <TextField name="store_address" label="Business address" size="medium" className="wide" multiline minRows={2} value={form.store_address || ''} onChange={update}
          error={!!errors.store_address} helperText={errors.store_address || 'Street, town, state and PIN code'} />
        {field('gstin', 'GSTIN', 'The 15-character GST number. Leave empty if you are not registered')}
        {field('fssai', 'FSSAI licence number', 'The 14-digit number, needed on invoices for food')}
      </Box>
        </>
      )}
      {section === 'delivery' && (
        <>
      <Typography variant="h2" sx={{ mb: 0.5 }}>Delivery charges</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>What a customer pays to have an order delivered. The amounts are in {form.currency}.</Typography>
      <Box sx={formGrid}>
        <TextField select name="delivery_mode" label="Delivery charge" size="medium" className="wide" value={form.delivery_mode} onChange={update}
          helperText={live ? 'Shiprocket is asked for the courier rate to the customer\'s PIN code. PIN codes no courier serves cannot be ordered to.' : 'Every order pays the same delivery fee, wherever it goes.'}>
          <MenuItem value="flat">A fixed fee for every order</MenuItem>
          <MenuItem value="shiprocket">Live courier rates from Shiprocket</MenuItem>
        </TextField>
        {field('shipping_fee', live ? 'Fallback delivery fee' : 'Delivery fee', live ? 'Used if Shiprocket cannot be reached, so customers can still order' : 'Charged once per order. 0 for free delivery on every order')}
        {field('free_shipping_over', 'Free delivery over', 'Orders of this value or more are delivered free. 0 to turn off')}
      </Box>
      {/* Always shown: shipments can be booked with Shiprocket even while a fixed fee is charged */}
      {(
        <Box data-shiprocket-settings>
          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Shiprocket</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Used to book shipments from an order's page{live ? ' and for the live delivery charge' : ''}. The API login goes in <b>backend/.env</b> as SHIPROCKET_EMAIL and SHIPROCKET_PASSWORD (create an API user in Shiprocket under Settings → API). Restart the server after changing it.
          </Typography>
          <ShiprocketStatus />
          <Box sx={{ ...formGrid, mt: 2.5 }}>
            {field('pickup_pincode', 'Pickup PIN code', live ? 'Where the courier collects your parcels. Rates are worked out from here.' : 'Where the courier collects your parcels. Needed for live courier rates.')}
            {field('pickup_location', 'Pickup location name', 'The nickname of that pickup address in Shiprocket, e.g. Primary')}
            {field('pickup_city', 'Pickup town or city', 'Shown to shoppers as where their parcel ships from')}
            {field('pickup_state', 'Pickup state')}
            {field('default_weight', 'Usual parcel weight (grams)', 'Used for products that have no weight of their own')}
            <PickupChooser onPick={(pickup) => setForm({ ...form, pickup_location: pickup.name, pickup_pincode: pickup.pincode || form.pickup_pincode, pickup_city: pickup.city || form.pickup_city, pickup_state: pickup.state || form.pickup_state })} />
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Sellers' products are sent from each seller's own pickup address (set by the seller, or under Sellers), so their delivery is worked out from there. An order with products from more than one place is charged for each parcel.
          </Typography>
          <RateTester from={form.pickup_pincode} weight={form.default_weight} />
        </Box>
      )}
        </>
      )}
      {section === 'tax' && (
        <>
      <Typography variant="h2" sx={{ mb: 0.5 }}>Tax</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
        Worked out on every order and shown in the cart, at checkout, on the order and on the invoice. Orders already placed keep the tax they were placed with.
      </Typography>
      <FormControlLabel label="Charge tax on orders" sx={{ mb: 1.5 }} control={<Switch name="tax_enabled" checked={form.tax_enabled} onChange={update} />} />
      <Box data-tax-settings sx={{ ...formGrid, opacity: form.tax_enabled ? 1 : 0.55, transition: 'opacity .2s' }}>
        {field('tax_label', 'Tax name', 'Shown to customers, e.g. GST')}

        {/* The rates that can be chosen on a product */}
        <Box className="wide" data-tax-rates={form.tax_rates.length}>
          <Typography sx={{ fontWeight: 600 }}>Tax rates</Typography>
          <Typography variant="body2" color={errors.tax_rates ? 'error' : 'text.secondary'} sx={{ mb: 1.5 }}>
            {errors.tax_rates || 'Add every rate you sell at. Each product is given one of these on its own page, as products have different slabs.'}
          </Typography>
          <Stack spacing={1.25}>
            {form.tax_rates.map((entry, index) => (
              <Stack key={index} direction="row" spacing={1.25} data-tax-rate-row sx={{ alignItems: 'center' }}>
                <TextField label="Name" value={entry.name} onChange={(event) => setRate(index, { name: event.target.value })} placeholder={`e.g. ${form.tax_label || 'GST'} 5%`}
                  slotProps={{ htmlInput: { 'aria-label': `Name of rate ${index + 1}`, maxLength: 40 } }} />
                <TextField label="Rate (%)" value={entry.rate} onChange={(event) => setRate(index, { rate: event.target.value })} sx={{ maxWidth: 130 }}
                  slotProps={{ htmlInput: { 'aria-label': `Percent of rate ${index + 1}`, inputMode: 'decimal' } }} />
                <Tooltip title="Remove this rate">
                  <IconButton aria-label={`Remove rate ${index + 1}`} color="error" onClick={() => setForm({ ...form, tax_rates: form.tax_rates.filter((row, i) => i !== index) })}><DeleteOutlinedIcon /></IconButton>
                </Tooltip>
              </Stack>
            ))}
          </Stack>
          <Button startIcon={<AddIcon />} onClick={() => setForm({ ...form, tax_rates: [...form.tax_rates, { name: '', rate: '' }] })} sx={{ mt: 1 }} data-add-tax-rate>Add a rate</Button>
        </Box>
        <TextField select name="tax_inclusive" label="Listed prices" size="medium" value={form.tax_inclusive} onChange={update}
          helperText={form.tax_inclusive === '1' ? 'The customer pays the listed price; the tax inside it is shown' : 'Tax is added to the listed price at checkout'}>
          <MenuItem value="1">Already include tax</MenuItem>
          <MenuItem value="0">Do not include tax</MenuItem>
        </TextField>
        <TextField select name="store_state" label="State you sell from" size="medium" value={form.store_state || ''} onChange={update}
          helperText="Invoices show CGST + SGST for orders in this state and IGST for other states">
          <MenuItem value=""><em>Not set</em></MenuItem>
          {INDIAN_STATES.map((state) => <MenuItem key={state} value={state}>{state}</MenuItem>)}
        </TextField>
      </Box>
        </>
      )}
      <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ mt: 3 }}>Save settings</Button>
    </Panel>
  );
}

function PasswordForm() {
  const dispatch = useDispatch();
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await dispatch(changePassword({ current, next })).unwrap();
      setCurrent('');
      setNext('');
      setMessage({ type: 'success', text: 'Password changed.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  return (
    <Panel component="form" onSubmit={submit}>
      <Message message={message} />
      <Box sx={formGrid}>
        <PasswordField name="current" label="Current password" autoComplete="current-password" required size="medium"
          value={current} onChange={(e) => setCurrent(e.target.value)} />
        <PasswordField name="next" label="New password" autoComplete="new-password" required size="medium" helperText="At least 8 characters"
          value={next} onChange={(e) => setNext(e.target.value)} slotProps={{ htmlInput: { minLength: 8 } }} />
      </Box>
      <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ mt: 3 }}>Change password</Button>
    </Panel>
  );
}

const TITLES = {
  store: ['Store details', 'Your store name, contact details and what is printed on invoices'],
  tax: ['Taxes', 'Whether tax is charged, at what rate, and how it is shown'],
  delivery: ['Shipping', 'What customers pay for delivery, and booking parcels with Shiprocket'],
};

// One page per section of the settings (see the Settings group in the side menu)
export default function Settings({ section }) {
  const [title, subtitle] = TITLES[section];
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Box sx={{ maxWidth: 760 }} data-settings={section}>
        <StoreSettings key={section} section={section} />
      </Box>
    </>
  );
}

// Reached from the account menu at the top right
export function ChangePassword() {
  return (
    <>
      <PageHeader title="Change password" subtitle="The password you sign in to the admin panel with" />
      <Box sx={{ maxWidth: 760 }}><PasswordForm /></Box>
    </>
  );
}
