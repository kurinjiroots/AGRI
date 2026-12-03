import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import DateRangeOutlinedIcon from '@mui/icons-material/DateRangeOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import PercentOutlinedIcon from '@mui/icons-material/PercentOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import { useLoad } from '../hooks.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading } from '../components/ui.jsx';
import { admin as look, ease, panel } from '../theme.js';
import { formatMoney, STATUS_LABELS } from '../utils/format.js';
import { AreaChart, Donut, Sparkline } from './charts.jsx';
import { OrderTable } from './Orders.jsx';
import { Pager, useTable } from './tableTools.jsx';
import { brand } from '../brand.js';

const STATUS_COLORS = { awaiting_payment: '#94a3b8', processing: '#f59e0b', shipped: '#3b82f6', delivered: '#16a34a', cancelled: '#ef4444' };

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
  return { text: `${Math.abs(percent)}%`, up: percent >= 0, flat: percent === 0 };
}

function Trend({ now, before, than = 'the week before' }) {
  const trend = change(now, before);
  if (!trend) return <Typography variant="caption" color="text.secondary">No sales in this period or the one before</Typography>;
  const color = trend.flat ? look.muted : trend.up ? '#15803d' : '#dc2626';
  return (
    <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center' }}>
      <Stack direction="row" sx={{ alignItems: 'center', px: 0.75, py: 0.25, borderRadius: 99, fontSize: '.78rem', fontWeight: 700, color, bgcolor: trend.flat ? '#f1f5f9' : trend.up ? '#dcfce7' : '#fee2e2' }}>
        {!trend.flat && (trend.up ? <ArrowUpwardIcon sx={{ fontSize: 14 }} /> : <ArrowDownwardIcon sx={{ fontSize: 14 }} />)}
        {trend.text}
      </Stack>
      <Typography variant="caption" color="text.secondary" sx={{ lineHeight: 1.25 }}>vs {than}</Typography>
    </Stack>
  );
}

// A figure with its label, in the same calm style everywhere (the dashboard, a customer, a
// seller). `spark` draws a small trend line; `to` makes the whole tile a link.
export function StatCard({ icon, label, value, to, spark, children }) {
  const link = to ? { component: RouterLink, to } : {};
  return (
    <Paper {...link} data-stat={label}
      sx={{
        ...panel, p: 2.25, display: 'block', textDecoration: 'none', color: 'text.primary',
        ...(to && { transition: 'border-color .15s', '&:hover': { borderColor: 'primary.light' } }),
      }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', color: 'text.secondary', '& svg': { fontSize: 18 } }}>
        {icon}
        <Typography variant="body2" sx={{ fontWeight: 500 }} noWrap>{label}</Typography>
      </Stack>
      <Typography sx={{ fontSize: '1.6rem', fontWeight: 700, lineHeight: 1.3, mt: 0.75, letterSpacing: '-.02em', overflowWrap: 'anywhere' }}>{value}</Typography>
      {/* Only tiles with a note or a trend line get the second row, so plain ones stay compact */}
      {(children || spark) && (
        <Stack direction="row" sx={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: 1, mt: 1, minHeight: 32 }}>
          <Box sx={{ minWidth: 0 }}>{children}</Box>
          {spark && <Sparkline values={spark} color={brand.primary.main} />}
        </Stack>
      )}
    </Paper>
  );
}

export const statGrid = { display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } };

// A titled white box on the dashboard
function Card({ title, subtitle, action, children, sx, ...props }) {
  return (
    <Paper {...props} sx={{ ...panel, p: { xs: 2, sm: 2.5 }, minWidth: 0, ...sx }}>
      <Stack direction="row" sx={{ alignItems: 'flex-start', justifyContent: 'space-between', gap: 2, mb: 2, flexWrap: 'wrap', rowGap: 1 }}>
        {/* The title takes the room there is, so a short action stays beside it */}
        <Box sx={{ flex: '1 1 140px', minWidth: 0 }}>
          <Typography variant="h2">{title}</Typography>
          {subtitle && <Typography variant="body2" color="text.secondary">{subtitle}</Typography>}
        </Box>
        {action && <Box sx={{ flexShrink: 0 }}>{action}</Box>}
      </Stack>
      {children}
    </Paper>
  );
}

