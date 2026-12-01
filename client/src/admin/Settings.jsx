import { useEffect, useState } from 'react';
import { api } from '../api.js';
import { useStore } from '../context.jsx';

function StoreSettings() {
  const store = useStore();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api('/admin/settings')
      .then((s) => setForm({
        ...s,
        shipping_fee: (s.shipping_fee / 100).toFixed(2),
        free_shipping_over: (s.free_shipping_over / 100).toFixed(2),
      }))
      .catch((err) => setMessage({ type: 'error', text: err.message }));
  }, []);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setErrors({});
    try {
      await api('/admin/settings', { method: 'PUT', body: form });
      await store.reload();
      setMessage({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  if (!form) return message ? <p className="alert alert-error">{message.text}</p> : <p className="muted">Loading…</p>;

  const field = (name, label, hint) => (
    <label>
      {label} {hint && <span className="muted">({hint})</span>}
      <input name={name} value={form[name]} onChange={update} />
      {errors[name] && <span className="field-error">{errors[name]}</span>}
    </label>
  );

  return (
    <form className="card form pad narrow-form" onSubmit={submit} noValidate>
      <h2>Store</h2>
      {message && <p className={`alert alert-${message.type}`}>{message.text}</p>}
      {field('store_name', 'Store name')}
      {field('tagline', 'Tagline', 'shown on the home page')}
      <div className="form-row">
        {field('contact_email', 'Contact email')}
        {field('contact_phone', 'Contact phone')}
      </div>
      <h2>Prices and delivery</h2>
      {field('currency', 'Currency', '3-letter code, e.g. SAR')}
      <div className="form-row">
        {field('shipping_fee', 'Delivery fee')}
        {field('free_shipping_over', 'Free delivery over', '0 to turn off')}
      </div>
      <div className="button-row">
        <button type="submit" className="button" disabled={busy}>Save settings</button>
      </div>
    </form>
  );
}

function PasswordForm() {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [message, setMessage] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await api('/admin/password', { method: 'PUT', body: { current, next } });
      setCurrent('');
      setNext('');
      setMessage({ type: 'success', text: 'Password changed.' });
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  return (
    <form className="card form pad narrow-form" onSubmit={submit}>
      <h2>Change password</h2>
      {message && <p className={`alert alert-${message.type}`}>{message.text}</p>}
      <label>
        Current password
        <input type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
      </label>
      <label>
        New password <span className="muted">(at least 8 characters)</span>
        <input type="password" autoComplete="new-password" required minLength={8} value={next} onChange={(e) => setNext(e.target.value)} />
      </label>
      <div className="button-row">
        <button type="submit" className="button" disabled={busy}>Change password</button>
      </div>
    </form>
  );
}

export default function Settings() {
  return (
    <>
      <h1>Settings</h1>
      <StoreSettings />
      <PasswordForm />
    </>
  );
}
