// The seller panel (seller.kurinjiroots.com): a seller's own products, the orders that contain them
// and their earnings. A seller sells in either shop, Agro or Kurinji Roots, choosing the shop per product.
// Only the store opens seller accounts (admin panel). Sellers add and edit their products; the store
// approves them and switches them on and off. The store's own "house" account signs in here too, to
// add and edit the shop's own products: it has no orders or earnings (those are in the admin panel).
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import { LogoMark } from '../components/Logo.jsx';
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined';
import { useLoad } from '../hooks.js';
import {
  deleteSellerProduct, fetchSeller, fetchSellerDashboard, fetchSellerEarnings, fetchSellerProduct,
  saveSellerProduct, sellerLogin, sellerLogout, setSellerOrderStatus,
} from '../slices/sellerSlice.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { discountOf, formatDate, formatMoney, placeOf, STATUS_LABELS } from '../utils/format.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { Enter } from '../components/motion.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, StatusChip, TablePanel } from '../components/ui.jsx';
import { admin as look, adminTheme, ease } from '../theme.js';
import { StatCard } from '../admin/Dashboard.jsx';
import { NoMatches, Pager, TableToolbar, useServerTable, useTable } from '../admin/tableTools.jsx';
import * as sellerService from '../services/sellerService.js';
import { EMPTY, formValues, ProductForm } from './ProductForm.jsx';
import { BUSINESS_NAME, siteUrl, storeLabel, STORES } from '../site.js';
import { brand } from '../brand.js';
import PasswordField from '../components/PasswordField.jsx';

// Links to the two shops, opened in a new tab
function ShopLinks({ label = 'Visit the shops:' }) {
  return (
    <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }}>
      {label}{' '}
      {STORES.map((store, index) => (
        <span key={store.id}>{index > 0 && ' · '}<Link href={siteUrl(store.id)} target="_blank" rel="noreferrer">{store.name}</Link></span>
      ))}
    </Typography>
  );
}

// `sellerOnly`: not for the house account, whose orders and money are in the admin panel
const NAV = [
  { to: '/', label: 'Dashboard', icon: <SpaceDashboardOutlinedIcon />, exact: true },
  { to: '/products', label: 'My products', icon: <Inventory2OutlinedIcon /> },
  { to: '/orders', label: 'Orders', icon: <ReceiptLongOutlinedIcon />, badge: 'toShip', sellerOnly: true },
  { to: '/earnings', label: 'Earnings', icon: <PaymentsOutlinedIcon />, sellerOnly: true },
];
const navFor = (seller) => NAV.filter((item) => !(item.sellerOnly && seller.house));
const isActive = (item, pathname) => (item.exact ? pathname === item.to : pathname.startsWith(item.to));
const useCurrency = () => useSelector((state) => state.store.settings.currency);

function Login() {
  const dispatch = useDispatch();
  const storeName = BUSINESS_NAME;
  const settings = useSelector((state) => state.store.settings);
  const writeTo = settings.sales_email || settings.contact_email;
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await dispatch(sellerLogin({ email, password })).unwrap();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2.5, bgcolor: look.canvas,
      background: `radial-gradient(circle at 85% 10%, rgba(${brand.rgb.primaryLight},.18), transparent 40%), radial-gradient(circle at 8% 92%, rgba(${brand.rgb.secondary},.14), transparent 38%), ${look.canvas}` }}>
      <Panel component="form" onSubmit={submit} data-seller-login sx={{ width: '100%', maxWidth: 420, p: { xs: 3, sm: 4.5 }, borderRadius: 4, animation: `fadeUp .6s ${ease} both` }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 3 }}>
          <LogoMark size={44} />
          <Box>
            <Typography sx={{ fontWeight: 700, lineHeight: 1.2 }}>{storeName}</Typography>
            <Typography variant="caption" sx={{ color: 'text.secondary', letterSpacing: '.12em' }}>SELLER PANEL</Typography>
          </Box>
        </Stack>
        <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 0.5 }}>Seller sign in</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>Manage your products, orders and earnings.</Typography>
        <Stack spacing={2.25}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" value={email} onChange={(e) => setEmail(e.target.value)} />
          <PasswordField name="password" label="Password" autoComplete="current-password" required size="medium" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Button type="submit" variant="contained" size="large" disabled={busy} sx={{ py: 1.4 }}>Sign in</Button>
          {/* There is no signing up: the store opens seller accounts */}
          <Typography variant="body2" color="text.secondary" sx={{ textAlign: 'center' }} data-seller-accounts-note>
            Seller accounts are opened by {storeName}.{' '}
            {writeTo
              ? <>Want to sell on {STORES.map((store) => store.name).join(' or ')}? <Link href={`mailto:${writeTo}?subject=${encodeURIComponent('Selling with ' + storeName)}`} sx={{ fontWeight: 600 }}>Write to us</Link></>
              : 'Ask the store to open one for you.'}
          </Typography>
          <ShopLinks />
        </Stack>
      </Panel>
    </Box>
  );
}

