import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useLoad } from '../api.js';
import { useCart, useStore } from '../context.jsx';
import { ProductImage } from '../components/ProductCard.jsx';

export default function Product() {
  const { slug } = useParams();
  const { money } = useStore();
  const cart = useCart();
  const { data: product, error, loading } = useLoad(`/products/${encodeURIComponent(slug)}`);
  const [qty, setQty] = useState(1);
  const [added, setAdded] = useState(false);

  useEffect(() => {
    setQty(1);
    setAdded(false);
  }, [slug]);

  if (loading && !product) return <p className="muted">Loading…</p>;
  if (error) {
    return (
      <div className="empty">
        <p>{error.status === 404 ? 'This product is no longer available.' : error.message}</p>
        <Link to="/shop" className="button">Back to shop</Link>
      </div>
    );
  }

  const inCart = cart.items[product.id] || 0;
  const available = product.stock - inCart;

  function addToCart(event) {
    event.preventDefault();
    cart.add(product.id, Math.max(1, Math.min(qty, available)));
    setAdded(true);
    setQty(1);
  }

  return (
    <>
      <p className="breadcrumb">
        <Link to="/shop">Shop</Link>
        {product.category_slug && <> / <Link to={`/shop?category=${product.category_slug}`}>{product.category_name}</Link></>}
      </p>
      <div className="product-page">
        <div className="product-image large"><ProductImage product={product} /></div>
        <div>
          <h1>{product.name}</h1>
          <p className="product-price">
            <span className="price">{money(product.price)}</span>
            {product.unit && <span className="muted"> / {product.unit}</span>}
          </p>

          {product.stock < 1 && <p><span className="tag tag-grey">Out of stock</span></p>}
          {product.stock > 0 && product.stock <= 5 && <p><span className="tag tag-amber">Only {product.stock} left</span></p>}

          {product.stock > 0 && (available > 0 ? (
            <form className="add-form" onSubmit={addToCart}>
              <label>
                Quantity
                <input type="number" min="1" max={available} value={qty}
                  onChange={(e) => setQty(Number(e.target.value) || 1)} />
              </label>
              <button type="submit" className="button">Add to cart</button>
            </form>
          ) : (
            <p className="muted">All available stock is already in your cart.</p>
          ))}

          {added && (
            <p className="alert alert-success">
              Added to your cart. <Link to="/cart">View cart</Link>
            </p>
          )}

          {product.description && <p className="description">{product.description}</p>}
        </div>
      </div>
    </>
  );
}
