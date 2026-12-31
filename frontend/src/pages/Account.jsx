import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, useNavigate, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import List from '@mui/material/List';
import ListItemButton from '@mui/material/ListItemButton';
import ListItemIcon from '@mui/material/ListItemIcon';
import ListItemText from '@mui/material/ListItemText';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import HomeOutlinedIcon from '@mui/icons-material/HomeOutlined';
import LocationOnOutlinedIcon from '@mui/icons-material/LocationOnOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import { LogoLine } from '../components/Logo.jsx';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import AccountSupport from './AccountSupport.jsx';
import AccountReviews from './AccountReviews.jsx';
import { useLoad } from '../hooks.js';
import { changePassword, deleteAddress, fetchAccount, fetchAddresses, fetchMyOrders, logout, saveAddress, updateProfile } from '../slices/accountSlice.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import * as accountService from '../services/accountService.js';
import { formatDate, formatMoney, signInPath } from '../utils/format.js';
import { AddressDialog, AddressEntry } from '../components/Address.jsx';
import { Pager, useTable } from '../admin/tableTools.jsx';
import { Enter } from '../components/motion.jsx';
import { EmptyState, ErrorAlert, Loading, Panel, PaymentChip, SectionHead, StatusChip } from '../components/ui.jsx';
import { displayFont, ease, shadows } from '../theme.js';
import { brand } from '../brand.js';
import PasswordField from '../components/PasswordField.jsx';

// The first section is the one shown when the page is opened without ?tab=
const SECTIONS = [
  { key: 'profile', label: 'My profile', icon: <PersonOutlinedIcon /> },
  { key: 'address', label: 'My address', icon: <LocationOnOutlinedIcon /> },
  { key: 'orders', label: 'My orders', icon: <ReceiptLongOutlinedIcon /> },
  { key: 'reviews', label: 'My reviews', icon: <RateReviewOutlinedIcon /> },
  { key: 'support', label: 'Customer support', icon: <SupportAgentOutlinedIcon /> },
  { key: 'password', label: 'Password', icon: <LockOutlinedIcon /> },
];

const DEFAULT_SECTION = SECTIONS[0].key;
const sectionPath = (key) => (key === DEFAULT_SECTION ? '/account' : `/account?tab=${key}`);
const formGrid = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } };

// The look every section's panel shares
const card = { borderRadius: 4 };

// One row per order; the whole row opens the order
function OrderRows({ orders }) {
  return (
    <Stack spacing={1.5}>
      {orders.map((o) => (
        <Box key={o.id} component={RouterLink} to={`/order/${o.token}`} data-order={o.id}
          sx={{
            display: 'flex', alignItems: 'center', gap: { xs: 1.5, sm: 2 }, p: { xs: 1.5, sm: 2 }, borderRadius: 3, border: 1, borderColor: 'divider', textDecoration: 'none', color: 'inherit',
            transition: `border-color .2s, box-shadow .2s, transform .25s ${ease}`,
            '&:hover': { borderColor: 'primary.light', boxShadow: shadows.lifted, transform: 'translateY(-2px)' },
            '&:hover .order-go': { transform: 'translateX(4px)', color: 'primary.main' },
          }}>
          <Box sx={{ display: { xs: 'none', sm: 'grid' }, placeItems: 'center', width: 48, height: 48, borderRadius: 3, bgcolor: brand.tint, color: 'primary.main', flexShrink: 0 }}>
            <ShoppingBagOutlinedIcon />
          </Box>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, mb: 0.25 }}>
              <Typography sx={{ fontFamily: displayFont, fontWeight: 700 }}>Order {o.order_no}</Typography>
              <StatusChip status={o.status} />
              <PaymentChip order={o} />
            </Stack>
            <Typography variant="body2" color="text.secondary">Placed {formatDate(o.created_at)}</Typography>
          </Box>
          <Typography sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.1rem', whiteSpace: 'nowrap', color: 'primary.dark' }}>{formatMoney(o.total, o.currency)}</Typography>
          <ChevronRightIcon className="order-go" sx={{ color: 'text.secondary', flexShrink: 0, transition: `transform .25s ${ease}, color .2s` }} />
        </Box>
      ))}
    </Stack>
  );
}