// ---- Dashboard ----

// Where couriers collect the seller's parcels. Delivery for shoppers is worked out from this PIN
// code to theirs, so a seller without one is asked for it first.
function PickupAddress({ seller }) {
  const dispatch = useDispatch();
  const missing = !/^\d{6}$/.test(seller.pickup_pincode || '');
  const [open, setOpen] = useState(missing);
  const [form, setForm] = useState({ pickup_pincode: seller.pickup_pincode || '', pickup_city: seller.pickup_city || '', pickup_state: seller.pickup_state || '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const update = (event) => { setForm({ ...form, [event.target.name]: event.target.value }); setErrors({ ...errors, [event.target.name]: undefined }); };

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await sellerService.setPickup(form);
      await dispatch(fetchSeller());
      notifySuccess('Pickup address saved');
      setOpen(false);
    } catch (err) {
      setErrors(err.data?.errors || {});
      if (!err.data?.errors) notifyError(err.message);
    }
    setBusy(false);
  }

  return (
    <Panel data-seller-pickup={missing ? 'missing' : 'set'} sx={{ mb: 2.5, ...(missing ? { borderColor: 'warning.main' } : {}) }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 0 }}>
          <PlaceOutlinedIcon color={missing ? 'warning' : 'primary'} />
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }}>{missing ? 'Add your pickup address' : `Parcels are picked up from ${placeOf({ city: seller.pickup_city, state: seller.pickup_state, pincode: seller.pickup_pincode })}`}</Typography>
            <Typography variant="body2" color="text.secondary">
              {missing ? 'Shoppers see delivery charges and times worked out from your PIN code. Until you add it, they are worked out from the store\'s address.'
                : 'Shoppers see delivery charges and times worked out from this PIN code to theirs.'}
            </Typography>
          </Box>
        </Stack>
        {!open && <Button variant="outlined" size="small" onClick={() => setOpen(true)}>Change</Button>}
      </Stack>
      {open && (
        <Box component="form" onSubmit={save} noValidate sx={{ mt: 2, display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '160px 1fr 1fr auto' }, alignItems: 'start' }}>
          <TextField name="pickup_pincode" label="PIN code" value={form.pickup_pincode} onChange={update} error={!!errors.pickup_pincode} helperText={errors.pickup_pincode}
            slotProps={{ htmlInput: { inputMode: 'numeric', maxLength: 6 } }} />
          <TextField name="pickup_city" label="Town or city" value={form.pickup_city} onChange={update} error={!!errors.pickup_city} helperText={errors.pickup_city} />
          <TextField name="pickup_state" label="State" value={form.pickup_state} onChange={update} error={!!errors.pickup_state} helperText={errors.pickup_state} />
          <Stack direction="row" spacing={1} sx={{ pt: 1 }}>
            <Button type="submit" variant="contained" disabled={busy}>Save</Button>
            {!missing && <Button onClick={() => setOpen(false)}>Cancel</Button>}
          </Stack>
        </Box>
      )}
    </Panel>
  );
}

