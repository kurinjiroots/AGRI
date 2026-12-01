import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, formatDate, formatMoney, STATUS_LABELS, useLoad } from '../api.js';
import { signInPath, useAccount, useCart } from '../context.jsx';
import { PENDING_ORDER_KEY } from './Checkout.jsx';

export default function Order() {
  const { token } = useParams();
  const cart = useCart();
  const account = useAccount();
  const navigate = useNavigate();
  // Loading the order makes the server re-check an unpaid order with the payment provider
  const { data: order, error, loading } = useLoad(`/orders/${encodeURIComponent(token)}`);
  const [payError, setPayError] = useState(null);
  const [busy, setBusy] = useState(false);

  const paid = order?.payment_status === 'paid';

  useEffect(() => {
    if (!paid) return;
    try {
      if (localStorage.getItem(PENDING_ORDER_KEY) === token) {
        localStorage.removeItem(PENDING_ORDER_KEY);
        cart.clear();
      }
    } catch { /* ignore */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [paid, token]);

  async function payAgain() {
    setBusy(true);
    setPayError(null);
    try {
      const { url } = await api(`/orders/${encodeURIComponent(token)}/pay`, { method: 'POST' });
      window.location.assign(url);
    } catch (err) {
      if (err.status === 401) {
        account.expire();
        return navigate(signInPath(`/order/${token}`));
      }
      setPayError(err.message);
      setBusy(false);
    }
  }

  if (loading && !order) return <p className="muted">Checking your order…</p>;
  if (error) {
    return (
      <div className="empty">
        <p>{error.status === 404 ? 'We could not find that order.' : error.message}</p>
        <Link to="/" className="button">Back to the store</Link>
      </div>
    );
  }

  const money = (minor) => formatMoney(minor, order.currency);
  const cancelled = order.status === 'cancelled';

  return (
    <div className="narrow">
      {paid && !cancelled && (
        <div className="alert alert-success">
          <strong>Thank you, {order.customer_name}. Your payment was received.</strong>
          <div>Keep this page's link to check your order status.</div>
        </div>
      )}
      {!paid && !cancelled && (
        <div className="alert alert-warning">
          <strong>Payment not completed.</strong>
          <div>Your order is saved but has not been paid, so it will not be shipped yet.</div>
          {payError && <div className="field-error">{payError}</div>}
          <button type="button" className="button" disabled={busy} onClick={payAgain}>
            {busy ? 'Redirecting…' : `Pay ${money(order.total)} now`}
          </button>
        </div>
      )}
      {cancelled && <div className="alert alert-error"><strong>This order was cancelled.</strong></div>}

      <div className="card pad">
        <div className="section-head">
          <h1>Order #{order.id}</h1>
          <span className={`tag status-${order.status}`}>{STATUS_LABELS[order.status]}</span>
        </div>
        <p className="muted">Placed {formatDate(order.created_at)}</p>

        <ul className="summary-lines">
          {order.items.map((item) => (
            <li key={item.id}>
              <span>{item.quantity} × {item.name}{item.unit && <span className="muted"> ({item.unit})</span>}</span>
              <span>{money(item.price * item.quantity)}</span>
            </li>
          ))}
        </ul>
        <dl className="totals">
          <div><dt>Subtotal</dt><dd>{money(order.subtotal)}</dd></div>
          <div><dt>Delivery</dt><dd>{order.shipping > 0 ? money(order.shipping) : 'Free'}</dd></div>
          <div className="total"><dt>Total</dt><dd>{money(order.total)}</dd></div>
        </dl>

        <h2>Delivery to</h2>
        <p>
          {order.customer_name}<br />
          {order.address}, {order.city}<br />
          {order.phone} · {order.email}
        </p>
        {order.notes && <p className="muted">Notes: {order.notes}</p>}
      </div>
      <p><Link to="/shop">Continue shopping</Link></p>
    </div>
  );
}
