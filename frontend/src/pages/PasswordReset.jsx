// A forgotten password, on the shop: /forgot-password asks for the email they signed up with and
// sends a link to it (the page says the same whether or not it has an account here);
// /reset-password?token=… is that link, where they choose a new password and are signed in.
import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useLocation, useNavigate, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import LockResetOutlinedIcon from '@mui/icons-material/LockResetOutlined';
import * as accountService from '../services/accountService.js';
import { resetPassword } from '../slices/accountSlice.js';
import { ErrorAlert, Loading } from '../components/ui.jsx';
import PasswordField from '../components/PasswordField.jsx';
import { notifySuccess } from '../utils/alerts.js';
import { AuthFrame } from './Login.jsx';

// What both pages share: the icon (the panel look) and the line on the picture (Kurinji Roots')
const FRAME = { icon: <LockResetOutlinedIcon />, art: 'Back to the hills in a moment.' };

const BackToSignIn = () => (
  <Typography variant="body2" sx={{ textAlign: 'center' }}>
    <Link component={RouterLink} to="/login" sx={{ fontWeight: 600 }}>Back to sign in</Link>
  </Typography>
);

// For the browser's password manager: which account the new password is for
const Username = ({ email }) => <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />;

export function ForgotPassword() {
  const location = useLocation();
  // The email typed on the sign-in page, when they came from its "Forgot password?" link
  const [email, setEmail] = useState(location.state?.email || '');
  const [sent, setSent] = useState(null);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const answer = await accountService.forgotPassword(email.trim());
      setSent({ email: email.trim(), minutes: answer.minutes });
    } catch (err) {
      setError(err.message);
      setErrors(err.data?.errors || {});
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <AuthFrame {...FRAME} title="Check your email" eyebrow="Forgot your password?" data-forgot="sent">
        <Alert severity="success" data-forgot-sent>
          If <b>{sent.email}</b> has an account with us, a link to choose a new password is on its way. It works for {sent.minutes} minutes.
        </Alert>
        <Typography variant="body2" color="text.secondary">
          Nothing after a few minutes? Look in your spam folder, and check it is the email you signed up with.
        </Typography>
        <Button component={RouterLink} to="/login" variant="contained" size="large">Back to sign in</Button>
        <Typography variant="body2" sx={{ textAlign: 'center' }}>
          <Link component="button" type="button" onClick={() => setSent(null)} sx={{ fontWeight: 600, verticalAlign: 'baseline' }}>Send it again</Link>
        </Typography>
      </AuthFrame>
    );
  }
  return (
    <AuthFrame {...FRAME} onSubmit={submit} title="Forgot your password?" eyebrow="No problem" data-forgot="ask"
      lead="Type the email you signed up with. We will send you a link to choose a new password.">
      {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
      <TextField name="email" label="Email" type="email" autoComplete="email" required size="medium" autoFocus
        value={email} onChange={(event) => setEmail(event.target.value)} error={!!errors.email} helperText={errors.email} />
      <Button type="submit" variant="contained" size="large" disabled={busy || !email.trim()}>Send me a link</Button>
      <BackToSignIn />
    </AuthFrame>
  );
}

export function ResetPassword() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') || '';
  // Whether the link still works: { email } of its account, or { error }
  const [link, setLink] = useState(null);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    accountService.checkReset(token).then((answer) => live && setLink({ email: answer.email }), (err) => live && setLink({ error: err.message }));
    return () => { live = false; };
  }, [token]);

  async function submit(event) {
    event.preventDefault();
    setError(null);
    if (password !== again) return setErrors({ again: 'This is not the same as the new password above' });
    setErrors({});
    setBusy(true);
    try {
      await dispatch(resetPassword({ token, password })).unwrap();
      notifySuccess('Password changed. You are signed in.');
      navigate('/account', { replace: true });
    } catch (err) {
      setError(err.message);
      setErrors(err.data?.errors || {});
      setBusy(false);
    }
  }

  if (!link) return <Loading />;
  if (link.error) {
    return (
      <AuthFrame {...FRAME} title="This link has run out" eyebrow="Forgot your password?" data-reset="expired">
        <Alert severity="warning">{link.error}</Alert>
        <Button component={RouterLink} to="/forgot-password" variant="contained" size="large">Ask for a new link</Button>
        <BackToSignIn />
      </AuthFrame>
    );
  }
  return (
    <AuthFrame {...FRAME} onSubmit={submit} title="Choose a new password" eyebrow="Almost there" data-reset="form"
      lead={<>For your account <b>{link.email}</b>.</>}>
      {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
      <PasswordField name="password" label="New password" autoComplete="new-password" required size="medium" autoFocus
        value={password} onChange={(event) => setPassword(event.target.value)} error={!!errors.password} helperText={errors.password || 'At least 8 characters'} />
      <PasswordField name="again" label="New password again" autoComplete="new-password" required size="medium"
        value={again} onChange={(event) => setAgain(event.target.value)} error={!!errors.again} helperText={errors.again} />
      <Button type="submit" variant="contained" size="large" disabled={busy || !password || !again}>Save and sign in</Button>
      <BackToSignIn />
      <Username email={link.email} />
    </AuthFrame>
  );
}
