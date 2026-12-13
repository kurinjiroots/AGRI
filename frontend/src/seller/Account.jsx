// The seller's own account in the seller panel: the account menu at the top right, My profile (their
// business details and their password), and setting a forgotten password with a link sent by email.
// The store still opens seller accounts and decides their shops and commission (admin › Sellers).
import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import ListItemIcon from '@mui/material/ListItemIcon';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ExpandMoreIcon from '@mui/icons-material/ExpandMore';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import VerifiedUserOutlinedIcon from '@mui/icons-material/VerifiedUserOutlined';
import { LogoMark } from '../components/Logo.jsx';
import PasswordField from '../components/PasswordField.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, SectionHead } from '../components/ui.jsx';
import * as sellerService from '../services/sellerService.js';
import { changeSellerPassword, saveSellerProfile, sellerLogout, sellerResetPassword } from '../slices/sellerSlice.js';
import { notifySuccess } from '../utils/alerts.js';
import { BUSINESS_NAME, storeLabel, STORES } from '../site.js';
import { admin as look, displayFont, ease } from '../theme.js';

const formGrid = { display: 'grid', gap: 2.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } };
// What a form's failure says about each field: { name: 'Enter the business name', … }
const fieldErrors = (err) => err?.data?.errors || {};
// Password managers file the new password under this account
const Username = ({ email }) => <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />;

// ---- Signed out: the frame of the sign-in page, also round asking for and setting a new password ----

export function SignInFrame({ children, ...props }) {
  return (
    // The side menu's deep colour as a band across the top, so the sign-in looks like the panel it opens
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2.5, bgcolor: look.canvas,
      backgroundImage: `linear-gradient(180deg, ${look.sideTop} 0, ${look.sideTop} 220px, transparent 220px)` }}>
      <Box sx={{ width: '100%', maxWidth: 440, animation: `fadeUp .6s ${ease} both` }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', mb: 2.5 }}>
          <LogoMark size={40} />
          <Box>
            <Typography sx={{ fontFamily: displayFont, fontWeight: 700, lineHeight: 1.25, color: '#fff' }}>{BUSINESS_NAME}</Typography>
            <Typography sx={{ fontSize: '.75rem', color: look.sideMuted }}>Seller panel</Typography>
          </Box>
        </Stack>
        <Panel component="form" {...props} sx={{ p: { xs: 3, sm: 4.5 }, boxShadow: look.shadowLifted }}>
          {children}
        </Panel>
      </Box>
    </Box>
  );
}

const BackToSignIn = () => (
  <Typography variant="body2" sx={{ textAlign: 'center' }}>
    <Link component={RouterLink} to="/" sx={{ fontWeight: 600 }} data-back-to-sign-in>Back to sign in</Link>
  </Typography>
);

// /forgot-password: a link to choose a new password, sent to the email they sign in with. The page
// says the same whether or not that email has a seller account.
export function ForgotPassword() {
  const location = useLocation();
  const [email, setEmail] = useState(location.state?.email || '');
  const [sent, setSent] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const answer = await sellerService.forgotPassword(email.trim());
      setSent({ email: email.trim(), minutes: answer.minutes });
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <SignInFrame onSubmit={submit} noValidate data-seller-forgot={sent ? 'sent' : 'ask'}>
      <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 0.5 }}>Forgot your password?</Typography>
      {sent ? (
        <Stack spacing={2.25} sx={{ mt: 2 }}>
          <Alert severity="success" data-seller-forgot-sent>
            If <b>{sent.email}</b> has a seller account, a link to choose a new password is on its way. It works for {sent.minutes} minutes.
          </Alert>
          <Typography variant="body2" color="text.secondary">Nothing after a few minutes? Look in your spam folder, check the email is the one you sign in with, or ask the store.</Typography>
          <Button component={RouterLink} to="/" variant="contained" size="large" sx={{ py: 1.4 }}>Back to sign in</Button>
          <Typography variant="body2" sx={{ textAlign: 'center' }}>
            <Link component="button" type="button" onClick={() => setSent(null)} sx={{ fontWeight: 600 }}>Send it again</Link>
          </Typography>
        </Stack>
      ) : (
        <>
          <Typography color="text.secondary" sx={{ mb: 3 }}>Type the email you sign in with. We will send you a link to choose a new password.</Typography>
          <Stack spacing={2.25}>
            {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
            <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" autoFocus value={email} onChange={(e) => setEmail(e.target.value)} />
            <Button type="submit" variant="contained" size="large" disabled={busy || !email.trim()} sx={{ py: 1.4 }}>Send me a link</Button>
            <BackToSignIn />
          </Stack>
        </>
      )}
    </SignInFrame>
  );
}

