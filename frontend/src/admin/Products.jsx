import { useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import CloseIcon from '@mui/icons-material/Close';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import { useLoad, useMoney } from '../hooks.js';
import { categoryTree, discountOf, flatCategories } from '../utils/format.js';
import { getStore } from '../services/storeService.js';
import { currentStore, storeLabel, STORES, switchAdminStore } from '../site.js';
import { deleteProduct, fetchAdminProduct, fetchAdminProducts, saveProduct, setProductApproval } from '../slices/adminProductSlice.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { askText, confirmAction, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useTable } from './tableTools.jsx';
import { brand } from '../brand.js';

// "Seeds › Vegetable Seeds" for a product in a subcategory
// "Seeds › Field Crops › Paddy": the product's category with the ones above it
const categoryPath = (p) => [p.top_category_name, p.parent_category_name, p.category_name].filter(Boolean).join(' › ');

// The "Show" filter above the product table
const STATUS_FILTERS = {
  all: { label: 'All products', keep: () => true },
  active: { label: 'On sale', keep: (p) => !!p.active },
  hidden: { label: 'Hidden', keep: (p) => !p.active },
  featured: { label: 'Featured', keep: (p) => !!p.featured },
  low: { label: 'Low stock (5 or fewer)', keep: (p) => p.stock <= 5 },
  pending: { label: 'Waiting for approval', keep: (p) => p.approval === 'pending' },
  rejected: { label: 'Rejected', keep: (p) => p.approval === 'rejected' },
  sellers: { label: "Sellers' products", keep: (p) => !!p.seller_id },
  own: { label: "The store's own", keep: (p) => !p.seller_id },
};

export const BackLink =({ to, children }) => (
  <Button component={RouterLink} to={to} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, ml: -0.5 }}>{children}</Button>
);

