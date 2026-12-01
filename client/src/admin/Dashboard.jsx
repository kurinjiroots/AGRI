import { Link } from 'react-router';
import { useLoad } from '../api.js';
import { useStore } from '../context.jsx';
import { OrderTable } from './Orders.jsx';

export default function Dashboard() {
  const { money } = useStore();
  const { data, error } = useLoad('/admin/dashboard');

  if (error) return <p className="alert alert-error">{error.message}</p>;
  if (!data) return <p className="muted">Loading…</p>;

  return (
    <>
      <h1>Dashboard</h1>

      {data.paymentProvider === 'mock' && (
        <p className="alert alert-warning">
          <strong>Test payments are on.</strong> Customers are not charged and anyone can complete an order for free.
          Set PAYMENT_PROVIDER and your gateway key in the .env file before taking real orders.
        </p>
      )}
      {data.paymentConfigError && (
        <p className="alert alert-error"><strong>Card payments are not working:</strong> {data.paymentConfigError}</p>
      )}

      <div className="stats">
        <div className="card stat"><span>Revenue</span><strong>{money(data.revenue)}</strong></div>
        <div className="card stat"><span>Paid orders</span><strong>{data.paidOrders}</strong></div>
        <Link to="/admin/orders?filter=processing" className="card stat"><span>Waiting to ship</span><strong>{data.toFulfil}</strong></Link>
        <Link to="/admin/products" className="card stat"><span>Products on sale</span><strong>{data.products}</strong></Link>
      </div>

      <div className="section-head">
        <h2>Recent orders</h2>
        <Link to="/admin/orders">All orders</Link>
      </div>
      {data.recentOrders.length ? <OrderTable orders={data.recentOrders} /> : <p className="muted">No paid orders yet.</p>}

      <h2>Low stock</h2>
      {data.lowStock.length === 0 ? <p className="muted">All products are well stocked.</p> : (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Product</th><th className="num">In stock</th></tr></thead>
            <tbody>
              {data.lowStock.map((p) => (
                <tr key={p.id}>
                  <td><Link to={`/admin/products/${p.id}`}>{p.name}</Link>{p.unit && <span className="muted"> · {p.unit}</span>}</td>
                  <td className="num">{p.stock === 0 ? <span className="tag tag-red">Sold out</span> : p.stock}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