function MyOrders() {
  const { data: orders, error } = useLoad(fetchMyOrders, (state) => state.account.orders);
  const table = useTable(orders, { pageSize: 5 });

  return (
    <Panel sx={card}>
      <SectionHead icon={<ReceiptLongOutlinedIcon />} title="My orders" text="Open an order to see its items, delivery progress and payment."
        action={<Button component={RouterLink} to="/shop" variant="outlined" sx={{ borderRadius: 99 }}>Continue shopping</Button>} />
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!orders && !error && <Loading />}
      {orders && orders.length === 0 && (
        <EmptyState icon={<ReceiptLongOutlinedIcon />} text="You have not placed any orders yet." to="/shop" action="Browse products" />
      )}
      {orders && orders.length > 0 && (
        <>
          <OrderRows orders={table.visible} />
          <Box data-pager sx={{ mt: 2, '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Box>
        </>
      )}
    </Panel>
  );
}

// One saved detail, shown as text: a small label over the value
function Detail({ icon, label, children }) {
  return (
    <Stack direction="row" spacing={1.75} data-detail={label} sx={{ alignItems: 'center', p: 2, borderRadius: 3, bgcolor: brand.tintCard, border: `1px solid ${brand.tintLine}`, minWidth: 0 }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: 42, height: 42, borderRadius: 2.5, bgcolor: '#fff', color: 'primary.main', flexShrink: 0, boxShadow: `0 2px 8px rgba(${brand.rgb.shadow},.08)` }}>{icon}</Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: '.74rem', fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' }}>{label}</Typography>
        <Typography component="div" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{children}</Typography>
      </Box>
    </Stack>
  );
}

