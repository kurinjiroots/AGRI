// The seller panel (seller.kurinjiroots.com): a seller's own products, the orders that contain them
// and their earnings. A seller sells in either shop, Agro or Kurinji Roots, choosing the shop per product.
// Only the store opens seller accounts (admin panel). Sellers add and edit their products; the store
// approves them and switches them on and off. The store's own "house" account signs in here too, to
// add and edit the shop's own products and send their orders as the admin panel does (Shiprocket on the
// shop's wallet, own delivery or another courier); its money is in the admin panel. Sellers send their
// own parcels by their own delivery or with a courier they booked, giving the customer the tracking number.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, Route, Routes, useLocation, useParams, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import { ThemeProvider } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LogoutIcon from '@mui/icons-material/Logout';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import { LogoMark } from '../components/Logo.jsx';
import PickupPoints from '../components/PickupPoints.jsx';
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined';
import { useLoad } from '../hooks.js';
import {
  deleteSellerProduct, fetchSeller, fetchSellerDashboard, fetchSellerEarnings, fetchSellerProduct,
  saveSellerProduct, sellerLogin, sellerLogout, setSellerOrderStatus,
} from '../slices/sellerSlice.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { discountOf, formatDate, formatMoney, STATUS_LABELS } from '../utils/format.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { Enter } from '../components/motion.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, StatusChip, TablePanel } from '../components/ui.jsx';
import { admin as look, adminTheme, ease } from '../theme.js';
import { StatCard } from '../admin/Dashboard.jsx';
import { OrderShipping } from '../admin/OrderShipping.jsx';
import { AreaChart } from '../admin/charts.jsx';
import { AdminEmpty, NoMatches, OrderTile, Pager, TabLabel, TableToolbar, useServerTable, useTable } from '../admin/tableTools.jsx';
import { ExportButton } from '../admin/ExportMenu.jsx';
import { earningsReport, PRODUCT_COLUMNS, productSizes, sellerOrderColumns } from '../admin/exportColumns.js';
import * as sellerService from '../services/sellerService.js';
import { EMPTY, formValues, ProductForm } from './ProductForm.jsx';
import { makeSharePicturesSoon } from '../utils/sharePictures.js';
import { BUSINESS_NAME, panelShops, siteUrl, storeLabel, STORES, switchPanelShop } from '../site.js';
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
  { to: '/orders', label: 'Orders', icon: <ReceiptLongOutlinedIcon />, badge: 'toShip' },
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

// Where couriers collect the seller's parcels: one or more pickup points, the main one first.
// Delivery for shoppers is worked out from the point each product ships from to their PIN code.
const SELLER_PICKUPS = {
  list: async () => (await sellerService.listPickups()).points,
  save: sellerService.savePickup,
  remove: sellerService.removePickup,
};

function SellerPickups() {
  return (
    <Panel sx={{ mb: 2.5 }} data-seller-pickups>
      <PickupPoints api={SELLER_PICKUPS}
        intro="Where couriers collect your parcels. Each product ships from your main point unless you choose another on its page. An order with products from more than one of your points travels as one parcel from each, and shoppers see delivery worked out from there." />
    </Panel>
  );
}

// The house account looks after the shop's own pickup points. Each shop has its own, so a tab per
// shop. Couriers are booked (here or in the admin panel) with each point's name in Shiprocket.
function HousePickups({ stores }) {
  const [store, setStore] = useState(stores[0]);
  const api = {
    list: async () => (await sellerService.listPickups(store)).points,
    save: (id, values) => sellerService.savePickup(id, values, store),
    remove: (id) => sellerService.removePickup(id, store),
  };
  return (
    <Panel sx={{ mb: 3 }} data-house-pickups={store}>
      {stores.length > 1 && (
        <Tabs value={store} onChange={(event, next) => setStore(next)} sx={{ mb: 2, mt: -1, borderBottom: 1, borderColor: 'divider' }}>
          {stores.map((id) => <Tab key={id} value={id} label={`${storeLabel(id)} shop`} data-house-pickups-tab={id} />)}
        </Tabs>
      )}
      <PickupPoints key={store} api={api} shop chooseFrom={() => sellerService.getPickupLocations(store)}
        intro={<>Where couriers collect the <b>{storeLabel(store)}</b> shop&rsquo;s own parcels. Each product ships from the main point unless another is chosen on its page, and shoppers see delivery worked out from there. An order with products from more than one place travels as one parcel from each, booked with the point&rsquo;s name in Shiprocket.</>} />
    </Panel>
  );
}

