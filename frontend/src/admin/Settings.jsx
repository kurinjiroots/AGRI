import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tooltip from '@mui/material/Tooltip';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import { useLoad } from '../hooks.js';
import { changePassword } from '../slices/adminAuthSlice.js';
import { fetchSettings, saveSettings } from '../slices/adminSettingsSlice.js';
import { fetchStore } from '../slices/storeSlice.js';
import { INDIAN_STATES } from '../components/Address.jsx';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { currentStore, storeLabel } from '../site.js';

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
function ShiprocketStatus() {
  const [state, setState] = useState(null); // null while checking, then { ok, message }
  const check = async () => {
    setState(null);
    try {
      setState(await adminService.getShippingStatus());
    } catch (err) {
      setState({ ok: false, message: err.message });
    }
  };
  useEffect(() => { check(); }, []);
  return (
    <Alert severity={!state || state.test ? 'info' : state.ok ? 'success' : 'warning'} data-shiprocket-status={!state ? 'checking' : state.test ? 'test' : state.ok ? 'ok' : 'error'}
      action={<Button color="inherit" size="small" disabled={!state} onClick={check}>Test connection</Button>}>
      {!state ? 'Checking the Shiprocket connection…' : state.ok ? state.message : `${state.message}. Until this is fixed the fallback delivery fee is charged and PIN codes are not checked.`}
    </Alert>
  );
}

// `section` is the part of the settings to show: store, tax or delivery
function StoreSettings({ section }) {
  const { data: settings, error, loading } = useLoad(fetchSettings, (state) => state.adminSettings.values);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!settings || loading) return <Loading />;

  const initial = {
    store_address: '', gstin: '', store_state: '', tax_label: 'GST',
    ...settings,
    tax_enabled: !!settings.tax_enabled,
    tax_inclusive: settings.tax_inclusive === false ? '0' : '1',
    tax_rate: String(settings.tax_rate ?? 0),
    commission_rate: String(settings.commission_rate ?? 0),
    delivery_mode: settings.delivery_mode || 'flat',
    pickup_pincode: settings.pickup_pincode || '',
    pickup_location: settings.pickup_location || 'Primary',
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
      await dispatch(saveSettings(form)).unwrap();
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
  // The rates that are filled in, for the "Usual rate" choice. The saved usual rate stays
  // on offer even if its row was just removed, until another is chosen.
  const typedRates = form.tax_rates.filter((row) => row.rate.trim() !== '' && Number.isFinite(Number(row.rate))).map((row) => ({ name: row.name.trim(), rate: String(Number(row.rate)) }));
  const usualRate = String(Number(form.tax_rate) || 0);
  const rateOptions = typedRates.some((row) => row.rate === usualRate) ? typedRates : [{ name: '', rate: usualRate }, ...typedRates];

  const live = form.delivery_mode === 'shiprocket';

  // Contact details set in the server's .env are used everywhere and cannot be changed here
  const ENV_NAMES = { contact_phone: 'CONTACT_PHONE', contact_email: 'CONTACT_EMAIL', sales_email: 'SALES_EMAIL', whatsapp: 'WHATSAPP_NUMBER' };
  const fromEnv = (name) => (form.contact_from_env || []).includes(name);
  const field = (name, label, hint, className) => (
    <TextField name={name} label={label} size="medium" className={className} value={form[name] ?? ''} onChange={update}
      disabled={fromEnv(name)} error={!!errors[name]}
      helperText={errors[name] || (fromEnv(name) ? `Set in the server's .env (${ENV_NAMES[name]}), used in both shops` : hint)} />
  );

  return (
    <Panel component="form" onSubmit={submit} noValidate>
      <Message message={message} />
      <Alert severity="info" variant="outlined" sx={{ mb: 3 }} data-settings-scope>{SCOPE[section]}</Alert>
      {section === 'store' && (
        <>
      <Typography variant="h2" sx={{ mb: 2 }}>Store</Typography>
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
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>Printed at the top of every invoice, together with the store name, phone and email above.</Typography>
      <Box sx={formGrid}>
        <TextField name="store_address" label="Business address" size="medium" className="wide" multiline minRows={2} value={form.store_address || ''} onChange={update}
          error={!!errors.store_address} helperText={errors.store_address || 'Street, town, state and PIN code'} />
        {field('gstin', 'GSTIN', 'Leave empty if you do not have one')}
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
            {field('default_weight', 'Usual parcel weight (grams)', 'Used for products that have no weight of their own')}
          </Box>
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
        <TextField select name="tax_rate" label="Usual rate" size="medium" value={usualRate} onChange={update} error={!!errors.tax_rate}
          helperText={errors.tax_rate || 'Used by every product that has no rate chosen on it'}>
          {rateOptions.map((entry) => <MenuItem key={entry.rate} value={entry.rate}>{entry.name || `${entry.rate}%`} ({entry.rate}%)</MenuItem>)}
        </TextField>

        {/* The rates that can be chosen on a product */}
        <Box className="wide" data-tax-rates={form.tax_rates.length}>
          <Typography sx={{ fontWeight: 600 }}>Tax rates</Typography>
          <Typography variant="body2" color={errors.tax_rates ? 'error' : 'text.secondary'} sx={{ mb: 1.5 }}>
            {errors.tax_rates || 'Add every rate you sell at. On a product you then choose one of these.'}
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
        <TextField name="current" label="Current password" type="password" autoComplete="current-password" required size="medium"
          value={current} onChange={(e) => setCurrent(e.target.value)} />
        <TextField name="next" label="New password" type="password" autoComplete="new-password" required size="medium" helperText="At least 8 characters"
          value={next} onChange={(e) => setNext(e.target.value)} slotProps={{ htmlInput: { minLength: 8 } }} />
      </Box>
      <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ mt: 3 }}>Change password</Button>
    </Panel>
  );
}

const TITLES = {
  store: ['Store config', 'Your store name, contact details and what is printed on invoices'],
  tax: ['Tax config', 'Whether tax is charged, at what rate, and how it is shown'],
  delivery: ['Delivery config', 'What customers pay for delivery'],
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
