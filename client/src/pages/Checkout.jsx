import { useState } from 'react';
import { Link, Navigate, useNavigate } from 'react-router';
import { api } from '../api.js';
import { signInPath, useAccount, useCart, useStore } from '../context.jsx';
import { Totals, usePricedCart } from './Cart.jsx';

export const PENDING_ORDER_KEY = 'pendingOrder';

const FIELDS = [
  { name: 'name', label: 'Full name', autoComplete: 'name' },
  { name: 'phone', label: 'Phone', type: 'tel', autoComplete: 'tel' },
  { name: 'address', label: 'Delivery address', autoComplete: 'street-address' },
  { name: 'city', label: 'City', autoComplete: 'address-level2' },
];

// Paying needs a signed-in customer; everyone else is sent to sign in first
export default function Checkout() {
  const { customer } = useAccount();
  if (customer === undefined) return <p className="muted">Loading…</p>;
  if (!customer) return <Navigate to={signInPath('/checkout')} replace />;
  return <CheckoutForm account={customer} />;
}

function CheckoutForm({ account }) {
  const { money, paymentProvider } = useStore();
  const { expire } = useAccount();
  const cart = useCart();
  const navigate = useNavigate();
  const { priced, error: cartError } = usePricedCart();
  const [customer, setCustomer] = useState({
    name: account.name, phone: account.phone, address: account.address, city: account.city, notes: '',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => setCustomer({ ...customer, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const { token, url } = await api('/checkout', { method: 'POST', body: { customer, items: cart.list } });
      // The cart is emptied once the order page confirms this order was paid
      try { localStorage.setItem(PENDING_ORDER_KEY, token); } catch { /* ignore */ }
      window.location.assign(url);
    } catch (err) {
      setBusy(false);
      if (err.status === 401) return expire();
      if (err.status === 409 && err.data.cart) {
        cart.sync(err.data.cart.lines);
        navigate('/cart');
        return;
      }
      setErrors(err.data?.errors || {});
      setError(err.message);
    }
  }

  if (cartError) return <p className="alert alert-error">{cartError.message}</p>;
  if (!priced) return <p className="muted">Loading…</p>;
  if (priced.lines.length === 0) {
    return (
      <div className="empty">
        <h1>Your cart is empty</h1>
        <Link to="/shop" className="button">Browse products</Link>
      </div>
    );
  }

  return (
    <>
      <h1>Checkout</h1>
      <form className="split" onSubmit={submit} noValidate>
        <div className="card form">
          <h2>Delivery details</h2>
          {error && <p className="alert alert-error">{error}</p>}
          <p className="muted">Signed in as {account.email}. <Link to="/account">My account</Link></p>
          {FIELDS.map((f) => (
            <label key={f.name}>
              {f.label}
              <input name={f.name} type={f.type || 'text'} autoComplete={f.autoComplete} required
                value={customer[f.name]} onChange={update} aria-invalid={!!errors[f.name]} />
              {errors[f.name] && <span className="field-error">{errors[f.name]}</span>}
            </label>
          ))}
          <label>
            Order notes <span className="muted">(optional)</span>
            <textarea name="notes" rows="3" value={customer.notes} onChange={update} />
          </label>
        </div>

        <aside className="card summary">
          <h2>Your order</h2>
          <ul className="summary-lines">
            {priced.lines.map(({ product, qty, total }) => (
              <li key={product.id}><span>{qty} × {product.name}</span><span>{money(total)}</span></li>
            ))}
          </ul>
          <Totals cart={priced} />
          <button type="submit" className="button button-block" disabled={busy}>
            {busy ? 'Redirecting to payment…' : `Pay ${money(priced.total)} by card`}
          </button>
          <p className="muted small">
            {paymentProvider === 'mock'
              ? 'Test mode: no real payment will be taken.'
              : 'You will be taken to our secure payment page to enter your card details.'}
          </p>
        </aside>
      </form>
    </>
  );
}
