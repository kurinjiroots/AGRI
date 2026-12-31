// Products in the admin panel. Sellers add and edit products in the seller panel (the shop's own
// ones too, signed in with the house account); here the store approves or rejects them, switches
// them on and off and chooses which are featured, and can change a product's price, stock and photos
// (StoreChange.jsx), choosing which photos the website shows. Nothing is deleted: a switched-off
// product leaves the shop but stays for the order records.
import { Fragment, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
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
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import StarIcon from '@mui/icons-material/Star';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { categoryTree, discountOf, flatCategories, formatWeight } from '../utils/format.js';
import { siteUrl, storeLabel } from '../site.js';
import { fetchAdminProduct, setProductActive, setProductApproval, setProductFeatured, setProductFreeDelivery } from '../slices/adminProductSlice.js';
import { fetchAdminCategories } from '../slices/adminCategorySlice.js';
import * as adminService from '../services/adminService.js';
import { ProductImage } from '../components/ProductCard.jsx';
import Description from '../components/Description.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { askText, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { PRODUCT_COLUMNS, productSizes } from './exportColumns.js';
import RemoveProducts from './RemoveProducts.jsx';
import StoreChange from './StoreChange.jsx';
import { brand } from '../brand.js';

// "Seeds › Field Crops › Paddy": the product's category with the ones above it
const categoryPath = (p) => [p.top_category_name, p.parent_category_name, p.category_name].filter(Boolean).join(' › ');

// Every product has its own tax rate, and a SKU and barcode (on each size, when it comes in sizes;
// the server makes them when left empty). Products from before may not have a rate yet.
const sizesOrSelf = (p) => (p.variants && p.variants.length ? p.variants : [p]);
export const missingCodes = (p) => sizesOrSelf(p).some((s) => !s.sku || !s.barcode);
export const missingRate = (p) => p.tax_rate === null || p.tax_rate === undefined;
const skusOf = (p) => sizesOrSelf(p).map((s) => s.sku).filter(Boolean);

// The "Show" filter above the product table (the server applies it: see Product.search)
const STATUS_FILTERS = {
  all: 'All products',
  incomplete: 'Needs a tax rate',
  active: 'Switched on',
  hidden: 'Switched off',
  featured: 'Featured',
  low: 'Low stock (5 or fewer)',
  pending: 'Waiting for approval',
  rejected: 'Rejected',
  sellers: "Sellers' products",
  own: "The shop's own",
};

export const BackLink = ({ to, children }) => (
  <Button component={RouterLink} to={to} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, ml: -0.5 }}>{children}</Button>
);

// The store's decisions on a product: approve or reject it, switch it on or off, feature it.
// `onDone` runs after each one (the list reloads; the product page is updated by the slice).
function useProductActions(onDone) {
  const dispatch = useDispatch();
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function run(action, message) {
    setError(null);
    setBusy(true);
    try {
      await dispatch(action).unwrap();
      if (onDone) onDone();
      notifySuccess(message);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function decide(product, approval) {
    let note = '';
    if (approval === 'rejected') {
      note = await askText({ title: `Reject "${product.name}"?`, label: product.seller_name ? 'Tell the seller what to change' : 'What needs changing', confirmText: 'Reject product' });
      if (note === null) return;
    }
    const approved = product.active ? 'Product approved: it is now in the shop' : 'Product approved. It is switched off, so switch it on to show it';
    await run(setProductApproval({ id: product.id, approval, note }), approval === 'approved' ? approved : 'Product rejected');
  }
  const switchOn = (product, on) => run(setProductActive({ id: product.id, active: on }), on ? `"${product.name}" is switched on` : `"${product.name}" is switched off: shoppers no longer see it`);
  const feature = (product, on) => run(setProductFeatured({ id: product.id, featured: on }), on ? `"${product.name}" is featured on the home page` : `"${product.name}" is no longer featured`);
  const freeDelivery = (product, on) => run(setProductFreeDelivery({ id: product.id, on }), on ? `"${product.name}" can be delivered free again` : `Delivery of "${product.name}" is now always charged`);
  return { decide, switchOn, feature, freeDelivery, busy, error };
}

function ProductStatus({ product: p }) {
  return (
    <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }} data-approval={p.approval} data-active={p.active ? 1 : 0}>
      {p.approval === 'pending' && <Chip size="small" color="warning" label="Waiting for approval" />}
      {p.approval === 'rejected' && <Tooltip title={p.approval_note}><Chip size="small" color="error" variant="outlined" label="Rejected" /></Tooltip>}
      {p.approval === 'approved' && p.active ? <Chip size="small" color="success" variant="outlined" label="On sale" /> : null}
      {!p.active && <Chip size="small" label="Switched off" />}
      {p.featured ? <Chip size="small" variant="outlined" label="Featured" /> : null}
      {p.no_free_delivery ? <Chip size="small" variant="outlined" label="No free delivery" data-no-free-delivery /> : null}
      {missingCodes(p) && <Chip size="small" color="warning" variant="outlined" label="No SKU or barcode" data-missing-codes />}
    </Stack>
  );
}

