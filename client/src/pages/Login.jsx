import { useState } from 'react';
import { Link, Navigate, useSearchParams } from 'react-router';
import { useAccount } from '../context.jsx';

// Sign in, or create an account when `register` is set. Returns to ?next= afterwards.
export default function Login({ register = false }) {
  const account = useAccount();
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
      if (register) await account.register(form);
      else await account.login({ email: form.email, password: form.password });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  if (account.customer === undefined) return <p className="muted">Loading…</p>;
  if (account.customer) return <Navigate to={next} replace />;

  const fieldError = (name) => errors[name] && <span className="field-error">{errors[name]}</span>;

  return (
    <div className="auth">
      <form className="card form" onSubmit={submit} noValidate>
        <h1>{register ? 'Create your account' : 'Sign in'}</h1>
        {next === '/checkout' && <p className="muted">You need an account to pay for your order. Your cart is kept.</p>}
        {error && <p className="alert alert-error">{error}</p>}
        {register && (
          <label>
            Full name
            <input name="name" autoComplete="name" required value={form.name} onChange={update} aria-invalid={!!errors.name} />
            {fieldError('name')}
          </label>
        )}
        <label>
          Email
          <input name="email" type="email" autoComplete="email" required value={form.email} onChange={update} aria-invalid={!!errors.email} />
          {fieldError('email')}
        </label>
        <label>
          Password {register && <span className="muted">(at least 8 characters)</span>}
          <input name="password" type="password" autoComplete={register ? 'new-password' : 'current-password'} required
            value={form.password} onChange={update} aria-invalid={!!errors.password} />
          {fieldError('password')}
        </label>
        <button type="submit" className="button button-block" disabled={busy}>
          {register ? 'Create account' : 'Sign in'}
        </button>
        <p className="summary-link">
          {register
            ? <>Already have an account? <Link to={`/login${query}`}>Sign in</Link></>
            : <>New here? <Link to={`/register${query}`}>Create an account</Link></>}
        </p>
      </form>
    </div>
  );
}