// /reset-password?token=…: the link from that email. The new password signs the seller in.
export function ResetPassword() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  const [link, setLink] = useState(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    sellerService.checkReset(token).then((answer) => live && setLink({ email: answer.email }), (err) => live && setLink({ error: err.message }));
    return () => { live = false; };
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    setError(null);
    if (password !== again) return setErrors({ again: 'This is not the same as the new password above' });
    setErrors({});
    setBusy(true);
    try {
      const answer = await dispatch(sellerResetPassword({ token, password })).unwrap();
      if (answer.seller) {
        notifySuccess('Password changed. You are signed in.');
        navigate('/', { replace: true });
        return;
      }
      setDone(true);
    } catch (err) {
      setError(err.message);
      setErrors(fieldErrors(err));
    }
    setBusy(false);
  }

  if (!link) return <Loading fullPage />;
  if (link.error) {
    return (
      <SignInFrame data-seller-reset="expired">
        <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 2 }}>This link has run out</Typography>
        <Stack spacing={2.25}>
          <Alert severity="warning">{link.error}</Alert>
          <Button component={RouterLink} to="/forgot-password" variant="contained" size="large" sx={{ py: 1.4 }}>Ask for a new link</Button>
          <BackToSignIn />
        </Stack>
      </SignInFrame>
    );
  }
  if (done) {
    return (
      <SignInFrame data-seller-reset="done">
        <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 2 }}>Password changed</Typography>
        <Stack spacing={2.25}>
          <Alert severity="success">The password of {link.email} is changed. The account is switched off at the moment, so ask the store before signing in.</Alert>
          <BackToSignIn />
        </Stack>
      </SignInFrame>
    );
  }
  return (
    <SignInFrame onSubmit={submit} noValidate data-seller-reset="form">
      <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 0.5 }}>Choose a new password</Typography>
      <Typography color="text.secondary" sx={{ mb: 3, overflowWrap: 'anywhere' }}>For the seller account <b>{link.email}</b>.</Typography>
      <Stack spacing={2.25}>
        {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
        <Username email={link.email} />
        <PasswordField name="password" label="New password" autoComplete="new-password" required size="medium" autoFocus value={password} onChange={(e) => setPassword(e.target.value)}
          error={!!errors.password} helperText={errors.password || 'At least 8 characters'} />
        <PasswordField name="again" label="New password again" autoComplete="new-password" required size="medium" value={again} onChange={(e) => setAgain(e.target.value)}
          error={!!errors.again} helperText={errors.again} />
        <Button type="submit" variant="contained" size="large" disabled={busy || !password || !again} sx={{ py: 1.4 }}>Save and sign in</Button>
        <BackToSignIn />
      </Stack>
    </SignInFrame>
  );
}

// ---- Signed in ----

