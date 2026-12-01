import { useState } from 'react';
import { api, useLoad } from '../api.js';
import { useStore } from '../context.jsx';

export default function Categories() {
  const store = useStore();
  const { data: categories, error, reload } = useLoad('/admin/categories');
  const [name, setName] = useState('');
  const [editing, setEditing] = useState(null); // { id, name }
  const [actionError, setActionError] = useState(null);

  // Runs a change, then refreshes this list and the storefront's category menu
  async function run(request) {
    setActionError(null);
    try {
      await request();
      reload();
      store.reload();
      return true;
    } catch (err) {
      setActionError(err.message);
      return false;
    }
  }

  async function add(event) {
    event.preventDefault();
    if (await run(() => api('/admin/categories', { method: 'POST', body: { name } }))) setName('');
  }

  async function save(event) {
    event.preventDefault();
    if (await run(() => api(`/admin/categories/${editing.id}`, { method: 'PUT', body: { name: editing.name } }))) setEditing(null);
  }

  function remove(category) {
    const warning = category.product_count
      ? `Delete "${category.name}"? Its ${category.product_count} product(s) will be kept without a category.`
      : `Delete "${category.name}"?`;
    if (window.confirm(warning)) run(() => api(`/admin/categories/${category.id}`, { method: 'DELETE' }));
  }

  return (
    <>
      <h1>Categories</h1>
      {(error || actionError) && <p className="alert alert-error">{error?.message || actionError}</p>}

      <form className="inline-form" onSubmit={add}>
        <input placeholder="New category name" aria-label="New category name" value={name} onChange={(e) => setName(e.target.value)} required />
        <button type="submit" className="button">Add category</button>
      </form>

      {!categories && !error && <p className="muted">Loading…</p>}
      {categories && categories.length === 0 && <p className="muted">No categories yet.</p>}
      {categories && categories.length > 0 && (
        <div className="card table-wrap">
          <table>
            <thead><tr><th>Name</th><th className="num">Products</th><th></th></tr></thead>
            <tbody>
              {categories.map((c) => (
                <tr key={c.id}>
                  <td>
                    {editing?.id === c.id ? (
                      <form className="inline-form" onSubmit={save}>
                        <input autoFocus aria-label="Category name" value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} required />
                        <button type="submit" className="button">Save</button>
                        <button type="button" className="button button-outline" onClick={() => setEditing(null)}>Cancel</button>
                      </form>
                    ) : c.name}
                  </td>
                  <td className="num">{c.product_count}</td>
                  <td className="actions">
                    <button type="button" className="link-button" onClick={() => setEditing({ id: c.id, name: c.name })}>Rename</button>
                    <button type="button" className="link-button danger" onClick={() => remove(c)}>Delete</button>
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
