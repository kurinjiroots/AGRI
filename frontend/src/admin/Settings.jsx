import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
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
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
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
  delivery: <>Everything here is for the <b>{SHOP}</b> shop only: how delivery is charged, the fees, pickup points, parcel weight, its couriers, and its Shiprocket, Delhivery and Shadowfax accounts.</>,
  tax: <>Tax settings are for the <b>{SHOP}</b> shop only.</>,
  search: <>Everything here is for the <b>{SHOP}</b> shop only: to Google each shop is a site of its own.</>,
  ads: <>Everything here is for the <b>{SHOP}</b> shop only: each shop has a Meta Pixel of its own, so its ads and sales are counted apart.</>,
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

// Test or live delivery with Shiprocket (or the delivery partner the shop charges by, Delhivery or
// Shadowfax, or the cheaper of them, or books with when it does not use Shiprocket), in the shop's
// own account or the shared one
function ShippingMode({ form, update, error }) {
  // By the cheaper of the partners: live once at least one of them has its login
  const both = form.delivery_mode === 'cheapest' ? Object.values(form.partners || {}) : null;
  const key = form.partners?.[form.delivery_mode] ? form.delivery_mode : form.shiprocket || both ? null : 'delhivery';
  const direct = both ? { name: both.map((p) => p.name).join(' and '), login: both.some((p) => p.login) } : (key && form.partners?.[key]) || null;
  const shipping = both ? direct : direct ? { ...direct, names: direct.loginNames || [], ownLogin: direct.ownLogin || [] } : form.shipping || {};
  const partner = direct ? direct.name : 'Shiprocket';
  const login = !!shipping.login;
  const loginLine = both
    ? (login
      ? <NeedLine ok>{both.filter((p) => p.login).map((p) => p.name).join(' and ')}: the API login is set (try it with Test connection under Shipping){both.some((p) => !p.login) ? `. ${both.filter((p) => !p.login).map((p) => p.name).join(' and ')} is left out until its login is added.` : ''}</NeedLine>
      : <NeedLine>No API login yet for {partner}: {both.map((p) => (p.loginNames || []).join(' and ')).join(' or ')}</NeedLine>)
    : login
      ? <NeedLine ok>The {partner} API login is set (try it with Test connection under Shipping)</NeedLine>
      : <NeedLine>No {partner} API login yet: {(shipping.names || []).join(' and ')}</NeedLine>;
  return (
    <>
      {both
        ? both.map((p) => <AccountNote key={p.name} own={p.own} what={`${p.name} account`} shared={p.loginNames || []} ownNames={p.ownLogin || []} />)
        : <AccountNote own={shipping.own} what={`${partner} account`} shared={shipping.names} ownNames={shipping.ownLogin} />}
      <RadioGroup name="shipping_mode" value={form.shipping_mode} onChange={update} data-shipping-mode={form.shipping_mode}>
        <ModeOption value="test" title="Test" status={login ? loginLine : null}
          text={login ? `Delivery charges and PIN code checks are the real ones${` from ${partner}`}, but booking a courier only pretends: nothing is booked or charged, and tracking numbers start with TEST.`
            : `${direct ? 'Delivery charges, PIN code checks' : 'Delivery charges, couriers'} and tracking are made up, and nothing is booked or charged. Tracking numbers start with TEST.`} />
        <ModeOption value="live" title="Live" status={login ? null : loginLine} disabled={!login && form.shipping_mode !== 'live'}
          text={both ? `Booking from an order’s page books the cheaper of ${partner} (or the one you choose) on your account with it, and it charges you by your contract.${form.shiprocket ? ' Bookings through Shiprocket are real too.' : ''}`
            : direct ? `Booking ${partner} from an order’s page books it on your ${partner} account, and ${partner} charges you by your contract.${form.shiprocket ? ' Bookings through Shiprocket are real too.' : ''}` : 'Booking a courier from an order’s page books it with Shiprocket, and Shiprocket charges your wallet for it. Bookings with Delhivery and Shadowfax are real too.'} />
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
// `by`: who prices delivery (Shiprocket, or the delivery partner the shop charges by)
function RateTester({ start, weight, by = 'Shiprocket' }) {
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
        What {by} charges for one parcel from one of your pickup points to a PIN code.
        {by === 'Shiprocket' && <>For every courier, box sizes and cash on delivery, use the <Link component={RouterLink} to="/rate-calculator" sx={{ fontWeight: 600 }}>rate calculator</Link>.</>}
      </Typography>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'center' } }}>
        <TextField size="small" label="From PIN code" name="rate_from" value={from} onChange={(e) => setFrom(e.target.value.replace(/\D/g, '').slice(0, 6))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper' }} />
        <TextField size="small" label="Deliver to PIN code" name="rate_to" value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, '').slice(0, 6))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper' }} />
        <TextField size="small" label="Weight (grams)" name="rate_weight" value={grams} onChange={(e) => setGrams(e.target.value.replace(/\D/g, ''))} slotProps={{ htmlInput: { inputMode: 'numeric' } }} sx={{ bgcolor: 'background.paper', maxWidth: { sm: 150 } }} />
        <Button variant="outlined" onClick={check} sx={{ whiteSpace: 'nowrap', flexShrink: 0 }} disabled={!/^\d{6}$/.test(from || '') || to.length !== 6 || state === 'loading'}>{state === 'loading' ? `Asking ${by}…` : 'Check rate'}</Button>
      </Stack>
      {state?.error && <Alert severity="warning" sx={{ mt: 1.5 }}>{state.error}</Alert>}
      {rate && (
        <Alert severity={rate.serviceable ? 'success' : 'warning'} sx={{ mt: 1.5 }} data-rate-result={rate.serviceable ? 'yes' : 'no'}>
          {rate.serviceable
            ? <>{formatWeight(rate.weight)} from {rate.from} to {rate.to}{rate.city ? ` (${rate.city})` : ''}: <b>{money(rate.charge)}</b> with {rate.courier || 'a courier'}{rate.options > 1 ? `, the ${{ fastest: 'quickest', preferred: 'first in your order' }[rate.rule] || (rate.compared ? 'cheaper' : 'cheapest')} of ${rate.options}` : ''}{rate.days ? `, about ${rate.days} day${rate.days === 1 ? '' : 's'}` : ''}{rate.etd ? ` (by ${rate.etd})` : ''}.</>
            : rate.others ? <>None of your couriers delivers from {rate.from} to {rate.to} ({rate.others} other{rate.others === 1 ? ' does' : 's do'}).</>
              : <>No courier delivers from {rate.from} to {rate.to}.</>}
          {/* By the cheaper of the delivery partners: what each asked */}
          {rate.compared && (
            <Stack direction="row" spacing={1} useFlexGap sx={{ flexWrap: 'wrap', mt: 1 }} data-rate-compared>
              {rate.compared.map((c) => (
                <Chip key={c.partner} size="small" variant={c.partner === rate.chosen ? 'filled' : 'outlined'} color={c.partner === rate.chosen ? 'success' : 'default'} data-compared={c.partner}
                  label={c.serviceable ? `${c.name}: ${money(c.charge)}${c.partner === rate.chosen ? ' · cheaper' : ''}` : `${c.name}: does not deliver here`} />
              ))}
            </Stack>
          )}
        </Alert>
      )}
    </Box>
  );
}

