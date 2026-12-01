import { Link } from 'react-router';
import { useStore } from '../context.jsx';
import { Leaf } from './Layout.jsx';

// Product photo, or a coloured leaf tile when the product has no photo yet
export function ProductImage({ product }) {
  if (product.image) return <img src={`/uploads/${product.image}`} alt={product.name} loading="lazy" />;
  return <div className={`placeholder tone-${product.id % 5}`}><Leaf size={56} /></div>;
}

export function ProductGrid({ products }) {
  return <div className="grid">{products.map((p) => <ProductCard key={p.id} product={p} />)}</div>;
}

export default function ProductCard({ product }) {
  const { money } = useStore();
  return (
    <Link to={`/product/${product.slug}`} className="card product-card">
      <div className="product-image"><ProductImage product={product} /></div>
      <div className="product-info">
        {product.category_name && <span className="eyebrow">{product.category_name}</span>}
        <h3>{product.name}</h3>
        <div className="product-meta">
          <span className="price">{money(product.price)}</span>
          {product.unit && <span className="muted"> / {product.unit}</span>}
        </div>
        {product.stock < 1 && <span className="tag tag-grey">Out of stock</span>}
      </div>
    </Link>
  );
}