// The button at the top right: who is signed in, My profile, Change password and Sign out
export function AccountMenu({ seller }) {
  const dispatch = useDispatch();
  const [anchor, setAnchor] = useState(null);
  const close = () => setAnchor(null);
  return (
    <>
      <Button onClick={(event) => setAnchor(event.currentTarget)} id="seller-account" aria-haspopup="menu" aria-controls={anchor ? 'seller-account-menu' : undefined}
        aria-label="Your account" color="inherit" data-seller-account
        sx={{ borderRadius: 2.5, pl: 0.5, pr: { xs: 0.5, sm: 1 }, minWidth: 0, gap: 1.25, textTransform: 'none', color: 'text.primary' }}>
        <Avatar sx={{ width: 34, height: 34, fontSize: '.9rem', bgcolor: 'primary.dark', fontWeight: 700 }}>{seller.name.trim().charAt(0).toUpperCase()}</Avatar>
        <Box sx={{ minWidth: 0, display: { xs: 'none', sm: 'block' }, textAlign: 'left' }}>
          <Typography noWrap sx={{ fontWeight: 600, lineHeight: 1.2, maxWidth: 220 }}>{seller.name}</Typography>
          <Typography noWrap variant="caption" color="text.secondary" sx={{ display: 'block', maxWidth: 220 }}>{seller.email}</Typography>
        </Box>
        <ExpandMoreIcon fontSize="small" sx={{ display: { xs: 'none', sm: 'block' }, color: 'text.secondary' }} />
      </Button>
      <Menu id="seller-account-menu" anchorEl={anchor} open={!!anchor} onClose={close}
        anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}
        sx={{ '& .MuiMenu-paper': { minWidth: 230, mt: 1, border: 1, borderColor: 'divider', boxShadow: look.shadowLifted } }}>
        <Box sx={{ px: 2, py: 1 }}>
          <Typography variant="caption" color="text.secondary">Signed in as</Typography>
          <Typography noWrap sx={{ fontWeight: 600, maxWidth: 250 }}>{seller.email}</Typography>
        </Box>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem component={RouterLink} to="/profile" onClick={close}><ListItemIcon><PersonOutlinedIcon fontSize="small" /></ListItemIcon>My profile</MenuItem>
        <MenuItem component={RouterLink} to="/profile#password" onClick={close}><ListItemIcon><LockOutlinedIcon fontSize="small" /></ListItemIcon>Change password</MenuItem>
        <Divider sx={{ my: 0.5 }} />
        <MenuItem onClick={() => { close(); dispatch(sellerLogout()); }} data-seller-sign-out><ListItemIcon><LogoutIcon fontSize="small" /></ListItemIcon>Sign out</MenuItem>
      </Menu>
    </>
  );
}

const PROFILE_FIELDS = ['name', 'contact_name', 'phone', 'address', 'gstin', 'fssai'];
const formOf = (seller) => Object.fromEntries(PROFILE_FIELDS.map((key) => [key, seller[key] || '']));

function ProfileForm({ seller }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState(() => formOf(seller));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const changed = PROFILE_FIELDS.some((key) => form[key] !== (seller[key] || ''));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      setForm(formOf(await dispatch(saveSellerProfile(form)).unwrap()));
      notifySuccess('Your details are saved');
    } catch (err) {
      setError(err.message);
      setErrors(fieldErrors(err));
    }
    setBusy(false);
  }
  function undo() {
    setForm(formOf(seller));
    setErrors({});
    setError(null);
  }

  const field = (key, label, { helperText, ...props } = {}) => (
    <TextField name={key} label={label} value={form[key]} onChange={(event) => setForm({ ...form, [key]: event.target.value })}
      error={!!errors[key]} helperText={errors[key] || helperText} {...props} />
  );
  return (
    <Panel component="form" onSubmit={submit} noValidate data-seller-profile>
      <SectionHead icon={<StorefrontOutlinedIcon />} title={seller.house ? 'The shop’s account' : 'Business details'}
        text={seller.house
          ? 'This account’s GSTIN, FSSAI number and address go on the shop’s invoices whenever Store details in the admin panel leaves them empty.'
          : 'Shoppers see your business name as “Sold by …”. Your address, GSTIN and FSSAI number are printed on the invoices of your goods.'} />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Box sx={formGrid}>
        {field('name', 'Business name', { required: true, className: 'wide' })}
        {field('contact_name', 'Contact person', { autoComplete: 'name' })}
        {field('phone', 'Phone', { type: 'tel', autoComplete: 'tel' })}
        {field('address', 'Business address', { className: 'wide', multiline: true, minRows: 2, autoComplete: 'street-address' })}
        {field('gstin', 'GSTIN', { helperText: 'The 15-character GST number. Leave empty if not registered.', slotProps: { htmlInput: { maxLength: 15, autoCapitalize: 'characters', spellCheck: false } } })}
        {field('fssai', 'FSSAI licence number', { helperText: '14 digits, for a seller of food', slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 14 } } })}
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ mt: 3, justifyContent: 'flex-end' }}>
        {changed && <Button onClick={undo}>Undo changes</Button>}
        <Button type="submit" variant="contained" disabled={busy || !changed} data-save-profile>Save details</Button>
      </Stack>
    </Panel>
  );
}

