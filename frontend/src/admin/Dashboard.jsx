import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import OpenInNewIcon from '@mui/icons-material/OpenInNew';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import RequestQuoteOutlinedIcon from '@mui/icons-material/RequestQuoteOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import StoreMallDirectoryOutlinedIcon from '@mui/icons-material/StoreMallDirectoryOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import { useLoad } from '../hooks.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, StatusDot } from '../components/ui.jsx';
import { admin as look, panel, statusTones } from '../theme.js';
import { formatMoney, STATUS_LABELS } from '../utils/format.js';
import { AreaChart, Donut, SparkArea } from './charts.jsx';
import { OrderTable } from './Orders.jsx';
import { Pager, useTable } from './tableTools.jsx';
import { ExportButton } from './ExportMenu.jsx';
import { salesReport } from './exportColumns.js';
import { brand } from '../brand.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';
import { daysInWords, periodChoices, PeriodChips } from './PeriodFilter.jsx';

export const STATUS_COLORS = { awaiting_payment: statusTones.grey, processing: statusTones.accent, ready: statusTones.teal, shipped: statusTones.blue, delivered: statusTones.green, cancelled: statusTones.red };

// "9 Oct" from "2026-10-09"
const shortDay = (day) => new Date(`${day}T00:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
// ₹1.2L / ₹45K style for the chart's axis, where space is tight
const compactMoney = (minor, currency) => {
  try {
    return new Intl.NumberFormat('en-IN', { style: 'currency', currency, notation: 'compact', maximumFractionDigits: 1 }).format(minor / 100);
  } catch {
    return String(Math.round(minor / 100));
  }
};

// Change from one period to the next, as a percentage. null when there is nothing to compare with.
function change(now, before) {
  if (!before) return now > 0 ? { text: 'New', up: true } : null;
  const percent = Math.round(((now - before) / before) * 100);
  return { text: `${percent > 0 ? '+' : percent < 0 ? '−' : ''}${Math.abs(percent)}%`, up: percent >= 0, flat: percent === 0 };
}

// The small band with a figure's change: green going up, red going down
export function TrendChip({ now, before }) {
  const trend = change(now, before);
  if (!trend) return null;
  const [color, bgcolor] = trend.flat ? [look.muted, look.canvas] : trend.up ? [look.up, look.upBg] : ['#b42318', '#fdecea'];
  return (
    <Box component="span" data-trend={trend.flat ? 'flat' : trend.up ? 'up' : 'down'}
      sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.25, px: 0.85, py: 0.2, borderRadius: '6px', fontSize: '.75rem', fontWeight: 600, color, bgcolor, whiteSpace: 'nowrap', flexShrink: 0 }}>
      {!trend.flat && trend.text !== 'New' && (trend.up ? <ArrowUpwardIcon sx={{ fontSize: 12 }} /> : <ArrowDownwardIcon sx={{ fontSize: 12 }} />)}
      {trend.text}
    </Box>
  );
}

// A figure with its label, in the same calm style everywhere (the dashboard, a customer, a
// seller). `trend` is a TrendChip beside the label; `spark` draws a trend line under the
// figure; `to` makes the whole tile a link. `flat`: one cell of a StatStrip, no box of its own.
export function StatCard({ icon, label, value, to, spark, trend, children, flat = false }) {
  const link = to ? { component: RouterLink, to } : {};
  return (
    <Box {...link} data-stat={label}
      sx={{
        ...(flat ? { bgcolor: '#fff' } : panel), px: { xs: 2, sm: 2.5 }, py: { xs: 1.75, sm: 2.25 }, display: 'flex', flexDirection: 'column', minWidth: 0, textDecoration: 'none', color: 'text.primary',
        ...(to && { transition: 'background-color .15s, border-color .15s', '&:hover': flat ? { bgcolor: look.thead } : { borderColor: 'primary.light' } }),
      }}>
      {/* The trend drops under the label when both do not fit; on phones a long label takes two lines */}
      <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', minWidth: 0, flexWrap: 'wrap', gap: 0.75 }}>
        <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary', minWidth: 0, '& svg': { fontSize: 17, flexShrink: 0 } }}>
          {icon}
          <Typography variant="body2" sx={{ fontWeight: 500, fontSize: '.84rem', lineHeight: 1.3, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: { xs: 'normal', sm: 'nowrap' } }}>{label}</Typography>
        </Stack>
        {trend}
      </Stack>
      <Typography sx={{ ...look.figure, fontSize: { xs: '1.4rem', sm: '1.7rem' }, mt: 1, overflowWrap: 'anywhere' }}>{value}</Typography>
      {children && <Box sx={{ mt: 0.5, minWidth: 0, color: 'text.secondary', fontSize: '.78rem' }}>{children}</Box>}
      {spark && <Box sx={{ mt: 'auto', pt: 1.25 }}><SparkArea values={spark} /></Box>}
    </Box>
  );
}

// Figures side by side in one box, divided by hairlines (the dashboards' top row). `columns`:
// how many across at each size; the number of figures should fill the rows.
export function StatStrip({ children, columns = { xs: 2, lg: 4 }, sx, ...props }) {
  const across = Object.fromEntries(Object.entries(columns).map(([size, n]) => [size, `repeat(${n}, minmax(0, 1fr))`]));
  return (
    <Paper {...props} sx={{ ...panel, overflow: 'hidden', display: 'grid', gap: '1px', bgcolor: `${look.line} !important`, gridTemplateColumns: across, ...sx }}>
      {children}
    </Paper>
  );
}

export const statGrid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } };

// A titled white box on the dashboard
export function Card({ title, subtitle, action, children, sx, ...props }) {
  return (
    <Paper {...props} sx={{ ...panel, p: { xs: 2, sm: 2.5 }, minWidth: 0, ...sx }}>
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        {/* The title takes the room there is, so a short action stays beside it */}
        <Box sx={{ flex: '1 1 140px', minWidth: 0 }}>
          <Typography variant="h2">{title}</Typography>
          {subtitle && <Box sx={{ mt: 0.5, color: 'text.secondary', fontSize: '.875rem' }}>{subtitle}</Box>}
        </Box>
        {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
      </Stack>
      {children}
    </Paper>
  );
}

// "Good morning" by the time of day here
export function greeting(now = new Date()) {
  const hour = now.getHours();
  return hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
}

// The periods the dashboard can be looked at over: [value, on the button, in a sentence, "vs …"]
export const PERIODS = [
  ['1', 'Today', 'today', 'yesterday'],
  ['7', '7 days', 'in the last 7 days', 'prior 7 days'],
  ['30', '30 days', 'in the last 30 days', 'prior 30 days'],
  ['90', '90 days', 'in the last 90 days', 'prior 90 days'],
  ['365', '12 months', 'in the last 12 months', 'prior 12 months'],
  ['all', 'All time', 'since the store opened', ''],
  // Days of one's own (asked for on 31 Dec 2026), compared with as many days just before them
  ['custom', 'Custom', 'on the days chosen', 'the days before'],
];

// The days of Custom, remembered under `key` with the period: this month to start with
export function useCustomDays(key) {
  const [custom, setCustom] = useState(() => {
    try { const saved = JSON.parse(localStorage.getItem(key) || 'null'); if (saved && saved.from && saved.to) return saved; } catch { /* none kept */ }
    const { month } = periodChoices();
    return { from: month.from, to: month.to };
  });
  useEffect(() => { try { localStorage.setItem(key, JSON.stringify(custom)); } catch { /* remembered for this visit only */ } }, [key, custom]);
  return [custom, setCustom];
}

// The days asked for: Custom's, the earlier first (undefined while one of them is still empty), or
// null for the other periods
export function customRange(period, custom) {
  if (period !== 'custom') return null;
  if (!custom.from || !custom.to) return undefined;
  return custom.from <= custom.to ? custom : { from: custom.to, to: custom.from };
}

// The period in words, from the figures the server sent for it: [in a sentence, "vs …"]
export function periodWords(period, sales) {
  if (period === 'custom' && sales && sales.from) return [sales.from === sales.to ? `on ${daysInWords(sales.from, sales.to)}` : `from ${daysInWords(sales.from, sales.to)}`, 'the days before'];
  const [, , inWords, than] = PERIODS.find(([value]) => value === period) || PERIODS[2];
  return [inWords, than];
}

// The days of the sales chart in words: "in the last 30 days", or the first and last day it shows
export const chartWhen = (sales) => (sales.days === 'custom' && sales.series.length ? `from ${daysInWords(sales.series[0].day, sales.series[sales.series.length - 1].day)}` : `in the last ${sales.chartDays} days`);

const PERIOD_KEY = 'adminDashboardPeriod';

// The admin's home page, kept to what is looked at every day (asked for on 3 Dec 2026): the sales
// period's four figures, the sales graph and orders by status, the latest orders and what is waiting.
export default function Dashboard() {
  const storeName = useSelector((state) => state.store.settings.store_name);
  // What is true right now, whatever period is chosen: what is waiting, stock, recent orders
  const { data, error } = useLoad(fetchDashboard, (state) => state.adminDashboard.summary);
  const [metric, setMetric] = useState('revenue');
  const recent = useTable(data?.recentOrders, { pageSize: 5 });

  // The sales figures for the period chosen at the top; the choice is remembered
  const [period, setPeriod] = useState(() => {
    try { const saved = localStorage.getItem(PERIOD_KEY); return PERIODS.some(([value]) => value === saved) ? saved : '30'; } catch { return '30'; }
  });
  const [custom, setCustom] = useCustomDays(`${PERIOD_KEY}Days`);
  const range = customRange(period, custom);
  const [sales, setSales] = useState(null);
  const [salesError, setSalesError] = useState(null);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    // Custom waits for both of its days
    if (range === undefined) return undefined;
    let current = true;
    setSwitching(true);
    adminService.getDashboardPeriod(period, range)
      .then((result) => { if (current) { setSales(result); setSalesError(null); setSwitching(false); } })
      .catch((err) => { if (current) { setSalesError(err.message); setSwitching(false); } });
    try { localStorage.setItem(PERIOD_KEY, period); } catch { /* remembered for this visit only */ }
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [period, range?.from, range?.to]);

  if (error || salesError) return <ErrorAlert>{error?.message || salesError}</ErrorAlert>;
  if (!data || !sales) return <Loading />;

  const money = (minor) => formatMoney(minor, data.currency);
  const [inWords, than] = periodWords(period, sales);
  const chart = sales.series.map((d) => ({ label: shortDay(d.day), value: d[metric] }));
  const spark = sales.series.slice(-14);
  const statuses = Object.keys(STATUS_LABELS).map((key) => ({ label: STATUS_LABELS[key], value: sales.statusCounts[key] || 0, color: STATUS_COLORS[key] }));
  const placed = statuses.reduce((sum, status) => sum + status.value, 0);
  const plural = (n, one, many) => (n === 1 ? one : many);
  // What is waiting for the admin, most pressing first. Only the lines with something in them show.
  const todo = [
    { count: data.toApprove, label: plural(data.toApprove, 'New order to approve', 'New orders to approve'), to: '/orders?filter=processing', icon: <TaskAltOutlinedIcon /> },
    { count: data.toFulfil, label: plural(data.toFulfil, 'Order ready to ship', 'Orders ready to ship'), to: '/orders?filter=ready', icon: <LocalShippingOutlinedIcon /> },
    { count: data.supportOpen, label: plural(data.supportOpen, 'Support request to answer', 'Support requests to answer'), to: '/support', icon: <SupportAgentOutlinedIcon /> },
    { count: data.enquiriesNew, label: plural(data.enquiriesNew, 'Bulk enquiry to answer', 'Bulk enquiries to answer'), to: '/enquiries', icon: <RequestQuoteOutlinedIcon /> },
    { count: data.pendingProducts, label: plural(data.pendingProducts, 'Seller product to approve', 'Seller products to approve'), to: '/products?show=pending', icon: <Inventory2OutlinedIcon /> },
    { count: data.pendingSellers, label: plural(data.pendingSellers, 'Seller application to review', 'Seller applications to review'), to: '/sellers', icon: <StoreMallDirectoryOutlinedIcon /> },
    { count: data.pendingReviews, label: plural(data.pendingReviews, 'Customer review to approve', 'Customer reviews to approve'), to: '/reviews', icon: <RateReviewOutlinedIcon /> },
  ].filter((item) => item.count > 0);
  // Jobs to do, plus products to restock
  const waiting = todo.length + data.lowStock.length;
  const trend = (now, before) => (sales.before ? <TrendChip now={now} before={before} /> : null);
  const versus = sales.before ? `vs ${than}` : 'Since the store opened';
  // Everything that follows the period fades while another period is being fetched
  const live = { transition: 'opacity .2s', opacity: switching ? 0.5 : 1 };
  const twoToOne = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(0, 1fr)' } };
  const chartTotal = sales.series.reduce((sum, d) => sum + d.revenue, 0);
  const chartOrders = sales.series.reduce((sum, d) => sum + d.orders, 0);
  // A day's average order, for its trend line (0 on a day without orders)
  const averages = spark.map((d) => (d.orders ? d.revenue / d.orders : 0));

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { md: 'flex-end' } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1" data-greeting sx={{ fontSize: { xs: '1.6rem', md: '1.85rem' } }}>{greeting()}</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5, fontSize: '.92rem' }}>
            {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })} · {storeName || storeLabel(currentStore())}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.25} sx={{ flexShrink: 0 }}>
          <Button component="a" href={siteUrl(currentStore())} target="_blank" rel="noreferrer" variant="outlined" endIcon={<OpenInNewIcon sx={{ fontSize: '16px !important' }} />}>View shop</Button>
          <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
        </Stack>
      </Stack>

      {/* Shoppers cannot order yet (Settings › Online orders): switched off, or payments still in test */}
      {!data.ordersForEveryone && (
        <Alert severity="info" data-orders-closed sx={{ mb: 0 }}
          action={<Button component={RouterLink} to="/settings/orders" color="inherit" size="small" sx={{ whiteSpace: 'nowrap' }}>Online orders</Button>}>
          <strong>{data.ordersOpen ? 'Online orders are on, but payments are in test.' : 'Online ordering is off.'}</strong> Shoppers can browse and fill their carts in the {storeLabel(currentStore())} shop, but cannot order or pay
          {data.ordersOpen ? ' until payments are live.' : '.'}
          {data.testCustomers > 0 && ` Your ${data.testCustomers === 1 ? 'test customer' : `${data.testCustomers} test customers`} can order${data.paymentTest ? ' with test payments' : ''}.`}
        </Alert>
      )}
      {data.ordersForEveryone && data.paymentProvider !== 'mock' && data.shippingMode !== 'live' && (
        <Alert severity="warning" data-shipping-test sx={{ mb: 0 }}
          action={<Button component={RouterLink} to="/settings/orders" color="inherit" size="small" sx={{ whiteSpace: 'nowrap' }}>Online orders</Button>}>
          <strong>Delivery is in test.</strong> Customers are ordering and paying, but a courier booked from an order&rsquo;s page is not really booked. Switch delivery to live.
        </Alert>
      )}
      {data.paymentProvider === 'mock' && (
        <Alert severity="warning">
          <strong>Test payments are on.</strong> Customers are not charged and anyone can complete an order for free.
          Set PAYMENT_PROVIDER and your gateway key in backend/.env before taking real orders.
        </Alert>
      )}
      {data.paymentConfigError && <ErrorAlert sx={{ mb: 0 }}><strong>Card payments are not working:</strong> {data.paymentConfigError}</ErrorAlert>}

      {/* The period every sales figure below is for */}
      <Paper data-period-filter={period} sx={{ ...panel, px: { xs: 1.5, sm: 2 }, py: 1.25, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', position: 'sticky', top: 84, zIndex: 5,
        '&::before': { content: '""', position: 'absolute', left: -12, right: -12, top: -14, height: 14, bgcolor: 'background.default' } }}>
        <PeriodChips value={period} onChange={setPeriod} choices={PERIODS} label="Sales period" custom={custom} onCustom={setCustom} customProps={{ 'data-custom-days': true }} />
        <Typography variant="body2" color="text.secondary" sx={{ ml: { md: 'auto' } }}>
          {sales.orders} paid order{sales.orders === 1 ? '' : 's'} {inWords}
        </Typography>
        <ExportButton size="small" label="Sales report" report={async () => salesReport(sales, inWords)} />
      </Paper>

      {/* The period's four figures. "Waiting to ship" is under Needs your attention and today's sales are the Today period, so neither repeats here. */}
      <StatStrip sx={live} data-dashboard-row="period">
        <StatCard flat icon={<PaymentsOutlinedIcon />} label="Revenue" value={money(sales.revenue)} trend={trend(sales.revenue, sales.before?.revenue)} spark={spark.map((d) => d.revenue)}>
          {versus}
        </StatCard>
        <StatCard flat icon={<ReceiptLongOutlinedIcon />} label="Paid orders" value={sales.orders} trend={trend(sales.orders, sales.before?.orders)} spark={spark.map((d) => d.orders)}>
          {versus}
        </StatCard>
        <StatCard flat icon={<ShoppingBagOutlinedIcon />} label="Average order" value={money(sales.averageOrder)} spark={averages}>
          Tax in these sales: {money(sales.tax)}
        </StatCard>
        <StatCard flat icon={<PeopleAltOutlinedIcon />} label={period === 'all' ? 'Customers' : 'New customers'} value={sales.newCustomers} to="/customers">
          {data.customers} registered in all
        </StatCard>
      </StatStrip>

      {/* The period's sales by day, and its orders by where they are now */}
      <Box sx={{ ...twoToOne, alignItems: 'stretch' }} data-dashboard-row="charts">
        <Card title="Sales" sx={live} data-card="sales-chart"
          subtitle={(
            <>
              <Box component="span" sx={{ ...look.figure, fontSize: '1.45rem', color: 'text.primary', mr: 1, display: { xs: 'block', sm: 'inline' } }}>{metric === 'revenue' ? money(chartTotal) : chartOrders}</Box>
              {metric === 'revenue' ? `from ${chartOrders} order${chartOrders === 1 ? '' : 's'}` : `order${chartOrders === 1 ? '' : 's'}, ${money(chartTotal)}`} {chartWhen(sales)}, a point per day
            </>
          )}
          action={(
            <ToggleButtonGroup size="small" exclusive value={metric} onChange={(event, next) => next && setMetric(next)} aria-label="What the chart shows">
              <ToggleButton value="revenue" sx={{ px: 1.5 }}>Revenue</ToggleButton>
              <ToggleButton value="orders" sx={{ px: 1.5 }}>Orders</ToggleButton>
            </ToggleButtonGroup>
          )}>
          <AreaChart data={chart} color={metric === 'revenue' ? brand.primary.dark : statusTones.blue}
            format={metric === 'revenue' ? money : (n) => `${n} order${n === 1 ? '' : 's'}`}
            axisFormat={metric === 'revenue' ? (n) => compactMoney(n, data.currency) : (n) => (Number.isInteger(n) ? String(n) : '')} />
        </Card>

        <Card title="Orders by status" subtitle={`${placed} order${placed === 1 ? '' : 's'} placed ${inWords}`} sx={live} data-card="status-chart">
          {placed ? <Donut segments={statuses} centerLabel="orders" /> : <Typography color="text.secondary" sx={{ py: 1 }}>No orders were placed {inWords}.</Typography>}
        </Card>
      </Box>

      {/* The latest orders, and beside them everything waiting for the admin */}
      <Box sx={{ ...twoToOne, alignItems: 'start' }} data-dashboard-row="today">
        <Box sx={{ minWidth: 0 }} data-dashboard-row="recent">
          {data.recentOrders.length
            ? (
              <OrderTable compact orders={recent.visible} footer={<Pager {...recent.pager} />}
                toolbar={(
                  <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: { xs: 2, sm: 2.5 }, py: 1.75 }}>
                    <Typography variant="h2">Latest orders</Typography>
                    <Link component={RouterLink} to="/orders" underline="hover" sx={{ fontWeight: 600, fontSize: '.875rem', color: 'primary.dark' }}>View all orders</Link>
                  </Stack>
                )} />
            )
            : <Card title="Latest orders"><Typography color="text.secondary">No paid orders yet.</Typography></Card>}
        </Box>

        {/* The jobs to do, then the products to restock. On a phone, where the two stack, this comes first. */}
        <Card title="Needs your attention" data-card="todo" sx={{ order: { xs: -1, lg: 0 } }}
          subtitle={waiting ? `${waiting} thing${waiting === 1 ? '' : 's'} to look at` : 'Nothing is waiting'}>
          {waiting === 0 && (
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', color: 'success.main' }}>
              <TaskAltOutlinedIcon /> <Typography color="text.secondary">All caught up, and every product is well stocked.</Typography>
            </Stack>
          )}
          {todo.length > 0 && (
            <Box data-todo sx={{ mx: -1 }}>
              {todo.map((item, index) => (
                <Stack key={item.label} component={RouterLink} to={item.to} direction="row" spacing={1.5}
                  sx={{ alignItems: 'center', px: 1, py: 1.1, borderRadius: '10px', textDecoration: 'none', color: 'text.primary', borderTop: index ? `1px solid ${look.rowLine}` : 0, transition: 'background-color .15s', '&:hover': { bgcolor: look.thead } }}>
                  <Box sx={{ width: 32, height: 32, borderRadius: '9px', display: 'grid', placeItems: 'center', flexShrink: 0, color: 'primary.dark', bgcolor: look.well, '& svg': { fontSize: 17 } }}>{item.icon}</Box>
                  <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 500, fontSize: '.9rem' }}>{item.label}</Typography>
                  <Box sx={{ minWidth: 28, height: 24, px: 1, borderRadius: '7px', display: 'grid', placeItems: 'center', fontWeight: 600, fontSize: '.8rem', bgcolor: look.canvas, border: 1, borderColor: 'divider' }}>{item.count}</Box>
                </Stack>
              ))}
            </Box>
          )}
          {data.lowStock.length > 0 && (
            <Box data-low-stock sx={{ mt: todo.length ? 2 : 0, pt: todo.length ? 2 : 0, borderTop: todo.length ? 1 : 0, borderColor: 'divider' }}>
              <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1.25 }}>
                <Typography sx={{ fontWeight: 600, fontSize: '.8rem', color: 'text.secondary' }}>Low stock · 5 or fewer left</Typography>
                <Link component={RouterLink} to="/products" underline="hover" sx={{ fontWeight: 600, fontSize: '.85rem', color: 'primary.dark' }}>Products</Link>
              </Stack>
              <Stack divider={<Box sx={{ borderTop: `1px solid ${look.rowLine}` }} />} spacing={1.1}>
                {data.lowStock.map((p) => (
                  <Stack key={p.id} direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 500, fontSize: '.9rem', color: 'text.primary' }}>{p.name}</Link>
                      {p.unit && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{p.unit}</Typography>}
                    </Box>
                    <StatusDot tone={p.stock === 0 ? 'red' : 'accent'} label={p.stock === 0 ? 'Sold out' : `${p.stock} left`} />
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}
        </Card>
      </Box>
    </Stack>
  );
}