// Whether they get offers and sale news, by email and WhatsApp: saved as soon as it is switched.
// One who never said either way may still get an offer the shop emails to all its customers, so
// is told so, and can say no.
function OffersSwitch({ customer }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function save(offers) {
    setBusy(true);
    setError(null);
    try {
      await dispatch(updateProfile({ name: customer.name, phone: customer.phone || '', offers })).unwrap();
      notifySuccess(offers ? 'You will hear about our offers' : 'No more offers: you will still get messages about your orders');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }
  return (
    <Box data-offers sx={{ mt: 2, p: 2, borderRadius: 3, border: `1px solid ${brand.tintLine}` }}>
      <FormControlLabel sx={{ m: 0, alignItems: 'flex-start', gap: 1 }}
        control={<Switch checked={!!customer.offers} onChange={(event) => save(event.target.checked)} disabled={busy} inputProps={{ 'aria-label': 'Offers and sale news' }} />}
        label={(
          <Box sx={{ pt: 0.75 }}>
            <Typography sx={{ fontWeight: 600 }}>Offers and sale news</Typography>
            <Typography variant="body2" color="text.secondary">
              By email{customer.phone ? ' and WhatsApp' : ' (add a mobile number to get them on WhatsApp too)'}. Messages about your orders come either way.
            </Typography>
          </Box>
        )} />
      {!customer.offers && !customer.offers_stopped && (
        <Stack direction="row" spacing={1} data-offers-undecided sx={{ mt: 1, alignItems: 'center', flexWrap: 'wrap' }}>
          <Typography variant="body2" color="text.secondary">Now and then we may email you an offer.</Typography>
          <Button size="small" onClick={() => save(false)} disabled={busy} data-offers-stop sx={{ px: 1 }}>No offer emails, thanks</Button>
        </Stack>
      )}
      {error && <ErrorAlert sx={{ mt: 1.5, mb: 0 }}>{error}</ErrorAlert>}
    </Box>
  );
}

// Whether they get an email about what they left in their cart or wishlist: saved as soon as it is
// switched. On until they turn it off (here, or with the link in such an email).
function RemindersSwitch({ customer }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  async function change(event) {
    const reminders = event.target.checked;
    setBusy(true);
    setError(null);
    try {
      await dispatch(updateProfile({ name: customer.name, phone: customer.phone || '', reminders })).unwrap();
      notifySuccess(reminders ? 'We will remind you of your cart and wishlist, and ask you to rate what you buy' : 'No more reminders of your cart and wishlist, nor requests for reviews');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }
  return (
    <Box data-reminders sx={{ mt: 2, p: 2, borderRadius: 3, border: `1px solid ${brand.tintLine}` }}>
      <FormControlLabel sx={{ m: 0, alignItems: 'flex-start', gap: 1 }}
        control={<Switch checked={customer.reminders !== false} onChange={change} disabled={busy} inputProps={{ 'aria-label': 'Reminders of my cart and wishlist, and requests for reviews' }} />}
        label={(
          <Box sx={{ pt: 0.75 }}>
            <Typography sx={{ fontWeight: 600 }}>Reminders of my cart and wishlist, and requests for reviews</Typography>
            <Typography variant="body2" color="text.secondary">
              An email now and then when you leave something in your cart or wishlist, and one after a delivery asking you to rate what you bought.
            </Typography>
          </Box>
        )} />
      {error && <ErrorAlert sx={{ mt: 1.5, mb: 0 }}>{error}</ErrorAlert>}
    </Box>
  );
}

// Until they confirm their email address: a reminder, with a button that sends the link again.
// Ordering never waits for it.
function ConfirmEmailNotice({ customer }) {
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  if (customer.email_confirmed) return null;
  async function send() {
    setBusy(true);
    try {
      await accountService.sendEmailConfirmation();
      setSent(true);
      notifySuccess('Confirmation link sent', `Check your inbox at ${customer.email}, and the spam folder.`);
    } catch (err) {
      notifyError(err.message);
    }
    setBusy(false);
  }
  return (
    <Alert severity="warning" data-confirm-email sx={{ mb: 2.5, borderRadius: 3, alignItems: 'center' }}
      action={<Button color="inherit" size="small" onClick={send} disabled={busy} data-confirm-email-send sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{sent ? 'Send again' : 'Send the link'}</Button>}>
      {sent
        ? `We sent a link to ${customer.email}. Open it within 15 minutes to confirm your email address.`
        : `Please confirm your email address, ${customer.email}, so your order updates and receipts reach you. Use the link we emailed you, or send yourself a new one.`}
    </Alert>
  );
}

// Shows the profile as text. "Edit profile" turns it into a form; saving or cancelling turns it back.
function ProfileForm({ customer }) {
  const dispatch = useDispatch();
  const [editing, setEditing] = useState(false);
  const [form, setForm] = useState({ name: customer.name, phone: customer.phone });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  // Always starts from what is saved, not from an edit that was cancelled
  function edit() {
    setForm({ name: customer.name, phone: customer.phone });
    setErrors({});
    setError(null);
    setEditing(true);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    setError(null);
    try {
      await dispatch(updateProfile(form)).unwrap();
      setEditing(false);
      notifySuccess('Profile saved');
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
    }
    setBusy(false);
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name]} {...props} />
  );
  const head = (action) => <SectionHead icon={<PersonOutlinedIcon />} title="My profile" text="Your name and how we can reach you about an order." action={action} />;

  if (!editing) {
    return (
      <Panel sx={card} data-profile="view">
        {head(<Button variant="outlined" startIcon={<EditOutlinedIcon />} onClick={edit} sx={{ borderRadius: 99 }}>Edit profile</Button>)}
        <Box sx={formGrid}>
          <Box className="wide"><Detail icon={<PersonOutlinedIcon />} label="Full name">{customer.name}</Detail></Box>
          <Detail icon={<EmailOutlinedIcon />} label="Email">
            {customer.email}
            <Chip size="small" data-email-status={customer.email_confirmed ? 'confirmed' : 'unconfirmed'} label={customer.email_confirmed ? 'Confirmed' : 'Not confirmed yet'}
              color={customer.email_confirmed ? 'success' : 'warning'} variant="outlined" sx={{ ml: 1, height: 22, fontWeight: 600, verticalAlign: 'middle' }} />
          </Detail>
          <Detail icon={<PhoneOutlinedIcon />} label="Phone">{customer.phone || <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>Not added yet</Box>}</Detail>
        </Box>
        <OffersSwitch customer={customer} />
        <RemindersSwitch customer={customer} />
      </Panel>
    );
  }

  return (
    <Panel component="form" onSubmit={submit} noValidate sx={card} data-profile="edit">
      {head()}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      <Box sx={formGrid}>
        {field('name', 'Full name', { required: true, autoComplete: 'name', className: 'wide', autoFocus: true })}
        <TextField label="Email" size="medium" value={customer.email} disabled helperText="Your email is your sign-in and cannot be changed" />
        {field('phone', 'Phone', { type: 'tel', autoComplete: 'tel' })}
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
        <Button type="submit" variant="contained" size="large" disabled={busy}>Save changes</Button>
        <Button size="large" disabled={busy} onClick={() => setEditing(false)}>Cancel</Button>
      </Stack>
    </Panel>
  );
}

