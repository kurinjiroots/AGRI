import { useEffect, useState } from 'react';
import { Link, NavLink, Outlet, useLocation, useNavigate } from 'react-router';
import { useAccount, useCart, useStore } from '../context.jsx';

export function Leaf({ size = 24 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path fill="currentColor" d="M4 20C4 10 10 4 21 3c-1 11-7 17-17 17z" />
      <path fill="none" stroke="#fff" strokeOpacity=".55" strokeWidth="1.2" strokeLinecap="round" d="M3 21L15 9" />
    </svg>
  );
}

export default function Layout() {
  const { settings, categories } = useStore();
  const cart = useCart();
  const { customer } = useAccount();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [query, setQuery] = useState('');

  useEffect(() => {
    setMenuOpen(false);
    window.scrollTo(0, 0);
  }, [location.pathname, location.search]);

  function search(event) {
    event.preventDefault();
    navigate(query.trim() ? `/shop?q=${encodeURIComponent(query.trim())}` : '/shop');
  }

  return (
    <div className="site">
      <header className="header">
        <div className="container header-row">
          <Link to="/" className="brand"><Leaf /> {settings.store_name}</Link>
          <form className="search" onSubmit={search} role="search">
            <input type="search" placeholder="Search products…" aria-label="Search products"
              value={query} onChange={(e) => setQuery(e.target.value)} />
            <button type="submit">Search</button>
          </form>
          <Link to={customer ? '/account' : '/login'} className="account-link">{customer ? 'My account' : 'Sign in'}</Link>
          <Link to="/cart" className="cart-link">
            Cart{cart.count > 0 && <span className="badge">{cart.count}</span>}
          </Link>
          <button type="button" className="menu-button" aria-expanded={menuOpen} onClick={() => setMenuOpen(!menuOpen)}>
            Menu
          </button>
        </div>
        <nav className={'nav' + (menuOpen ? ' open' : '')}>
          <div className="container nav-row">
            <NavLink to="/" end>Home</NavLink>
            <NavLink to="/shop" end>All products</NavLink>
            {categories.map((c) => (
              <Link key={c.id} to={`/shop?category=${c.slug}`}
                className={location.search.includes(`category=${c.slug}`) ? 'active' : ''}>{c.name}</Link>
            ))}
          </div>
        </nav>
      </header>

      <main className="container main"><Outlet /></main>

      <footer className="footer">
        <div className="container footer-row">
          <div>
            <strong>{settings.store_name}</strong>
            <p>{settings.tagline}</p>
          </div>
          {(settings.contact_email || settings.contact_phone) && (
            <div>
              <strong>Contact</strong>
              {settings.contact_phone && <p><a href={`tel:${settings.contact_phone}`}>{settings.contact_phone}</a></p>}
              {settings.contact_email && <p><a href={`mailto:${settings.contact_email}`}>{settings.contact_email}</a></p>}
            </div>
          )}
        </div>
      </footer>
    </div>
  );
}