// The house account: the shop's own products only
function HouseDashboard({ seller, data }) {
  return (
    <>
      <PageHeader title={`Hello, ${seller.name}`} subtitle="The shop’s own products, in both shops." action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      <Alert severity="info" sx={{ mb: 2.5 }} data-house-note>
        This is the shop&rsquo;s own account. Add and edit the shop&rsquo;s products here. The admin panel approves them, switches them on and off and features them.
        Orders, delivery and money for these products are handled in the admin panel.
      </Alert>
      <Box sx={{ display: 'grid', gap: 2.5, mb: 3, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <StatCard icon={<Inventory2OutlinedIcon />} label="Products" value={data.products} to="/products" />
        <StatCard icon={<ScheduleOutlinedIcon />} label="Waiting for approval" value={data.pendingProducts} to="/products" />
      </Box>
    </>
  );
}

function Dashboard() {
  const { data, error, reload } = useLoad(fetchSellerDashboard, (state) => state.seller.dashboard);
  const seller = useSelector((state) => state.seller.seller);
  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!data) return <Loading />;
  if (seller.house) return <HouseDashboard seller={seller} data={data} />;
  const money = (minor) => formatMoney(minor, data.currency);

  return (
    <>
      <PageHeader title={`Hello, ${seller.name}`} subtitle="Here is how your shop is doing." action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      <PickupAddress seller={seller} />
      {data.products === 0 && <Alert severity="info" sx={{ mb: 2.5 }}>Add your first product to start selling. The store checks each product before it shows to shoppers.</Alert>}
      <Box sx={{ display: 'grid', gap: 2.5, mb: 3, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <StatCard icon={<LocalShippingOutlinedIcon />} label="Orders to ship" value={data.toShip} to="/orders" />
        <StatCard icon={<Inventory2OutlinedIcon />} label="Products" value={data.products} to="/products">
          {data.pendingProducts > 0 && <Typography variant="body2" color="text.secondary">{data.pendingProducts} waiting for approval</Typography>}
        </StatCard>
        <StatCard icon={<SavingsOutlinedIcon />} label="Owed to you now" value={money(data.money.due)} to="/earnings" />
        <StatCard icon={<ScheduleOutlinedIcon />} label="On the way to you" value={money(data.money.pending)} to="/earnings">
          <Typography variant="body2" color="text.secondary">Becomes yours on delivery</Typography>
        </StatCard>
      </Box>
      <Typography variant="h2" sx={{ mb: 1.5 }}>Latest orders</Typography>
      {data.recentOrders.length === 0
        ? <Panel><Typography color="text.secondary">No orders yet. They appear here as soon as a customer pays for one of your products.</Typography></Panel>
        : <Stack spacing={2}>{data.recentOrders.map((order) => <OrderCard key={order.id} order={order} onChanged={reload} />)}</Stack>}
    </>
  );
}

// ---- Products ----

const APPROVAL = {
  approved: { label: 'In the store', color: 'success', variant: 'outlined' },
  pending: { label: 'Waiting for approval', color: 'warning', variant: 'filled' },
  rejected: { label: 'Rejected', color: 'error', variant: 'outlined' },
};

function Products() {
  const dispatch = useDispatch();
  const currency = useCurrency();
  // The server searches the seller's products and sends one page of them at a time
  const table = useServerTable(sellerService.listProducts);
  const products = table.rows;
  const { error } = table;
  const money = (minor) => formatMoney(minor, currency);

  // A product that has been ordered stays, for the order records (the delete button is off for it)
  async function remove(product) {
    if (!(await confirmAction({ title: 'Delete this product?', text: `"${product.name}" will be removed from the store. This cannot be undone.` }))) return;
    try {
      await dispatch(deleteSellerProduct(product.id)).unwrap();
      table.reload();
      notifySuccess('Product deleted');
    } catch (err) {
      notifyError(err.message);
    }
  }

  return (
    <>
      <PageHeader title="My products" subtitle={products ? `${table.all} product${table.all === 1 ? '' : 's'}, ${table.data.on_sale} on sale` : undefined} action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!products && !error && <Loading />}
      {products && table.all === 0 && <Panel><Typography color="text.secondary">You have not added a product yet.</Typography></Panel>}
      {products && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by name, SKU, barcode or category…" />
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow><TableCell>Product</TableCell><TableCell>Shop</TableCell><TableCell>Status</TableCell><TableCell align="right">Price</TableCell><TableCell align="right">Stock</TableCell><TableCell /></TableRow>
            </TableHead>
            <TableBody>
              {products.map((p) => {
                const approval = APPROVAL[p.approval] || APPROVAL.pending;
                return (
                  <TableRow key={p.id} hover data-seller-product={p.id} data-approval={p.approval}>
                    <TableCell>
                      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 200 }}>
                        <Box sx={{ width: 52, aspectRatio: '4 / 3', borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}><ProductImage product={p} /></Box>
                        <Box>
                          <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 600 }}>{p.name}</Link>
                          {p.unit && <Typography variant="body2" color="text.secondary">{p.unit}</Typography>}
                        </Box>
                      </Stack>
                    </TableCell>
                    <TableCell>{storeLabel(p.store)}</TableCell>
                    <TableCell sx={{ maxWidth: 300 }}>
                      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 0.5 }} data-active={p.active ? 1 : 0}>
                        {p.active || p.approval !== 'approved' ? <Chip size="small" color={approval.color} variant={approval.variant} label={approval.label} /> : null}
                        {!p.active && <Tooltip title="Shoppers cannot see it. Only the store can switch it on again."><Chip size="small" label="Switched off by the store" data-switched-off /></Tooltip>}
                      </Stack>
                      {p.approval === 'rejected' && p.approval_note && <Typography variant="body2" color="error" sx={{ mt: 0.5 }}>The store says: {p.approval_note}</Typography>}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {money(p.price)}
                      {discountOf(p) > 0 && <Typography variant="body2" sx={{ color: '#c2410c', fontWeight: 600 }}>{discountOf(p)}% off {money(p.mrp)}</Typography>}
                    </TableCell>
                    <TableCell align="right">{p.stock === 0 ? <Chip size="small" color="error" label="Sold out" /> : p.stock}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Tooltip title="Edit"><IconButton component={RouterLink} to={`/products/${p.id}`} aria-label={`Edit ${p.name}`}><EditOutlinedIcon /></IconButton></Tooltip>
                      <Tooltip title={p.ordered ? 'It has been ordered, so it is kept for the order records and cannot be deleted. Set its stock to 0 to stop selling it, or ask the store to switch it off.' : 'Delete'}>
                        <span>
                          <IconButton color="error" aria-label={`Delete ${p.name}`} onClick={() => remove(p)} disabled={!!p.ordered} data-delete-product={p.ordered ? 'ordered' : 'free'}><DeleteOutlinedIcon /></IconButton>
                        </span>
                      </Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

function NewProduct() {
  const dispatch = useDispatch();
  return <ProductForm initial={EMPTY} listPath="/products" save={(values) => dispatch(saveSellerProduct(values)).unwrap()} />;
}

function EditProduct() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { data: product, error, loading } = useLoad(fetchSellerProduct, (state) => state.seller.product, id);
  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  // Wait for the fresh copy so the form never starts from out-of-date values
  if (!product || loading) return <Loading />;
  return (
    <>
      {product.approval === 'rejected' && <Alert severity="error" sx={{ mb: 2, maxWidth: 760 }}>The store did not approve this product: {product.approval_note} Change it and save to send it again.</Alert>}
      {!product.active && <Alert severity="warning" sx={{ mb: 2, maxWidth: 760 }} data-switched-off>The store has switched this product off, so shoppers cannot see it. Only the store can switch it on again.</Alert>}
      <ProductForm key={id} id={id} initial={formValues(product)} listPath="/products" save={(values) => dispatch(saveSellerProduct(values)).unwrap()} />
    </>
  );
}

// ---- Orders ----

const NEXT = { processing: ['shipped', 'Mark shipped'], shipped: ['delivered', 'Mark delivered'] };

// One order as the seller sees it: only their own items, where to send them, and what they earn
function OrderCard({ order, onChanged }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  const money = (minor) => formatMoney(minor, order.currency);
  const next = NEXT[order.status];

  async function move(status) {
    setBusy(true);
    try {
      await dispatch(setSellerOrderStatus({ id: order.id, status })).unwrap();
      if (onChanged) onChanged();
      notifySuccess(`Order ${order.order_no}: ${STATUS_LABELS[status].toLowerCase()}`);
    } catch (err) {
      notifyError(err.message);
    }
    setBusy(false);
  }

  return (
    <Panel data-seller-order={order.id} data-status={order.status}>
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1.5, mb: 2, pb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Box>
          <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
            <Typography variant="h2">Order {order.order_no}</Typography>
            <StatusChip status={order.status} />
          </Stack>
          <Typography variant="body2" color="text.secondary">Paid {formatDate(order.paid_at || order.created_at)}</Typography>
        </Box>
        <Stack direction="row" spacing={1}>
          {order.status === 'shipped' && <Button size="small" disabled={busy} onClick={() => move('processing')}>Not shipped yet</Button>}
          {next && <Button variant="contained" disabled={busy} onClick={() => move(next[0])}>{next[1]}</Button>}
        </Stack>
      </Stack>
      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 1.4fr) minmax(0, 1fr)' } }}>
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: '.78rem', letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 }}>Your items</Typography>
          {order.items.map((item) => (
            <Stack key={item.id} direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 1, borderBottom: 1, borderColor: 'divider' }}>
              <span>{item.quantity} × {item.name}{item.unit && <Typography component="span" color="text.secondary"> ({item.unit})</Typography>}</span>
              <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{money(item.price * item.quantity)}</Box>
            </Stack>
          ))}
          <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 1, color: 'text.secondary' }}><span>Store commission</span><span>− {money(order.commission)}</span></Stack>
          <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 0.5, fontWeight: 700 }}><span>You earn</span><span data-earning>{money(order.earning)}</span></Stack>
        </Box>
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: '.78rem', letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 }}>Send to</Typography>
          <Typography sx={{ fontWeight: 700 }}>{order.customer_name}</Typography>
          <Typography sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{order.address}</Typography>
          <Typography>{[[order.city, order.state].filter(Boolean).join(', '), order.pincode].filter(Boolean).join(' ').toUpperCase()}</Typography>
          <Typography>Phone: {order.phone}</Typography>
          {order.notes && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Note from the customer: {order.notes}</Typography>}
        </Box>
      </Box>
    </Panel>
  );
}