// The periods the dashboard can be looked at over: [value, on the button, in a sentence, "vs …"]
const PERIODS = [
  ['1', 'Today', 'today', 'yesterday'],
  ['7', '7 days', 'in the last 7 days', 'prior 7 days'],
  ['30', '30 days', 'in the last 30 days', 'prior 30 days'],
  ['90', '90 days', 'in the last 90 days', 'prior 90 days'],
  ['365', '12 months', 'in the last 12 months', 'prior 12 months'],
  ['all', 'All time', 'since the store opened', ''],
];
const PERIOD_KEY = 'adminDashboardPeriod';

// A list of named amounts, each with a bar showing its share of `max`
function Bars({ rows, max, money, ...props }) {
  return (
    <Stack spacing={1.5} {...props}>
      {rows.map((row, i) => (
        <Box key={row.label}>
          <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline', mb: 0.5 }}>
            <Typography noWrap sx={{ fontWeight: 500, minWidth: 0 }}>{row.rank && <Box component="span" sx={{ color: 'text.secondary', mr: 1 }}>{i + 1}.</Box>}{row.label}</Typography>
            <Typography variant="body2" color="text.secondary" sx={{ whiteSpace: 'nowrap' }}>{row.note ? `${row.note} · ` : ''}<Box component="span" sx={{ color: 'text.primary', fontWeight: 600 }}>{money(row.value)}</Box></Typography>
          </Stack>
          <Box sx={{ height: 6, borderRadius: 99, bgcolor: '#eef1f6', overflow: 'hidden' }}>
            <Box sx={{ height: '100%', width: `${max ? (row.share ?? row.value) / max * 100 : 0}%`, borderRadius: 99, bgcolor: row.color, transition: `width .5s ${ease}` }} />
          </Box>
        </Box>
      ))}
    </Stack>
  );
}

