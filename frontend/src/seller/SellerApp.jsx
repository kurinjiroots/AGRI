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
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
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
import useMediaQuery from '@mui/material/useMediaQuery';
import { ThemeProvider } from '@mui/material/styles';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CancelOutlinedIcon from '@mui/icons-material/CancelOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ScheduleOutlinedIcon from '@mui/icons-material/ScheduleOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import WarehouseOutlinedIcon from '@mui/icons-material/WarehouseOutlined';
import { LogoMark } from '../components/Logo.jsx';
import PickupPoints from '../components/PickupPoints.jsx';
import SpaceDashboardOutlinedIcon from '@mui/icons-material/SpaceDashboardOutlined';
import { useLoad } from '../hooks.js';
import {
  deleteSellerProduct, fetchSeller, fetchSellerDashboard, fetchSellerEarnings, fetchSellerProduct,
  saveSellerProduct, sellerLogin, setSellerOrderStatus,
} from '../slices/sellerSlice.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { discountOf, formatDate, formatMoney, STATUS_LABELS } from '../utils/format.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { Enter } from '../components/motion.jsx';
import { ErrorAlert, Initials, Loading, OrderProgress, PageHeader, Panel, StatusChip, StatusDot, TablePanel } from '../components/ui.jsx';
import { admin as look, adminTheme, displayFont, panel, statusTones } from '../theme.js';
import { PeriodChips } from '../admin/PeriodFilter.jsx';
import { Card, chartWhen, customRange, greeting, PERIODS, periodWords, StatCard, STATUS_COLORS, StatStrip, TrendChip, useCustomDays } from '../admin/Dashboard.jsx';
import { darkScroll, isActive, SideLink, TabBar, topBar, workspace, workspacePadding } from '../admin/panelFrame.jsx';
import { OrderShipping } from '../admin/OrderShipping.jsx';
import { AreaChart, Donut } from '../admin/charts.jsx';
import { AdminEmpty, NoMatches, OrderTile, Pager, TabLabel, TableToolbar, useServerTable, useTable } from '../admin/tableTools.jsx';
import { ExportButton } from '../admin/ExportMenu.jsx';
import { earningsReport, PRODUCT_COLUMNS, productSizes, sellerOrderColumns } from '../admin/exportColumns.js';
import SellerSplit from '../admin/SellerSplit.jsx';
import * as sellerService from '../services/sellerService.js';
import { EMPTY, formValues, ProductForm } from './ProductForm.jsx';
import { makeSharePicturesSoon } from '../utils/sharePictures.js';
import { BUSINESS_NAME, siteUrl, storeLabel, STORES } from '../site.js';
import { brand } from '../brand.js';
import PasswordField from '../components/PasswordField.jsx';
import { AccountMenu, ForgotPassword, MyProfile, ResetPassword, SignInFrame } from './Account.jsx';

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
  { to: '/profile', label: 'My profile', icon: <PersonOutlinedIcon /> },
];
const navFor = (seller) => NAV.filter((item) => !(item.sellerOnly && seller.house));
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
    <SignInFrame onSubmit={submit} data-seller-login>
        <Typography variant="h1" sx={{ fontSize: '1.7rem', mb: 0.5 }}>Seller sign in</Typography>
        <Typography color="text.secondary" sx={{ mb: 3 }}>Manage your products, orders and earnings.</Typography>
        <Stack spacing={2.25}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          <TextField name="email" label="Email" type="email" autoComplete="username" required size="medium" value={email} onChange={(e) => setEmail(e.target.value)} />
          <PasswordField name="password" label="Password" autoComplete="current-password" required size="medium" value={password} onChange={(e) => setPassword(e.target.value)} />
          <Link component={RouterLink} to="/forgot-password" state={{ email: email.trim() }} variant="body2" sx={{ alignSelf: 'flex-end', mt: '10px !important', fontWeight: 600 }} data-seller-forgot-link>Forgot password?</Link>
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
    </SignInFrame>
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

