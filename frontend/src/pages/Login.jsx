import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import { login, register as registerAccount } from '../slices/accountSlice.js';
import { ErrorAlert, Loading, Panel } from '../components/ui.jsx';

// Sign in, or create an account when `register` is set. Returns to ?next= afterwards.
export default function Login({ register = false }) {
  const dispatch = useDispatch();
  const { customer, checked } = useSelector((state) => state.account);
  const [params] = useSearchParams();
  const [form, setForm] = useState({ name: '', email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // Only ever return to a page on this site
  const requested = params.get('next') || '';
  const next = requested.startsWith('/') && !requested.startsWith('//') ? requested : '/account';
  const query = requested ? `?next=${encodeURIComponent(requested)}` : '';

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const action = register ? registerAccount(form) : login({ email: form.email, password: form.password });
      await dispatch(action).unwrap();
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  if (!checked) return <Loading />;
  if (customer) return <Navigate to={next} replace />;

  return (
    <Panel component="form" onSubmit={submit} noValidate sx={{ maxWidth: 440, mx: 'auto', mt: { xs: 1, md: 4 }, p: { xs: 2.5, sm: 4 } }}>
      <Stack spacing={2}>
        <Stack spacing={1} sx={{ alignItems: 'center', textAlign: 'center' }}>
          <Avatar sx={{ bgcolor: 'primary.main', width: 52, height: 52 }}><PersonOutlinedIcon /></Avatar>
          <Typography variant="h1" sx={{ fontSize: '1.6rem' }}>{register ? 'Create your account' : 'Sign in'}</Typography>
        </Stack>
        {next === '/checkout' && <Alert severity="info">You need an account to pay for your order. Your cart is kept.</Alert>}
        {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
        {register && (
          <TextField name="name" label="Full name" autoComplete="name" required size="medium"
            value={form.name} onChange={update} error={!!errors.name} helperText={errors.name} />
        )}
        <TextField name="email" label="Email" type="email" autoComplete="email" required size="medium"
          value={form.email} onChange={update} error={!!errors.email} helperText={errors.email} />
        <TextField name="password" label="Password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required size="medium"
          value={form.password} onChange={update} error={!!errors.password} helperText={errors.password || (register ? 'At least 8 characters' : '')} />
        <Button type="submit" variant="contained" size="large" disabled={busy}>{register ? 'Create account' : 'Sign in'}</Button>
        <Typography variant="body2" sx={{ textAlign: 'center' }}>
          {register
            ? <>Already have an account? <Link component={RouterLink} to={`/login${query}`}>Sign in</Link></>
            : <>New here? <Link component={RouterLink} to={`/register${query}`}>Create an account</Link></>}
        </Typography>
      </Stack>
    </Panel>
  );
}
