import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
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
import { currentStore, siteUrl, storeLabel } from '../site.js';
import PasswordField from '../components/PasswordField.jsx';
import PickupPoints from '../components/PickupPoints.jsx';
import { LogoMark } from '../components/Logo.jsx';
import { LOGO_MARKS } from '../components/logoMarks.js';

// Every section belongs to the shop being managed: each shop has every setting of its own
// (see PER_STORE in backend/src/models/settingModel.js)
const SHOP = storeLabel(currentStore());
const SCOPE = {
  store: <>Everything here is for the <b>{SHOP}</b> shop only: its name, contact details, currency, seller commission and invoice details (its own business name, GSTIN and invoice numbers).</>,
  delivery: <>Everything here is for the <b>{SHOP}</b> shop only: how delivery is charged, the fees, pickup points, parcel weight and its Shiprocket account.</>,
  tax: <>Tax settings are for the <b>{SHOP}</b> shop only.</>,
  search: <>Everything here is for the <b>{SHOP}</b> shop only: to Google each shop is a site of its own.</>,
  orders: <>Everything here is for the <b>{SHOP}</b> shop only, test customers included: each shop can take payments into its own Razorpay account and send parcels through its own Shiprocket account.</>,
};

// The test customers' emails as typed: one per line (commas and spaces work too)
const emailsIn = (value) => [...new Set(String(value || '').toLowerCase().split(/[\s,;]+/).filter(Boolean))];

// Who can order with the form as it is (the server's rule: orderingService.js). Everyone, once
// online orders are on and payments are live; the test customers always.
function whoCanOrder(form) {
  const pay = form.payment || {};
  const mock = pay.provider === 'mock';
  const payLive = !mock && (pay.modes ? form.payment_mode === 'live' : true);
  return { mock, payLive, everyone: form.orders_open && (payLive || mock), testers: emailsIn(form.test_customers).length };
}

// What the settings below add up to, at the top of the page
function OrderingSummary({ form }) {
  const { mock, payLive, everyone, testers } = whoCanOrder(form);
  const testerText = testers
    ? <> Your {testers === 1 ? 'test customer' : `${testers} test customers`} can order, signed in with that email, {payLive ? <b>and pay real money</b> : 'with test payments'}.</>
    : <> Add your own email under <b>Test customers</b> to try the checkout yourself.</>;
  if (everyone && mock) return <Alert severity="warning" data-who-can-order="everyone-mock" sx={{ mb: 3 }}><b>Everyone can order, but payments are only pretend</b> on this server (PAYMENT_PROVIDER=mock): no money is taken.</Alert>;
  if (everyone) {
    return (
      <Alert severity={form.shipping_mode === 'live' ? 'success' : 'warning'} data-who-can-order="everyone" sx={{ mb: 3 }}>
        <b>Everyone can order in the {SHOP} shop and pays real money.</b>
        {form.shipping_mode !== 'live' && <> Delivery is still in test, so a courier you book for an order is not really booked: switch delivery to live below.</>}
      </Alert>
    );
  }
  return (
    <Alert severity={form.orders_open && !testers ? 'warning' : 'info'} data-who-can-order={testers ? 'testers' : 'nobody'} sx={{ mb: 3 }}>
      <b>Shoppers cannot order yet:</b> they are told online ordering opens soon.
      {form.orders_open && !payLive && <> Online orders are on, but payments are in test, so only test customers can order until payments are live.</>}
      {testerText}
    </Alert>
  );
}

// One of the two choices, test or live, with what it means and whether it can be chosen
function ModeOption({ value, title, text, status, disabled }) {
  return (
    <FormControlLabel value={value} disabled={disabled} data-mode-option={value} sx={{ alignItems: 'flex-start', mr: 0, mb: 1.5, ml: -1 }}
      control={<Radio sx={{ mt: -0.75 }} />}
      label={(
        <Box>
          <Typography sx={{ fontWeight: 600 }}>{title}</Typography>
          <Typography variant="body2" color="text.secondary">{text}</Typography>
          {status}
        </Box>
      )} />
  );
}

// A line under a choice saying whether what it needs is on the server
const NeedLine = ({ ok, children }) => (
  <Typography variant="body2" sx={{ mt: 0.5, fontWeight: 600, color: ok ? 'success.dark' : 'warning.dark' }}>{ok ? '✓ ' : '✗ '}{children}</Typography>
);