// The address book: any number of addresses, one marked as the default for delivery
// and one as the default for billing (the same address can be both).
function AddressBook({ customer }) {
  const dispatch = useDispatch();
  const { data: addresses, error } = useLoad(fetchAddresses, (state) => state.account.addresses);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new address
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(action, done) {
    setBusy(true);
    setActionError(null);
    try {
      await dispatch(action).unwrap();
      if (done) notifySuccess(done);
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(false);
  }

  // The server takes the whole entry back, so the default is switched on in a copy of it
  const makeDefault = (address) => run(saveAddress({ ...address, billing_same: !!address.billing_same, is_default: true }));

  const remove = async (address) => {
    const agreed = await confirmAction({
      title: 'Remove this address?',
      text: `${[address.name, address.address, address.city, address.pincode].filter(Boolean).join(', ')} will be taken out of your address book. Orders you have already placed are not affected.`,
      confirmText: 'Remove',
    });
    if (agreed) run(deleteAddress(address.id), 'Address removed');
  };

  // One full-width card per address: who and where in the header with the actions,
  // then the delivery and billing addresses side by side
  return (
    <Panel sx={card}>
      <SectionHead icon={<LocationOnOutlinedIcon />} title="My address" text="Each address has a delivery address and the billing address that goes with it."
        action={<Button data-add-address variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>Add address</Button>} />

      {(error || actionError) && <ErrorAlert>{error?.message || actionError}</ErrorAlert>}
      {!addresses && !error && <Loading />}
      {addresses && addresses.length === 0 && (
        <EmptyState icon={<LocationOnOutlinedIcon />} text="You have not saved an address yet. Add one to check out faster." />
      )}
      {addresses && addresses.length > 0 && (
        <Stack spacing={2}>
          {addresses.map((a) => {
            const isDefault = a.is_default === 1;
            return (
              <Box key={a.id} data-address={a.id} data-default={a.is_default}
                sx={{
                  borderRadius: 3, overflow: 'hidden', border: 1, borderColor: isDefault ? 'primary.light' : 'divider', bgcolor: 'background.paper',
                  transition: `box-shadow .25s, transform .25s ${ease}, border-color .2s`,
                  '&:hover': { boxShadow: shadows.lifted, transform: 'translateY(-2px)', borderColor: 'primary.light' },
                }}>
                <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.5, rowGap: 1, px: 2, py: 1.25, borderBottom: 1, borderColor: 'divider', bgcolor: isDefault ? brand.tintMid : '#f8faf8' }}>
                  <Box sx={{ display: 'grid', placeItems: 'center', width: 36, height: 36, borderRadius: 2.5, flexShrink: 0, color: isDefault ? '#fff' : 'primary.main', bgcolor: isDefault ? 'primary.main' : '#fff', border: isDefault ? 0 : '1px solid #d6e6e3', '& svg': { fontSize: 20 } }}>
                    <HomeOutlinedIcon />
                  </Box>
                  <Box sx={{ flex: 1, minWidth: 140 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
                      <Typography sx={{ fontFamily: displayFont, fontWeight: 700, overflowWrap: 'anywhere' }}>{a.name}</Typography>
                      {isDefault && <Chip size="small" color="primary" label="Default" sx={{ fontWeight: 700 }} />}
                    </Stack>
                    <Typography variant="body2" color="text.secondary">{[a.city, a.state].filter(Boolean).join(', ')} {a.pincode}</Typography>
                  </Box>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexWrap: 'wrap' }}>
                    {!isDefault && <Button size="small" disabled={busy} onClick={() => makeDefault(a)}>Set as default</Button>}
                    <Button size="small" startIcon={<EditOutlinedIcon />} onClick={() => setEditing(a)}>Edit</Button>
                    <Button size="small" color="error" startIcon={<DeleteOutlinedIcon />} disabled={busy} onClick={() => remove(a)}>Remove</Button>
                  </Stack>
                </Stack>
                <Box sx={{ p: 2 }}>
                  <AddressEntry entry={a} wide />
                </Box>
              </Box>
            );
          })}
        </Stack>
      )}

      <AddressDialog open={editing !== undefined} address={editing || null} defaults={{ name: customer.name, phone: customer.phone }}
        onClose={() => setEditing(undefined)} />
    </Panel>
  );
}