// The latest orders on the dashboard
function LatestOrders({ orders, onChanged, house }) {
  if (orders.length === 0) {
    return (
      <Card title="Latest orders">
        <Typography color="text.secondary">No orders yet. They appear here as soon as a customer pays for {house ? 'one of the shop’s own products' : 'one of your products'}.</Typography>
      </Card>
    );
  }
  return (
    <OrderTable orders={orders} onChanged={onChanged} compact
      toolbar={(
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: { xs: 2, sm: 2.5 }, py: 1.75 }}>
          <Typography variant="h2">Latest orders</Typography>
          <Link component={RouterLink} to="/orders" underline="hover" sx={{ fontWeight: 600, fontSize: '.875rem', color: 'primary.dark' }}>View all orders</Link>
        </Stack>
      )} />
  );
}

// Where the seller's part of each order is now, in the words of the Orders page
const ORDER_STAGES = [['processing', 'Order placed'], ['ready', 'Ready to ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled']];
const PERIOD_KEY = 'sellerDashboardPeriod';

// The period chosen at the top of the dashboard (remembered) and its figures, fetched again on a
// change while the old ones stay on show: { period, setPeriod, custom, setCustom (Custom's days),
// sales, error, switching }
function usePeriodSales() {
  const [period, setPeriod] = useState(() => {
    try { const saved = localStorage.getItem(PERIOD_KEY); return PERIODS.some(([value]) => value === saved) ? saved : '30'; } catch { return '30'; }
  });
  const [custom, setCustom] = useCustomDays(`${PERIOD_KEY}Days`);
  const range = customRange(period, custom);
  const [sales, setSales] = useState(null);
  const [error, setError] = useState(null);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    // Custom waits for both of its days
    if (range === undefined) return undefined;
    let current = true;
    setSwitching(true);
    sellerService.getDashboardPeriod(period, range)
      .then((result) => { if (current) { setSales(result); setError(null); setSwitching(false); } })
      .catch((err) => { if (current) { setError(err.message); setSwitching(false); } });
    try { localStorage.setItem(PERIOD_KEY, period); } catch { /* remembered for this visit only */ }
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, range?.from, range?.to]);
  return { period, setPeriod, custom, setCustom, sales, error, switching };
}

// One line of a list on the dashboard (best sellers, low stock): hairlines between them
const listRow = (index) => ({ alignItems: 'center', py: 1.1, borderTop: index ? `1px solid ${look.rowLine}` : 0 });