// Setting names as the server takes them: "A, B and C"
const names = (list = []) => list.map((name, i) => <span key={name}>{i ? (i === list.length - 1 ? ' and ' : ', ') : ''}<b>{name}</b></span>);

// Whose account the shop uses: its own, or the one both shops share, and how to give it its own
// (the names go in the server's backend/.env, or as GitHub secrets of the same names)
function AccountNote({ own, what, owned, shared, ownNames }) {
  return own
    ? <Alert severity="success" data-account="own" sx={{ mb: 1.5 }}>The <b>{SHOP}</b> shop uses its own {what}.{owned ? <> {owned}</> : null}</Alert>
    : (
      <Alert severity="info" data-account="shared" sx={{ mb: 1.5 }}>
        The <b>{SHOP}</b> shop uses the shared {what} ({names(shared)}). To give it its own, add {names(ownNames)} on the server
        (GitHub secrets of the same names), then deploy. Once any of them is there, this shop only uses its own.
      </Alert>
    );
}

// Test or live payments. Razorpay has both kinds of keys on the server and the admin picks one;
// the pretend provider and gateways with one key have nothing to choose.
function PaymentMode({ form, update, error }) {
  const pay = form.payment || {};
  if (pay.provider === 'mock') return <Alert severity="warning" data-gateway="mock">Payments on this server are only pretend (PAYMENT_PROVIDER=mock): no money is taken. A real server uses PAYMENT_PROVIDER=razorpay.</Alert>;
  if (!pay.modes) {
    return pay.configError
      ? <Alert severity="error" data-gateway="error">The payment gateway is not set up: {pay.configError}.</Alert>
      : <Alert severity="success" data-gateway="live">The payment gateway ({pay.provider}) is set up.</Alert>;
  }
  const keys = (mode) => pay[`${mode}Keys`] || {};
  const account = <AccountNote own={pay.own} what="Razorpay keys" owned="Its customers pay into its own Razorpay account." shared={[...(keys('test').names || []), ...(keys('live').names || [])]} ownNames={pay.ownNames} />;
  const keyLine = (mode) => (keys(mode).error
    ? <NeedLine>Not ready: {keys(mode).error}</NeedLine>
    : <NeedLine ok>Keys in use: {keys(mode).key}</NeedLine>);
  // In test only the test customers can order: say so where test is chosen, as with no one listed nobody can
  const testers = emailsIn(form.test_customers).length;
  const testerLine = form.payment_mode === 'test' && (testers
    ? <NeedLine ok>{testers === 1 ? 'Your test customer' : `Your ${testers} test customers`} can order, signed in with that email</NeedLine>
    : <Box data-no-testers><NeedLine>Nobody can order yet: add your own email under Test customers below, save, then sign in with it in the shop</NeedLine></Box>);
  return (
    <>
      {account}
      <RadioGroup name="payment_mode" value={form.payment_mode} onChange={update} data-payment-mode={form.payment_mode}>
        <ModeOption value="test" title="Test" status={<>{keyLine('test')}{testerLine}</>}
          text={<>Razorpay&rsquo;s test keys: no real money moves. On Razorpay&rsquo;s page, pay by UPI with the ID <b>success@razorpay</b>. Only test customers can order.</>} />
        <ModeOption value="live" title="Live" status={keyLine('live')} disabled={!!keys('live').error && form.payment_mode !== 'live'}
          text="Razorpay's live keys: customers pay real money into your account. Needs your Razorpay account activated." />
      </RadioGroup>
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </>
  );
}

// Test or live delivery with Shiprocket, in the shop's own account or the shared one
function ShippingMode({ form, update, error }) {
  const shipping = form.shipping || {};
  const login = !!shipping.login;
  const loginLine = login
    ? <NeedLine ok>The Shiprocket API login is set (try it with Test connection under Shipping)</NeedLine>
    : <NeedLine>No Shiprocket API login yet: {(shipping.names || []).join(' and ')}</NeedLine>;
  return (
    <>
      <AccountNote own={shipping.own} what="Shiprocket account" shared={shipping.names} ownNames={shipping.ownLogin} />
      <RadioGroup name="shipping_mode" value={form.shipping_mode} onChange={update} data-shipping-mode={form.shipping_mode}>
        <ModeOption value="test" title="Test" status={login ? loginLine : null}
          text={login ? 'Delivery charges and PIN code checks are the real ones from Shiprocket, but booking a courier only pretends: nothing is booked or charged, and tracking numbers start with TEST.'
            : 'Delivery charges, couriers and tracking are made up, and nothing is booked or charged. Tracking numbers start with TEST.'} />
        <ModeOption value="live" title="Live" status={login ? null : loginLine} disabled={!login && form.shipping_mode !== 'live'}
          text="Booking a courier from an order's page books it with Shiprocket, and Shiprocket charges your wallet for it." />
      </RadioGroup>
      {error && <Alert severity="error" sx={{ mt: 1 }}>{error}</Alert>}
    </>
  );
}

