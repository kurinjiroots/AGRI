import { useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router';
import { api, formatDate, formatMoney, STATUS_LABELS, useLoad } from '../api.js';

const FILTERS = [
  ['paid', 'Paid'],
  ['processing', 'Waiting to ship'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
  ['unpaid', 'Unpaid'],
  ['cancelled', 'Cancelled'],
  ['all', 'All'],
];

export function OrderTable({ orders }) {
  return (
    <div className="card table-wrap">
      <table>
        <thead><tr><th>Order</th><th>Date</th><th>Customer</th><th>Status</th><th className="num">Total</th></tr></thead>
        <tbody>
          {orders.map((o) => (
            <tr key={o.id}>
              <td><Link to={`/admin/orders/${o.id}`}><strong>#{o.id}</strong></Link></td>
              <td>{formatDate(o.created_at)}</td>
              <td>{o.customer_name}<div className="muted small">{o.city}</div></td>
              <td><span className={`tag status-${o.status}`}>{STATUS_LABELS[o.status]}</span></td>
              <td className="num">{formatMoney(o.total, o.currency)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function OrderList() {
  const [params] = useSearchParams();
  const filter = params.get('filter') || 'paid';
  const { data: orders, error, loading } = useLoad(`/admin/orders?filter=${encodeURIComponent(filter)}`);

  return (
    <>
      <h1>Orders</h1>
      <div className="chips">
        {FILTERS.map(([value, label]) => (
          <Link key={value} to={`/admin/orders?filter=${value}`} className={'chip' + (value === filter ? ' active' : '')}>{label}</Link>
        ))}
      </div>
      {error && <p className="alert alert-error">{error.message}</p>}
      {loading && !orders && <p className="muted">Loading…</p>}
      {orders && orders.length === 0 && <p className="muted">No orders here.</p>}
      {orders && orders.length > 0 && <OrderTable orders={orders} />}
    </>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const { data: order, error, setData } = useLoad(`/admin/orders/${id}`);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(request) {
    setBusy(true);
    setActionError(null);
    try {
      setData(await request());
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(false);
  }

  const setStatus = (status) => {
    if (status === 'cancelled' && !window.confirm('Cancel this order? Its items go back into stock. Refund the customer from your payment provider if they have paid.')) return;
    run(() => api(`/admin/orders/${id}/status`, { method: 'PUT', body: { status } }));
  };

  if (error) return <p className="alert alert-error">{error.message}</p>;
  if (!order) return <p className="muted">Loading…</p>;

  const money = (minor) => formatMoney(minor, order.currency);
  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';

  return (
    <>
      <p className="breadcrumb"><Link to="/admin/orders">Orders</Link></p>
      <div className="section-head">
        <h1>Order #{order.id}</h1>
        <span className={`tag status-${order.status}`}>{STATUS_LABELS[order.status]}</span>
      </div>
      <p className="muted">Placed {formatDate(order.created_at)}</p>
      {actionError && <p className="alert alert-error">{actionError}</p>}

      <div className="split">
        <div className="card pad">
          <h2>Items</h2>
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
        </div>

        <div>
          <div className="card pad">
            <h2>Customer</h2>
            <p>
              {order.customer_name}<br />
              <a href={`tel:${order.phone}`}>{order.phone}</a><br />
              <a href={`mailto:${order.email}`}>{order.email}</a>
            </p>
            <p>{order.address}<br />{order.city}</p>
            {order.notes && <p className="muted">Notes: {order.notes}</p>}
          </div>

          <div className="card pad">
            <h2>Payment</h2>
            <p>
              {paid ? <span className="tag tag-green">Paid</span> : <span className="tag tag-grey">Not paid</span>}
              {paid && <span className="muted"> {formatDate(order.paid_at)}</span>}
            </p>
            <p className="muted small">Provider: {order.payment_provider || 'none'}{order.payment_ref && ` · Ref: ${order.payment_ref}`}</p>
            {!paid && !cancelled && (
              <button type="button" className="button button-outline" disabled={busy}
                onClick={() => run(() => api(`/admin/orders/${id}/verify`, { method: 'POST' }))}>
                Check payment again
              </button>
            )}
          </div>

          <div className="card pad">
            <h2>Update status</h2>
            {paid ? (
              <div className="button-row">
                {['processing', 'shipped', 'delivered', 'cancelled'].filter((s) => s !== order.status).map((s) => (
                  <button key={s} type="button" disabled={busy} onClick={() => setStatus(s)}
                    className={'button ' + (s === 'cancelled' ? 'button-danger' : 'button-outline')}>
                    {s === 'cancelled' ? 'Cancel order' : `Mark as ${STATUS_LABELS[s].toLowerCase()}`}
                  </button>
                ))}
              </div>
            ) : cancelled ? <p className="muted">This order was cancelled before it was paid.</p> : (
              <button type="button" className="button button-danger" disabled={busy} onClick={() => setStatus('cancelled')}>Cancel order</button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