// "4 Dec" for a day of the chart
const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// ₹1.2K style for the chart's axis, where space is tight
const compactMoney = (minor, currency) => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100);
  } catch {
    return String(Math.round(minor / 100));
  }
};

// The last 30 days of orders (or sales) of the seller's products, a point per day. For the house
// account, the shop's own products in both shops.
function SalesChart({ chart, currency, house }) {
  const [metric, setMetric] = useState('orders');
  const orders = chart.reduce((sum, d) => sum + d.orders, 0);
  const sales = chart.reduce((sum, d) => sum + d.revenue, 0);
  const points = chart.map((d) => ({ label: shortDay(d.day), value: d[metric] }));
  return (
    <Panel sx={{ mb: 3 }} data-seller-chart={orders}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' }, justifyContent: 'space-between', mb: 2 }}>
        <Box>
          <Typography variant="h2">{house ? 'The shop’s orders' : 'Your orders'}, last 30 days</Typography>
          <Typography variant="body2" color="text.secondary">
            {orders} paid order{orders === 1 ? '' : 's'} with {house ? 'the shop’s own products' : 'your products'}, {formatMoney(sales, currency)} of them. A point per day.
          </Typography>
        </Box>
        <ToggleButtonGroup size="small" exclusive value={metric} onChange={(event, next) => next && setMetric(next)} aria-label="What the chart shows" sx={{ flexShrink: 0 }}>
          <ToggleButton value="orders" sx={{ px: 1.5, textTransform: 'none' }}>Orders</ToggleButton>
          <ToggleButton value="revenue" sx={{ px: 1.5, textTransform: 'none' }}>Sales</ToggleButton>
        </ToggleButtonGroup>
      </Stack>
      <AreaChart data={points} height={240} color={metric === 'revenue' ? brand.primary.main : '#2563eb'}
        format={metric === 'revenue' ? (n) => formatMoney(n, currency) : (n) => `${n} order${n === 1 ? '' : 's'}`}
        axisFormat={metric === 'revenue' ? (n) => compactMoney(n, currency) : (n) => (Number.isInteger(n) ? String(n) : '')} />
    </Panel>
  );
}

// The latest orders on the dashboard
function LatestOrders({ orders, onChanged, house }) {
  return (
    <>
      <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1.5 }}>
        <Typography variant="h2">Latest orders</Typography>
        {orders.length > 0 && <Link component={RouterLink} to="/orders" sx={{ fontWeight: 600 }}>All orders</Link>}
      </Stack>
      {orders.length === 0
        ? <Panel><Typography color="text.secondary">No orders yet. They appear here as soon as a customer pays for {house ? 'one of the shop’s own products' : 'one of your products'}.</Typography></Panel>
        : <OrderTable orders={orders} onChanged={onChanged} compact />}
    </>
  );
}

