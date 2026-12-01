import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { api, useLoad } from '../api.js';
import { useStore } from '../context.jsx';
import { ProductImage } from '../components/ProductCard.jsx';

export function ProductList() {
  const { money } = useStore();
  const { data: products, error, reload } = useLoad('/admin/products');
  const [actionError, setActionError] = useState(null);

  async function remove(product) {
    if (!window.confirm(`Delete "${product.name}"? This cannot be undone.`)) return;
    try {
      await api(`/admin/products/${product.id}`, { method: 'DELETE' });
      reload();
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <>
      <div className="section-head">
        <h1>Products</h1>
        <Link to="/admin/products/new" className="button">Add product</Link>
      </div>
      {(error || actionError) && <p className="alert alert-error">{error?.message || actionError}</p>}
      {!products && !error && <p className="muted">Loading…</p>}
      {products && products.length === 0 && <p className="muted">No products yet. Add your first product to start selling.</p>}
      {products && products.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead>
              <tr><th></th><th>Product</th><th>Category</th><th className="num">Price</th><th className="num">Stock</th><th>Status</th><th></th></tr>
            </thead>
            <tbody>
              {products.map((p) => (
                <tr key={p.id}>
                  <td><div className="product-image thumb small-thumb"><ProductImage product={p} /></div></td>
                  <td>
                    <Link to={`/admin/products/${p.id}`}><strong>{p.name}</strong></Link>
                    {p.unit && <div className="muted small">{p.unit}</div>}
                  </td>
                  <td>{p.category_name || <span className="muted">None</span>}</td>
                  <td className="num">{money(p.price)}</td>
                  <td className="num">{p.stock}</td>
                  <td>
                    {p.active ? <span className="tag tag-green">On sale</span> : <span className="tag tag-grey">Hidden</span>}
                    {p.featured ? <span className="tag tag-amber">Featured</span> : null}
                  </td>
                  <td className="actions">
                    <Link to={`/admin/products/${p.id}`}>Edit</Link>
                    <button type="button" className="link-button danger" onClick={() => remove(p)}>Delete</button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}

const EMPTY = { name: '', category_id: '', unit: '', price: '', stock: '0', description: '', featured: false, active: true, image: null };

export function ProductForm() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { settings, categories } = useStore();
  const [form, setForm] = useState(id ? null : EMPTY);
  const [file, setFile] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!id) return;
    api(`/admin/products/${id}`)
      .then((p) => setForm({
        ...p,
        category_id: p.category_id || '',
        price: (p.price / 100).toFixed(2),
        stock: String(p.stock),
        featured: !!p.featured,
        active: !!p.active,
      }))
      .catch((err) => setError(err.message));
  }, [id]);

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});

    const body = new FormData();
    for (const key of ['name', 'category_id', 'unit', 'price', 'stock', 'description']) body.append(key, form[key]);
    body.append('featured', form.featured ? '1' : '0');
    body.append('active', form.active ? '1' : '0');
    if (removeImage) body.append('remove_image', '1');
    // The file goes last so the server has read every other field before it
    if (file) body.append('image', file);

    try {
      await api(id ? `/admin/products/${id}` : '/admin/products', { method: id ? 'PUT' : 'POST', body });
      navigate('/admin/products');
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  if (!form) return error ? <p className="alert alert-error">{error}</p> : <p className="muted">Loading…</p>;

  const fieldError = (name) => errors[name] && <span className="field-error">{errors[name]}</span>;

  return (
    <>
      <p className="breadcrumb"><Link to="/admin/products">Products</Link></p>
      <h1>{id ? 'Edit product' : 'Add product'}</h1>
      <form className="card form pad narrow-form" onSubmit={submit} noValidate>
        {error && <p className="alert alert-error">{error}</p>}
        <label>
          Name
          <input name="name" value={form.name} onChange={update} required />
          {fieldError('name')}
        </label>
        <div className="form-row">
          <label>
            Category
            <select name="category_id" value={form.category_id} onChange={update}>
              <option value="">No category</option>
              {categories.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
            {fieldError('category_id')}
          </label>
          <label>
            Sold as <span className="muted">(e.g. 25 kg bag)</span>
            <input name="unit" value={form.unit} onChange={update} />
          </label>
        </div>
        <div className="form-row">
          <label>
            Price ({settings.currency})
            <input name="price" inputMode="decimal" value={form.price} onChange={update} required />
            {fieldError('price')}
          </label>
          <label>
            Stock
            <input name="stock" inputMode="numeric" value={form.stock} onChange={update} required />
            {fieldError('stock')}
          </label>
        </div>
        <label>
          Description
          <textarea name="description" rows="5" value={form.description} onChange={update} />
        </label>
        <label>
          Photo <span className="muted">(JPG, PNG or WebP, up to 4 MB)</span>
          <input type="file" accept="image/jpeg,image/png,image/webp" onChange={(e) => setFile(e.target.files[0] || null)} />
          {fieldError('image')}
        </label>
        {form.image && !file && (
          <div className="current-image">
            <img src={`/uploads/${form.image}`} alt="" />
            <label className="check">
              <input type="checkbox" checked={removeImage} onChange={(e) => setRemoveImage(e.target.checked)} /> Remove current photo
            </label>
          </div>
        )}
        <label className="check">
          <input type="checkbox" name="active" checked={form.active} onChange={update} /> Visible in the store
        </label>
        <label className="check">
          <input type="checkbox" name="featured" checked={form.featured} onChange={update} /> Feature on the home page
        </label>
        <div className="button-row">
          <button type="submit" className="button" disabled={busy}>{id ? 'Save changes' : 'Add product'}</button>
          <Link to="/admin/products" className="button button-outline">Cancel</Link>
        </div>
      </form>
    </>
  );
}
