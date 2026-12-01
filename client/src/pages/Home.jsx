import { Link } from 'react-router';
import { useLoad } from '../api.js';
import { useStore } from '../context.jsx';
import { ProductGrid } from '../components/ProductCard.jsx';

export default function Home() {
  const { settings, categories, money } = useStore();
  const featured = useLoad('/products?featured=1');
  const latest = useLoad('/products?sort=newest');

  // Fall back to the newest products until some are marked as featured
  const products = featured.data && featured.data.length ? featured.data : latest.data;

  return (
    <>
      <section className="hero">
        <div>
          <h1>{settings.store_name}</h1>
          <p>{settings.tagline}</p>
          <Link to="/shop" className="button button-light">Shop all products</Link>
        </div>
      </section>

      {settings.free_shipping_over > 0 && (
        <p className="notice">Free delivery on orders over {money(settings.free_shipping_over)}</p>
      )}

      {categories.length > 0 && (
        <section>
          <h2>Shop by category</h2>
          <div className="chips">
            {categories.map((c) => <Link key={c.id} to={`/shop?category=${c.slug}`} className="chip">{c.name}</Link>)}
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2>{featured.data && featured.data.length ? 'Featured products' : 'New arrivals'}</h2>
          <Link to="/shop">View all</Link>
        </div>
        {!products && (featured.error || latest.error) && <p className="alert alert-error">Could not load products.</p>}
        {!products && !featured.error && !latest.error && <p className="muted">Loading…</p>}
        {products && products.length === 0 && <p className="muted">No products yet. Check back soon.</p>}
        {products && <ProductGrid products={products.slice(0, 8)} />}
      </section>
    </>
  );
}