const RULES = {
  cheapest: ['The cheapest of my couriers', 'Customers pay the lowest price any of your couriers asks for their PIN code, and the parcel is booked with that courier.'],
  fastest: ['The quickest of my couriers', 'Customers pay the price of the courier that delivers soonest to their PIN code, and the parcel is booked with it.'],
  preferred: ['My couriers in my order', 'The first courier in your list that delivers to the PIN code: its price is charged and the parcel is booked with it. Use the arrows to put them in order.'],
};

// Which of the Shiprocket account's couriers the shop sends with, and how one is picked among them
// (form.couriers: [{ id, name }] in the shop's order, none for every courier; form.courier_rule)
function CourierChoice({ form, setForm, errors, live }) {
  const [state, setState] = useState(null); // null while loading, { couriers, from, test } or { error }
  const load = async () => {
    setState(null);
    try {
      setState(await adminService.getCouriers());
    } catch (err) {
      setState({ error: err.message });
    }
  };
  useEffect(() => { load(); }, []);
  const chosen = form.couriers || [];
  const ids = chosen.map((c) => c.id);
  const set = (couriers) => setForm({ ...form, couriers, ...(couriers.length ? {} : form.courier_rule === 'preferred' ? { courier_rule: 'cheapest' } : {}) });
  const toggle = (courier) => set(ids.includes(courier.id) ? chosen.filter((c) => c.id !== courier.id) : [...chosen, { id: courier.id, name: courier.name }]);
  const move = (index, by) => {
    const list = [...chosen];
    [list[index], list[index + by]] = [list[index + by], list[index]];
    set(list);
  };
  const all = state?.couriers || [];
  // The ticked ones first, in the shop's order, then the rest by name
  const rows = [...chosen.map((c) => all.find((x) => x.id === c.id) || { ...c, mode: '', missing: true }), ...all.filter((c) => !ids.includes(c.id))];
  const preferred = form.courier_rule === 'preferred';
  return (
    <Box data-courier-choice sx={{ mt: 4 }}>
      <Typography variant="h2" sx={{ mb: 0.5 }}>Couriers</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Choose which couriers send this shop&rsquo;s parcels, and how one is picked for each order.
        {live ? ' The live delivery charge at checkout comes from them, and so does the courier a parcel is booked with.' : ' Customers pay the fixed fee; these decide the courier a parcel is booked with.'}
        {' '}Tick none to use every courier of your Shiprocket account.
      </Typography>
      <TextField select name="courier_rule" label="Pick the courier by" size="medium" fullWidth value={form.courier_rule || 'cheapest'} onChange={(event) => setForm({ ...form, courier_rule: event.target.value })}
        error={!!errors.courier_rule} helperText={errors.courier_rule || RULES[form.courier_rule || 'cheapest'][1]} slotProps={{ htmlInput: { 'data-courier-rule': true } }}>
        {Object.entries(RULES).map(([value, [label]]) => <MenuItem key={value} value={value} disabled={value === 'preferred' && !chosen.length}>{label}{value === 'preferred' && !chosen.length ? ' (tick your couriers first)' : ''}</MenuItem>)}
      </TextField>
      {errors.couriers && <Alert severity="error" sx={{ mt: 1.5 }}>{errors.couriers}</Alert>}
      <Box sx={{ mt: 2, border: 1, borderColor: 'divider', borderRadius: 2.5, overflow: 'hidden' }}>
        <Stack direction="row" sx={{ px: 2, py: 1.25, bgcolor: 'action.hover', alignItems: 'center', justifyContent: 'space-between', gap: 1 }}>
          <Typography variant="body2" sx={{ fontWeight: 600 }} data-couriers-summary={chosen.length}>
            {chosen.length ? `${chosen.length} courier${chosen.length === 1 ? '' : 's'} ticked: only ${chosen.length === 1 ? 'it is' : 'these are'} used` : `Every courier is used${all.length ? ` (${all.length})` : ''}`}
          </Typography>
          <Stack direction="row" spacing={0.5}>
            {chosen.length > 0 && <Button size="small" onClick={() => set([])} data-couriers-clear>Use every courier</Button>}
            <Button size="small" onClick={load} disabled={!state}>{state ? 'Refresh list' : 'Loading…'}</Button>
          </Stack>
        </Stack>
        {state?.error && <Alert severity="warning" sx={{ m: 2 }}>{state.error}</Alert>}
        {state?.test && <Alert severity="info" sx={{ m: 2 }} data-couriers-test>No Shiprocket login is set yet, so these are made-up couriers for trying it out. Your real couriers show once the server has the Shiprocket API login.</Alert>}
        {state && !state.error && (
          <Box data-courier-rows={rows.length} sx={{ maxHeight: 420, overflowY: 'auto' }}>
            {rows.map((courier) => {
              const index = ids.indexOf(courier.id);
              const ticked = index >= 0;
              return (
                <Stack key={courier.id} direction="row" data-courier-row={courier.id} sx={{ px: 1, py: 0.25, alignItems: 'center', borderTop: 1, borderColor: 'divider', bgcolor: ticked ? 'rgba(46,125,50,.05)' : undefined }}>
                  <FormControlLabel sx={{ flex: 1, mr: 0, minWidth: 0 }} control={<Checkbox checked={ticked} onChange={() => toggle(courier)} slotProps={{ input: { 'data-courier-tick': courier.id } }} />}
                    label={(
                      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                        {preferred && ticked && <Chip size="small" color="primary" label={index + 1} sx={{ minWidth: 28 }} />}
                        <Typography noWrap sx={{ fontWeight: ticked ? 600 : 400 }}>{courier.name}</Typography>
                        {courier.mode && <Chip size="small" variant="outlined" label={courier.mode === 'air' ? 'Air' : 'Surface'} />}
                        {courier.missing && <Chip size="small" color="warning" variant="outlined" label="Not offered from your pickup point now" />}
                      </Stack>
                    )} />
                  {preferred && ticked && (
                    <Stack direction="row">
                      <IconButton size="small" aria-label={`Move ${courier.name} up`} disabled={index === 0} onClick={() => move(index, -1)}><ArrowUpwardIcon fontSize="small" /></IconButton>
                      <IconButton size="small" aria-label={`Move ${courier.name} down`} disabled={index === chosen.length - 1} onClick={() => move(index, 1)}><ArrowDownwardIcon fontSize="small" /></IconButton>
                    </Stack>
                  )}
                </Stack>
              );
            })}
            {!rows.length && <Typography color="text.secondary" sx={{ p: 2 }}>No courier collects from your pickup point {state.from} yet.</Typography>}
          </Box>
        )}
      </Box>
      {chosen.length > 0 && live && (
        <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
          A PIN code none of your ticked couriers delivers to cannot be ordered to. On an order&rsquo;s page you can still book any courier.
        </Typography>
      )}
    </Box>
  );
}