export function ProductList() {
  const dispatch = useDispatch();
  const money = useMoney();
  const { data: products, error } = useLoad(fetchAdminProducts, (state) => state.adminProducts.list);
  const [actionError, setActionError] = useState(null);
  const [category, setCategory] = useState('all');
  const [params] = useSearchParams();
  // ?show=pending opens the list on the products waiting for approval
  const [status, setStatus] = useState(() => (STATUS_FILTERS[params.get('show')] ? params.get('show') : 'all'));
  const table = useTable(products, {
    text: (p) => `${p.name} ${p.unit} ${p.brand || ''} ${p.seller_name || ''} ${categoryPath(p) || ''}`,
    keep: (p) => (category === 'all' || (category === 'none' ? !p.category_name : categoryPath(p) === category)) && STATUS_FILTERS[status].keep(p),
    resetOn: `${category}|${status}`,
  });
  // The categories that actually have products, for the filter
  const categoryNames = useMemo(() => [...new Set((products || []).map(categoryPath).filter(Boolean))].sort(), [products]);
  const clearFilters = () => { table.setQuery(''); setCategory('all'); setStatus('all'); };

  async function decide(product, approval) {
    let note = '';
    if (approval === 'rejected') {
      note = await askText({ title: `Reject "${product.name}"?`, label: 'Tell the seller what to change', confirmText: 'Reject product' });
      if (note === null) return;
    }
    setActionError(null);
    try {
      await dispatch(setProductApproval({ id: product.id, approval, note })).unwrap();
      notifySuccess(approval === 'approved' ? 'Product approved: it is now in the store' : 'Product rejected');
    } catch (err) {
      setActionError(err.message);
    }
  }

  async function remove(product) {
    if (!(await confirmAction({ title: 'Delete this product?', text: `"${product.name}" will be removed from the store. This cannot be undone.` }))) return;
    setActionError(null);
    try {
      await dispatch(deleteProduct(product.id)).unwrap();
      notifySuccess('Product deleted');
    } catch (err) {
      setActionError(err.message);
    }
  }

  return (
    <>
      <PageHeader title="Products" subtitle={products ? `${products.length} in the catalogue, ${products.filter((p) => p.active).length} on sale` : undefined} action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      {(error || actionError) && <ErrorAlert>{error?.message || actionError}</ErrorAlert>}
      {!products && !error && <Loading />}
      {products && products.length === 0 && <AdminEmpty title="No products yet" text="Add your first product to start selling." action={<Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>} />}
      {products && products.length > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search products…">
            <TextField select name="filter_category" label="Category" value={category} onChange={(event) => setCategory(event.target.value)} fullWidth={false}>
              <MenuItem value="all">All categories</MenuItem>
              {categoryNames.map((name) => <MenuItem key={name} value={name}>{name}</MenuItem>)}
              <MenuItem value="none">No category</MenuItem>
            </TextField>
            <TextField select name="filter_status" label="Show" value={status} onChange={(event) => setStatus(event.target.value)} fullWidth={false}>
              {Object.entries(STATUS_FILTERS).map(([key, filter]) => <MenuItem key={key} value={key}>{filter.label}</MenuItem>)}
            </TextField>
          </TableToolbar>
          {table.filtered.length === 0 && <NoMatches onClear={clearFilters} />}
          {table.filtered.length > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Product</TableCell><TableCell>Category</TableCell><TableCell align="right">Price</TableCell>
                <TableCell align="right">Stock</TableCell><TableCell>Status</TableCell><TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {table.visible.map((p) => (
                <TableRow key={p.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 200 }}>
                      <Box sx={{ width: 52, aspectRatio: '4 / 3', borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}><ProductImage product={p} /></Box>
                      <Box>
                        <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 600 }}>{p.name}</Link>
                        {p.unit && <Typography variant="body2" color="text.secondary">{p.unit}</Typography>}
                        {p.seller_name && <Typography variant="body2" data-seller sx={{ color: 'info.dark', fontWeight: 500 }}>Sold by {p.seller_name}</Typography>}
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>{categoryPath(p) || <Typography component="span" color="text.secondary">None</Typography>}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {money(p.price)}
                    {discountOf(p) > 0 && <Typography variant="body2" sx={{ color: '#c2410c', fontWeight: 600 }}>{discountOf(p)}% off {money(p.mrp)}</Typography>}
                  </TableCell>
                  <TableCell align="right">
                    {p.stock === 0 ? <Chip size="small" color="error" label="Sold out" />
                      : p.stock <= 5 ? <Chip size="small" color="warning" variant="outlined" label={`${p.stock} left`} />
                        : <Box component="span" sx={{ fontWeight: 600 }}>{p.stock}</Box>}
                  </TableCell>
                  <TableCell>
                    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }} data-approval={p.approval}>
                      {p.approval === 'pending' && <Chip size="small" color="warning" label="Waiting for approval" />}
                      {p.approval === 'rejected' && <Tooltip title={p.approval_note}><Chip size="small" color="error" variant="outlined" label="Rejected" /></Tooltip>}
                      {p.approval === 'approved' && (p.active ? <Chip size="small" color="success" variant="outlined" label="On sale" /> : <Chip size="small" label="Hidden" />)}
                      {p.featured ? <Chip size="small" color="warning" label="Featured" /> : null}
                    </Stack>
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {p.approval === 'pending' && (
                      <>
                        <Button size="small" variant="contained" onClick={() => decide(p, 'approved')} sx={{ mr: 0.75 }}>Approve</Button>
                        <Button size="small" color="error" onClick={() => decide(p, 'rejected')}>Reject</Button>
                      </>
                    )}
                    {p.approval === 'rejected' && <Button size="small" onClick={() => decide(p, 'approved')}>Approve after all</Button>}
                    <Tooltip title="Edit"><IconButton component={RouterLink} to={`/products/${p.id}`} aria-label={`Edit ${p.name}`}><EditOutlinedIcon /></IconButton></Tooltip>
                    <Tooltip title="Delete"><IconButton color="error" aria-label={`Delete ${p.name}`} onClick={() => remove(p)}><DeleteOutlinedIcon /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          )}
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

// `store` is the shop it is sold in. The seller form lets the seller choose it; in the admin
// panel a new product goes to the shop being managed.
export const EMPTY = { store: 'agro', name: '', category_id: '', unit: '', price: '', stock: '0', description: '', featured: false, active: true, images: [], tax_rate: '', hsn: '', brand: '', mrp: '', weight: '', variants: [] };
const MAX_PHOTOS = 8;
const MAX_SIZES = 10;
const money2 = (minor) => (minor === null || minor === undefined ? '' : (minor / 100).toFixed(2));
const EMPTY_SIZE = { label: '', price: '', mrp: '', stock: '0', weight: '' };

// The pack sizes of a product (50 g / 100 g / 250 g), each with its own price, MRP, stock and
// weight. Shoppers choose one on the product's page; lists show "From" the lowest price.
function SizesEditor({ sizes, onChange, currency, error }) {
  const set = (index, key, value) => onChange(sizes.map((size, i) => (i === index ? { ...size, [key]: value } : size)));
  const cell = (index, key, label, props = {}) => (
    <TextField size="small" label={label} value={sizes[index][key]} onChange={(e) => set(index, key, e.target.value)} {...props} />
  );
  return (
    <Box data-sizes-editor>
      <Stack spacing={1.25}>
        {sizes.map((size, index) => (
          <Box key={size.key} data-size-row sx={{ display: 'grid', gap: 1, alignItems: 'center', gridTemplateColumns: { xs: '1fr 1fr', sm: '1.2fr 1fr 1fr .8fr .9fr auto' } }}>
            {cell(index, 'label', 'Size', { placeholder: 'e.g. 100 g', required: true })}
            {cell(index, 'price', `Price (${currency})`, { required: true, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
            {cell(index, 'mrp', `MRP (${currency})`, { placeholder: 'Optional', slotProps: { htmlInput: { inputMode: 'decimal' } } })}
            {cell(index, 'stock', 'Stock', { slotProps: { htmlInput: { inputMode: 'numeric' } } })}
            {cell(index, 'weight', 'Weight (g)', { placeholder: 'Optional', slotProps: { htmlInput: { inputMode: 'numeric' } } })}
            <IconButton aria-label={`Remove size ${size.label || index + 1}`} onClick={() => onChange(sizes.filter((_, i) => i !== index))} disabled={sizes.length === 1}><CloseIcon /></IconButton>
          </Box>
        ))}
      </Stack>
      {error && <Typography variant="body2" color="error" sx={{ mt: 1 }} data-sizes-error>{error}</Typography>}
      {sizes.length < MAX_SIZES && (
        <Button startIcon={<AddIcon />} onClick={() => onChange([...sizes, { ...EMPTY_SIZE, key: Math.random() }])} sx={{ mt: 1, ml: -0.75 }}>Add a size</Button>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Shoppers pick a size on the product's page. Lists show the lowest price as "From". The weight is used for the courier charge.
      </Typography>
    </Box>
  );
}

// What the product form starts from when a saved product is opened
export const formValues = (product) => ({
  ...product,
  category_id: product.category_id || '',
  price: (product.price / 100).toFixed(2),
  stock: String(product.stock),
  tax_rate: product.tax_rate === null || product.tax_rate === undefined ? '' : String(product.tax_rate),
  hsn: product.hsn || '',
  brand: product.brand || '',
  weight: product.weight ? String(product.weight) : '',
  mrp: product.mrp ? (product.mrp / 100).toFixed(2) : '',
  variants: (product.variants || []).map((size) => ({
    key: size.id, id: size.id, label: size.label, price: money2(size.price), mrp: money2(size.mrp), stock: String(size.stock), weight: size.weight ? String(size.weight) : '',
  })),
  featured: !!product.featured,
  active: !!product.active,
});

export function NewProduct() {
  return <ProductForm initial={EMPTY} />;
}

export function EditProduct() {
  const { id } = useParams();
  const { data: product, error, loading } = useLoad(fetchAdminProduct, (state) => state.adminProducts.detail, id);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  // Wait for the fresh copy so the form never starts from out-of-date values
  if (!product || loading) return <Loading />;

  // Its categories, brands and settings are the other shop's: edit it with the panel on that shop
  if (product.store && product.store !== currentStore()) {
    return (
      <>
        <BackLink to="/products">Products</BackLink>
        <PageHeader title={product.name} />
        <Alert severity="info" action={<Button color="inherit" onClick={() => switchAdminStore(product.store, `/products/${product.id}`)}>Switch to {storeLabel(product.store)}</Button>}>
          This product is sold in the {storeLabel(product.store)} shop. Switch to that shop to edit it.
        </Alert>
      </>
    );
  }

  return <ProductForm key={id} id={id} initial={formValues(product)} />;
}

// The add / edit form. In the admin panel it saves through the admin and returns to the admin's
// product list; the seller panel passes its own `save` and `listPath`, and `seller` to leave
// out what only the store decides.
export function ProductForm({ id, initial, save, listPath = '/products', seller = false }) {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { currency, tax_enabled: taxOn, tax_rate: storeRate, tax_label: taxLabel = 'Tax', tax_rates: taxRates = [] } = useSelector((state) => state.store.settings);
  // The rates from Tax config. A rate this product already has stays on offer even if it
  // has since been taken off that list.
  const rateChoices = initial.tax_rate !== '' && !taxRates.some((entry) => String(entry.rate) === initial.tax_rate)
    ? [...taxRates, { name: `${taxLabel} ${initial.tax_rate}%`, rate: Number(initial.tax_rate) }].sort((x, y) => x.rate - y.rate)
    : taxRates;
  const [form, setForm] = useState(initial);
  // The categories and brands of the shop the product is sold in. In the admin panel that is the
  // shop being managed; a seller chooses the shop, and its categories are fetched for it.
  const managed = useSelector((state) => state.store);
  const [chosenShop, setChosenShop] = useState(null);
  const shopStore = seller ? form.store || 'agro' : currentStore();
  useEffect(() => {
    if (!seller) return undefined;
    let live = true;
    setChosenShop(null);
    getStore(shopStore).then((data) => { if (live) setChosenShop(data); }).catch(() => { if (live) setChosenShop({ categories: [], brands: [] }); });
    return () => { live = false; };
  }, [seller, shopStore]);
  const shop = seller ? chosenShop || { categories: [], brands: [] } : managed;
  const categories = useMemo(() => categoryTree(shop.categories || []), [shop.categories]);
  const knownBrands = [...new Set((shop.brands || []).map((brand) => brand.name))].sort((a, b) => a.localeCompare(b));
  // The product's photos in the order they will be shown; the first is the main one.
  // A saved photo has a `name`, one just chosen has its `file`. `url` is what to show.
  const [photos, setPhotos] = useState(() => (initial.images || []).map((name) => ({ key: name, name, url: `/uploads/${name}` })));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    // Each shop has its own categories, so moving to another shop starts the category afresh
    if (name === 'store') {
      setForm({ ...form, store: value, category_id: '' });
      if (errors.store || errors.category_id) setErrors({ ...errors, store: undefined, category_id: undefined });
      return;
    }
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
    // A field that is being corrected stops showing its old error
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});

    const body = new FormData();
    for (const key of ['name', 'category_id', 'unit', 'price', 'stock', 'description', 'tax_rate', 'hsn', 'brand', 'mrp', 'weight']) body.append(key, form[key]);
    if (seller) body.append('store', shopStore);
    // Pack sizes, when the product is sold in them (an empty list sells it as one)
    body.append('variants', JSON.stringify(sized ? form.variants.map(({ key, ...size }) => size) : []));
    body.append('featured', form.featured ? '1' : '0');
    body.append('active', form.active ? '1' : '0');
    // The order to keep: saved photos by name, new ones by their place among the files sent
    const added = photos.filter((photo) => photo.file);
    body.append('order', JSON.stringify(photos.map((photo) => (photo.file ? `new:${added.indexOf(photo)}` : photo.name))));
    // The files go last so the server has read every other field before them
    for (const photo of added) body.append('images', photo.file);

    try {
      await (save ? save({ id, form: body }) : dispatch(saveProduct({ id, form: body })).unwrap());
      navigate(listPath);
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name]} {...props} />
  );
  // Sold in pack sizes: the sizes take over the price, MRP, stock, unit and weight
  const sized = form.variants.length > 0;
  const setSized = (on) => setForm({ ...form, variants: on ? [{ ...EMPTY_SIZE, key: Math.random(), label: form.unit, price: form.price, mrp: form.mrp, stock: form.stock, weight: form.weight }] : [] });
  // The offer as it will be shown, worked out from what is typed
  const offer = discountOf({ price: Number(form.price) || 0, mrp: Number(form.mrp) || 0 });

  function addPhotos(event) {
    const room = MAX_PHOTOS - photos.length;
    const chosen = [...event.target.files].slice(0, room).map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, url: URL.createObjectURL(file) }));
    setPhotos([...photos, ...chosen]);
    event.target.value = ''; // so the same file can be chosen again after removing it
  }
  const removePhoto = (key) => setPhotos(photos.filter((photo) => photo.key !== key));
  const makeMain = (key) => setPhotos([photos.find((photo) => photo.key === key), ...photos.filter((photo) => photo.key !== key)]);
  const photoError = errors.images || errors.image;

  return (
    <>
      <BackLink to={listPath}>{seller ? 'My products' : 'Products'}</BackLink>
      <PageHeader title={id ? 'Edit product' : 'Add product'} subtitle={seller ? undefined : `In the ${storeLabel(shopStore)} shop`} />
      <Panel component="form" onSubmit={submit} noValidate sx={{ maxWidth: 760 }}>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
          {seller && field('store', 'Shop', {
            select: true, className: 'wide', 'data-product-store': true,
            helperText: errors.store || (id ? 'Moving it to the other shop sends it back for approval.' : 'Where shoppers will find it'),
            children: STORES.map((store) => <MenuItem key={store.id} value={store.id}>{store.name} — {store.description}</MenuItem>),
          })}
          {field('name', 'Name', { required: true, className: 'wide' })}
          {field('category_id', 'Category', {
            select: true, helperText: errors.category_id || 'The most exact one that fits. The product also shows under everything above it.',
            children: [
              <MenuItem key="none" value=""><em>No category</em></MenuItem>,
              ...flatCategories(categories).map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2.5, fontWeight: c.depth === 0 ? 700 : c.children.length ? 600 : 400 }}>{c.depth === 0 ? c.name : c.path}</MenuItem>
              )),
            ],
          })}
          {field('brand', 'Brand', {
            placeholder: 'e.g. Syngenta', helperText: errors.brand || 'Shoppers can browse and filter by brand',
            slotProps: { htmlInput: { list: 'known-brands', autoComplete: 'off' } },
          })}
          {/* Brands already in use, offered while typing so the same brand is always spelt the same */}
          <datalist id="known-brands">{knownBrands.map((name) => <option key={name} value={name} />)}</datalist>
          <Box className="wide" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'action.hover' }}>
            <FormControlLabel label={<><b>Sold in pack sizes</b> <Typography component="span" variant="body2" color="text.secondary">(e.g. 50 g, 100 g, 250 g at different prices)</Typography></>}
              control={<Switch checked={sized} onChange={(e) => setSized(e.target.checked)} data-sized-switch />} />
            {sized && <Box sx={{ mt: 1.5 }}><SizesEditor sizes={form.variants} onChange={(variants) => { setForm({ ...form, variants }); if (errors.variants) setErrors({ ...errors, variants: undefined }); }} currency={currency} error={errors.variants} /></Box>}
          </Box>
          {!sized && field('unit', 'Sold as', { placeholder: 'e.g. 25 kg bag' })}
          {!sized && field('price', `Selling price (${currency})`, { required: true, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {!sized && field('mrp', `MRP (${currency})`, {
            placeholder: 'Leave empty if not on offer', slotProps: { htmlInput: { inputMode: 'decimal' } },
            helperText: errors.mrp || (offer > 0 ? `Shown struck through, with "${offer}% OFF"` : 'The price before discount. Above the selling price, it shows as an offer.'),
          })}
          {!sized && field('stock', 'Stock', { required: true, slotProps: { htmlInput: { inputMode: 'numeric' } } })}
          {field('tax_rate', `${taxLabel} rate`, {
            select: true,
            helperText: errors.tax_rate || (taxOn ? 'The rates are set up in Tax config' : 'Tax is switched off in Tax config, so this is not charged yet'),
            slotProps: { select: { displayEmpty: true }, inputLabel: { shrink: true } },
            children: [
              <MenuItem key="usual" value="">Store's usual rate ({storeRate}%)</MenuItem>,
              ...rateChoices.map((entry) => <MenuItem key={entry.rate} value={String(entry.rate)}>{entry.name} ({entry.rate}%)</MenuItem>),
            ],
          })}
          {field('hsn', 'HSN code', { helperText: errors.hsn || 'Optional. Printed on the invoice.' })}
          {!sized && field('weight', 'Weight packed (grams)', { placeholder: 'e.g. 1200', helperText: errors.weight || 'Used to work out the courier charge. Leave empty to use the store\'s usual parcel weight.', slotProps: { htmlInput: { inputMode: 'numeric' } } })}
          {field('description', 'Description', { multiline: true, rows: 5, className: 'wide' })}

          <Box className="wide" data-photos={photos.length}>
            <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>Photos</Typography>
              <Typography variant="body2" color="text.secondary">{photos.length} of {MAX_PHOTOS}</Typography>
            </Stack>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))' }}>
              {photos.map((photo, index) => (
                <Box key={photo.key} data-photo={photo.name || 'new'}
                  sx={{ position: 'relative', aspectRatio: '4 / 3', borderRadius: 2.5, overflow: 'hidden', bgcolor: brand.photoBg, border: '2px solid', borderColor: index === 0 ? 'primary.main' : 'divider',
                    '& .photo-tools': { opacity: { md: 0 }, transition: 'opacity .2s' }, '&:hover .photo-tools, &:focus-within .photo-tools': { opacity: 1 } }}>
                  <Box component="img" src={photo.url} alt="" sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
                  {index === 0 && <Chip size="small" color="primary" label="Main photo" sx={{ position: 'absolute', left: 6, top: 6, fontWeight: 700 }} />}
                  <Stack className="photo-tools" direction="row" spacing={0.5} sx={{ position: 'absolute', right: 6, top: 6 }}>
                    {index > 0 && (
                      <Tooltip title="Make this the main photo">
                        <IconButton size="small" aria-label="Make this the main photo" onClick={() => makeMain(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'secondary.main' } }}><StarBorderIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Remove photo">
                      <IconButton size="small" aria-label="Remove photo" onClick={() => removePhoto(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'error.main' } }}><CloseIcon fontSize="small" /></IconButton>
                    </Tooltip>
                  </Stack>
                </Box>
              ))}
              {photos.length < MAX_PHOTOS && (
                <ButtonBase component="label" data-add-photos
                  sx={{ aspectRatio: '4 / 3', borderRadius: 2.5, border: '2px dashed', borderColor: photoError ? 'error.main' : '#c5ccd6', color: 'text.secondary', flexDirection: 'column', gap: 0.5, fontWeight: 600, fontSize: '.9rem',
                    transition: 'border-color .2s, background-color .2s, color .2s', '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: `rgba(${brand.rgb.primary},.05)` } }}>
                  <AddPhotoAlternateOutlinedIcon />
                  {photos.length ? 'Add more' : 'Add photos'}
                  <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} />
                </ButtonBase>
              )}
            </Box>
            <Typography variant="body2" color={photoError ? 'error' : 'text.secondary'} sx={{ mt: 1 }}>
              {photoError || `Up to ${MAX_PHOTOS} photos, JPG, PNG or WebP, 4 MB each. The main photo is the one shown in lists; shoppers can swipe through the rest.`}
            </Typography>
          </Box>

          <Stack className="wide">
            <FormControlLabel label="Visible in the store" control={<Switch name="active" checked={form.active} onChange={update} />} />
            {!seller && <FormControlLabel label="Feature on the home page" control={<Switch name="featured" checked={form.featured} onChange={update} />} />}
          </Stack>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
          <Button type="submit" variant="contained" size="large" disabled={busy}>{id ? 'Save changes' : 'Add product'}</Button>
          <Button component={RouterLink} to={listPath} size="large">Cancel</Button>
        </Stack>
      </Panel>
    </>
  );
}