// Characters typed, as Google counts them (Tamil letters too)
const length = (text) => [...String(text || '').trim()].length;

// Roughly how Google lists the shop's home page: its icon, name and address, then the title and
// the description (Google cuts off what does not fit)
function SearchPreview({ name, url, title, description }) {
  const plain = { fontFamily: 'Arial, Helvetica, sans-serif' };
  return (
    <Box data-search-preview sx={{ p: 2.25, border: 1, borderColor: 'divider', borderRadius: 2.5, bgcolor: '#fff' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1 }}>
        <Box sx={{ width: 28, height: 28, borderRadius: '50%', border: '1px solid #dadce0', display: 'grid', placeItems: 'center', flexShrink: 0 }}>
          <LogoMark size={17} art={LOGO_MARKS[currentStore()] || LOGO_MARKS.hills} label="" />
        </Box>
        <Box sx={{ minWidth: 0 }}>
          <Typography sx={{ ...plain, fontSize: 14, color: '#202124', lineHeight: 1.35 }} noWrap>{name}</Typography>
          <Typography sx={{ ...plain, fontSize: 12, color: '#4d5156', lineHeight: 1.35 }} noWrap>{url}</Typography>
        </Box>
      </Stack>
      <Typography data-search-preview-title sx={{ ...plain, fontSize: 20, color: '#1a0dab', lineHeight: 1.3, mb: 0.5 }} noWrap>{title}</Typography>
      <Typography data-search-preview-description sx={{ ...plain, fontSize: 14, color: '#4d5156', lineHeight: 1.58, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{description}</Typography>
    </Box>
  );
}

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

// Tries a route: what Shiprocket would charge for one parcel from a pickup PIN code (the main
// point's to start with) to another
function RateTester({ start, weight }) {
  const money = useMoney();
  const [from, setFrom] = useState(start || '');
  const [to, setTo] = useState('');
  useEffect(() => { if (start) setFrom(start); }, [start]);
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
        What Shiprocket charges for one parcel from one of your pickup points to a PIN code.
        For every courier, box sizes and cash on delivery, use the <Link component={RouterLink} to="/rate-calculator" sx={{ fontWeight: 600 }}>rate calculator</Link>.
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
        <TextField size="small" label="From PIN code" name="rate_from" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, '').slice(0, 6))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper' }} />
        <TextField size="small" label="Deliver to PIN code" name="rate_to" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, '').slice(0, 6))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper' }} />
        <TextField size="small" label="Weight (grams)" name="rate_weight" value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper', maxWidth: { sm: 150 } }} />
        <Button variant="outlined" onClick={check} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} disabled={!/^\d{6}$/.test(from || '') || to.length !== 6 || state === 'loading'}>{state === 'loading' ? 'Asking Shiprocket…' : 'Check rate'}</Button>
      </Stack>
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
    legal_name: '', store_address: '', gstin: '', fssai: '', invoice_prefix: 'INV', store_state: '', tax_label: 'GST',
    seo_title: '', seo_description: '', google_verification: '',
    ...settings,
    tax_enabled: !!settings.tax_enabled,
    orders_open: !!settings.orders_open,
    payment_mode: settings.payment_mode || 'test',
    shipping_mode: settings.shipping_mode || 'test',
    test_customers: settings.test_customers || '',
    tax_inclusive: settings.tax_inclusive === false ? '0' : '1',
    commission_rate: String(settings.commission_rate ?? 0),
    delivery_mode: settings.delivery_mode || 'flat',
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
      // Where parcels are picked up from is the pickup points, saved on their own (below the form)
      for (const name of ['pickup_pincode', 'pickup_location', 'pickup_city', 'pickup_state']) delete values[name];
      await dispatch(saveSettings(values)).unwrap();
      // The store reads these too (prices, tax lines), so it picks up the change at once
      dispatch(fetchStore());
      setMessage({ type: 'success', text: section === 'search' && form.google_verification.trim() ? 'Saved. The home page now carries Google’s code: press Verify in Search Console.'
        : section === 'orders' ? (whoCanOrder(form).everyone ? `Saved. Everyone can now order and pay in the ${SHOP} shop.` : `Saved. Online ordering is closed to shoppers in the ${SHOP} shop.`) : 'Settings saved.' });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  const setRate = (index, change) => setForm({ ...form, tax_rates: form.tax_rates.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  const live = form.delivery_mode === 'shiprocket';
  // Google search: the shop's address, its domain, and the home page's title and description made
  // for it when none are written (from the server, seo.js)
  const shopUrl = siteUrl(currentStore());
  const domain = new URL(shopUrl).hostname.split('.').slice(-2).join('.');
  const auto = form.search?.auto || { title: '', description: '' };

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
          The greyed-out contact details are set on the server (in its .env file) for this shop.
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
        {field('invoice_prefix', 'Invoice numbers start with', 'This shop\'s own series, e.g. KRA gives KRA-2026-00042. Invoices already issued keep theirs.')}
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
            Used to book shipments from an order's page{live ? ' and for the live delivery charge' : ''}. The API login goes in <b>backend/.env</b> as {names(form.shipping?.names)} (create an API user in Shiprocket under Settings → API). Restart the server after changing it.
            {!form.shipping?.own && <> To send this shop&rsquo;s parcels through a Shiprocket account of its own, use {names(form.shipping?.ownLogin)} instead.</>}
            Whether couriers are really booked (test or live) is chosen under <Link component={RouterLink} to="/settings/orders">Online orders</Link>.
          </Typography>
          <ShiprocketStatus />
          <Box sx={{ ...formGrid, mt: 2.5 }}>
            {field('default_weight', 'Usual parcel weight (grams)', 'Used for products that have no weight of their own')}
          </Box>
          {errors.pickup && <Alert severity="warning" sx={{ mt: 2 }} data-settings-pickup-error>{errors.pickup}</Alert>}
        </Box>
      )}
        </>
      )}
      {section === 'orders' && (
        <>
          <OrderingSummary form={form} />
          <Typography variant="h2" sx={{ mb: 0.5 }}>Take orders on the website</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            While this is off, the {SHOP} shop stays open to browse and shoppers can fill their carts, but there is no checkout, no “Buy now” and
            no paying for an order: they are told online ordering opens soon. There is no cash on delivery. Shoppers can order once this is on <b>and</b> payments are live.
          </Typography>
          <FormControlLabel data-orders-switch={form.orders_open ? 'on' : 'off'}
            label={<Typography sx={{ fontWeight: 600 }}>{form.orders_open ? 'Taking orders' : 'Not taking orders'}</Typography>}
            control={<Switch name="orders_open" checked={form.orders_open} onChange={update} />} />

          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Payments: test or live</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Both kinds of Razorpay keys are kept on the server, as GitHub secrets. This chooses which of the {SHOP} shop&rsquo;s keys are used.
          </Typography>
          <PaymentMode form={form} update={update} error={errors.payment_mode} />

          <Typography variant="h2" sx={{ mt: 3, mb: 0.5 }}>Delivery: test or live</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Whether booking a courier with Shiprocket is real.</Typography>
          <ShippingMode form={form} update={update} error={errors.shipping_mode} />

          <Typography variant="h2" sx={{ mt: 3, mb: 0.5 }}>Test customers</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            These customers can always order in the {SHOP} shop, even while online orders are off or payments are in test: use them to try the checkout on the real site.
            Register in the shop with the email first (each shop has its own accounts), and sign in with it. Their orders are marked <b>Test</b> while payments are in test.
          </Typography>
          <TextField name="test_customers" label="Emails, one per line" multiline minRows={2} fullWidth value={form.test_customers} onChange={update}
            error={!!errors.test_customers} helperText={errors.test_customers || 'Up to 20'} inputProps={{ 'data-test-customers': true }} />
        </>
      )}
      {section === 'search' && (
        <>
          <Typography variant="h2" sx={{ mb: 0.5 }}>The home page in Google</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            What Google shows for the shop: a title, and a line or two beneath it. Left empty, they are made from the tagline and the categories (the grey text in the boxes).
            Products and categories have their own, from their names, descriptions and photos.
          </Typography>
          <SearchPreview name={form.store_name} url={shopUrl}
            title={form.seo_title.trim() || auto.title} description={form.seo_description.trim() || auto.description} />
          <Box sx={{ ...formGrid, mt: 2.5 }}>
            <TextField name="seo_title" label="Title in Google" size="medium" className="wide" value={form.seo_title} onChange={update}
              placeholder={auto.title} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 120 } }} error={!!errors.seo_title}
              helperText={errors.seo_title || `${length(form.seo_title)} characters; Google shows about 60. Start with the shop’s name, then what it sells.`} />
            <TextField name="seo_description" label="Description in Google" size="medium" className="wide" multiline minRows={3} value={form.seo_description} onChange={update}
              placeholder={auto.description} slotProps={{ inputLabel: { shrink: true }, htmlInput: { maxLength: 320 } }} error={!!errors.seo_description}
              helperText={errors.seo_description || `${length(form.seo_description)} characters; Google shows about 150 to 160. Say what the shop sells and why to buy it here.`} />
          </Box>

          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Tell Google about the shop</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            On its own Google can take weeks to find a new shop. Adding it to Google Search Console (free) has Google read it within days, and shows what Google has found. Once for each shop:
          </Typography>
          <Box component="ol" data-search-steps sx={{ pl: 2.5, my: 0, '& li': { mb: 1 } }}>
            <Typography component="li" variant="body2">Open <Link href="https://search.google.com/search-console" target="_blank" rel="noopener">Google Search Console</Link>, choose <b>Add property</b>, then <b>URL prefix</b>, and enter <b>{shopUrl}</b></Typography>
            <Typography component="li" variant="body2">Choose <b>HTML tag</b>, copy the tag, paste it below and save. Then press <b>Verify</b> in Search Console.</Typography>
            <Typography component="li" variant="body2">Under <b>Sitemaps</b>, enter <b>sitemap.xml</b> and press <b>Submit</b>.</Typography>
            <Typography component="li" variant="body2">Under <b>URL inspection</b>, enter <b>{shopUrl}/</b> and press <b>Request indexing</b>.</Typography>
          </Box>
          <Box sx={{ ...formGrid, mt: 2 }}>
            {field('google_verification', 'Google verification code', 'The tag Search Console shows for “HTML tag”, or only the code inside it', 'wide')}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
            Verified the whole of <b>{domain}</b> as a <b>Domain</b> property instead (with a DNS record where the domain was bought)? Then no code is needed here: submit each shop’s sitemap.xml there.
          </Typography>
          <Typography variant="body2" sx={{ mt: 1.5 }} data-search-files>
            What Google reads: <Link href={`${shopUrl}/sitemap.xml`} target="_blank" rel="noopener">sitemap.xml</Link> (the home page, every category and every product on sale, with photos) and <Link href={`${shopUrl}/robots.txt`} target="_blank" rel="noopener">robots.txt</Link>.
          </Typography>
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

