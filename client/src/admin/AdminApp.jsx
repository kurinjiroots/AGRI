import { useEffect, useState } from 'react';
import { Link, NavLink, Route, Routes } from 'react-router';
import { api } from '../api.js';
import { useStore } from '../context.jsx';
import Dashboard from './Dashboard.jsx';
import { ProductForm, ProductList } from './Products.jsx';
import Categories from './Categories.jsx';
import { OrderDetail, OrderList } from './Orders.jsx';
import Settings from './Settings.jsx';

function Login({ onLogin }) {
  const { settings } = useStore();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onLogin(await api('/admin/login', { method: 'POST', body: { email, password } }));
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card form pad" onSubmit={submit}>
        <h1>{settings.store_name} admin</h1>
        {error && <p className="alert alert-error">{error}</p>}
        <label>
          Email
          <input type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label>
          Password
          <input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} />
        </label>
        <button type="submit" className="button button-block" disabled={busy}>Sign in</button>
        <Link to="/" className="summary-link">Back to the store</Link>
      </form>
    </div>
  );
}

export default function AdminApp() {
  const { settings } = useStore();
  // undefined = still checking, null = signed out
  const [admin, setAdmin] = useState(undefined);

  useEffect(() => {
    api('/admin/me').then(setAdmin).catch(() => setAdmin(null));
  }, []);

  async function logout() {
    await api('/admin/logout', { method: 'POST' }).catch(() => {});
    setAdmin(null);
  }

  if (admin === undefined) return <div className="page-message">Loading…</div>;
  if (!admin) return <Login onLogin={setAdmin} />;

  return (
    <div className="admin">
      <aside className="admin-side">
        <div className="admin-brand">{settings.store_name}<span>Admin</span></div>
        <nav>
          <NavLink to="/admin" end>Dashboard</NavLink>
          <NavLink to="/admin/orders">Orders</NavLink>
          <NavLink to="/admin/products">Products</NavLink>
          <NavLink to="/admin/categories">Categories</NavLink>
          <NavLink to="/admin/settings">Settings</NavLink>
        </nav>
        <div className="admin-side-foot">
          <a href="/" target="_blank" rel="noreferrer">View store</a>
          <button type="button" className="link-button" onClick={logout}>Sign out</button>
          <span className="muted small">{admin.email}</span>
        </div>
      </aside>
      <main className="admin-main">
        <Routes>
          <Route index element={<Dashboard />} />
          <Route path="orders" element={<OrderList />} />
          <Route path="orders/:id" element={<OrderDetail />} />
          <Route path="products" element={<ProductList />} />
          <Route path="products/new" element={<ProductForm />} />
          <Route path="products/:id" element={<ProductForm />} />
          <Route path="categories" element={<Categories />} />
          <Route path="settings" element={<Settings />} />
          <Route path="*" element={<p>Page not found. <Link to="/admin">Back to dashboard</Link></p>} />
        </Routes>
      </main>
    </div>
  );
}
