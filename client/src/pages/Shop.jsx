import { Link, useSearchParams } from 'react-router';
import { useLoad } from '../api.js';
import { useStore } from '../context.jsx';
import { ProductGrid } from '../components/ProductCard.jsx';

export default function Shop() {
  const { categories } = useStore();
  const [params, setParams] = useSearchParams();
  const category = params.get('category') || '';
  const q = params.get('q') || '';
  const sort = params.get('sort') || 'newest';

  const { data: products, error, loading } = useLoad('/products?' + new URLSearchParams({ category, q, sort }));
  const current = categories.find((c) => c.slug === category);

  function setSort(value) {
    const next = new URLSearchParams(params);
    next.set('sort', value);
    setParams(next);
  }

  return (
    <>
      <div className="section-head">
        <h1>{q ? `Results for “${q}”` : current ? current.name : 'All products'}</h1>
        <label className="sort">
          Sort by{' '}
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest</option>
            <option value="price_asc">Price: low to high</option>
            <option value="price_desc">Price: high to low</option>
            <option value="name">Name</option>
          </select>
        </label>
      </div>

      <div className="chips">
        <Link to="/shop" className={'chip' + (!category && !q ? ' active' : '')}>All</Link>
        {categories.map((c) => (
          <Link key={c.id} to={`/shop?category=${c.slug}`} className={'chip' + (c.slug === category ? ' active' : '')}>
            {c.name}
          </Link>
        ))}
      </div>

      {error && <p className="alert alert-error">{error.message}</p>}
      {loading && !products && <p className="muted">Loading…</p>}
      {products && products.length === 0 && (
        <div className="empty">
          <p>No products found.</p>
          <Link to="/shop" className="button">View all products</Link>
        </div>
      )}
      {products && <ProductGrid products={products} />}
    </>
  );
}