// The shop's pickup points in the shop being managed, to see only: they are set in the seller panel
// with the shop's own account, like a seller's. The rate tester works from the main one.
function ShopPickups() {
  const [main, setMain] = useState('');
  const settings = useSelector((state) => state.adminSettings.values.data);
  const api = {
    list: async () => {
      const points = await adminService.listPickups();
      setMain((points.find((point) => point.is_default) || points[0])?.pincode || '');
      return points;
    },
  };
  return (
    <Panel sx={{ mt: 2.5 }} data-shop-pickups>
      <PickupPoints api={api} shop editable={false}
        readOnlyNote={<>Until one is added the shop&rsquo;s products cannot be delivered, as delivery is worked out with Shiprocket from its PIN code. Add one in the seller panel, signed in with the shop&rsquo;s own account.</>}
        intro={<>Where couriers collect the <b>{SHOP}</b> shop&rsquo;s own parcels. These are set in the <Link href={siteUrl('seller')} target="_blank" rel="noopener">seller panel</Link>, signed in with the shop&rsquo;s own account (under Sellers), as sellers set theirs. Each product ships from the main point or the one chosen on its page, and an order with products from more than one place travels as one parcel per place.</>} />
      <RateTester start={main} weight={settings?.default_weight} />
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
  search: ['Google search', 'How the shop shows in Google, and telling Google about it'],
  orders: ['Online orders', 'Who can order, and test or live payments and delivery'],
};

// One page per section of the settings (see the Settings group in the side menu)
export default function Settings({ section }) {
  const [title, subtitle] = TITLES[section];
  return (
    <>
      <PageHeader title={title} subtitle={subtitle} />
      <Box sx={{ maxWidth: 760 }} data-settings={section}>
        <StoreSettings key={section} section={section} />
        {section === 'delivery' && <ShopPickups />}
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