// An account made with "Continue with Google" has no password: they can set one (no current
// password to give), to sign in with their email too
function PasswordForm() {
  const dispatch = useDispatch();
  const hasPassword = useSelector((state) => state.account.customer?.has_password !== false);
  const [form, setForm] = useState({ current: '', next: '', confirm: '' });
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setMessage(null);
    if (form.next !== form.confirm) return setErrors({ confirm: 'The two new passwords do not match' });
    setBusy(true);
    setErrors({});
    try {
      await dispatch(changePassword({ current: form.current, next: form.next })).unwrap();
      setForm({ current: '', next: '', confirm: '' });
      setMessage({ type: 'success', text: hasPassword ? 'Your password was changed.' : 'Your password is set. You can now sign in with your email too, or keep using Google.' });
      if (!hasPassword) dispatch(fetchAccount());
    } catch (err) {
      setErrors(err.data?.errors || {});
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  const field = (name, label, autoComplete, hint) => (
    <PasswordField name={name} label={label} autoComplete={autoComplete} required size="medium"
      value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name] || hint} />
  );

  return (
    <Panel component="form" onSubmit={submit} noValidate sx={card}>
      <SectionHead icon={<LockOutlinedIcon />} title={hasPassword ? 'Change password' : 'Set a password'}
        text={hasPassword ? 'Use at least 8 characters that you do not use anywhere else.' : 'You sign in with Google. Set a password to sign in with your email as well. Use at least 8 characters that you do not use anywhere else.'} />
      {message && <Alert severity={message.type} sx={{ mb: 2 }}>{message.text}</Alert>}
      <Stack spacing={2.5} sx={{ maxWidth: 480 }}>
        {hasPassword && field('current', 'Current password', 'current-password')}
        {field('next', 'New password', 'new-password', 'At least 8 characters')}
        {field('confirm', 'Repeat new password', 'new-password')}
      </Stack>
      <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ mt: 3 }}>{hasPassword ? 'Change password' : 'Set password'}</Button>
    </Panel>
  );
}