// Where products are added and edited, for the notes in the panel
const SellerPanelLink = ({ children = 'seller panel', path = '' }) => (
  <Link href={siteUrl('seller', path)} target="_blank" rel="noreferrer" sx={{ fontWeight: 600 }}>{children}</Link>
);

export function ProductList() {
  const money = useMoney();
  const taxLabel = useSelector((state) => state.store.settings.tax_label) || 'Tax';
  const [category, setCategory] = useState('all');
  const [params] = useSearchParams();
  // ?show=pending opens the list on the products waiting for approval
  const [status, setStatus] = useState(() => (STATUS_FILTERS[params.get('show')] ? params.get('show') : 'all'));
  // The server searches and filters the products and sends one page of them at a time
  const table = useServerTable(adminService.listProducts, { filters: { category: category === 'all' ? '' : category, show: status === 'all' ? '' : status } });
  const products = table.rows;
  const { error } = table;
  const actions = useProductActions(() => table.reload());
  // The categories that have products filed in them, for the filter
  const { data: categories } = useLoad(fetchAdminCategories, (state) => state.adminCategories.list);
  const categoryOptions = useMemo(() => flatCategories(categoryTree(categories || [])).filter((c) => c.product_count > 0), [categories]);
  const clearFilters = () => { table.setQuery(''); setCategory('all'); setStatus('all'); };
  // Deleting switched-off products for good, with their orders: { only: id } for one, { only: null } for all
  const [removing, setRemoving] = useState(null);

  return (
    <>
      <PageHeader title="Products" subtitle={products ? `${table.all} in the catalogue, ${table.data.on_sale} on sale` : undefined}
        action={products && table.data.switched_off > 0 ? (
          <Button variant="outlined" color="error" startIcon={<DeleteOutlineIcon />} onClick={() => setRemoving({ only: null })} data-remove-open>
            Delete switched-off products ({table.data.switched_off})
          </Button>
        ) : null} />
      <Alert severity="info" sx={{ mb: 2 }} data-products-note>
        Products are added and edited in the <SellerPanelLink />: sellers add their own, and the shop&rsquo;s own are added there with the house account (see Sellers).
        Here you approve them, switch them on or off and feature them. A product that is switched off leaves the shop but stays for the order records,
        until you delete it for good, with its orders (for test products and test orders).
      </Alert>
      <RemoveProducts open={!!removing} only={removing ? removing.only : null} onClose={() => setRemoving(null)} onDone={() => table.reload()} />
      {(error || actions.error) && <ErrorAlert>{error?.message || actions.error}</ErrorAlert>}
      {!products && !error && <Loading />}
      {products && table.all === 0 && (
        <AdminEmpty title="No products yet" text="Products are added in the seller panel. Once one is added, it waits here for your approval."
          action={<Button href={siteUrl('seller')} target="_blank" rel="noreferrer" variant="contained" endIcon={<OpenInNewIcon />}>Open the seller panel</Button>} />
      )}
      {products && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by name, SKU, barcode, brand, category or seller…"
            download={async () => ({ title: 'Products', subtitle: 'One row for each size', columns: PRODUCT_COLUMNS, rows: productSizes(await table.everyRow()) })}>
            <TextField select name="filter_category" label="Category" value={category} onChange={(event) => setCategory(event.target.value)} fullWidth={false}>
              <MenuItem value="all">All categories</MenuItem>
              {categoryOptions.map((c) => <MenuItem key={c.id} value={String(c.id)}>{c.path}</MenuItem>)}
              <MenuItem value="none">No category</MenuItem>
            </TextField>
            <TextField select name="filter_status" label="Show" value={status} onChange={(event) => setStatus(event.target.value)} fullWidth={false}>
              {Object.entries(STATUS_FILTERS).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={clearFilters} />}
          {table.total > 0 && (
          <Table>
            <TableHead>
              <TableRow>
                <TableCell>Product</TableCell><TableCell>Category</TableCell><TableCell align="right">Price</TableCell>
                <TableCell>{taxLabel}</TableCell><TableCell align="right">Stock</TableCell><TableCell>Status</TableCell><TableCell align="right">On</TableCell><TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {products.map((p) => (
                <TableRow key={p.id} hover data-product-row={p.id}>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 200 }}>
                      <Box sx={{ width: 52, aspectRatio: '4 / 3', borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}><ProductImage product={p} sizes="thumb" /></Box>
                      <Box>
                        <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 600 }}>{p.name}</Link>
                        {p.unit && <Typography variant="body2" color="text.secondary">{p.variants?.length > 1 ? `${p.variants.length} sizes, from ${p.unit}` : p.unit}</Typography>}
                        {skusOf(p).length > 0 && <Typography variant="body2" color="text.secondary" data-sku sx={{ fontSize: '.8rem' }}>SKU {skusOf(p).join(', ')}</Typography>}
                        {p.seller_name && <Typography variant="body2" data-seller sx={{ color: 'info.dark', fontWeight: 500 }}>Sold by {p.seller_name}</Typography>}
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell>{categoryPath(p) || <Typography component="span" color="text.secondary">None</Typography>}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {money(p.price)}
                    {discountOf(p) > 0 && <Typography variant="body2" color="text.secondary"><s>{money(p.mrp)}</s> · {discountOf(p)}% off</Typography>}
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }} data-tax-rate={p.tax_rate ?? ''}>
                    {missingRate(p) ? <Typography component="span" variant="body2" color="warning.dark">Not set</Typography> : `${p.tax_rate}%`}
                  </TableCell>
                  <TableCell align="right">
                    {p.stock === 0 ? <Chip size="small" color="error" label="Sold out" />
                      : p.stock <= 5 ? <Chip size="small" color="warning" variant="outlined" label={`${p.stock} left`} />
                        : <Box component="span" sx={{ fontWeight: 600 }}>{p.stock}</Box>}
                  </TableCell>
                  <TableCell><ProductStatus product={p} /></TableCell>
                  <TableCell align="right">
                    <Tooltip title={p.active ? 'Switched on. Click to switch it off' : 'Switched off. Click to switch it on'}>
                      <span>
                        <Switch checked={!!p.active} disabled={actions.busy} onChange={(event) => actions.switchOn(p, event.target.checked)}
                          slotProps={{ input: { 'aria-label': `${p.name}: switched on` } }} data-active-switch />
                      </span>
                    </Tooltip>
                  </TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {p.approval === 'pending' && (
                      <>
                        <Button size="small" variant="contained" onClick={() => actions.decide(p, 'approved')} disabled={actions.busy} sx={{ mr: 0.75 }}>Approve</Button>
                        <Button size="small" color="error" onClick={() => actions.decide(p, 'rejected')} disabled={actions.busy}>Reject</Button>
                      </>
                    )}
                    {p.approval === 'rejected' && <Button size="small" onClick={() => actions.decide(p, 'approved')} disabled={actions.busy}>Approve after all</Button>}
                    <Tooltip title={p.featured ? 'Featured on the home page. Click to stop featuring it' : 'Feature on the home page'}>
                      <span>
                        <IconButton aria-label={p.featured ? `Stop featuring ${p.name}` : `Feature ${p.name}`} aria-pressed={!!p.featured} disabled={actions.busy}
                          onClick={() => actions.feature(p, !p.featured)} sx={{ color: p.featured ? 'warning.main' : undefined }} data-featured-button>
                          {p.featured ? <StarIcon /> : <StarBorderIcon />}
                        </IconButton>
                      </span>
                    </Tooltip>
                    <Tooltip title="View"><IconButton component={RouterLink} to={`/products/${p.id}`} aria-label={`View ${p.name}`}><VisibilityOutlinedIcon /></IconButton></Tooltip>
                    {!p.active && (
                      <Tooltip title="Delete for good, with its orders">
                        <IconButton color="error" aria-label={`Delete ${p.name} for good`} onClick={() => setRemoving({ only: p.id })} data-remove-one={p.id}><DeleteOutlineIcon /></IconButton>
                      </Tooltip>
                    )}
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

// One product as shoppers will see it, with the store's decisions. It is edited only in the seller panel.
export function ProductView() {
  const { id } = useParams();
  const money = useMoney();
  const taxLabel = useSelector((state) => state.store.settings.tax_label) || 'Tax';
  const { data: product, error } = useLoad(fetchAdminProduct, (state) => state.adminProducts.detail, id);
  const actions = useProductActions();
  const [changing, setChanging] = useState(false);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!product || String(product.id) !== String(id)) return <Loading />;

  const p = product;
  const sizes = p.variants || [];
  const own = !p.seller_id;
  const onSale = p.approval === 'approved' && p.active;
  // The photos the store keeps off the website; the main photo is the first one shown
  const hidden = new Set(p.hidden_images || []);
  const mainName = (p.images || []).find((name) => !hidden.has(name));
  const facts = [
    ['Shop', storeLabel(p.store)],
    ['Category', categoryPath(p) || 'None'],
    ['Brand', p.brand || '—'],
    ...(sizes.length ? [] : [
      ['Price', <>{money(p.price)}{discountOf(p) > 0 && <Typography component="span" color="text.secondary"> · MRP <s>{money(p.mrp)}</s>, {discountOf(p)}% off</Typography>}</>],
      ['Sold as', p.unit || '—'],
      ['Stock', p.stock],
      ['SKU', p.sku || '—'],
      ['Barcode', p.barcode || '—'],
      ['Weight packed', p.weight ? formatWeight(p.weight) : 'Not given (the shop’s usual parcel weight is used)'],
    ]),
    [`${taxLabel} rate`, missingRate(p) ? <Typography component="span" color="warning.dark">Not set</Typography> : `${p.tax_rate}%`],
    ['HSN code', p.hsn || '—'],
  ];

  return (
    <>
      <BackLink to="/products">Products</BackLink>
      <PageHeader title={p.name}
        subtitle={own ? 'The shop’s own product' : <>Sold by <Link component={RouterLink} to={`/sellers/${p.seller_id}`}>{p.seller_name}</Link></>}
        action={onSale && <Button href={siteUrl(p.store, `/product/${p.slug}`)} target="_blank" rel="noreferrer" endIcon={<OpenInNewIcon />}>See it in the shop</Button>} />
      {actions.error && <ErrorAlert>{actions.error}</ErrorAlert>}
      <Box sx={{ display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.7fr) minmax(280px, 1fr)' } }}>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Panel>
            {p.images && p.images.length > 0 ? (
              <Box sx={{ display: 'grid', gap: 1, mb: 2.5, gridTemplateColumns: 'repeat(auto-fill, minmax(120px, 1fr))' }} data-photos={p.images.length}>
                {p.images.map((name) => (
                  <Box key={name} sx={{ position: 'relative' }} data-photo={name} data-shown={hidden.has(name) ? 0 : 1}>
                    <Box component="img" src={`/uploads/${name}`} alt={name === mainName ? `${p.name}, main photo` : ''}
                      sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'contain', display: 'block', bgcolor: brand.photoBg, borderRadius: 2, border: 2, borderColor: name === mainName ? 'primary.main' : 'divider', opacity: hidden.has(name) ? 0.35 : 1 }} />
                    {hidden.has(name) && <Chip size="small" label="Not on website" sx={{ position: 'absolute', left: 6, top: 6, fontWeight: 700, bgcolor: 'rgba(255,255,255,.94)' }} />}
                  </Box>
                ))}
              </Box>
            ) : <Typography color="text.secondary" sx={{ mb: 2 }}>No photos yet.</Typography>}
            <Box component="dl" sx={{ m: 0, display: 'grid', columnGap: 3, rowGap: 1.25, gridTemplateColumns: { xs: '1fr', sm: 'max-content 1fr' }, '& dt': { color: 'text.secondary' }, '& dd': { m: 0, fontWeight: 500, mb: { xs: 1, sm: 0 } } }}>
              {facts.map(([label, value]) => <Fragment key={label}><dt>{label}</dt><dd>{value}</dd></Fragment>)}
            </Box>
          </Panel>

          {sizes.length > 0 && (
            <TablePanel>
              <Typography variant="h2" sx={{ p: 2, pb: 1 }}>Pack sizes</Typography>
              <Table size="small">
                <TableHead>
                  <TableRow><TableCell>Size</TableCell><TableCell align="right">Price</TableCell><TableCell align="right">MRP</TableCell><TableCell align="right">Stock</TableCell><TableCell align="right">Weight</TableCell><TableCell>SKU</TableCell><TableCell>Barcode</TableCell></TableRow>
                </TableHead>
                <TableBody>
                  {sizes.map((size) => (
                    <TableRow key={size.id}>
                      <TableCell sx={{ fontWeight: 600 }}>{size.label}</TableCell>
                      <TableCell align="right">{money(size.price)}</TableCell>
                      <TableCell align="right">{size.mrp ? money(size.mrp) : '—'}</TableCell>
                      <TableCell align="right">{size.stock}</TableCell>
                      <TableCell align="right">{size.weight ? formatWeight(size.weight) : '—'}</TableCell>
                      <TableCell>{size.sku || '—'}</TableCell>
                      <TableCell>{size.barcode || '—'}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TablePanel>
          )}

          <Panel>
            <Typography variant="h2" sx={{ mb: 1 }}>Description</Typography>
            {p.description ? <Description text={p.description} color="text.primary" lineHeight={1.6} /> :<Typography color="text.secondary">No description yet.</Typography>}
          </Panel>
        </Stack>

        <Panel data-product-decisions sx={{ position: { md: 'sticky' }, top: { md: 88 } }}>
          <Typography variant="h2" sx={{ mb: 1.5 }}>Your decisions</Typography>
          <ProductStatus product={p} />

          {p.approval === 'pending' && (
            <Box sx={{ mt: 2 }}>
              <Typography variant="body2" sx={{ mb: 1.25 }}>{own ? 'Added in the seller panel' : `${p.seller_name} added or changed it`}. Shoppers see it once you approve it.</Typography>
              <Stack direction="row" spacing={1}>
                <Button variant="contained" onClick={() => actions.decide(p, 'approved')} disabled={actions.busy}>Approve</Button>
                <Button color="error" onClick={() => actions.decide(p, 'rejected')} disabled={actions.busy}>Reject</Button>
              </Stack>
            </Box>
          )}
          {p.approval === 'rejected' && (
            <Box sx={{ mt: 2 }}>
              <Alert severity="error" sx={{ mb: 1.25 }}>Rejected{p.approval_note ? `: ${p.approval_note}` : ''}</Alert>
              <Button onClick={() => actions.decide(p, 'approved')} disabled={actions.busy}>Approve after all</Button>
            </Box>
          )}

          <Divider sx={{ my: 2 }} />
          <FormControlLabel label={<b>Switched on</b>}
            control={<Switch checked={!!p.active} disabled={actions.busy} onChange={(event) => actions.switchOn(p, event.target.checked)} data-active-switch />} />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            {!p.active ? 'Shoppers cannot see or buy it. Nothing is deleted, and you can switch it on again.'
              : p.approval === 'approved' ? 'Shoppers can see and buy it.' : 'It shows in the shop once approved.'}
          </Typography>
          <FormControlLabel label={<b>Featured on the home page</b>}
            control={<Switch checked={!!p.featured} disabled={actions.busy} onChange={(event) => actions.feature(p, event.target.checked)} data-featured-switch />} />
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Shown among the featured products on the {storeLabel(p.store)} home page.</Typography>
          <FormControlLabel label={<b>Free delivery</b>}
            control={<Switch checked={!p.no_free_delivery} disabled={actions.busy} onChange={(event) => actions.freeDelivery(p, event.target.checked)} data-free-delivery-switch />} />
          <Typography variant="body2" color="text.secondary">
            {p.no_free_delivery
              ? 'Off: its delivery is always charged, even on orders over the free-delivery amount or sent within the customer’s own PIN code. It does not count towards free delivery either.'
              : 'Delivered free like everything else: on orders over the free-delivery amount, and within the PIN code it is sent from. Switch it off for heavy or bulky products.'}
          </Typography>

          <Divider sx={{ my: 2 }} />
          <Typography sx={{ fontWeight: 700, mb: 0.5 }}>Price, stock and photos</Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
            Change them here, and tick which photos the website shows. It stays {p.approval === 'approved' ? 'approved' : 'as it is'}: your change needs no approval.
          </Typography>
          <Button variant="outlined" onClick={() => setChanging(true)} data-store-change>Change price, stock &amp; photos</Button>
          {changing && <StoreChange product={p} open onClose={() => setChanging(false)} />}

          <Divider sx={{ my: 2 }} />
          <Typography variant="body2" color="text.secondary" data-edit-note>
            {own
              ? <>Everything else of the shop&rsquo;s own products is edited in the <SellerPanelLink path={`/products/${p.id}`} />, signed in with the house account.</>
              : <>Everything else only {p.seller_name} can edit, in the seller panel.</>}
            {p.ordered && ' It has been ordered, so it is kept for the order records and can never be deleted: switch it off to stop selling it.'}
          </Typography>
        </Panel>
      </Box>
    </>
  );
}