// What the store decides: the email they sign in with, the shops they sell in and the commission
function AccountFacts({ seller }) {
  const shops = seller.stores?.length ? seller.stores : STORES.map((store) => store.id);
  const row = (label, value) => (
    <Box sx={{ py: 1.25, borderBottom: 1, borderColor: 'divider', '&:last-of-type': { borderBottom: 0 } }}>
      <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{label}</Typography>
      {value}
    </Box>
  );
  return (
    <Panel data-seller-account-facts>
      <SectionHead icon={<VerifiedUserOutlinedIcon />} title="Account" text={`Set by ${BUSINESS_NAME}. Ask the store to change these.`} />
      {row('You sign in with', <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{seller.email}</Typography>)}
      {row(seller.house ? 'Works on' : 'Sells in', (
        <Stack direction="row" spacing={1} sx={{ mt: 0.5, flexWrap: 'wrap', rowGap: 1 }}>
          {shops.map((id) => <Chip key={id} size="small" variant="outlined" color="primary" label={`${storeLabel(id)} shop`} />)}
        </Stack>
      ))}
      {!seller.house && row('Commission the store keeps', <Typography sx={{ fontWeight: 600 }}>{seller.commission}% of what you sell</Typography>)}
      {row('Pickup points', <Typography variant="body2">Where couriers collect parcels: on your <Link component={RouterLink} to="/" sx={{ fontWeight: 600 }}>Dashboard</Link>.</Typography>)}
    </Panel>
  );
}

function PasswordForm({ seller, focus }) {
  const dispatch = useDispatch();
  const first = useRef(null);
  const [values, setValues] = useState({ current: '', next: '', again: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setValues({ ...values, [key]: event.target.value });

  // From "Change password" in the account menu
  useEffect(() => {
    if (!focus) return;
    first.current?.closest('form')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    first.current?.focus({ preventScroll: true });
  }, [focus]);

  async function submit(event) {
    event.preventDefault();
    setError(null);
    if (values.next !== values.again) return setErrors({ again: 'This is not the same as the new password above' });
    setErrors({});
    setBusy(true);
    try {
      await dispatch(changeSellerPassword({ current: values.current, next: values.next })).unwrap();
      setValues({ current: '', next: '', again: '' });
      notifySuccess('Password changed');
    } catch (err) {
      setError(err.message);
      setErrors(fieldErrors(err));
    }
    setBusy(false);
  }

  return (
    <Panel component="form" onSubmit={submit} noValidate id="password" data-seller-password sx={{ scrollMarginTop: 96 }}>
      <SectionHead icon={<LockOutlinedIcon />} title="Password" text="Change the password you sign in with." />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Username email={seller.email} />
      <Stack spacing={2.25}>
        <PasswordField inputRef={first} name="current" label="Current password" autoComplete="current-password" required value={values.current} onChange={set('current')}
          error={!!errors.current} helperText={errors.current} />
        <PasswordField name="next" label="New password" autoComplete="new-password" required value={values.next} onChange={set('next')}
          error={!!errors.next} helperText={errors.next || 'At least 8 characters'} />
        <PasswordField name="again" label="New password again" autoComplete="new-password" required value={values.again} onChange={set('again')}
          error={!!errors.again} helperText={errors.again} />
      </Stack>
      <Button type="submit" variant="contained" disabled={busy || !values.current || !values.next || !values.again} sx={{ mt: 2.5 }}>Change password</Button>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
        Forgot your current password? Sign out, then choose “Forgot password?” on the sign-in page.
      </Typography>
    </Panel>
  );
}

// /profile
export function MyProfile() {
  const seller = useSelector((state) => state.seller.seller);
  const location = useLocation();
  return (
    <>
      <PageHeader title="My profile"
        subtitle={seller.house ? 'The shop’s own account: its details, and the password you sign in with.' : 'Your business details, and the password you sign in with.'} />
      <Box sx={{ display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1.5fr) minmax(0, 1fr)' } }}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <ProfileForm key={seller.id} seller={seller} />
          <PasswordForm seller={seller} focus={location.hash === '#password' ? location.key : null} />
        </Stack>
        <AccountFacts seller={seller} />
      </Box>
    </>
  );
}