// Signing out is in the account menu in the site header
export default function Account() {
  const [params] = useSearchParams();
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { customer, checked } = useSelector((state) => state.account);

  if (!checked) return <Loading />;
  // After signing in the customer lands on the section they asked for
  if (!customer) return <Navigate to={signInPath(`/account${params.size ? `?${params}` : ''}`)} replace />;

  const requested = params.get('tab');
  const section = SECTIONS.some((s) => s.key === requested) ? requested : DEFAULT_SECTION;
  const initial = customer.name.trim().charAt(0).toUpperCase();

  async function signOut() {
    await dispatch(logout());
    navigate('/');
  }

  return (
    <>
      {/* Who is signed in, across the top */}
      <Box data-account-hero sx={{
        position: 'relative', overflow: 'hidden', mb: 3, p: { xs: 2.5, md: 3.5 }, borderRadius: 5, color: '#fff',
        background: `linear-gradient(120deg, ${brand.deepest} 0%, ${brand.primary.main} 55%, ${brand.primary.light} 100%)`, boxShadow: `0 20px 44px rgba(${brand.rgb.primaryDark},.24)`,
      }}>
        <LogoLine size={{ xs: 190, md: 240 }} sx={{ position: 'absolute', right: { xs: -30, md: 40 }, top: -36, opacity: 0.1, animation: 'float 9s ease-in-out infinite' }} />
        <Stack direction="row" spacing={{ xs: 2, md: 2.5 }} sx={{ position: 'relative', alignItems: 'center' }}>
          <Avatar sx={{ width: { xs: 60, md: 76 }, height: { xs: 60, md: 76 }, fontFamily: displayFont, fontSize: { xs: '1.6rem', md: '2rem' }, fontWeight: 800, color: 'primary.dark', bgcolor: '#fff', border: '3px solid rgba(255,255,255,.45)', boxShadow: '0 10px 24px rgba(0,0,0,.2)' }}>{initial}</Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ color: 'rgba(255,255,255,.75)', fontSize: '.8rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase' }}>My account</Typography>
            <Typography variant="h1" sx={{ color: '#fff', overflowWrap: 'anywhere' }}>Hello, {customer.name}</Typography>
            <Typography sx={{ color: 'rgba(255,255,255,.85)', overflowWrap: 'anywhere' }}>{customer.email}</Typography>
          </Box>
        </Stack>
      </Box>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '264px minmax(0, 1fr)' }, alignItems: 'start' }}>
        {/* Desktop: menu at the side */}
        <Panel component="nav" aria-label="Account sections" sx={{ ...card, p: 1.5, display: { xs: 'none', md: 'block' }, position: 'sticky', top: 150 }}>
          <List disablePadding>
            {SECTIONS.map((s) => {
              const active = s.key === section;
              return (
                <ListItemButton key={s.key} component={RouterLink} to={sectionPath(s.key)} selected={active}
                  sx={{
                    borderRadius: 3, mb: 0.5, py: 1, fontWeight: 500, '&:hover': { pl: 2.5 },
                    '&.Mui-selected, &.Mui-selected:hover': { color: '#fff', background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.mid})`, boxShadow: `0 8px 18px rgba(${brand.rgb.primary},.3)` },
                  }}>
                  <ListItemIcon sx={{ minWidth: 40, color: active ? '#fff' : 'primary.main' }}>{s.icon}</ListItemIcon>
                  <ListItemText primary={s.label} slotProps={{ primary: { sx: { fontWeight: active ? 700 : 500 } } }} />
                </ListItemButton>
              );
            })}
          </List>
          <Divider sx={{ my: 1 }} />
          <ListItemButton onClick={signOut} sx={{ borderRadius: 3, py: 1, color: 'error.main', '&:hover': { pl: 2.5, bgcolor: 'rgba(211,47,47,.06)' } }}>
            <ListItemIcon sx={{ minWidth: 40, color: 'inherit' }}><LogoutIcon /></ListItemIcon>
            <ListItemText primary="Sign out" />
          </ListItemButton>
        </Panel>

        <Box sx={{ minWidth: 0 }}>
          {/* Phones: the same menu as tabs */}
          <Tabs value={section} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile aria-label="Account sections"
            sx={{ display: { md: 'none' }, mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
            {SECTIONS.map((s) => <Tab key={s.key} value={s.key} label={s.label} component={RouterLink} to={sectionPath(s.key)} />)}
          </Tabs>

          <ConfirmEmailNotice customer={customer} />
          <Enter id={section}>
            {section === 'orders' && <MyOrders />}
            {section === 'profile' && <ProfileForm customer={customer} />}
            {section === 'address' && <AddressBook customer={customer} />}
            {section === 'reviews' && <AccountReviews />}
            {section === 'support' && <AccountSupport />}
            {section === 'password' && <PasswordForm />}
          </Enter>
        </Box>
      </Box>
    </>
  );
}