// The seller's home page, like the admin's but for their own products (the house account's: the
// shop's own, in the shops it works on). At the top what is true now; then the period's figures,
// its sales by day and orders by where they are now; the latest orders beside the best sellers and
// what is running out; and at the bottom the pickup points.
function Dashboard() {
  const { data, error, reload } = useLoad(fetchSellerDashboard, (state) => state.seller.dashboard);
  const seller = useSelector((state) => state.seller.seller);
  const { period, setPeriod, custom, setCustom, sales, error: salesError, switching } = usePeriodSales();
  const [metric, setMetric] = useState('revenue');
  // Side by side with the orders by status, the chart grows to its height when that shows the shops too
  const wide = useMediaQuery((theme) => theme.breakpoints.up('lg'));
  if (error || salesError) return <ErrorAlert>{error?.message || salesError}</ErrorAlert>;
  if (!data || !sales) return <Loading />;

  const house = !!seller.house;
  const shops = seller.stores?.length ? seller.stores : STORES.map((store) => store.id);
  const money = (minor) => formatMoney(minor, data.currency);
  const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
  const [inWords, than] = periodWords(period, sales);
  const theirs = house ? 'the shop’s own products' : 'your products';
  const stock = data.stock;
  const trend = (now, before) => (sales.before ? <TrendChip now={now} before={before} /> : null);
  const versus = sales.before ? `vs ${than}` : 'All time';
  const spark = sales.series.slice(-14);
  // Everything that follows the period fades while another period is being fetched
  const live = { transition: 'opacity .2s', opacity: switching ? 0.5 : 1 };
  const twoToOne = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(0, 1fr)' } };
  const chart = sales.series.map((d) => ({ label: shortDay(d.day), value: d[metric] }));
  const chartTotal = sales.series.reduce((sum, d) => sum + d.revenue, 0);
  const chartOrders = sales.series.reduce((sum, d) => sum + d.orders, 0);
  const stages = ORDER_STAGES.map(([key, label]) => ({ label, value: sales.statusCounts[key] || 0, color: STATUS_COLORS[key] }));
  const placed = stages.reduce((sum, stage) => sum + stage.value, 0);
  const biggestShop = Math.max(1, ...sales.byShop.map((shop) => shop.revenue));
  const where = shops.length === 1 ? `in the ${storeLabel(shops[0])} shop` : 'in both shops';

  return (
    <Stack spacing={2.5}>
      <PageHeader title={`${greeting()}, ${seller.name}`}
        subtitle={`${new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · ${house ? `The shop’s own products ${where}` : 'How your products are selling'}`}
        action={<Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>} />
      {!house && data.products === 0 && <Alert severity="info" sx={{ mb: 0 }}>Add your first product to start selling. The store checks each product before it shows to shoppers.</Alert>}

      {/* What is true now, whatever the period */}
      <StatStrip data-dashboard-row="now">
        <StatCard flat icon={<LocalShippingOutlinedIcon />} label="Orders to ship" value={data.toShip} to="/orders">
          {data.toShip ? 'Waiting to be packed and sent' : 'Nothing waiting'}
        </StatCard>
        <StatCard flat icon={<StorefrontOutlinedIcon />} label="In the store" value={stock.live} to="/products">
          {!house && data.pendingProducts > 0 ? `${data.pendingProducts} waiting for approval` : `${plural(data.products, 'product')} in all`}
        </StatCard>
        {house ? (
          <>
            <StatCard flat icon={<ScheduleOutlinedIcon />} label="Waiting for approval" value={data.pendingProducts} to="/products">
              The admin panel approves them
            </StatCard>
            <StatCard flat icon={<WarehouseOutlinedIcon />} label="Low on stock" value={stock.low + stock.out} to="/products">
              {stock.out ? `${stock.out} sold out` : '5 or fewer left'}
            </StatCard>
          </>
        ) : (
          <>
            <StatCard flat icon={<SavingsOutlinedIcon />} label="Owed to you now" value={money(data.money.due)} to="/earnings">
              For delivered items, less commission
            </StatCard>
            <StatCard flat icon={<ScheduleOutlinedIcon />} label="On the way to you" value={money(data.money.pending)} to="/earnings">
              Becomes yours on delivery
            </StatCard>
          </>
        )}
      </StatStrip>

      {/* The period every figure below is for */}
      <Paper data-period-filter={period} sx={{ ...panel, px: { xs: 1.5, sm: 2 }, py: 1.25, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', position: 'sticky', top: 84, zIndex: 5,
        '&::before': { content: '""', position: 'absolute', left: -12, right: -12, top: -14, height: 14, bgcolor: 'background.default' } }}>
        <PeriodChips value={period} onChange={setPeriod} choices={PERIODS} label="Sales period" custom={custom} onCustom={setCustom} customProps={{ 'data-custom-days': true }} />
        <Typography variant="body2" color="text.secondary" sx={{ ml: { md: 'auto' } }}>
          {plural(sales.orders, 'paid order')} with {theirs} {inWords}
        </Typography>
      </Paper>

      {/* The period's four figures */}
      <StatStrip sx={live} data-dashboard-row="period">
        <StatCard flat icon={<PaymentsOutlinedIcon />} label="Sales" value={money(sales.revenue)} trend={trend(sales.revenue, sales.before?.revenue)} spark={spark.map((d) => d.revenue)}>
          {versus}
        </StatCard>
        <StatCard flat icon={<ReceiptLongOutlinedIcon />} label="Paid orders" value={sales.orders} trend={trend(sales.orders, sales.before?.orders)} spark={spark.map((d) => d.orders)}>
          {versus}
        </StatCard>
        <StatCard flat icon={<ShoppingBagOutlinedIcon />} label="Items sold" value={sales.items} trend={trend(sales.items, sales.before?.items)}>
          Average order {money(sales.averageOrder)}
        </StatCard>
        <StatCard flat icon={<PeopleAltOutlinedIcon />} label="Customers" value={sales.customers} trend={trend(sales.customers, sales.before?.customers)}>
          Who bought {theirs}
        </StatCard>
      </StatStrip>

      {/* The period's sales by day, and its orders by where they are now */}
      <Box sx={{ ...twoToOne, alignItems: 'stretch' }} data-dashboard-row="charts">
        <Card title="Sales" sx={live} data-seller-chart={chartOrders}
          subtitle={(
            <>
              <Box component="span" sx={{ ...look.figure, fontSize: '1.45rem', color: 'text.primary', mr: 1, display: { xs: 'block', sm: 'inline' } }}>{metric === 'revenue' ? money(chartTotal) : chartOrders}</Box>
              {metric === 'revenue' ? `from ${plural(chartOrders, 'order')}` : `${chartOrders === 1 ? 'order' : 'orders'}, ${money(chartTotal)}`} {chartWhen(sales)}, a point per day
            </>
          )}
          action={(
            <ToggleButtonGroup size="small" exclusive value={metric} onChange={(event, next) => next && setMetric(next)} aria-label="What the chart shows">
              <ToggleButton value="revenue" sx={{ px: 1.5 }}>Sales</ToggleButton>
              <ToggleButton value="orders" sx={{ px: 1.5 }}>Orders</ToggleButton>
            </ToggleButtonGroup>
          )}>
          <AreaChart data={chart} height={wide && sales.byShop.length > 0 ? 400 : 280} color={metric === 'revenue' ? brand.primary.dark : statusTones.blue}
            format={metric === 'revenue' ? money : (n) => plural(n, 'order')}
            axisFormat={metric === 'revenue' ? (n) => compactMoney(n, data.currency) : (n) => (Number.isInteger(n) ? String(n) : '')} />
        </Card>

        <Card title="Orders by status" subtitle={`${plural(placed, 'order')} paid for ${inWords}${stages[3].value ? ', the cancelled ones too' : ''}`} sx={live} data-card="status-chart">
          {placed ? <Donut segments={stages} centerLabel="orders" /> : <Typography color="text.secondary" sx={{ py: 1 }}>No orders with {theirs} {inWords}.</Typography>}
          {/* Sales in each shop, for those who sell in both */}
          {sales.byShop.length > 0 && (
            <Box data-by-shop sx={{ mt: 2.5, pt: 2, borderTop: 1, borderColor: 'divider' }}>
              <Typography sx={{ fontWeight: 600, fontSize: '.8rem', color: 'text.secondary', mb: 1.25 }}>Sales by shop</Typography>
              <Stack spacing={1.25}>
                {sales.byShop.map((shop) => (
                  <Box key={shop.store}>
                    <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 1, fontSize: '.86rem', mb: 0.5 }}>
                      <span>{storeLabel(shop.store)}</span>
                      <Box component="span" sx={{ fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{money(shop.revenue)}</Box>
                    </Stack>
                    <Box sx={{ height: 6, borderRadius: 3, bgcolor: look.canvas, overflow: 'hidden' }}>
                      <Box sx={{ height: '100%', width: `${Math.max(2, (shop.revenue / biggestShop) * 100)}%`, borderRadius: 3, bgcolor: 'primary.dark' }} />
                    </Box>
                  </Box>
                ))}
              </Stack>
            </Box>
          )}
        </Card>
      </Box>

      {/* The latest orders, and beside them the best sellers and what is running out */}
      <Box sx={{ ...twoToOne, alignItems: 'start' }} data-dashboard-row="lists">
        <Box sx={{ minWidth: 0 }}>
          <LatestOrders orders={data.recentOrders} onChanged={reload} house={house} />
        </Box>
        <Stack spacing={2.5} sx={{ minWidth: 0 }}>
          <Card title="Best sellers" subtitle={`By items sold ${inWords}`} sx={live} data-card="best-sellers">
            {sales.topProducts.length === 0
              ? <Typography color="text.secondary">Nothing sold {inWords}.</Typography>
              : sales.topProducts.map((p, index) => (
                <Stack key={`${p.product_id}-${p.name}`} direction="row" spacing={1.5} sx={listRow(index)}>
                  <Box sx={{ width: 24, height: 24, borderRadius: '7px', display: 'grid', placeItems: 'center', flexShrink: 0, fontSize: '.75rem', fontWeight: 700, color: 'primary.dark', bgcolor: look.well }}>{index + 1}</Box>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    {p.product_id
                      ? <Link component={RouterLink} to={`/products/${p.product_id}`} underline="hover" sx={{ fontWeight: 500, fontSize: '.9rem', color: 'text.primary', display: 'block' }} noWrap>{p.name}</Link>
                      : <Typography sx={{ fontWeight: 500, fontSize: '.9rem' }} noWrap>{p.name}</Typography>}
                    <Typography variant="caption" color="text.secondary">{p.quantity} sold</Typography>
                  </Box>
                  <Typography sx={{ fontWeight: 600, fontSize: '.88rem', fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{money(p.revenue)}</Typography>
                </Stack>
              ))}
          </Card>
          <Card title="Low on stock" subtitle="In the store with 5 or fewer left" data-card="low-stock"
            action={<Link component={RouterLink} to="/products" underline="hover" sx={{ fontWeight: 600, fontSize: '.85rem', color: 'primary.dark' }}>Products</Link>}>
            {stock.lowStock.length === 0
              ? (
                <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
                  <TaskAltOutlinedIcon sx={{ color: 'success.main' }} /> <Typography color="text.secondary">Every product in the store has more than 5 left.</Typography>
                </Stack>
              )
              : stock.lowStock.map((p, index) => (
                <Stack key={p.id} direction="row" spacing={1} sx={{ ...listRow(index), justifyContent: 'space-between' }}>
                  <Box sx={{ minWidth: 0 }}>
                    <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 500, fontSize: '.9rem', color: 'text.primary' }}>{p.name}</Link>
                    <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{[p.unit, shops.length > 1 && storeLabel(p.store)].filter(Boolean).join(' · ')}</Typography>
                  </Box>
                  <StatusDot tone={p.stock < 1 ? 'red' : 'accent'} label={p.stock < 1 ? 'Sold out' : `${p.stock} left`} />
                </Stack>
              ))}
          </Card>
        </Stack>
      </Box>

      {/* Where the parcels are collected from */}
      {house ? (
        <Box>
          <Alert severity="info" sx={{ mb: 2.5 }} data-house-note>
            This is the shop&rsquo;s own account. Add and edit the shop&rsquo;s products and its pickup points here, and send their orders under Orders: book a courier with Shiprocket, deliver it yourselves or enter another courier&rsquo;s tracking number.
            The admin panel approves the products and has the money.
          </Alert>
          <HousePickups stores={shops} />
        </Box>
      ) : <SellerPickups />}
    </Stack>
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
                        <Box sx={{ width: 52, aspectRatio: '4 / 3', borderRadius: 1.5, overflow: 'hidden', flexShrink: 0 }}><ProductImage product={p} sizes="thumb" /></Box>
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

// The seller's part of an order: what comes next by hand, and the button that does it. A paid order
// is placed, then approved by the shop (the house account here, or the admin panel): it is then
// ready for shipment, and only then can its parcels be sent. Items are marked shipped only by
// sending their parcel (the Shipment panel on the order's page: own delivery or another courier,
// and Shiprocket for the house account), so the customer is always told how it travels; and not
// put back to ready once sent, as they could not be marked shipped again.
const NEXT = { shipped: ['delivered', 'Mark delivered'] };
// The house account approves a placed order
const APPROVE = ['ready', 'Approve order'];
const nextFor = (order, house) => NEXT[order.status] || (house && order.status === 'processing' ? APPROVE : null);
// The step back after a mistake
const BACK = { delivered: ['shipped', 'Not delivered yet'] };
const ORDER_FILTERS = [['processing', 'Order placed'], ['ready', 'Ready to ship'], ['shipped', 'Shipped'], ['delivered', 'Delivered'], ['cancelled', 'Cancelled'], ['all', 'All']];
// What to say when a tab has no orders. "good" ones are tabs you want to be empty.
const ORDER_EMPTY = {
  processing: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No new orders', text: 'Every paid order has been approved. New orders appear here the moment a customer pays.' },
  ready: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'All caught up', text: 'Nothing is waiting to be shipped. Orders appear here once the shop approves them.' },
  shipped: { icon: <LocalShippingOutlinedIcon />, title: 'Nothing on the way', text: 'Orders you have shipped stay here until they are marked delivered.' },
  delivered: { icon: <Inventory2OutlinedIcon />, title: 'No delivered orders yet', text: 'Orders move here once they are marked delivered.' },
  cancelled: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No cancelled orders', text: 'Nothing has been cancelled.' },
  all: { icon: <ReceiptLongOutlinedIcon />, title: 'No orders yet', text: 'Orders appear here as soon as a customer pays for a product.' },
};

// Moves the seller's items of an order on (the shop's own, for the house account), or (the house
// account, 'ready' for a placed order) approves the order. Resolves to true when it worked. The
// "to ship" count in the menu follows.
function useMoveOrder() {
  const dispatch = useDispatch();
  return async (order, status) => {
    // Marking delivered tells the customer so: it asks first (and is on the order's own page only)
    if (status === 'delivered') {
      const agreed = await confirmAction({
        title: `Mark order ${order.order_no} as delivered?`,
        text: 'The customer is told it has been delivered. Do this only once the parcel has reached them.',
        confirmText: 'Mark delivered', cancelText: 'Not yet', icon: 'question', danger: false,
      });
      if (!agreed) return false;
    }
    try {
      if (status === 'ready' && order.status === 'processing') await sellerService.approveOrder(order.id);
      else await dispatch(setSellerOrderStatus({ id: order.id, status })).unwrap();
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
  const house = useSelector((state) => state.seller.seller?.house);
  const move = useMoveOrder();
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(false);
  // Delivered is marked on the order's own page only, not from a row where it is easily clicked by mistake
  const next = nextFor(order, house)?.[0] === 'delivered' ? null : nextFor(order, house);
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

// Phones: an order as a card, so nothing runs off the side of the screen
function SellerOrderCard({ order: o, onChanged, house }) {
  return (
    <Box data-seller-order={o.id} data-status={o.status} sx={{ px: 2, py: 1.75, '& + &': { borderTop: `1px solid ${look.rowLine}` } }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Box sx={{ minWidth: 0 }}>
          <Link component={RouterLink} to={`/orders/${o.id}`} sx={{ fontWeight: 700 }}>{o.order_no}</Link>
          <Typography variant="caption" color="secondary.dark" sx={{ display: 'block', fontWeight: 600 }}>{storeLabel(o.store || 'agro')} shop</Typography>
        </Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(house ? o.total : o.earning, o.currency)}</Typography>
          {!house && <Typography variant="caption" color="text.secondary">of {formatMoney(o.total, o.currency)}</Typography>}
        </Box>
      </Stack>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 1 }}>
        <Initials name={o.customer_name} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontSize: '.9rem', fontWeight: 500 }}>{o.customer_name}</Typography>
          <Typography noWrap variant="caption" color="text.secondary" sx={{ display: 'block' }}>{[o.city, formatDate(o.paid_at || o.created_at)].filter(Boolean).join(' · ')}</Typography>
        </Box>
      </Stack>
      <Typography variant="body2" color="text.secondary" sx={{ mt: 1, display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden', fontSize: '.84rem' }}>{itemsLine(o)}</Typography>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mt: 1.25, flexWrap: 'wrap', rowGap: 1 }}>
        <StatusChip status={o.status} />
        {onChanged && o.status !== 'cancelled' && <Box sx={{ ml: 'auto !important' }}><OrderActions order={o} onChanged={onChanged} /></Box>}
      </Stack>
    </Box>
  );
}

// The orders as a table, like the admin panel's (cards on phones). With `onChanged`, each row has
// its processing buttons; `compact` (the dashboard) leaves the date and the items out.
function OrderTable({ orders, onChanged, toolbar, footer, empty, compact = false }) {
  const house = useSelector((state) => state.seller.seller?.house);
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  if (phone) {
    return (
      <TablePanel>
        {toolbar}
        {empty}
        {!empty && (
          <Box data-seller-orders={orders.length} sx={{ borderTop: toolbar ? `1px solid ${look.rowLine}` : 0 }}>
            {orders.map((o) => <SellerOrderCard key={o.id} order={o} onChanged={onChanged} house={house} />)}
          </Box>
        )}
        {footer}
      </TablePanel>
    );
  }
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
              <TableCell sx={{ maxWidth: 240 }}>
                <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
                  <Initials name={o.customer_name} />
                  <Box sx={{ minWidth: 0 }}>
                    <Typography noWrap sx={{ fontSize: 'inherit', fontWeight: 500 }}>{o.customer_name}</Typography>
                    {o.city && <Typography variant="body2" color="text.secondary" noWrap sx={{ fontSize: '.8rem' }}>{o.city}</Typography>}
                  </Box>
                </Stack>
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
  // The house account starts with the orders to approve; a seller with those ready to send
  const filter = ORDER_FILTERS.some(([value]) => value === requested) ? requested : house ? 'processing' : 'ready';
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

      <Box data-order-tiles sx={{ display: 'grid', gap: 2, mb: 3, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(5, minmax(0, 1fr))' } }}>
        <OrderTile to="/orders?filter=processing" active={filter === 'processing'} icon={<ReceiptLongOutlinedIcon />} label={house ? 'To approve' : 'Order placed'} color="#d97706"
          count={countOf('processing')} note={counts ? (counts.processing ? (house ? `${money(counts.processingValue)} placed, to approve` : 'Waiting for the shop to approve') : 'No new orders') : ' '} />
        <OrderTile to="/orders?filter=ready" active={filter === 'ready'} icon={<Inventory2OutlinedIcon />} label="Ready to ship" color="#0f8b8d"
          count={countOf('ready')} note={counts ? (counts.ready ? `${money(counts.readyValue)} to send out` : 'Nothing to pack') : ' '} />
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
  const next = nextFor(order, house);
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
            <OrderProgress status={order.status}>
              <Stack direction="row" spacing={1} sx={{ flexShrink: 0, justifyContent: 'center' }}>
                {next ? <Button variant="contained" size="large" disabled={busy} onClick={() => change(next[0])} data-next-step={next[0]}>{next[1]}</Button>
                  : order.status === 'processing'
                    ? <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', maxWidth: { md: 260 } }} data-ship-hint>Waiting for the shop to approve this order. You can send your items once it is ready for shipment.</Typography>
                    : order.status === 'ready'
                      ? <Typography variant="body2" sx={{ color: 'text.secondary', textAlign: 'center', maxWidth: { md: 260 } }} data-ship-hint>Marked shipped once {(order.shipments || []).length > 1 ? 'its parcels are' : 'the parcel is'} sent: see Shipment below.</Typography>
                      : <Typography color="success.main" sx={{ fontWeight: 600, textAlign: 'center' }}>Delivered</Typography>}
              </Stack>
            </OrderProgress>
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
      <PageHeader title="Earnings" subtitle={`The store keeps ${data.commission}% of what you sell as commission, with ${data.commission_gst ?? 0}% GST on it. The rest is yours once the items are delivered.`}
        action={<ExportButton report={async () => earningsReport(data, seller?.name)} />} />
      <StatStrip sx={{ mb: 3 }}>
        <StatCard flat icon={<ReceiptLongOutlinedIcon />} label="Sales" value={money(data.money.sales)}>
          Commission {money(data.money.commission)}{data.money.commission_gst ? ` + GST ${money(data.money.commission_gst)}` : ''}
        </StatCard>
        <StatCard flat icon={<SavingsOutlinedIcon />} label="Owed to you now" value={money(data.money.due)} />
        <StatCard flat icon={<ScheduleOutlinedIcon />} label="On the way to you" value={money(data.money.pending)}>
          Becomes yours on delivery
        </StatCard>
        <StatCard flat icon={<PaymentsOutlinedIcon />} label="Paid to you so far" value={money(data.money.paid)} />
      </StatStrip>
      <SellerSplit load={sellerService.getEarningsSplit} name={seller?.name} forSeller sx={{ mb: 3 }} />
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

// Phones and tablets: the sections as tabs along the bottom (short names)
const TAB_NAMES = { '/': 'Home', '/products': 'Products', '/orders': 'Orders', '/earnings': 'Earnings', '/profile': 'Profile' };

function Shell() {
  const dispatch = useDispatch();
  const location = useLocation();
  const storeName = BUSINESS_NAME;
  const seller = useSelector((state) => state.seller.seller);
  const counts = useSelector((state) => state.seller.dashboard.data);
  const nav = navFor(seller);
  const here = nav.find((item) => isActive(item, location.pathname));
  // Copies of the main photos for link previews that are still to make (utils/sharePictures.js)
  useEffect(() => makeSharePicturesSoon(sellerService.sharePicturesNeeded, sellerService.saveSharePicture), []);

  // Keeps the "to ship" count fresh as the seller moves around
  useEffect(() => { dispatch(fetchSellerDashboard()); }, [dispatch, location.pathname]);

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default', color: 'text.primary' }}>
      {/* Computers: the menu at the side */}
      <Box sx={{ display: { xs: 'none', md: 'block' }, width: 256, flexShrink: 0 }}>
        <Stack data-seller-sidebar sx={{ position: 'fixed', top: 0, bottom: 0, left: 0, width: 256, color: look.sideInk, background: look.side }}>
          <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', px: 2.25, height: 72, flexShrink: 0, borderBottom: `1px solid ${look.sideLine}` }}>
            <LogoMark size={38} />
            <Box sx={{ minWidth: 0 }}>
              <Typography noWrap sx={{ fontFamily: displayFont, fontWeight: 700, fontSize: '.98rem', lineHeight: 1.25, color: '#fff' }}>{storeName}</Typography>
              <Typography sx={{ fontSize: '.75rem', lineHeight: 1.3, color: look.sideMuted }}>Seller panel</Typography>
            </Box>
          </Stack>
          <Box component="nav" aria-label="Seller sections" sx={{ flex: 1, overflowY: 'auto', px: 1.5, py: 1.75, ...darkScroll }}>
            {nav.map((item) => <SideLink key={item.to} item={item} active={isActive(item, location.pathname)} count={item.badge ? counts?.[item.badge] || 0 : 0} />)}
          </Box>
          <Stack spacing={0.25} sx={{ px: 1.5, py: 1.25, borderTop: `1px solid ${look.sideLine}` }}>
            <Typography sx={{ px: 1.25, pb: 0.5, fontSize: '.75rem', fontWeight: 600, color: look.sideMuted }}>The shops</Typography>
            {STORES.filter((store) => !seller.stores || seller.stores.includes(store.id)).map((store) => (
              <Box key={store.id} component="a" href={siteUrl(store.id)} target="_blank" rel="noreferrer"
                sx={{ display: 'flex', alignItems: 'center', gap: 1.25, height: 34, px: 1.25, borderRadius: '9px', fontSize: '.84rem', fontWeight: 500, color: look.sideInk, textDecoration: 'none', '&:hover': { bgcolor: 'rgba(255,255,255,.05)', color: '#fff' } }}>
                <OpenInNewIcon sx={{ fontSize: 16 }} />View {store.name} shop
              </Box>
            ))}
          </Stack>
        </Stack>
      </Box>

      <Box sx={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column' }}>
        <Box component="header" sx={topBar}>
          {/* Phones: the shop's mark, as the side menu is not there */}
          <Box sx={{ display: { md: 'none' } }}><LogoMark size={34} /></Box>
          <Typography component="div" data-breadcrumb noWrap sx={{ fontSize: '.88rem', color: 'text.secondary', minWidth: 0 }}>
            Seller panel
            {here && <><Box component="span" sx={{ mx: 0.75, opacity: 0.6 }}>/</Box><Box component="span" sx={{ fontWeight: 600, color: 'text.primary' }}>{here.label}</Box></>}
          </Typography>
          <Box sx={{ flex: 1 }} />
          <AccountMenu seller={seller} />
        </Box>

        <Box component="main" sx={{ flex: 1, minWidth: 0, ...workspacePadding, ...workspace }}>
          <Enter id={location.pathname} sx={{ maxWidth: 1180, mx: 'auto' }}>
            <Routes>
              <Route index element={<Dashboard />} />
              <Route path="products" element={<Products />} />
              <Route path="products/new" element={<NewProduct />} />
              <Route path="products/:id" element={<EditProduct />} />
              <Route path="orders" element={<Orders />} />
              <Route path="orders/:id" element={<OrderView />} />
              {!seller.house && <Route path="earnings" element={<Earnings />} />}
              <Route path="profile" element={<MyProfile />} />
              <Route path="*" element={<Navigate to="/" replace />} />
            </Routes>
          </Enter>
        </Box>
      </Box>

      <TabBar tabs={nav.map((item) => ({ ...item, label: TAB_NAMES[item.to] || item.label }))} counts={counts} label="Seller sections" />
    </Box>
  );
}

export default function SellerApp() {
  const dispatch = useDispatch();
  const { seller, checked } = useSelector((state) => state.seller);

  useEffect(() => { dispatch(fetchSeller()); }, [dispatch]);

  return (
    <ThemeProvider theme={adminTheme}>
      {!checked ? <Loading fullPage /> : (
        <Routes>
          {/* The link from the email that sets a forgotten password works signed in or not */}
          <Route path="reset-password" element={<ResetPassword />} />
          {!seller && <Route path="forgot-password" element={<ForgotPassword />} />}
          <Route path="*" element={seller ? <Shell /> : <Login />} />
        </Routes>
      )}
    </ThemeProvider>
  );
}
