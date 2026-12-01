import { useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, formatMoney, useLoad } from '../api.js';

// Stand-in for the real card payment page while PAYMENT_PROVIDER=mock
export default function MockPay() {
  const { token } = useParams();
  const navigate = useNavigate();
  const { data: order, error } = useLoad(`/orders/${encodeURIComponent(token)}`);
  const [payError, setPayError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function pay() {
    setBusy(true);
    try {
      await api(`/pay/mock/${encodeURIComponent(token)}`, { method: 'POST' });
      navigate(`/order/${token}`);
    } catch (err) {
      setPayError(err.message);
      setBusy(false);
    }
  }

  if (error) return <p className="alert alert-error">{error.message}</p>;
  if (!order) return <p className="muted">Loading…</p>;

  return (
    <div className="narrow">
      <div className="card pad center">
        <span className="tag tag-amber">Test payment page</span>
        <h1>Pay {formatMoney(order.total, order.currency)}</h1>
        <p className="muted">
          Order #{order.id}. This page replaces the real card form while the store is in test mode.
          No card is charged.
        </p>
        {payError && <p className="alert alert-error">{payError}</p>}
        {order.payment_status === 'paid' ? (
          <Link to={`/order/${token}`} className="button">Already paid: view order</Link>
        ) : (
          <div className="button-row">
            <button type="button" className="button" disabled={busy} onClick={pay}>Simulate successful payment</button>
            <Link to={`/order/${token}`} className="button button-outline">Cancel payment</Link>
          </div>
        )}
      </div>
    </div>
  );
}