// Says whether a delivery partner (delhivery, shadowfax) is set up for the shop and its login works,
// with a button to try it again
function PartnerStatus({ partner, name }) {
  const [state, setState] = useState(null); // null while checking, then { ok, test, message }
  const check = async () => {
    setState(null);
    try {
      setState(await adminService.getPartnerStatus(partner));
    } catch (err) {
      setState({ ok: false, message: err.message });
    }
  };
  useEffect(() => { check(); }, [partner]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Alert severity={!state ? 'info' : !state.ok ? 'warning' : state.test ? 'info' : 'success'} data-partner-status={partner} data-status={!state ? 'checking' : !state.ok ? 'error' : state.test ? 'test' : 'ok'}
      action={<Button color="inherit" size="small" disabled={!state} onClick={check} sx={{ whiteSpace: 'nowrap' }}>{state ? 'Test connection' : 'Checking…'}</Button>}>
      {!state ? `Checking the ${name} connection…` : state.message}
    </Alert>
  );
}

// The pickup point a courier collects the shop's parcels from (courier_points: { shiprocket,
// delhivery, shadowfax }), else each product's own. Delivery charges and bookings with it are worked
// out from there; an order's page can choose another for one parcel. `points`: the shop's pickup points.
function CollectsFrom({ courier, name, form, setForm, errors, points, hint = '' }) {
  if (!points || !points.length) return null;
  const chosen = (form.courier_points || {})[courier] || '';
  const set = (value) => setForm((before) => ({ ...before, courier_points: { ...(before.courier_points || {}), [courier]: value === '' ? '' : Number(value) } }));
  return (
    <TextField select label={`${name} collects from`} size="medium" value={points.some((p) => p.id === chosen) ? chosen : ''} onChange={(event) => set(event.target.value)}
      error={!!errors.courier_points} helperText={errors.courier_points || `${name}’s prices and bookings are from this pickup point${hint}. An order’s page can choose another for a parcel.`}
      slotProps={{ htmlInput: { 'data-courier-point': courier }, select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
      <MenuItem value="">Each product&rsquo;s own pickup point</MenuItem>
      {points.map((p) => <MenuItem key={p.id} value={p.id} data-courier-point-option={p.id}>{p.name}{[p.city, p.pincode].filter(Boolean).length ? ` · ${[p.city, p.pincode].filter(Boolean).join(' ')}` : ''}</MenuItem>)}
    </TextField>
  );
}

// Shadowfax booked directly, with the shop's own Shadowfax account (Shadowfax 360): its API token (on
// the server). Shadowfax prices each parcel itself (a prepaid account's rate calculator) and collects
// it from the pickup point's address (the one chosen for it, where Shadowfax offers pickup).
function ShadowfaxSettings({ form, setForm, errors, points }) {
  const shadowfax = form.partners?.shadowfax;
  if (!shadowfax) return null;
  const byShadowfax = form.delivery_mode === 'shadowfax';
  const byCheapest = form.delivery_mode === 'cheapest';
  return (
    <Box data-shadowfax-settings sx={{ mt: 4 }}>
      <Typography variant="h2" sx={{ mb: 0.5 }}>Shadowfax</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Book parcels with Shadowfax directly, on your own Shadowfax account. Its API token (Shadowfax 360 › Resources, the production one) goes in <b>backend/.env</b> as {names(shadowfax.loginNames)}.
        {!shadowfax.own && <> For a Shadowfax account of this shop&rsquo;s own, use {names(shadowfax.ownLogin)} instead.</>} Restart the server after changing it.
        {' '}Shadowfax prices each parcel by your account (its rates need a prepaid account, paid from your Shadowfax wallet)
        {byShadowfax ? ': those prices are what customers pay for delivery.' : byCheapest ? ': customers pay whichever of Delhivery and Shadowfax asks less.' : '. Choose “Shadowfax rates” or “The cheaper of Delhivery and Shadowfax” above to charge customers by them; until then they show on an order’s page.'}
        {' '}Shadowfax collects each parcel from its pickup point&rsquo;s address, without a pickup to ask for, and only from PIN codes where it offers pickup: a parcel from anywhere else is charged and booked with another courier.
      </Typography>
      <PartnerStatus partner="shadowfax" name="Shadowfax" />
      {points && points.length > 0 && (
        <Box sx={{ ...formGrid, mt: 2.5 }}>
          <CollectsFrom courier="shadowfax" name="Shadowfax" form={form} setForm={setForm} errors={errors} points={points} hint=" (one where Shadowfax offers pickup)" />
        </Box>
      )}
    </Box>
  );
}

// Delhivery booked directly, with the shop's own Delhivery business account: its token (on the
// server), how parcels go (delhivery_mode: surface or express) and the name of the pickup location
// registered in Delhivery's panel chosen first on an order's page (delhivery_warehouse). Delhivery prices each parcel itself.
function DelhiverySettings({ form, setForm, errors, update, points }) {
  const delhivery = form.partners?.delhivery || { modes: [] };
  const byDelhivery = form.delivery_mode === 'delhivery';
  const MODE_NAMES = { surface: 'Surface (by road, cheaper)', express: 'Express (by air, quicker)' };
  return (
    <Box data-delhivery-settings sx={{ mt: 4 }}>
      <Typography variant="h2" sx={{ mb: 0.5 }}>Delhivery</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        Book parcels with Delhivery directly, on your own Delhivery business account. Its API token (Delhivery One › Settings › API setup) goes in <b>backend/.env</b> as {names(delhivery.loginNames)}.
        {!delhivery.own && <> For a Delhivery account of this shop&rsquo;s own, use {names(delhivery.ownLogin)} instead.</>} Restart the server after changing it.
        {' '}Delhivery prices each parcel by your contract{byDelhivery ? ': those prices are what customers pay for delivery.' : '. Choose “Delhivery rates” above to charge customers by them; until then they show on an order’s page.'}
      </Typography>
      <PartnerStatus partner="delhivery" name="Delhivery" />
      <Box sx={{ ...formGrid, mt: 2.5 }}>
        <TextField select name="delhivery_mode" label="Delhivery service" size="medium" value={form.delhivery_mode || 'surface'} onChange={update}
          error={!!errors.delhivery_mode} helperText={errors.delhivery_mode || 'How parcels are booked and priced'}>
          {delhivery.modes.map((mode) => <MenuItem key={mode} value={mode}>{MODE_NAMES[mode] || mode}</MenuItem>)}
        </TextField>
        <TextField name="delhivery_warehouse" label="Usual pickup location in Delhivery" size="medium" value={form.delhivery_warehouse || ''} onChange={update}
          error={!!errors.delhivery_warehouse} helperText={errors.delhivery_warehouse || 'Chosen first when booking. Each order’s page lists your Delhivery pickup locations to choose another. Type it exactly as Delhivery One › Settings › Pickup locations lists it.'} />
        <CollectsFrom courier="delhivery" name="Delhivery" form={form} setForm={setForm} errors={errors} points={points} />
      </Box>
    </Box>
  );
}

// Whether the server sends the shop's paid orders to its Meta Pixel too (Conversions API): asked of
// the server, which asks Meta for the pixel's name (nothing is recorded), once the pixel ID is saved
function MetaStatus({ pixel }) {
  const [state, setState] = useState(null); // null while asking, then { ok, capi, message }
  const check = async () => {
    setState(null);
    try {
      setState(await adminService.getMetaStatus());
    } catch (err) {
      setState({ ok: false, message: err.message });
    }
  };
  useEffect(() => { if (pixel) check(); }, [pixel]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!pixel) return <Alert severity="info" data-meta-status="none">Save the Pixel ID first: then whether purchases reach Meta from the server can be tested here.</Alert>;
  return (
    <Alert severity={!state ? 'info' : !state.ok ? 'warning' : state.capi ? 'success' : 'info'} data-meta-status={!state ? 'checking' : !state.ok ? 'error' : state.capi ? 'ok' : 'pixel-only'}
      action={<Button color="inherit" size="small" disabled={!state} onClick={check} sx={{ whiteSpace: 'nowrap' }}>{state ? 'Test connection' : 'Checking…'}</Button>}>
      {!state ? 'Asking Meta…' : state.message}
    </Alert>
  );
}

// Free delivery on every order, for every customer (asked for on 26 Dec 2026: "For free delivery i
// can set for all customers and particular customers also"), and the customers given it on their own
// page (Customers › a customer › Free delivery). Products always charged are still charged.
function FreeDeliveryAll({ form, update }) {
  const on = !!form.free_delivery_all;
  const chosen = form.free_delivery_customers || [];
  return (
    <Box data-free-delivery-all={on ? 'on' : 'off'} sx={{ mb: 3, p: 2, border: 1, borderColor: on ? 'success.main' : 'divider', borderRadius: 2, bgcolor: on ? 'rgba(46, 125, 50, 0.05)' : 'transparent' }}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
        <Box>
          <Typography sx={{ fontWeight: 600 }}>Free delivery on every order</Typography>
          <Typography variant="body2" color="text.secondary">
            {on ? 'Every customer’s order is delivered free, whatever it comes to. The charges below come back once this is off.' : 'Turn on to deliver every order free, for every customer, whatever it comes to.'}
            {' '}Products whose delivery is always charged are still charged.
          </Typography>
        </Box>
        <Switch name="free_delivery_all" checked={on} onChange={update} slotProps={{ input: { 'aria-label': 'Free delivery on every order' } }} />
      </Stack>
      <Typography variant="body2" sx={{ mt: 1.5, pt: 1.5, borderTop: 1, borderColor: 'divider' }} data-free-delivery-customers={chosen.length}>
        {chosen.length ? (
          <>
            <b>Chosen customers{on ? ' (also when this is off)' : ''}:</b>{' '}
            {chosen.map((c, i) => <span key={c.id}>{i > 0 && ', '}<Link component={RouterLink} to={`/customers/${c.id}`}>{c.name || c.email}</Link></span>)}.
            {' '}To add or remove one, open them under Customers.
          </>
        ) : <>To give free delivery to chosen customers only, open one under <Link component={RouterLink} to="/customers">Customers</Link> and turn on <b>Free delivery</b>.</>}
      </Typography>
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
    seo_title: '', seo_description: '', google_verification: '', meta_pixel_id: '',
    ...settings,
    tax_enabled: !!settings.tax_enabled,
    orders_open: !!settings.orders_open,
    free_delivery_all: !!settings.free_delivery_all,
    payment_mode: settings.payment_mode || 'test',
    shipping_mode: settings.shipping_mode || 'test',
    test_customers: settings.test_customers || '',
    tax_inclusive: settings.tax_inclusive === false ? '0' : '1',
    commission_rate: String(settings.commission_rate ?? 0),
    commission_gst_rate: String(settings.commission_gst_rate ?? 18),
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
  // The Meta Pixel ID as saved: its connection is tested again after each save (Meta ads)
  const [savedPixel, setSavedPixel] = useState(initial.meta_pixel_id || '');
  // The shop's pickup points, to choose the one each courier collects from (Shipping)
  const [points, setPoints] = useState(null);
  useEffect(() => {
    if (section !== 'delivery') return;
    let gone = false;
    adminService.listPickups().then((list) => { if (!gone) setPoints(list || []); }, () => { if (!gone) setPoints([]); });
    return () => { gone = true; };
  }, [section]);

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
      setSavedPixel(String(form.meta_pixel_id || '').trim());
      // The store reads these too (prices, tax lines), so it picks up the change at once
      dispatch(fetchStore());
      setMessage({ type: 'success', text: section === 'search' && form.google_verification.trim() ? 'Saved. The home page now carries Google’s code: press Verify in Search Console.'
        : section === 'ads' ? (form.meta_pixel_id.trim() ? 'Saved. The shop’s pages now load the Meta Pixel.' : 'Saved. The shop’s pages no longer load a Meta Pixel.')
        : section === 'orders' ? (whoCanOrder(form).everyone ? `Saved. Everyone can now order and pay in the ${SHOP} shop.` : `Saved. Online ordering is closed to shoppers in the ${SHOP} shop.`) : 'Settings saved.' });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  const setRate = (index, change) => setForm({ ...form, tax_rates: form.tax_rates.map((row, i) => (i === index ? { ...row, ...change } : row)) });

  // Live rates: Shiprocket's (while the shop uses it), or Delhivery's or Shadowfax's prices for the
  // shop's own contract, or the cheaper of the two
  const live = form.delivery_mode !== 'flat';
  const byShiprocket = form.delivery_mode === 'shiprocket';
  const chargedBy = byShiprocket ? 'Shiprocket' : form.delivery_mode === 'cheapest' ? 'Delhivery and Shadowfax' : form.partners?.[form.delivery_mode]?.name || 'the delivery partner';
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
        {field('commission_gst_rate', 'GST on the commission (%)', 'Added on the commission and taken off what sellers are paid, for orders placed from now on')}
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
      <FreeDeliveryAll form={form} update={update} />
      <Box sx={formGrid}>
        <TextField select name="delivery_mode" label="Delivery charge" size="medium" className="wide" value={form.delivery_mode} onChange={update}
          helperText={byShiprocket ? 'Shiprocket is asked for the courier rate to the customer\'s PIN code, from your couriers below. PIN codes they do not serve cannot be ordered to.'
            : form.delivery_mode === 'delhivery' ? 'Delhivery is asked for its price to the customer\'s PIN code, by your contract (its service below). PIN codes Delhivery does not serve cannot be ordered to.'
              : form.delivery_mode === 'shadowfax' ? 'Shadowfax is asked for its price to the customer\'s PIN code, for the parcel\'s weight, by your account. PIN codes Shadowfax does not serve cannot be ordered to.'
                : form.delivery_mode === 'cheapest' ? 'Delhivery and Shadowfax are both asked for their price to the customer\'s PIN code, for the parcel\'s weight: the customer pays the lower one, and the order\'s page books that partner first. A PIN code neither serves cannot be ordered to.'
                  : 'Every order pays the same delivery fee, wherever it goes.'}
          slotProps={{ htmlInput: { 'data-delivery-mode': form.delivery_mode } }}>
          <MenuItem value="flat">A fixed fee for every order</MenuItem>
          <MenuItem value="cheapest">The cheaper of Delhivery and Shadowfax, for each parcel</MenuItem>
          <MenuItem value="delhivery">Delhivery rates (your own Delhivery contract)</MenuItem>
          <MenuItem value="shadowfax">Shadowfax rates (your own Shadowfax account)</MenuItem>
          {form.shiprocket && <MenuItem value="shiprocket">Live courier rates from Shiprocket</MenuItem>}
        </TextField>
        {field('shipping_fee', live ? 'Fallback delivery fee' : 'Delivery fee', live ? `Used if ${chargedBy} cannot be reached, so customers can still order` : 'Charged once per order. 0 for free delivery on every order')}
        {field('free_shipping_over', 'Free delivery over', 'Orders of this value or more are delivered free. 0 to turn off')}
        {field('default_weight', 'Usual parcel weight (grams)', 'Used for products that have no weight of their own')}
      </Box>
      {errors.pickup && <Alert severity="warning" sx={{ mt: 2 }} data-settings-pickup-error>{errors.pickup}</Alert>}
      <DelhiverySettings form={form} setForm={setForm} errors={errors} update={update} points={points} />
      <ShadowfaxSettings form={form} setForm={setForm} errors={errors} points={points} />
      {/* Shiprocket, on or off for the shop: on, parcels can be booked with it even while another way charges delivery */}
      <Box data-shiprocket-settings={form.shiprocket ? 'on' : 'off'} sx={{ mt: 4 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 0.5 }}>
          <Typography variant="h2">Shiprocket</Typography>
          <FormControlLabel data-shiprocket-switch={form.shiprocket ? 'on' : 'off'} label={form.shiprocket ? 'In use' : 'Turned off'} labelPlacement="start"
            control={<Switch name="shiprocket" checked={!!form.shiprocket} onChange={update} />} />
        </Stack>
        {!form.shiprocket ? (
          <Typography variant="body2" color="text.secondary">
            This shop does not use Shiprocket: parcels are booked with Delhivery, or sent with your own delivery or another courier, and Shiprocket&rsquo;s rates are not used. Turn it on to book through Shiprocket again.
          </Typography>
        ) : (
        <Box>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
            Used to book shipments from an order's page{byShiprocket ? ' and for the live delivery charge' : ''}. The API login goes in <b>backend/.env</b> as {names(form.shipping?.names)} (create an API user in Shiprocket under Settings → API). Restart the server after changing it.
            {!form.shipping?.own && <> To send this shop&rsquo;s parcels through a Shiprocket account of its own, use {names(form.shipping?.ownLogin)} instead.</>}
            Whether couriers are really booked (test or live) is chosen under <Link component={RouterLink} to="/settings/orders">Online orders</Link>.
          </Typography>
          <ShiprocketStatus />
          {points && points.length > 0 && (
            <Box sx={{ ...formGrid, mt: 2.5 }}>
              <CollectsFrom courier="shiprocket" name="Shiprocket" form={form} setForm={setForm} errors={errors} points={points} />
            </Box>
          )}
          <CourierChoice form={form} setForm={setForm} errors={errors} live={byShiprocket} />
        </Box>
        )}
      </Box>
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
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Whether booking a courier is real.</Typography>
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

          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Show the products in Google Shopping, Facebook and Instagram</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            The shop’s product feed lists every product on sale with its photo, price, offer and stock, and stays up to date by itself (within an hour of a change).
            Each platform reads it once a day. Products need a photo to be listed.
          </Typography>
          <Typography variant="body2" sx={{ mb: 1.5 }} data-product-feed>
            Product feed: <Link href={`${shopUrl}/product-feed.xml`} target="_blank" rel="noopener"><b>{shopUrl}/product-feed.xml</b></Link>
          </Typography>
          <Box component="ol" data-feed-steps sx={{ pl: 2.5, my: 0, '& li': { mb: 1 } }}>
            <Typography component="li" variant="body2">
              <b>Google Shopping</b> (free listings): open <Link href="https://merchants.google.com" target="_blank" rel="noopener">Google Merchant Center</Link>, add the business and <b>{shopUrl}</b>,
              set delivery and returns, then under <b>Products › Add products › Add from a file › Enter a link to your file</b> give the product feed’s address, daily.
            </Typography>
            <Typography component="li" variant="body2">
              <b>Facebook, Instagram and WhatsApp</b>: in <Link href="https://business.facebook.com/commerce" target="_blank" rel="noopener">Meta Commerce Manager</Link>, make a catalogue, then <b>Data sources › Add items › Data feed › Scheduled feed</b> with the same address.
            </Typography>
            <Typography component="li" variant="body2">
              <b>Bing</b>: in <Link href="https://ads.microsoft.com" target="_blank" rel="noopener">Microsoft Merchant Center</Link>, add a store and a scheduled file feed with the same address.
            </Typography>
          </Box>
        </>
      )}
      {section === 'ads' && (
        <>
          <Typography variant="h2" sx={{ mb: 0.5 }}>Meta Pixel</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            For ads on Facebook and Instagram. With the pixel, the shop&rsquo;s pages tell Meta what visitors do there: pages seen, products viewed, searches, added to the cart, checkout,
            purchases with their value, new accounts, bulk enquiries and WhatsApp chats. Meta uses it to show the ads to people likely to buy, to show visitors again the products they looked at, and to report what each ad sold.
          </Typography>
          <Box component="ol" data-pixel-steps sx={{ pl: 2.5, my: 0, '& li': { mb: 1 } }}>
            <Typography component="li" variant="body2">Open <Link href="https://business.facebook.com/events_manager2" target="_blank" rel="noopener">Meta Events Manager</Link>, choose <b>Connect data › Web</b>, and make a pixel for this shop (each shop its own), with <b>{shopUrl}</b> as its website.</Typography>
            <Typography component="li" variant="body2">Copy its <b>Pixel ID</b> (the number under its name), paste it below and save. Nothing needs adding to the website: the shop loads the pixel itself.</Typography>
            <Typography component="li" variant="body2">To see it working, open the shop with the <Link href="https://chromewebstore.google.com/search/Meta%20Pixel%20Helper" target="_blank" rel="noopener">Meta Pixel Helper</Link> in Chrome, or under <b>Test events</b> in Events Manager, and look at a product.</Typography>
          </Box>
          <Box sx={{ ...formGrid, mt: 2 }}>
            {field('meta_pixel_id', 'Meta Pixel ID', 'The number under the pixel’s name in Events Manager (or paste its whole base code). Empty: no pixel.', 'wide')}
          </Box>

          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Purchases sent from the server</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            Ad blockers and some browsers stop the pixel, so Meta misses some sales. With a Conversions API token, each paid order is also sent to Meta from the shop&rsquo;s server, with the customer&rsquo;s
            details scrambled (hashed) as Meta asks; Meta counts a purchase once, whichever way it comes. Make the token in Events Manager › the pixel › <b>Settings › Conversions API › Generate access token</b>,
            add it as the GitHub secret <b>{form.meta?.token || 'META_CAPI_TOKEN'}</b>, and deploy. Orders paid with the payment gateway&rsquo;s test keys are never sent to Meta.
          </Typography>
          <MetaStatus pixel={savedPixel} />

          <Typography variant="h2" sx={{ mt: 4, mb: 0.5 }}>Product ads from the catalogue</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }} data-meta-catalogue>
            For ads that show each person the products they looked at (catalogue ads), give Meta the shop&rsquo;s product feed: in <Link href="https://business.facebook.com/commerce" target="_blank" rel="noopener">Meta Commerce Manager</Link>,
            make a catalogue, then <b>Data sources › Add items › Data feed › Scheduled feed</b> with <Link href={`${shopUrl}/product-feed.xml`} target="_blank" rel="noopener"><b>{shopUrl}/product-feed.xml</b></Link>, daily.
            In the catalogue&rsquo;s settings, connect this pixel to it. The pixel names each product by its id in the feed, so Meta knows which product a visitor looked at or bought.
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
        readOnlyNote={<>Until one is added the shop&rsquo;s products cannot be delivered, as delivery is worked out from its PIN code. Add one in the seller panel, signed in with the shop&rsquo;s own account.</>}
        intro={<>Where couriers collect the <b>{SHOP}</b> shop&rsquo;s own parcels. These are set in the <Link href={siteUrl('seller')} target="_blank" rel="noopener">seller panel</Link>, signed in with the shop&rsquo;s own account (under Sellers), as sellers set theirs. Each product ships from the main point or the one chosen on its page, and an order with products from more than one place travels as one parcel per place.</>} />
      <RateTester start={main} weight={settings?.default_weight} by={settings?.delivery_mode === 'cheapest' ? 'Delhivery and Shadowfax' : settings?.partners?.[settings?.delivery_mode]?.name || (settings?.shiprocket ? 'Shiprocket' : 'Delhivery')} />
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
  delivery: ['Shipping', 'What customers pay for delivery, and booking parcels with Delhivery or Shiprocket'],
  search: ['Google search', 'How the shop shows in Google, and telling Google about it'],
  ads: ['Meta ads', 'The Meta Pixel for Facebook and Instagram ads, and the purchases Meta is told of'],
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