// The house account: the shop's own products and their orders, in both shops (or in one, for a
// shop's own house login)
function HouseDashboard({ seller, data, reload }) {
  const shops = seller.stores?.length ? seller.stores : STORES.map((store) => store.id);
  const where = shops.length === 1 ? `in the ${storeLabel(shops[0])} shop` : 'in both shops';
  return (
    <>
      <PageHeader title={`Hello, ${seller.name}`} subtitle={`The shop’s own products and their orders, ${where}.`} action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      <Alert severity="info" sx={{ mb: 2.5 }} data-house-note>
        This is the shop&rsquo;s own account. Add and edit the shop&rsquo;s products and its pickup points here, and send their orders under Orders: book a courier with Shiprocket, deliver it yourselves or enter another courier&rsquo;s tracking number.
        The admin panel approves the products and has the money.
      </Alert>
      <HousePickups stores={shops} />
      <Box sx={{ display: 'grid', gap: 2.5, mb: 3, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' } }}>
        <StatCard icon={<LocalShippingOutlinedIcon />} label="Orders to ship" value={data.toShip} to="/orders" />
        <StatCard icon={<Inventory2OutlinedIcon />} label="Products" value={data.products} to="/products" />
        <StatCard icon={<ScheduleOutlinedIcon />} label="Waiting for approval" value={data.pendingProducts} to="/products" />
      </Box>
      <SalesChart chart={data.chart || []} currency={data.currency} house />
      <LatestOrders orders={data.recentOrders || []} onChanged={reload} house />
    </>
  );
}

function Dashboard() {
  const { data, error, reload } = useLoad(fetchSellerDashboard, (state) => state.seller.dashboard);
  const seller = useSelector((state) => state.seller.seller);
  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!data) return <Loading />;
  if (seller.house) return <HouseDashboard seller={seller} data={data} reload={reload} />;
  const money = (minor) => formatMoney(minor, data.currency);

  return (
    <>
      <PageHeader title={`Hello, ${seller.name}`} subtitle="Here is how your shop is doing." action={(
        <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
      )} />
      <SellerPickups />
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
      <SalesChart chart={data.chart || []} currency={data.currency} />
      <LatestOrders orders={data.recentOrders} onChanged={reload} />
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
          <TableToolbar {...table.search} placeholder="Search by name, SKU, barcode or category…"
            download={async () => ({ title: 'My products', columns: PRODUCT_COLUMNS.filter((column) => column.label !== 'Sold by'), rows: productSizes(await table.everyRow()) })} />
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

// The seller's part of an order: what comes next by hand, and the button that does it. Items are
// marked shipped only by sending their parcel (the Shipment panel on the order's page: own delivery
// or another courier, and Shiprocket for the house account), so the customer is always told how it
// travels; and not put back to processing once sent, as they could not be marked shipped again.
const NEXT = { shipped: ['delivered', 'Mark delivered'] };
// The step back after a mistake
const BACK = { delivered: ['shipped', 'Not delivered yet'] };
const STAGES = [['processing', 'Paid, to be packed'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
const ORDER_FILTERS = [['processing', 'Waiting to ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'], ['all', 'All']];
// What to say when a tab has no orders. "good" ones are tabs you want to be empty.
const ORDER_EMPTY = {
  processing: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'All caught up', text: 'Nothing is waiting to be shipped. New orders appear here the moment a customer pays.' },
  shipped: { icon: <LocalShippingOutlinedIcon />, title: 'Nothing on the way', text: 'Orders you have shipped stay here until they are marked delivered.' },
  delivered: { icon: <Inventory2OutlinedIcon />, title: 'No delivered orders yet', text: 'Orders move here once they are marked delivered.' },
  cancelled: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No cancelled orders', text: 'Nothing has been cancelled.' },
  all: { icon: <ReceiptLongOutlinedIcon />, title: 'No orders yet', text: 'Orders appear here as soon as a customer pays for a product.' },
};

// Moves the seller's items of an order on (the shop's own, for the house account). Resolves to
// true when it worked. The "to ship" count in the menu follows.
function useMoveOrder() {
  const dispatch = useDispatch();
  return async (order, status) => {
    try {
      await dispatch(setSellerOrderStatus({ id: order.id, status })).unwrap();
      notifySuccess(`Order ${order.order_no}: ${STATUS_LABELS[status].toLowerCase()}`);
      dispatch(fetchSellerDashboard());
      return true;
    } catch (err) {
      notifyError(err.message);
      return false;
    }
  };
}

// The buttons at the end of an order's row: the next step, plus a menu with the rest
function OrderActions({ order, onChanged }) {
  const move = useMoveOrder();
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(false);
  const next = NEXT[order.status];
  const back = BACK[order.status];

  async function change(status) {
    setAnchor(null);
    setBusy(true);
    if (await move(order, status)) onChanged();
    setBusy(false);
  }

  return (
    <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'flex-end', alignItems: 'center' }} data-order-actions={order.id}>
      {next && <Button size="small" variant="contained" disabled={busy} onClick={() => change(next[0])} sx={{ whiteSpace: 'nowrap' }}>{next[1]}</Button>}
      <Tooltip title="More actions">
        <IconButton size="small" aria-label={`More actions for order ${order.order_no}`} disabled={busy} onClick={(event) => setAnchor(event.currentTarget)}><MoreVertIcon /></IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem component={RouterLink} to={`/orders/${order.id}`}>View order</MenuItem>
        {back && <MenuItem onClick={() => change(back[0])}>{back[1]}</MenuItem>}
      </Menu>
    </Stack>
  );
}

// "2 × Wild Hill Honey, 1 × Kumily Cardamom"
const itemsLine = (order) => order.items.map((item) => `${item.quantity} × ${item.name}`).join(', ');

// The orders as a table, like the admin panel's. With `onChanged`, each row has its processing
// buttons; `compact` (the dashboard) leaves the date and the items out.
function OrderTable({ orders, onChanged, toolbar, footer, empty, compact = false }) {
  const house = useSelector((state) => state.seller.seller?.house);
  return (
    <TablePanel>
      {toolbar}
      {empty}
      <Table sx={{ display: empty ? 'none' : 'table' }} data-seller-orders={orders.length}>
        <TableHead>
          <TableRow>
            <TableCell>Order</TableCell>{!compact && <TableCell>Paid</TableCell>}<TableCell>Customer</TableCell>{!compact && <TableCell>Items</TableCell>}
            <TableCell>Status</TableCell><TableCell align="right">{house ? 'Items total' : 'You earn'}</TableCell>
            {onChanged && <TableCell align="right">Process</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id} hover data-seller-order={o.id} data-status={o.status}>
              <TableCell>
                <Link component={RouterLink} to={`/orders/${o.id}`} sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{o.order_no}</Link>
                <Typography variant="caption" color="secondary.dark" sx={{ display: 'block', fontWeight: 600 }}>{storeLabel(o.store || 'agro')} shop</Typography>
                {compact && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'nowrap' }}>{formatDate(o.paid_at || o.created_at)}</Typography>}
              </TableCell>
              {!compact && <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(o.paid_at || o.created_at)}</TableCell>}
              <TableCell>
                {o.customer_name}
                <Typography variant="body2" color="text.secondary">{o.city}</Typography>
              </TableCell>
              {!compact && (
                <TableCell sx={{ maxWidth: 280 }}>
                  <Typography variant="body2" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{itemsLine(o)}</Typography>
                </TableCell>
              )}
              <TableCell><StatusChip status={o.status} /></TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>
                {formatMoney(house ? o.total : o.earning, o.currency)}
                {!house && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', fontWeight: 400 }}>of {formatMoney(o.total, o.currency)}</Typography>}
              </TableCell>
              {onChanged && <TableCell align="right">{o.status === 'cancelled' ? null : <OrderActions order={o} onChanged={onChanged} />}</TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {footer}
    </TablePanel>
  );
}

function Orders() {
  const house = useSelector((state) => state.seller.seller?.house);
  const [params] = useSearchParams();
  const requested = params.get('filter');
  const filter = ORDER_FILTERS.some(([value]) => value === requested) ? requested : 'processing';
  // The server searches the orders under the tab and sends one page at a time, with the counts
  const table = useServerTable(sellerService.listOrders, { filters: { status: filter === 'all' ? '' : filter } });
  const orders = table.rows;
  const counts = table.data?.counts;
  const countOf = (value) => (counts ? counts[value] : null);
  const money = (minor) => formatMoney(minor, counts?.currency);
  const sold = counts ? counts.all - counts.cancelled : 0;

  return (
    <>
      <PageHeader title="Orders" subtitle={house
        ? 'Paid orders with the shop’s own products, in both shops. Sellers send their own items in the same order. Open an order to send its parcels: with Shiprocket on the shop’s wallet, by your own delivery or with another courier. The admin panel can do the same.'
        : 'Paid orders that include your products. You see and send only your own items: open an order to enter its courier and tracking number, which the customer is given.'} />

      <Box data-order-tiles sx={{ display: 'grid', gap: 2, mb: 3, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <OrderTile to="/orders?filter=processing" active={filter === 'processing'} icon={<Inventory2OutlinedIcon />} label="Waiting to ship" color="#d97706"
          count={countOf('processing')} note={counts ? (counts.processing ? `${money(counts.processingValue)} to send out` : 'Nothing to pack') : ' '} />
        <OrderTile to="/orders?filter=shipped" active={filter === 'shipped'} icon={<LocalShippingOutlinedIcon />} label="On the way" color="#2563eb"
          count={countOf('shipped')} note="Shipped, not yet delivered" />
        <OrderTile to="/orders?filter=delivered" active={filter === 'delivered'} icon={<TaskAltOutlinedIcon />} label="Delivered" color="#16a34a"
          count={countOf('delivered')} note={counts ? `of ${sold} order${sold === 1 ? '' : 's'}` : ' '} />
        <OrderTile to="/orders?filter=cancelled" active={filter === 'cancelled'} icon={<CancelOutlinedIcon />} label="Cancelled" color="#64748b"
          count={countOf('cancelled')} note="Not to be sent" />
      </Box>

      <Tabs value={filter} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        {ORDER_FILTERS.map(([value, label]) => (
          <Tab key={value} value={value} component={RouterLink} to={`/orders?filter=${value}`} data-order-tab={value}
            label={<TabLabel label={label} count={countOf(value)} active={value === filter} />} />
        ))}
      </Tabs>

      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!orders && !table.error && <Loading />}
      {orders && table.all === 0 && (
        <AdminEmpty {...ORDER_EMPTY[filter]} action={filter !== 'all' ? <Button component={RouterLink} to="/orders?filter=all" variant="outlined">View all orders</Button> : null} />
      )}
      {orders && table.all > 0 && (
        <OrderTable orders={orders} onChanged={table.reload}
          toolbar={<TableToolbar {...table.search} placeholder="Search by order number, customer, town, product or SKU…"
            download={async () => ({ title: 'Orders', subtitle: `Showing: ${(ORDER_FILTERS.find(([value]) => value === filter) || [])[1] || 'All'}`, columns: sellerOrderColumns(house), rows: await table.everyRow() })} />}
          footer={<Pager {...table.pager} />}
          empty={table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />} />
      )}
    </>
  );
}

// One order: how far it has got, the seller's items in it, where they go and how they are sent.
// The house account sends the shop's parcels as the admin panel does (Shiprocket on the shop's
// wallet, with the couriers' rates, own delivery or another courier) and can cancel the order; a
// seller sends their own by their own delivery or with a courier they booked themselves.
function OrderView() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const house = useSelector((state) => state.seller.seller?.house);
  const move = useMoveOrder();
  const [order, setOrder] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const load = useCallback(() => sellerService.getOrder(id).then(setOrder).catch(setError), [id]);
  useEffect(() => { load(); }, [load]);
  // Each call answers with the order as it is now
  const shipping = useMemo(() => ({
    createShipment: (key) => sellerService.createShipment(id, key),
    assignAwb: (key, courierId) => sellerService.assignAwb(id, key, courierId),
    sendManually: (key, body) => sellerService.sendShipmentManually(id, { key, ...body }),
    rates: () => sellerService.orderRates(id),
    track: (awb) => sellerService.trackShipment(id, awb),
  }), [id]);
  // A parcel sent may move the items to shipped: the "to ship" count in the menu follows
  const shipped = useCallback((updated) => {
    setOrder(updated);
    dispatch(fetchSellerDashboard());
  }, [dispatch]);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!order) return <Loading />;
  const money = (minor) => formatMoney(minor, order.currency);
  const next = NEXT[order.status];
  const cancelled = order.status === 'cancelled';
  const several = new Set(order.items.map((x) => x.pickup_name || '')).size > 1;
  const label = { fontWeight: 700, fontSize: '.78rem', letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 };

  async function change(status) {
    setBusy(true);
    if (await move(order, status)) await load();
    setBusy(false);
  }

  // The whole order, the sellers' items too, as the admin panel cancels it
  async function cancel() {
    const agreed = await confirmAction({
      title: `Cancel order ${order.order_no}?`,
      text: `Every item in it is cancelled${order.sellers_too ? ', the sellers’ too' : ''}, and the shop’s own go back into stock. Refund the customer from your payment provider.`,
      confirmText: 'Cancel order', cancelText: 'Keep order',
    });
    if (!agreed) return;
    setBusy(true);
    try {
      shipped(await sellerService.cancelOrder(id));
      notifySuccess(`Order ${order.order_no}: cancelled`);
    } catch (err) {
      notifyError(err.message);
    }
    setBusy(false);
  }

  return (
    <>
      <Button component={RouterLink} to="/orders" startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, ml: -0.5 }}>Orders</Button>
      <PageHeader title={`Order ${order.order_no}`} subtitle={`Paid ${formatDate(order.paid_at || order.created_at)} in the ${storeLabel(order.store || 'agro')} shop`} action={<StatusChip status={order.status} />} />
      {order.payment_mode === 'test' && (
        <Alert severity="warning" sx={{ mb: 2.5 }} data-test-order>A test order: paid with the payment gateway&rsquo;s test keys, so no real money was taken. Do not send real goods for it.</Alert>
      )}
      <Stack spacing={2.5}>
        {cancelled ? <Alert severity="warning">This order was cancelled. Nothing in it is to be sent.</Alert> : (
          <Panel data-order-progress>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
              <Stepper activeStep={STAGES.findIndex(([status]) => status === order.status) + 1} alternativeLabel sx={{ flex: 1 }}>
                {STAGES.map(([status, text]) => <Step key={status}><StepLabel>{text}</StepLabel></Step>)}
              </Stepper>
              <Stack direction="row" spacing={1} sx={{ flexShrink: 0, justifyContent: 'center' }}>
                {next ? <Button variant="contained" size="large" disabled={busy} onClick={() => change(next[0])}>{next[1]}</Button>
                  : order.status === 'processing'
                    ? <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', maxWidth: { md: 260 } }} data-ship-hint>Marked shipped once {(order.shipments || []).length > 1 ? 'its parcels are' : 'the parcel is'} sent: see Shipment below.</Typography>
                    : <Typography color="success.main" sx={{ fontWeight: 600, textAlign: 'center' }}>Delivered</Typography>}
              </Stack>
            </Stack>
          </Panel>
        )}
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 380px' } }}>
          <Panel data-order-panel="items">
            <Typography sx={label}>{house ? 'The shop’s items' : 'Your items'}</Typography>
            {order.items.map((item) => (
              <Stack key={item.id} direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
                <Box>
                  {item.quantity} × {item.name}{item.unit && <Typography component="span" color="text.secondary"> ({item.unit})</Typography>}
                  <Typography variant="body2" color="text.secondary">
                    {[item.sku && `SKU ${item.sku}`, several && item.pickup_name && `Send from ${item.pickup_name}`, item.status === 'cancelled' && 'Cancelled'].filter(Boolean).join(' · ')}
                  </Typography>
                </Box>
                <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{money(item.price * item.quantity)}</Box>
              </Stack>
            ))}
            {house ? (
              <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 1.25, fontWeight: 700 }}><span>Items total</span><span>{money(order.total)}</span></Stack>
            ) : (
              <>
                <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 1.25 }}><span>Items total</span><span>{money(order.total)}</span></Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 0.5, color: 'text.secondary' }}><span>Store commission</span><span>− {money(order.commission)}</span></Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 0.5, fontWeight: 700 }}><span>You earn</span><span data-earning>{money(order.earning)}</span></Stack>
              </>
            )}
          </Panel>
          <Panel data-order-panel="send-to">
            <Typography sx={label}>Send to</Typography>
            <Typography sx={{ fontWeight: 700 }}>{order.customer_name}</Typography>
            <Typography sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{order.address}</Typography>
            <Typography>{[[order.city, order.state].filter(Boolean).join(', '), order.pincode].filter(Boolean).join(' ').toUpperCase()}</Typography>
            <Typography>Phone: <Link href={`tel:${order.phone}`}>{order.phone}</Link></Typography>
            {order.notes && <Alert severity="info" sx={{ mt: 1.5 }}>Note from the customer: {order.notes}</Alert>}
          </Panel>
        </Box>
        <OrderShipping order={order} api={shipping} canShip={!cancelled} shiprocket={!!house} onChanged={shipped} />
        {house && !cancelled && (
          <Panel data-order-panel="cancel">
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
              <Box>
                <Typography variant="h2">Cancel order</Typography>
                <Typography variant="body2" color="text.secondary">Cancels every item in the order{order.sellers_too ? ', the sellers’ too' : ''}. Refund the customer from your payment provider afterwards.</Typography>
              </Box>
              <Button variant="outlined" color="error" disabled={busy} onClick={cancel} sx={{ flexShrink: 0 }} data-cancel-order>Cancel order</Button>
            </Stack>
          </Panel>
        )}
      </Stack>
    </>
  );
}

