import { useEffect, useState } from 'react';
import { Link } from 'react-router';
import { api } from '../api.js';
import { useAccount, useCart, useStore } from '../context.jsx';
import { ProductImage } from '../components/ProductCard.jsx';

// Prices the browser's cart on the server. If the server had to change it (item sold out,
// less stock than requested) the saved cart is updated to match and `changed` is set.
export function usePricedCart() {
  const cart = useCart();
  const [priced, setPriced] = useState(null);
  const [error, setError] = useState(null);
  const [changed, setChanged] = useState(false);
  const key = JSON.stringify(cart.items);

  useEffect(() => {
    let cancelled = false;
    api('/cart', { method: 'POST', body: { items: cart.list } })
      .then((result) => {
        if (cancelled) return;
        setError(null);
        setPriced(result);
        if (result.adjusted) {
          setChanged(true);
          cart.sync(result.lines);
        }
      })
      .catch((err) => !cancelled && setError(err));
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return { priced, error, changed };
}

export function Totals({ cart }) {
  const { money } = useStore();
  return (
    <dl className="totals">
      <div><dt>Subtotal</dt><dd>{money(cart.subtotal)}</dd></div>
      <div><dt>Delivery</dt><dd>{cart.shipping > 0 ? money(cart.shipping) : 'Free'}</dd></div>
      <div className="total"><dt>Total</dt><dd>{money(cart.total)}</dd></div>
    </dl>
  );
}

export default function Cart() {
  const { money } = useStore();
  const cart = useCart();
  const { customer } = useAccount();
  const { priced, error, changed } = usePricedCart();

  if (error) return <p className="alert alert-error">{error.message}</p>;
  if (!priced) return <p className="muted">Loading…</p>;

  if (priced.lines.length === 0) {
    return (
      <div className="empty">
        <h1>Your cart is empty</h1>
        {changed && <p>The items in your cart are no longer available.</p>}
        <Link to="/shop" className="button">Browse products</Link>
      </div>
    );
  }

  return (
    <>
      <h1>Your cart</h1>
      {changed && <p className="alert alert-warning">Your cart was updated because some items are no longer available in the quantity you chose.</p>}
      <div className="split">
        <div className="card">
          {priced.lines.map(({ product, qty, total }) => (
            <div className="cart-line" key={product.id}>
              <Link to={`/product/${product.slug}`} className="product-image thumb"><ProductImage product={product} /></Link>
              <div className="cart-line-info">
                <Link to={`/product/${product.slug}`}><strong>{product.name}</strong></Link>
                <div className="muted">{money(product.price)}{product.unit && ` / ${product.unit}`}</div>
                <button type="button" className="link-button" onClick={() => cart.setQty(product.id, 0)}>Remove</button>
              </div>
              <input type="number" min="1" max={product.stock} value={cart.items[product.id] ?? qty} aria-label={`Quantity of ${product.name}`}
                onChange={(e) => cart.setQty(product.id, Math.max(1, Math.min(Number(e.target.value) || 1, product.stock)))} />
              <strong className="cart-line-total">{money(total)}</strong>
            </div>
          ))}
        </div>
        <aside className="card summary">
          <h2>Order summary</h2>
          <Totals cart={priced} />
          <Link to="/checkout" className="button button-block">{customer ? 'Checkout' : 'Sign in to checkout'}</Link>
          <Link to="/shop" className="summary-link">Continue shopping</Link>
        </aside>
      </div>
    </>
  );
}
