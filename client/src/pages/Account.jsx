import { Link, Navigate } from 'react-router';
import { formatDate, formatMoney, STATUS_LABELS, useLoad } from '../api.js';
import { signInPath, useAccount } from '../context.jsx';

function MyOrders() {
  const { data: orders, error } = useLoad('/account/orders');

  if (error) return <p className="alert alert-error">{error.message}</p>;
  if (!orders) return <p className="muted">Loading…</p>;
  if (orders.length === 0) {
    return (
      <div className="empty">
        <p>You have not placed any orders yet.</p>
        <Link to="/shop" className="button">Browse products</Link>
      </div>
    );
  }

  return (
    <div className="card table-wrap">
      <table>
        <thead><tr><th>Order</th><th>Date</th><th>Status</th><th className="num">Total</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td><Link to={`/order/${o.token}`}><strong>#{o.id}</strong></Link></td>
              <td>{formatDate(o.created_at)}</td>
              <td><span className={`tag status-${o.status}`}>{STATUS_LABELS[o.status]}</span></td>
              <td className="num">{formatMoney(o.total, o.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function Account() {
  const { customer, logout } = useAccount();

  if (customer === undefined) return <p className="muted">Loading…</p>;
  if (!customer) return <Navigate to={signInPath('/account')} replace />;

  return (
    <>
      <div className="section-head">
        <h1>My account</h1>
        <button type="button" className="button button-outline" onClick={logout}>Sign out</button>
      </div>
      <p className="muted">{customer.name} · {customer.email}</p>
      <h2>My orders</h2>
      <MyOrders />
    </>
  );
}