// ---- Earnings ----

function Earnings() {
  const { data, error } = useLoad(fetchSellerEarnings, (state) => state.seller.earnings);
  const payoutTable = useTable(data?.payouts);
  const seller = useSelector((state) => state.seller.seller);
  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!data) return <Loading />;
  const money = (minor) => formatMoney(minor, data.currency);

  return (
    <>
      <PageHeader title="Earnings" subtitle={`The store keeps ${data.commission}% of what you sell as commission. The rest is yours once the items are delivered.`}
        action={<ExportButton report={async () => earningsReport(data, seller?.name)} />} />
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
  // Copies of the main photos for link previews that are still to make (utils/sharePictures.js)
  useEffect(() => makeSharePicturesSoon(sellerService.sharePicturesNeeded, sellerService.saveSharePicture), []);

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
            {STORES.filter((store) => !seller.stores || seller.stores.includes(store.id)).map((store) => (
              <Button key={store.id} component="a" href={siteUrl(store.id)} target="_blank" rel="noreferrer" size="small" variant="outlined" sx={{ color: '#cbd5e1', borderColor: 'rgba(148,163,184,.3)' }}>View {store.name} shop</Button>
            ))}
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={{ position: 'sticky', top: 0, zIndex: 1100, minHeight: 64, display: 'flex', alignItems: 'center', gap: 1.5, px: { xs: 2, sm: 3 }, bgcolor: 'rgba(255,255,255,.9)', backdropFilter: 'blur(12px)', borderBottom: 1, borderColor: 'divider' }}>
          <Typography noWrap sx={{ fontWeight: 600, display: { md: 'none' } }}>Seller panel</Typography>
          <Box sx={{ flex: 1 }} />
          <ShopSwitch seller={seller} />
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
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderView />} />
              {!seller.house && <Route path="earnings" element={<Earnings />} />}
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Enter>
        </Box>
      </Box>
    </Box>
  );
}


// A seller of both shops, when each shop runs as an app of its own (the live server), is signed in
// to each shop's separately, with the same email and password: this moves the panel between them
function ShopSwitch({ seller }) {
  const shops = STORES.filter((store) => panelShops().includes(store.id));
  const here = (seller.stores || [])[0];
  if (shops.length < 2 || !here) return null;
  return (
    <ToggleButtonGroup exclusive size="small" value={here} aria-label="Shop" data-panel-shop-switch
      onChange={(event, id) => { if (id && id !== here) switchPanelShop(id, '/'); }}
      sx={{ '& .MuiToggleButton-root': { px: 1.5, py: 0.35, fontWeight: 600, textTransform: 'none' } }}>
      {shops.map((store) => <ToggleButton key={store.id} value={store.id}>{store.name}</ToggleButton>)}
    </ToggleButtonGroup>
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