const Empty = ({ children }) => <Typography color="text.secondary" sx={{ py: 1 }}>{children}</Typography>;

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
  const [sales, setSales] = useState(null);
  const [salesError, setSalesError] = useState(null);
  const [switching, setSwitching] = useState(false);
  useEffect(() => {
    let current = true;
    setSwitching(true);
    adminService.getDashboardPeriod(period)
      .then((result) => { if (current) { setSales(result); setSalesError(null); setSwitching(false); } })
      .catch((err) => { if (current) { setSalesError(err.message); setSwitching(false); } });
    try { localStorage.setItem(PERIOD_KEY, period); } catch { /* remembered for this visit only */ }
    return () => { current = false; };
  }, [period]);

  if (error || salesError) return <ErrorAlert>{error?.message || salesError}</ErrorAlert>;
  if (!data || !sales) return <Loading />;

  const money = (minor) => formatMoney(minor, data.currency);
  const [, , inWords, than] = PERIODS.find(([value]) => value === period);
  const chart = sales.series.map((d) => ({ label: shortDay(d.day), value: d[metric] }));
  const spark = sales.series.slice(-14);
  const statuses = Object.keys(STATUS_LABELS).map((key) => ({ label: STATUS_LABELS[key], value: sales.statusCounts[key] || 0, color: STATUS_COLORS[key] }));
  const placed = statuses.reduce((sum, status) => sum + status.value, 0);
  const plural = (n, one, many) => (n === 1 ? one : many);
  // What is waiting for the admin, most pressing first. Only the lines with something in them show.
  const todo = [
    { count: data.toFulfil, label: plural(data.toFulfil, 'order to ship', 'orders to ship'), to: '/orders?filter=processing' },
    { count: data.supportOpen, label: plural(data.supportOpen, 'support request to answer', 'support requests to answer'), to: '/support' },
    { count: data.pendingProducts, label: plural(data.pendingProducts, 'seller product to approve', 'seller products to approve'), to: '/products?show=pending' },
    { count: data.pendingSellers, label: plural(data.pendingSellers, 'seller application to review', 'seller applications to review'), to: '/sellers' },
    { count: data.pendingReviews, label: plural(data.pendingReviews, 'customer review to approve', 'customer reviews to approve'), to: '/reviews' },
  ].filter((item) => item.count > 0);
  // Jobs to do, plus products to restock
  const waiting = todo.length + data.lowStock.length;
  // One colour for every bar: the length is what tells them apart
  const bar = brand.primary.main;
  const moneyRows = [
    { label: "The store's own products", value: sales.money.ownSales },
    { label: "Sellers' products", value: sales.money.sellerSales },
    { label: 'Delivery charges', value: sales.money.delivery },
    { label: 'Tax added on top', value: sales.money.taxAdded },
  ].filter((row) => row.value > 0).map((row) => ({ ...row, color: bar }));
  const categoryRows = sales.salesByCategory.map((c) => ({ label: c.name, value: c.revenue, note: `${c.quantity} sold`, color: bar }));
  const productRows = sales.topProducts.map((p) => ({ label: p.name, value: p.revenue, share: p.quantity, note: `${p.quantity} sold`, color: bar, rank: true }));
  // The sellers' figures only matter once there are sellers
  const hasSellers = data.sellers > 0 || sales.money.sellerSales > 0;
  const trend = (now, before) => (sales.before ? <Trend now={now} before={before} than={than} /> : <Typography variant="caption" color="text.secondary">Since the store opened</Typography>);
  // Everything that follows the period fades while another period is being fetched
  const live = { transition: 'opacity .2s', opacity: switching ? 0.5 : 1 };
  const twoToOne = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 2fr) minmax(0, 1fr)' } };

  return (
    <Stack spacing={2.5}>
      <Stack direction={{ xs: 'column', lg: 'row' }} spacing={2} sx={{ justifyContent: 'space-between', alignItems: { lg: 'center' } }}>
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h1">Dashboard</Typography>
          <Typography color="text.secondary" sx={{ mt: 0.5 }}>
            {storeName} · {new Date().toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0 }}>
          <Button component={RouterLink} to="/orders" variant="outlined" sx={{ bgcolor: '#fff' }}>View orders</Button>
          <Button component={RouterLink} to="/products/new" variant="contained" startIcon={<AddIcon />}>Add product</Button>
        </Stack>
      </Stack>

      {data.paymentProvider === 'razorpay' && data.paymentTest && !data.paymentConfigError && (
        <Alert severity="info" data-payment-test sx={{ mb: 0 }}><strong>Payments are in test mode.</strong> Razorpay's test cards and UPI ids work and no real money moves. Add your live Razorpay keys on the server before taking real orders.</Alert>
      )}
      {data.paymentProvider === 'mock' && (
        <Alert severity="warning">
          <strong>Test payments are on.</strong> Customers are not charged and anyone can complete an order for free.
          Set PAYMENT_PROVIDER and your gateway key in backend/.env before taking real orders.
        </Alert>
      )}
      {data.paymentConfigError && <ErrorAlert sx={{ mb: 0 }}><strong>Card payments are not working:</strong> {data.paymentConfigError}</ErrorAlert>}

      {/* The period every sales figure below is for */}
      <Paper data-period-filter={period} sx={{ ...panel, px: { xs: 1.5, sm: 2 }, py: 1.25, display: 'flex', alignItems: 'center', gap: 2, flexWrap: 'wrap', position: 'sticky', top: 76, zIndex: 5,
        '&::before': { content: '""', position: 'absolute', left: -12, right: -12, top: -14, height: 14, bgcolor: 'background.default' } }}>
        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'text.secondary' }}>
          <DateRangeOutlinedIcon fontSize="small" />
          <Typography sx={{ fontWeight: 600, color: 'text.primary' }}>Sales period</Typography>
        </Stack>
        <ToggleButtonGroup size="small" exclusive value={period} onChange={(event, next) => next && setPeriod(next)} aria-label="Sales period"
          sx={{ flexWrap: 'wrap', '& .MuiToggleButton-root': { px: 1.75, textTransform: 'none', fontWeight: 600, '&.Mui-selected, &.Mui-selected:hover': { bgcolor: 'primary.main', color: '#fff' } } }}>
          {PERIODS.map(([value, label]) => <ToggleButton key={value} value={value}>{label}</ToggleButton>)}
        </ToggleButtonGroup>
        <Typography variant="body2" color="text.secondary" sx={{ ml: { md: 'auto' } }}>
          {sales.orders} paid order{sales.orders === 1 ? '' : 's'} {inWords}
        </Typography>
      </Paper>

      {/* The period's figures. "Waiting to ship" is under Needs your attention and today's sales
          are the Today period, so neither repeats here; the sellers' figures join once there are sellers. */}
      <Box sx={{ ...statGrid, ...live, ...(hasSellers && { gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' } }) }} data-dashboard-row="period">
        <StatCard icon={<PaymentsOutlinedIcon />} label="Revenue" value={money(sales.revenue)} spark={spark.map((d) => d.revenue)}>
          {trend(sales.revenue, sales.before?.revenue)}
        </StatCard>
        <StatCard icon={<ReceiptLongOutlinedIcon />} label="Paid orders" value={sales.orders} spark={spark.map((d) => d.orders)}>
          {trend(sales.orders, sales.before?.orders)}
        </StatCard>
        <StatCard icon={<ShoppingBagOutlinedIcon />} label="Average order" value={money(sales.averageOrder)}>
          <Typography variant="caption" color="text.secondary">Tax in these sales: {money(sales.tax)}</Typography>
        </StatCard>
        <StatCard icon={<PeopleAltOutlinedIcon />} label={period === 'all' ? 'Customers' : 'New customers'} value={sales.newCustomers} to="/customers">
          <Typography variant="caption" color="text.secondary">{data.customers} registered in all</Typography>
        </StatCard>
        {hasSellers && (
          <StatCard icon={<PercentOutlinedIcon />} label="Commission earned" value={money(sales.money.commission)} to="/sellers">
            <Typography variant="caption" color="text.secondary">On {money(sales.money.sellerSales)} sold by {data.sellers} seller{data.sellers === 1 ? '' : 's'}</Typography>
          </StatCard>
        )}
        {hasSellers && (
          <StatCard icon={<SavingsOutlinedIcon />} label="Owed to sellers now" value={money(data.money.owedToSellers)} to="/sellers">
            <Typography variant="caption" color="text.secondary">{data.money.pendingToSellers > 0 ? `${money(data.money.pendingToSellers)} more once delivered` : `${money(data.money.paidToSellers)} paid out so far`}</Typography>
          </StatCard>
        )}
      </Box>

      <Box sx={{ ...twoToOne, alignItems: 'stretch' }}>
        <Card title={`Sales, last ${sales.chartDays} days`} subtitle={`${money(sales.series.reduce((sum, d) => sum + d.revenue, 0))} from ${sales.series.reduce((sum, d) => sum + d.orders, 0)} orders, a point per day`} sx={live}
          action={(
            <ToggleButtonGroup size="small" exclusive value={metric} onChange={(event, next) => next && setMetric(next)} aria-label="What the chart shows">
              <ToggleButton value="revenue" sx={{ px: 1.5, textTransform: 'none' }}>Revenue</ToggleButton>
              <ToggleButton value="orders" sx={{ px: 1.5, textTransform: 'none' }}>Orders</ToggleButton>
            </ToggleButtonGroup>
          )}>
          <AreaChart data={chart} color={metric === 'revenue' ? brand.primary.main : '#2563eb'}
            format={metric === 'revenue' ? money : (n) => `${n} order${n === 1 ? '' : 's'}`}
            axisFormat={metric === 'revenue' ? (n) => compactMoney(n, data.currency) : (n) => (Number.isInteger(n) ? String(n) : '')} />
        </Card>

        <Card title="Orders by status" subtitle={`${placed} order${placed === 1 ? '' : 's'} placed ${inWords}`} sx={live}>
          {placed ? <Donut segments={statuses} centerLabel="orders" /> : <Empty>No orders were placed {inWords}.</Empty>}
        </Card>
      </Box>

      {/* The cards in rows of their own, then the recent orders across the whole width */}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(3, minmax(0, 1fr))' }, alignItems: 'stretch' }} data-dashboard-row="detail">
        <Card sx={live} title="Where the money comes from" subtitle={`Paid orders ${inWords}`} data-card="money">
          {moneyRows.length === 0 ? <Empty>No sales {inWords}.</Empty> : (
            <>
              <Bars rows={moneyRows} max={sales.money.total} money={money} data-money-split />
              <Stack direction="row" sx={{ justifyContent: 'space-between', pt: 1.5, mt: 1.5, borderTop: 1, borderColor: 'divider', fontWeight: 700 }}>
                <span>Total received</span><span>{money(sales.money.total)}</span>
              </Stack>
              {sales.money.sellerSales > 0 && (
                <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                  Of the sellers' {money(sales.money.sellerSales)}, the store keeps {money(sales.money.commission)} as commission.
                </Typography>
              )}
            </>
          )}
        </Card>
        <Card sx={live} title="Sales by category" subtitle="Main categories, by value sold" data-card="categories">
          {categoryRows.length === 0 ? <Empty>Nothing sold {inWords}.</Empty> : <Bars rows={categoryRows} max={categoryRows[0].value} money={money} data-category-sales />}
        </Card>
        {/* Everything waiting for the admin in one place: the jobs to do, then the products to restock */}
        <Card title="Needs your attention" data-card="todo"
          subtitle={waiting ? `${waiting} thing${waiting === 1 ? '' : 's'} to look at` : 'Nothing is waiting'}>
          {waiting === 0 && (
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', color: 'success.main' }}>
              <TaskAltOutlinedIcon /> <Typography color="text.secondary">All caught up, and every product is well stocked.</Typography>
            </Stack>
          )}
          {todo.length > 0 && (
            <Stack spacing={1} data-todo>
              {todo.map((item) => (
                <Stack key={item.label} component={RouterLink} to={item.to} direction="row" spacing={1.5}
                  sx={{ alignItems: 'center', p: 1, borderRadius: 1.5, textDecoration: 'none', color: 'text.primary', border: 1, borderColor: 'divider', transition: 'border-color .15s, background-color .15s', '&:hover': { borderColor: 'primary.light', bgcolor: look.soft } }}>
                  <Box sx={{ minWidth: 30, height: 30, px: 0.75, borderRadius: 1.5, display: 'grid', placeItems: 'center', fontWeight: 700, fontSize: '.9rem', color: 'primary.main', bgcolor: `rgba(${brand.rgb.primary},.1)` }}>{item.count}</Box>
                  <Typography sx={{ flex: 1, minWidth: 0, fontWeight: 500 }}>{item.label}</Typography>
                  <ChevronRightIcon sx={{ color: 'text.secondary' }} />
                </Stack>
              ))}
            </Stack>
          )}
          {data.lowStock.length > 0 && (
            <Box data-low-stock sx={{ mt: todo.length ? 2 : 0, pt: todo.length ? 2 : 0, borderTop: todo.length ? 1 : 0, borderColor: 'divider' }}>
              <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1.25 }}>
                <Typography sx={{ fontWeight: 700, fontSize: '.78rem', letterSpacing: '.08em', textTransform: 'uppercase', color: 'text.secondary' }}>Low stock · 5 or fewer left</Typography>
                <Link component={RouterLink} to="/products" sx={{ fontWeight: 600 }}>Products</Link>
              </Stack>
              <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />} spacing={1.25}>
                {data.lowStock.map((p) => (
                  <Stack key={p.id} direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 500 }}>{p.name}</Link>
                      {p.unit && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }}>{p.unit}</Typography>}
                    </Box>
                    {p.stock === 0 ? <Chip size="small" color="error" label="Sold out" /> : <Chip size="small" color="warning" variant="outlined" label={`${p.stock} left`} />}
                  </Stack>
                ))}
              </Stack>
            </Box>
          )}
        </Card>
      </Box>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(2, minmax(0, 1fr))' }, alignItems: 'stretch' }} data-dashboard-row="ranked">
        <Card title="Best sellers" subtitle={`By items sold ${inWords}`} sx={live} data-card="products">
          {productRows.length === 0 ? <Empty>Nothing sold {inWords}.</Empty> : <Bars rows={productRows} max={Math.max(...sales.topProducts.map((p) => p.quantity), 1)} money={money} />}
        </Card>

        <Card title="Top customers" subtitle={`By what they spent ${inWords}`} sx={live} action={<Link component={RouterLink} to="/customers" sx={{ fontWeight: 600 }}>Customers</Link>} data-card="customers">
          {sales.topCustomers.length === 0 ? <Empty>No paid orders {inWords}.</Empty> : (
            <Stack divider={<Box sx={{ borderTop: 1, borderColor: 'divider' }} />} spacing={1.25} data-top-customers>
              {sales.topCustomers.map((c) => (
                <Stack key={c.id} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}>
                  <Avatar sx={{ width: 36, height: 36, bgcolor: 'primary.main', fontSize: '1rem' }}>{c.name.trim().charAt(0).toUpperCase()}</Avatar>
                  <Box sx={{ flex: 1, minWidth: 0 }}>
                    <Link component={RouterLink} to={`/customers/${c.id}`} underline="hover" sx={{ fontWeight: 500, display: 'block' }} noWrap>{c.name}</Link>
                    <Typography variant="caption" color="text.secondary">{c.orders} order{c.orders === 1 ? '' : 's'}</Typography>
                  </Box>
                  <Typography sx={{ fontWeight: 600, whiteSpace: 'nowrap' }}>{money(c.spent)}</Typography>
                </Stack>
              ))}
            </Stack>
          )}
        </Card>
      </Box>

      <Box sx={{ minWidth: 0 }} data-dashboard-row="recent">
        <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1.5 }}>
          <Typography variant="h2">Recent orders</Typography>
          <Link component={RouterLink} to="/orders" sx={{ fontWeight: 600 }}>All orders</Link>
        </Stack>
        {data.recentOrders.length ? <OrderTable compact orders={recent.visible} footer={<Pager {...recent.pager} />} /> : <Paper sx={{ ...panel, p: 3 }}><Typography color="text.secondary">No paid orders yet.</Typography></Paper>}
      </Box>
    </Stack>
  );
}