const ORDER_FILTERS = [['processing', 'To ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['all', 'All']];

function Orders() {
  const [filter, setFilter] = useState('processing');
  // The server searches the seller's orders under the chosen status and sends one page at a time
  const table = useServerTable(sellerService.listOrders, { filters: { status: filter === 'all' ? '' : filter } });
  const orders = table.rows;
  const { error } = table;
  const shown = orders || [];
  // How many of all their orders are at each status (whatever is searched)
  const counts = table.data?.counts;

  return (
    <>
      <PageHeader title="Orders" subtitle="Paid orders that include your products. You see and ship only your own items." />
      <Stack direction="row" role="tablist" sx={{ flexWrap: 'wrap', gap: 1, mb: 2.5 }}>
        {ORDER_FILTERS.map(([value, label]) => {
          const count = counts ? counts[value] : null;
          return <Chip key={value} role="tab" aria-selected={filter === value} clickable label={count === null ? label : `${label} (${count})`} color={filter === value ? 'primary' : 'default'} variant={filter === value ? 'filled' : 'outlined'} onClick={() => setFilter(value)} sx={{ bgcolor: filter === value ? undefined : '#fff' }} />;
        })}
      </Stack>
      {counts && counts.all > 0 && <Panel sx={{ p: 0, mb: 2, overflow: 'hidden', '& [data-table-toolbar]': { borderBottom: 0 } }}><TableToolbar {...table.search} placeholder="Search by order number, customer, town, product or SKU…" /></Panel>}
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!orders && !error && <Loading />}
      {orders && shown.length === 0 && table.query.trim() && <Panel sx={{ p: 0 }}><NoMatches onClear={() => table.setQuery('')} /></Panel>}
      {orders && shown.length === 0 && !table.query.trim() && <Panel><Typography color="text.secondary">{filter === 'processing' ? 'Nothing is waiting to be shipped.' : 'No orders here.'}</Typography></Panel>}
      <Stack spacing={2}>{shown.map((order) => <OrderCard key={order.id} order={order} onChanged={table.reload} />)}</Stack>
      {table.total > 0 && <Panel sx={{ p: 0, mt: 2, overflow: 'hidden', '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Panel>}
    </>
  );
}

// ---- Earnings ----

function Earnings() {
  const { data, error } = useLoad(fetchSellerEarnings, (state) => state.seller.earnings);
  const payoutTable = useTable(data?.payouts);
  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!data) return <Loading />;
  const money = (minor) => formatMoney(minor, data.currency);

  return (
    <>
      <PageHeader title="Earnings" subtitle={`The store keeps ${data.commission}% of what you sell as commission. The rest is yours once the items are delivered.`} />
      <Box sx={{ display: 'grid', gap: 2.5, mb: 3, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <StatCard icon={<ReceiptLongOutlinedIcon />} label="Sales" value={money(data.money.sales)}>
          <Typography variant="body2" color="text.secondary">Commission {money(data.money.commission)}</Typography>
        </StatCard>
        <StatCard icon={<SavingsOutlinedIcon />} label="Owed to you now" value={money(data.money.due)} />
        <StatCard icon={<ScheduleOutlinedIcon />} label="On the way to you" value={money(data.money.pending)}>
          <Typography variant="body2" color="text.secondary">Becomes yours on delivery</Typography>
        </StatCard>
        <StatCard icon={<PaymentsOutlinedIcon />} label="Paid to you so far" value={money(data.money.paid)} />
      </Box>
      <Typography variant="h2" sx={{ mb: 1.5 }}>Payouts</Typography>
      {data.payouts.length === 0 ? <Panel><Typography color="text.secondary">No payouts yet. The store records each payment to you here.</Typography></Panel> : (
        <TablePanel>
          <Table>
            <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Note</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
            <TableBody>
              {payoutTable.visible.map((p) => (
                <TableRow key={p.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(p.created_at)}</TableCell>
                  <TableCell>{p.note || <Typography component="span" color="text.secondary">—</Typography>}</TableCell>
                  <TableCell align="right" sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{money(p.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...payoutTable.pager} />
        </TablePanel>
      )}
    </>
  );
}

// ---- The frame round every page ----

function Shell() {
  const dispatch = useDispatch();
  const location = useLocation();
  const storeName = BUSINESS_NAME;
  const seller = useSelector((state) => state.seller.seller);
  const counts = useSelector((state) => state.seller.dashboard.data);

  // Keeps the "to ship" count fresh as the seller moves around
  useEffect(() => { dispatch(fetchSellerDashboard()); }, [dispatch, location.pathname]);

  const link = (item, compact) => {
    const active = isActive(item, location.pathname);
    const count = item.badge ? counts?.[item.badge] || 0 : 0;
    return (
      <Box key={item.to} component={RouterLink} to={item.to} aria-current={active ? 'page' : undefined} aria-label={item.label}
        sx={{
          display: 'flex', alignItems: 'center', gap: 1.25, height: 44, px: 1.5, borderRadius: 2.5, textDecoration: 'none', whiteSpace: 'nowrap', flexShrink: 0,
          fontWeight: active ? 600 : 500, fontSize: '.95rem', color: active ? '#fff' : compact ? look.ink : '#cbd5e1', transition: 'background-color .2s, color .2s',
          ...(active ? { background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.mid})`, boxShadow: `0 8px 20px rgba(${brand.rgb.primary},.35)` } : { '&:hover': { bgcolor: compact ? 'rgba(15,23,42,.06)' : 'rgba(148,163,184,.12)', color: compact ? look.ink : '#fff' } }),
          '& svg': { fontSize: 22 },
        }}>
        {item.icon}
        <Box component="span" sx={{ flex: 1 }}>{item.label}</Box>
        {count > 0 && <Box component="span" sx={{ minWidth: 22, height: 22, px: 0.75, borderRadius: 99, display: 'grid', placeItems: 'center', fontSize: '.75rem', fontWeight: 700, bgcolor: active ? 'rgba(255,255,255,.22)' : 'secondary.main', color: active ? '#fff' : '#1a2e05' }}>{count}</Box>}
      </Box>
    );
  };

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary' }}>
      {/* Computers: the menu at the side */}
      <Box sx={{ display: { xs: 'none', md: 'block' }, width: 250, flexShrink: 0 }}>
        <Stack data-seller-sidebar sx={{ position: 'fixed', top: 0, bottom: 0, left: 0, width: 250, p: 1.5, color: '#cbd5e1', background: `linear-gradient(180deg, ${look.ink} 0%, #111c30 100%)` }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 1, height: 56, mb: 1.5 }}>
            <LogoMark size={40} />
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontWeight: 700, lineHeight: 1.2, color: '#fff' }}>{storeName}</Typography>
              <Typography variant="caption" sx={{ color: '#94a3b8', letterSpacing: '.12em' }}>SELLER PANEL</Typography>
            </Box>
          </Stack>
          <Stack component="nav" aria-label="Seller sections" spacing={0.5} sx={{ flex: 1 }}>{navFor(seller).map((item) => link(item, false))}</Stack>
          <Stack spacing={1}>
            {STORES.map((store) => (
              <Button key={store.id} component="a" href={siteUrl(store.id)} target="_blank" rel="noreferrer" size="small" variant="outlined" sx={{ color: '#cbd5e1', borderColor: 'rgba(148,163,184,.3)' }}>View {store.name} shop</Button>
            ))}
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, minHeight: 64, display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 2, sm: 3 }, bgcolor: 'rgba(255,255,255,.9)', backdropFilter: 'blur(12px)', borderBottom: 1, borderColor: 'divider' }}>
          <Typography noWrap sx={{ fontWeight: 600, display: { md: 'none' } }}>Seller panel</Typography>
          <Box sx={{ flex: 1 }} />
          <Avatar sx={{ width: 38, height: 38, bgcolor: 'primary.main', fontWeight: 700 }}>{seller.name.trim().charAt(0).toUpperCase()}</Avatar>
          <Box sx={{ minWidth: 0, display: { xs: 'none', sm: 'block' } }}>
            <Typography noWrap sx={{ fontWeight: 600, lineHeight: 1.2 }}>{seller.name}</Typography>
            <Typography noWrap variant="caption" color="text.secondary">{seller.email}</Typography>
          </Box>
          <Tooltip title="Sign out"><IconButton aria-label="Sign out" onClick={() => dispatch(sellerLogout())}><LogoutIcon /></IconButton></Tooltip>
        </Box>
        {/* Phones and tablets: the menu as a strip that scrolls sideways */}
        <Stack direction="row" component="nav" aria-label="Seller sections" spacing={0.75} sx={{ display: { md: 'none' }, overflowX: 'auto', px: 2, py: 1, bgcolor: '#fff', borderBottom: 1, borderColor: 'divider' }}>
          {navFor(seller).map((item) => link(item, true))}
        </Stack>

        <Box component="main" sx={{ flex: 1, minWidth: 0, p: { xs: 2, sm: 3, lg: 4 }, '& .MuiOutlinedInput-root': { bgcolor: '#fff' } }}>
          <Enter id={location.pathname} sx={{ maxWidth: 1180, mx: 'auto' }}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="products" element={<Products />} />
              <Route path="products/new" element={<NewProduct />} />
              <Route path="products/:id" element={<EditProduct />} />
              {!seller.house && <Route path="orders" element={<Orders />} />}
              {!seller.house && <Route path="earnings" element={<Earnings />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Enter>
        </Box>
      </Box>
    </Box>
  );
}

export default function SellerApp() {
  const dispatch = useDispatch();
  const { seller, checked } = useSelector((state) => state.seller);

  useEffect(() => { dispatch(fetchSeller()); }, [dispatch]);

  return (
    <ThemeProvider theme={adminTheme}>
      {!checked ? <Loading fullPage /> : seller ? <Shell /> : <Login />}
    </ThemeProvider>
  );
}
