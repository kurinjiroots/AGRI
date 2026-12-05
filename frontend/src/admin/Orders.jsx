import { useCallback, useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import HourglassEmptyOutlinedIcon from '@mui/icons-material/HourglassEmptyOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import CalculateOutlinedIcon from '@mui/icons-material/CalculateOutlined';
import { useLoad } from '../hooks.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { assignAwb, createShipment, fetchAdminOrder, sendManually, setOrderStatus, verifyOrderPayment } from '../slices/adminOrderSlice.js';
import { ManualForm, SendChoice } from './ShipManually.jsx';
import { formatDate, formatMoney, formatWeight, STATUS_LABELS } from '../utils/format.js';
import { AddressLines, billingOf, deliveryOf } from '../components/Address.jsx';
import { Parcels, Tracking } from '../components/Delivery.jsx';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, OrderItems, PageHeader, Panel, PaymentChip, Row, StatusChip, TablePanel } from '../components/ui.jsx';

// An order paid (or to be paid) with the gateway's test keys: no real money
const TestChip = () => (
  <Tooltip title="A test order: paid with the payment gateway's test keys, so no real money was taken">
    <Chip size="small" color="warning" label="Test" data-test-order-chip sx={{ ml: 1, height: 20, fontSize: 11, fontWeight: 700, verticalAlign: 'middle' }} />
  </Tooltip>
);
import { confirmAction, notifyError, notifyInfo, notifySuccess } from '../utils/alerts.js';
import { BackLink } from './Products.jsx';
import { CourierList, calculatorLink } from './RateCalculator.jsx';
import { AdminEmpty, NoMatches, OrderTile, Pager, TabLabel, TableToolbar, useServerTable } from './tableTools.jsx';
import { currentStore, siteUrl, storeLabel } from '../site.js';

const FILTERS = [
  ['paid', 'Paid'],
  ['processing', 'Waiting to ship'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
  ['unpaid', 'Unpaid'],
  ['cancelled', 'Cancelled'],
  ['all', 'All'],
];

// What comes next for a paid order, and what the button that does it is called
const NEXT_STEP = { processing: ['shipped', 'Mark shipped'], shipped: ['delivered', 'Mark delivered'] };
// The stages a paid order goes through, in order
const STAGES = [['processing', 'Paid, to be packed'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];

// Moving an order from one status to another, used by the list and by the order page.
// Cancelling asks first. Resolves to true when the status was changed.
function useOrderStatus() {
  const dispatch = useDispatch();
  return async (order, status) => {
    if (status === 'cancelled') {
      const agreed = await confirmAction({
        title: `Cancel order ${order.order_no}?`,
        text: order.payment_status === 'paid'
          ? 'Its items go back into stock. Refund the customer from your payment provider.'
          : 'The customer has not paid for it. It will no longer be payable.',
        confirmText: 'Cancel order',
        cancelText: 'Keep order',
      });
      if (!agreed) return false;
    }
    try {
      await dispatch(setOrderStatus({ id: order.id, status })).unwrap();
      notifySuccess(`Order ${order.order_no}: ${STATUS_LABELS[status].toLowerCase()}`);
      // The "waiting to ship" counts in the sidebar and top bar
      dispatch(fetchDashboard());
      return true;
    } catch (err) {
      notifyError(err.message);
      return false;
    }
  };
}

// The buttons at the end of an order's row: the next step, plus a menu with everything else
function OrderActions({ order, onChanged }) {
  const dispatch = useDispatch();
  const changeStatus = useOrderStatus();
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(false);
  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';
  const next = paid ? NEXT_STEP[order.status] : null;

  async function change(status) {
    setAnchor(null);
    setBusy(true);
    if (await changeStatus(order, status)) onChanged();
    setBusy(false);
  }

  async function checkPayment() {
    setAnchor(null);
    setBusy(true);
    try {
      const updated = await dispatch(verifyOrderPayment(order.id)).unwrap();
      if (updated.payment_status === 'paid') notifySuccess(`Order ${order.order_no} has been paid`);
      else notifyInfo(`Order ${order.order_no} is still not paid`, updated.payment_check?.note);
      onChanged();
    } catch (err) {
      notifyError(err.message);
    }
    setBusy(false);
  }

  // Every other status a paid order can be put in, e.g. back to processing after a mistake
  const others = paid ? ['processing', 'shipped', 'delivered'].filter((s) => s !== order.status && s !== next?.[0]) : [];

  return (
    <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'flex-end', alignItems: 'center' }} data-order-actions={order.id}>
      {next && <Button size="small" variant="contained" disabled={busy} onClick={() => change(next[0])} sx={{ whiteSpace: 'nowrap' }}>{next[1]}</Button>}
      {!paid && !cancelled && <Button size="small" variant="outlined" disabled={busy} onClick={checkPayment} sx={{ whiteSpace: 'nowrap' }}>Check payment</Button>}
      <Tooltip title="More actions">
        <IconButton size="small" aria-label={`More actions for order ${order.id}`} disabled={busy} onClick={(event) => setAnchor(event.currentTarget)}><MoreVertIcon /></IconButton>
      </Tooltip>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem component={RouterLink} to={`/orders/${order.id}`}>View order</MenuItem>
        {others.map((status) => <MenuItem key={status} onClick={() => change(status)}>Mark as {STATUS_LABELS[status].toLowerCase()}</MenuItem>)}
        {!cancelled && <Divider />}
        {!cancelled && <MenuItem onClick={() => change('cancelled')} sx={{ color: 'error.main' }}>Cancel order</MenuItem>}
      </Menu>
    </Stack>
  );
}

// `toolbar`, `footer` and `empty` let the full orders list add its search box, page controls
// and "nothing matches" note; the dashboard and customer pages show the plain table.
// With `onChanged`, each row gets its processing buttons; it is called after a change.
// `compact` is for narrow places: the date goes under the order number and the payment date is left out.
export function OrderTable({ orders, toolbar, footer, empty, onChanged, compact = false }) {
  return (
    <TablePanel>
      {toolbar}
      {empty}
      <Table sx={{ display: empty ? 'none' : 'table' }}>
        <TableHead>
          <TableRow>
            <TableCell>Order</TableCell>{!compact && <TableCell>Date</TableCell>}<TableCell>Customer</TableCell>
            <TableCell>Status</TableCell><TableCell>Payment</TableCell><TableCell align="right">Total</TableCell>
            {onChanged && <TableCell align="right">Process</TableCell>}
          </TableRow>
        </TableHead>
        <TableBody>
          {orders.map((o) => (
            <TableRow key={o.id} hover>
              <TableCell><Link component={RouterLink} to={`/orders/${o.id}`} sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{o.order_no}</Link>
                {o.payment_mode === 'test' && <TestChip />}
                {/* An order from the other shop says so (a customer from before each shop had its own customers may have one) */}
                {o.store && o.store !== currentStore() && <Typography variant="caption" color="secondary.dark" sx={{ display: 'block', fontWeight: 600 }}>{storeLabel(o.store)} shop</Typography>}
                {compact && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</Typography>}
              </TableCell>
              {!compact && <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</TableCell>}
              <TableCell>
                {o.customer_name}
                <Typography variant="body2" color="text.secondary">{o.city}</Typography>
              </TableCell>
              <TableCell><StatusChip status={o.status} /></TableCell>
              <TableCell>
                <PaymentChip order={o} />
                {o.paid_at && !compact && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'nowrap', mt: 0.25 }}>{formatDate(o.paid_at)}</Typography>}
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{formatMoney(o.total, o.currency)}</TableCell>
              {onChanged && <TableCell align="right"><OrderActions order={o} onChanged={onChanged} /></TableCell>}
            </TableRow>
          ))}
        </TableBody>
      </Table>
      {footer}
    </TablePanel>
  );
}

// What to say when a tab has no orders in it. "good" ones are tabs you want to be empty.
const EMPTY = {
  paid: { icon: <ReceiptLongOutlinedIcon />, title: 'No paid orders yet', text: 'Orders show here as soon as a customer pays for one.' },
  processing: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'All caught up', text: 'No paid order is waiting to be shipped. New ones appear here the moment a customer pays.' },
  shipped: { icon: <LocalShippingOutlinedIcon />, title: 'Nothing on the way', text: 'Orders you have shipped stay here until they are marked delivered.' },
  delivered: { icon: <Inventory2OutlinedIcon />, title: 'No delivered orders yet', text: 'Orders move here once they are marked delivered.' },
  unpaid: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No unpaid orders', text: 'Every order that was started has been paid for or cancelled.' },
  cancelled: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No cancelled orders', text: 'Nothing has been cancelled.' },
  all: { icon: <ReceiptLongOutlinedIcon />, title: 'No orders yet', text: 'Orders appear here when customers check out in the store.' },
};


export function OrderList() {
  const [params] = useSearchParams();
  const requested = params.get('filter');
  const filter = FILTERS.some(([value]) => value === requested) ? requested : 'paid';
  // The server searches the orders under the tab and sends one page of them at a time
  const table = useServerTable(adminService.listOrders, { filters: { filter } });
  const orders = table.rows;

  // How many orders are under each tab; fetched again whenever an order here is changed
  const [counts, setCounts] = useState(null);
  const loadCounts = () => adminService.getOrderCounts().then(setCounts).catch(() => {});
  useEffect(() => { loadCounts(); }, []);
  const changed = () => { table.reload(); loadCounts(); };
  const countOf = (value) => (counts ? counts[value === 'all' ? 'total' : value] : null);
  const money = (minor) => formatMoney(minor, counts.currency);
  const empty = EMPTY[filter];

  return (
    <>
      <PageHeader title="Orders" subtitle="Follow every order from payment to the customer's door." />

      <Box data-order-tiles sx={{ display: 'grid', gap: 2, mb: 3, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <OrderTile to="/orders?filter=processing" active={filter === 'processing'} icon={<Inventory2OutlinedIcon />} label="Waiting to ship" color="#d97706"
          count={countOf('processing')} note={counts ? (counts.processing ? `${money(counts.processingValue)} to send out` : 'Nothing to pack') : ' '} />
        <OrderTile to="/orders?filter=shipped" active={filter === 'shipped'} icon={<LocalShippingOutlinedIcon />} label="On the way" color="#2563eb"
          count={countOf('shipped')} note="Shipped, not yet delivered" />
        <OrderTile to="/orders?filter=delivered" active={filter === 'delivered'} icon={<TaskAltOutlinedIcon />} label="Delivered" color="#16a34a"
          count={countOf('delivered')} note={counts ? `of ${counts.paid} paid order${counts.paid === 1 ? '' : 's'}` : ' '} />
        <OrderTile to="/orders?filter=unpaid" active={filter === 'unpaid'} icon={<HourglassEmptyOutlinedIcon />} label="Unpaid" color="#64748b"
          count={countOf('unpaid')} note={counts ? (counts.unpaid ? `${money(counts.unpaidValue)} not paid yet` : 'No payment is pending') : ' '} />
      </Box>

      <Tabs value={filter} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        {FILTERS.map(([value, label]) => (
          <Tab key={value} value={value} component={RouterLink} to={`/orders?filter=${value}`} data-order-tab={value}
            label={<TabLabel label={label} count={countOf(value)} active={value === filter} />} />
        ))}
      </Tabs>

      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!orders && !table.error && <Loading />}
      {orders && table.all === 0 && (
        <AdminEmpty {...empty} action={(
          <>
            {filter !== 'all' && <Button component={RouterLink} to="/orders?filter=all" variant="outlined">View all orders</Button>}
            <Button component="a" href="/" target="_blank" rel="noreferrer">Open the store</Button>
          </>
        )} />
      )}
      {orders && table.all > 0 && (
        <OrderTable orders={orders} onChanged={changed}
          toolbar={<TableToolbar {...table.search} placeholder="Search by order number, customer, phone, town, product or SKU…" />}
          footer={<Pager {...table.pager} />}
          empty={table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />} />
      )}
    </>
  );
}

const PartLabel = ({ icon, children }) => (
  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.75, color: 'primary.dark', fontWeight: 700, fontSize: '.8rem', letterSpacing: '.06em', textTransform: 'uppercase', '& svg': { fontSize: 18 } }}>
    {icon} <span>{children}</span>
  </Stack>
);

const placeLine = (place) => [place.pincode, [place.city, place.state].filter(Boolean).join(', ')].filter(Boolean).join(' · ');

// What each courier would charge to send this order, worked out on the server from the order
// itself: its products' weights, the pickup PIN code (the shop's, or a seller's) and the delivery
// PIN code. One rate card per parcel. `auto`: work it out as soon as the page opens.
// `onShipWith(parcel, courier)` books one of the shop's parcels with a courier chosen from its card
// (when the order can be shipped); `booking` while it does. `request` ({ key }) is a parcel's
// "Choose courier": the rates are worked out if they are not yet and the page goes to that parcel.
function OrderRates({ order, auto, onShipWith = null, booking = false, request = null }) {
  const money = (minor) => formatMoney(minor, order.currency);
  const [rates, setRates] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [goTo, setGoTo] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    setError(null);
    try {
      setRates(await adminService.orderRates(order.id));
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }, [order.id]);
  // Worked out again when a parcel is booked, so its card says with whom
  const bookedNow = (order.shipments || []).map((x) => x.awb).join();
  const shown = rates !== null;
  useEffect(() => { if (auto || shown) load(); }, [auto, load, bookedNow]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!request) return;
    setGoTo(request.key);
    if (!shown) load();
  }, [request]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!rates || !goTo) return;
    document.querySelector(`[data-order-rate-key="${goTo}"]`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    setGoTo(null);
  }, [rates, goTo]);

  const parcels = rates ? rates.parcels : [];
  const priced = parcels.filter((p) => p.card && p.card.serviceable && p.card.couriers.length);
  const cheapest = priced.length === parcels.length && parcels.length ? priced.reduce((sum, p) => sum + p.card.couriers[0].charge, 0) : null;

  return (
    <Panel data-order-panel="rates">
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between', mb: rates || error ? 2 : 0 }}>
        <Box>
          <Typography variant="h2">Courier rates</Typography>
          <Typography variant="body2" color="text.secondary">
            What each courier charges to send this order, from its products' weights and the pickup and delivery PIN codes. Prepaid.
          </Typography>
        </Box>
        <Button variant={rates ? 'text' : 'outlined'} disabled={busy} onClick={load} startIcon={<CalculateOutlinedIcon />} sx={{ flexShrink: 0 }} data-order-rates-load>
          {busy ? 'Working out…' : rates ? 'Check again' : 'Check courier rates'}
        </Button>
      </Stack>
      {error && <Alert severity="error">{error}</Alert>}
      {rates && (
        <Stack spacing={2.5} data-order-rates={parcels.length}>
          {rates.test && <Alert severity="warning" data-test-mode>Delivery is in test and no Shiprocket login is set, so these couriers and rates are made up. The real ones show once the server has the Shiprocket API login.</Alert>}
          {rates.testBooking && !rates.test && (
            <Alert severity="info" data-test-booking>Delivery is in test (Settings › Online orders): these rates are real, but booking a courier here only pretends. Nothing is booked or charged, and the tracking number starts with TEST.</Alert>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }} data-order-rates-summary>
            <Chip variant="outlined" label={<>Customer paid for delivery: <b>{rates.charged ? money(rates.charged) : 'Free'}</b></>} />
            {cheapest !== null && <Chip color="success" variant="outlined" label={<>Cheapest courier{parcels.length > 1 ? 's' : ''} now: <b>{money(cheapest)}</b></>} data-cheapest={cheapest} />}
            {parcels.length > 1 && <Chip variant="outlined" label={`${parcels.length} parcels: one from each place the items are sent from`} />}
          </Stack>
          {parcels.map((parcel) => (
            <Box key={`${parcel.from.seller_id || 'shop'}-${parcel.from.pickup_id || ''}`} data-order-rate-parcel={parcel.from.seller_id || 'shop'} data-order-rate-point={parcel.from.point || ''} data-order-rate-key={parcel.key || undefined}
              sx={{ border: 1, borderColor: parcel.booked ? 'success.light' : 'divider', borderRadius: 2.5, overflow: 'hidden', scrollMarginTop: 80 }}>
              <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ p: 2, bgcolor: 'action.hover', justifyContent: 'space-between', alignItems: { md: 'flex-start' } }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 700 }}>
                    From {parcel.from.name || 'the shop'}{parcel.from.point ? ` · ${parcel.from.point}` : ''}{parcel.from.seller_id ? ' (seller)' : ''}
                  </Typography>
                  <Typography variant="body2" color="text.secondary">
                    {placeLine(parcel.from) || 'No pickup PIN code'} → {placeLine(rates.to)}
                  </Typography>
                  <Box component="ul" sx={{ m: 0, mt: 1, pl: 2.25, '& li': { fontSize: '.88rem' } }}>
                    {parcel.items.map((item) => (
                      <li key={`${item.name}-${item.unit}`}>
                        {item.qty} × {item.name}{item.unit ? ` (${item.unit})` : ''}: {formatWeight(item.weight)}
                        {item.guessed && <Typography component="span" variant="body2" color="warning.main"> (no weight on the product: the store's usual weight is used)</Typography>}
                      </li>
                    ))}
                  </Box>
                  <Typography variant="body2" sx={{ mt: 1 }}>
                    Parcel weight <b>{formatWeight(parcel.weight)}</b>
                    {parcel.card ? <> · charged as <b>{(parcel.card.weight.applicable / 1000).toFixed(2)} kg</b></> : null}
                    {' '}· value <b>{money(parcel.value)}</b>
                  </Typography>
                </Box>
                {/^\d{6}$/.test(parcel.from.pincode || '') && (
                  <Button component={RouterLink} to={calculatorLink({ from: parcel.from.pincode, to: rates.to.pincode, grams: parcel.weight, value: parcel.value })}
                    size="small" variant="outlined" sx={{ flexShrink: 0 }} data-open-calculator>Open in rate calculator</Button>
                )}
              </Stack>
              {parcel.booked && (
                <Alert severity="success" icon={<LocalShippingOutlinedIcon />} sx={{ m: 2, mb: 0 }} data-parcel-booked={parcel.booked.courier || parcel.booked.method}>
                  {parcel.booked.method === 'direct' ? 'On its way with your own delivery.' : (
                    <>{parcel.booked.method === 'other' ? 'Sent with' : 'Booked with'} <b>{parcel.booked.courier || 'a courier'}</b>{parcel.booked.charge !== null && parcel.booked.charge !== undefined ? ` for ${money(parcel.booked.charge)}` : ''}. Tracking number {parcel.booked.awb}.</>
                  )}
                </Alert>
              )}
              {!parcel.booked && parcel.key && onShipWith && parcel.card && parcel.card.serviceable && (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }} data-ship-with-hint>
                  Choose the courier for this parcel: &ldquo;Ship with this&rdquo; enters it in Shiprocket and books that courier.
                </Typography>
              )}
              {parcel.from.seller_id && onShipWith && (
                <Typography variant="body2" color="text.secondary" sx={{ px: 2, pt: 1.5 }} data-seller-parcel-note>
                  The seller sends this parcel themselves, so these rates are for reference only.
                </Typography>
              )}
              {parcel.error ? <Alert severity="warning" sx={{ m: 2 }}>{parcel.error}</Alert>
                : !parcel.card.serviceable ? <Alert severity="error" sx={{ m: 2 }}>No courier delivers from {parcel.from.pincode} to {rates.to.pincode}{parcel.card.message ? `: ${parcel.card.message}` : ''}.</Alert>
                  : <CourierList card={parcel.card} busy={booking} bookedId={parcel.booked ? parcel.booked.courier_id ?? null : null}
                    onPick={!parcel.booked && parcel.key && onShipWith ? (courier) => onShipWith(parcel, courier) : null} />}
            </Box>
          ))}
          <Typography variant="body2" color="text.secondary">
            The weights are the products' weights as they are now. Packing in a bigger box? Open the rate calculator and add the box size: couriers charge for the volumetric weight when it is more.
          </Typography>
        </Stack>
      )}
    </Panel>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { data: order, error } = useLoad(fetchAdminOrder, (state) => state.adminOrders.detail, id);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  // What the payment provider said when the payment was last checked from this page
  const [paymentNote, setPaymentNote] = useState(null);
  const changeStatus = useOrderStatus();

  async function checkPayment() {
    setBusy(true);
    setActionError(null);
    setPaymentNote(null);
    try {
      const updated = await dispatch(verifyOrderPayment(id)).unwrap();
      if (updated.payment_status === 'paid') notifySuccess(`Order ${updated.order_no} has been paid`);
      else setPaymentNote(updated.payment_check?.note || 'The payment provider shows this order as not paid yet.');
    } catch (err) {
      setPaymentNote(null);
      setActionError(err.message);
    }
    setBusy(false);
  }

  // The slice replaces the order shown here with the updated one the server sends back
  async function run(action) {
    setBusy(true);
    setActionError(null);
    try {
      await dispatch(action).unwrap();
    } catch (err) {
      setActionError(err.message);
    }
    setBusy(false);
  }

  // Booking the courier is the step Shiprocket charges for, so it asks first. An order sent from
  // several pickup points is booked parcel by parcel, and marked shipped once every one is.
  async function bookCourier(shipment, several) {
    const agreed = await confirmAction({
      title: several ? `Book a courier for the parcel from ${shipment.point || 'the shop'}?` : 'Book a courier for this order?',
      text: `Shiprocket picks the courier, charges your Shiprocket wallet and arranges the pickup${several ? ' from this place' : ''}. ${several ? 'The order is marked shipped once every parcel is booked.' : 'The order is then marked shipped.'}`,
      confirmText: 'Book courier', icon: 'question', danger: false,
    });
    if (agreed) run(assignAwb({ id, key: shipment.key }));
  }

  // A courier chosen from a parcel's rates: the parcel is entered in Shiprocket if it is not yet
  // and booked with that courier, in one step
  const [ratesRequest, setRatesRequest] = useState(null);
  async function shipWith(parcel, courier) {
    const several = (order.shipments || []).length > 1;
    const agreed = await confirmAction({
      title: `Ship with ${courier.name}?`,
      text: `${courier.name} charges ${formatMoney(courier.charge, order.currency)}${courier.etd ? ` and expects to deliver by ${courier.etd}` : ''}. `
        + `The parcel${several ? ` from ${parcel.from.point || 'the shop'}` : ''} goes to Shiprocket, the courier is booked and charged to your Shiprocket wallet, and the pickup is arranged. `
        + (several ? 'The order is marked shipped once every parcel is booked.' : 'The order is then marked shipped.'),
      confirmText: `Book ${courier.name}`, icon: 'question', danger: false,
    });
    if (!agreed) return;
    setBusy(true);
    setActionError(null);
    try {
      const updated = await dispatch(assignAwb({ id, key: parcel.key, courierId: courier.id })).unwrap();
      const shipment = (updated.shipments || []).find((x) => x.key === parcel.key);
      notifySuccess(`Booked with ${shipment?.courier || courier.name}${shipment?.awb ? `. Tracking number ${shipment.awb}` : ''}`);
    } catch (err) {
      setActionError(err.message);
      notifyError(err.message);
    }
    setBusy(false);
  }

  // Sent without Shiprocket (own delivery, or a courier the shop booked itself), or corrected
  const [editing, setEditing] = useState(null); // the key of the parcel whose details are being corrected
  async function saveManual(shipment, body) {
    setBusy(true);
    setActionError(null);
    try {
      const updated = await dispatch(sendManually({ id, key: shipment.key, ...body })).unwrap();
      const saved = (updated.shipments || []).find((x) => x.key === shipment.key) || {};
      notifySuccess(editing ? 'Shipment details saved' : saved.method === 'direct' ? 'Marked as on its way with your own delivery' : `Sent with ${saved.courier}. Tracking number ${saved.awb}`);
      setEditing(null);
    } catch (err) {
      notifyError(err.message);
      setBusy(false);
      throw err;
    }
    setBusy(false);
  }

  const setStatus = async (status) => {
    setBusy(true);
    await changeStatus(order, status);
    setBusy(false);
  };

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!order) return <Loading />;

  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';
  // Sellers send their own products: the shop ships only its own items, one parcel per pickup point
  const shipments = order.shipments || [];
  const several = shipments.length > 1;
  // On its way: booked with a courier (a tracking number), or with the shop's own delivery
  const onItsWay = (x) => !!x.awb || x.method === 'direct';
  const booked = shipments.filter(onItsWay).length;
  const sellersToo = order.items.some((item) => item.seller_id);

  return (
    <>
      <BackLink to="/orders">Orders</BackLink>
      <PageHeader title={<>Order {order.order_no}{order.payment_mode === 'test' && <TestChip />}</>} subtitle={`Placed ${formatDate(order.created_at)} in the ${storeLabel(order.store)} shop`} action={<StatusChip status={order.status} />} />
      {order.payment_mode === 'test' && (
        <Alert severity="warning" sx={{ mb: 2 }} data-test-order>
          A test order: {order.payment_status === 'paid' ? 'it was paid' : 'it is paid'} with the payment gateway&rsquo;s test keys, so no real money was taken. Do not send real goods for it.
        </Alert>
      )}
      {actionError && <ErrorAlert>{actionError}</ErrorAlert>}

      {paid && !cancelled && (
        <Panel sx={{ mb: 2.5 }} data-order-progress>
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
            <Stepper activeStep={STAGES.findIndex(([status]) => status === order.status) + 1} alternativeLabel sx={{ flex: 1 }}>
              {STAGES.map(([status, label]) => <Step key={status}><StepLabel>{label}</StepLabel></Step>)}
            </Stepper>
            {NEXT_STEP[order.status]
              ? <Button variant="contained" size="large" disabled={busy} onClick={() => setStatus(NEXT_STEP[order.status][0])} sx={{ flexShrink: 0 }}>{NEXT_STEP[order.status][1]}</Button>
              : <Typography color="success.main" sx={{ fontWeight: 600, flexShrink: 0, textAlign: 'center' }}>Order complete</Typography>}
          </Stack>
        </Panel>
      )}

      {/* Every row runs the full width, and panels that share a row are the same height */}
      <Stack spacing={2.5}>
        <Box data-order-row sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 380px' } }}>
          <Panel data-order-panel="items">
            <Typography variant="h2" sx={{ mb: 1 }}>Items</Typography>
            <OrderItems order={order} codes />
          </Panel>

          <Panel data-order-panel="payment">
            <Typography variant="h2" sx={{ mb: 1 }}>Payment details</Typography>
            <Row label="Status"><PaymentChip order={order} /></Row>
            <Row label="Amount">{formatMoney(order.total, order.currency)}</Row>
            <Row label="Paid on">{paid ? formatDate(order.paid_at) : '—'}</Row>
            <Row label="Provider">{order.payment_provider || '—'}{order.payment_mode === 'test' ? ' (test: no real money)' : order.payment_mode === 'live' ? ' (live)' : ''}</Row>
            <Row label="Reference">{order.payment_ref || '—'}</Row>
            <Row label="Invoice">{order.invoice ? order.invoice.number : paid && !cancelled ? 'Issued when shipped' : '—'}</Row>
            {!paid && !cancelled && (
              <>
                {order.pay_by && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }} data-pay-by>
                    If it is still not paid at {formatDate(order.pay_by)}, the payment gateway is asked one last time and the order is cancelled.
                  </Typography>
                )}
                <Button variant="outlined" disabled={busy} onClick={checkPayment} sx={{ mt: 1.5 }} data-check-payment>{busy ? 'Checking…' : 'Check payment again'}</Button>
                {paymentNote && <Alert severity="info" sx={{ mt: 1.5 }} data-payment-note>Still not paid. {paymentNote}</Alert>}
              </>
            )}
            {cancelled && !paid && order.cancel_reason === 'unpaid' && (
              <Alert severity="info" sx={{ mt: 1.5 }} data-cancelled-unpaid>
                Cancelled automatically{order.cancelled_at ? ` on ${formatDate(order.cancelled_at)}` : ''}: not paid within 15 minutes, and the payment gateway showed no payment. Nothing was charged.
              </Alert>
            )}
            {paid && order.paid_after_cancel && (
              <Alert severity="warning" sx={{ mt: 1.5 }} data-paid-after-cancel>
                Paid after it had been cancelled for not being paid in time (the payment was already under way). It is back with the orders to send.
              </Alert>
            )}
            {order.invoice && (
              <Button component="a" href={siteUrl(order.store || 'agro', `/order/${order.token}/invoice`)} target="_blank" rel="noreferrer" variant="outlined" startIcon={<ReceiptLongOutlinedIcon />} data-admin-invoice sx={{ mt: 1.5 }}>Open invoice</Button>
            )}
          </Panel>
        </Box>

        {/* Shown on every paid order, so the shipment can be booked from here whichever way delivery is charged */}
        {paid && !cancelled && (
          <Panel data-order-panel="shipment" data-shipments={shipments.length}>
            <Box sx={{ mb: shipments.length ? 2 : 0 }}>
              <Typography variant="h2">Shipment</Typography>
              <Typography variant="body2" color="text.secondary" data-shipment-state>
                {!shipments.length ? 'Every item in this order is sent by its seller, so there is nothing for the shop to ship.'
                  : several ? `The shop’s items go in ${shipments.length} parcels, one from each pickup point they are sent from. ${booked} of ${shipments.length} on their way.`
                    : shipments[0].method === 'direct' ? 'On its way with your own delivery.'
                    : shipments[0].awb ? `${shipments[0].method === 'other' ? 'Sent with' : 'Booked with'} ${shipments[0].courier || 'a courier'}. Tracking number ${shipments[0].awb}.`
                      : shipments[0].shiprocket_shipment_id ? `In Shiprocket as shipment ${shipments[0].shiprocket_shipment_id}. Book a courier to get the tracking number.`
                        : `Not sent yet. Parcel weight ${((shipments[0].weight || 0) / 1000).toFixed(2)} kg${sellersToo ? ' (the shop’s own items)' : ''}.`}
              </Typography>
            </Box>
            <Stack spacing={1.5}>
              {shipments.map((shipment, index) => (
                <Box key={shipment.key} data-shipment={shipment.key} data-shipment-method={shipment.method || ''} sx={{ p: 2, borderRadius: 2.5, border: 1, borderColor: onItsWay(shipment) ? '#cfe0f7' : 'divider' }}>
                  <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
                    <Box sx={{ minWidth: 0 }}>
                      <Typography sx={{ fontWeight: 600 }}>
                        {several ? `Parcel ${index + 1} · ` : ''}From {shipment.point || 'the shop'}{shipment.city || shipment.pincode ? ` · ${[shipment.city, shipment.pincode].filter(Boolean).join(' ')}` : ''}
                      </Typography>
                      <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>
                        {shipment.items.map((item) => `${item.qty} × ${item.name}${item.unit ? ` (${item.unit})` : ''}`).join(', ')}
                      </Typography>
                      <Typography variant="caption" color="text.secondary" data-shipment-detail>
                        {[formatWeight(shipment.weight || 0), shipment.location && shipment.method !== 'direct' && shipment.method !== 'other' && `Shiprocket pickup “${shipment.location}”`,
                          shipment.awb ? (shipment.charge !== null && shipment.charge !== undefined ? `${shipment.courier || 'Courier'} chosen here for ${formatMoney(shipment.charge, order.currency)}` : null)
                            : shipment.shiprocket_shipment_id && !onItsWay(shipment) ? `In Shiprocket as ${shipment.shiprocket_shipment_id}` : null].filter(Boolean).join(' · ')}
                      </Typography>
                    </Box>
                    {/* Own delivery or another courier: their details can be corrected */}
                    {onItsWay(shipment) && (shipment.method === 'direct' || shipment.method === 'other') && editing !== shipment.key && (
                      <Button variant="outlined" size="small" disabled={busy} onClick={() => setEditing(shipment.key)} sx={{ flexShrink: 0 }} data-edit-shipment={shipment.key}>Edit details</Button>
                    )}
                  </Stack>
                  {!onItsWay(shipment) && (
                    <SendChoice shipment={shipment} busy={busy} onSave={saveManual} shiprocket={(
                      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
                        <Button variant="contained" disabled={busy} startIcon={<LocalShippingOutlinedIcon />} onClick={() => setRatesRequest({ key: shipment.key })} data-choose-courier={shipment.key}>Choose courier</Button>
                        {!shipment.shiprocket_shipment_id && <Button variant="outlined" disabled={busy} onClick={() => run(createShipment({ id, key: shipment.key }))} data-create-shipment={shipment.key}>Create shipment only</Button>}
                        {shipment.shiprocket_shipment_id && <Button variant="outlined" disabled={busy} onClick={() => bookCourier(shipment, several)} data-book-courier={shipment.key}>Let Shiprocket choose</Button>}
                      </Stack>
                    )} />
                  )}
                  {editing === shipment.key && (
                    <Box sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed', borderColor: 'divider' }}>
                      <ManualForm method={shipment.method} shipment={shipment} busy={busy} onSave={saveManual} onCancel={() => setEditing(null)} />
                    </Box>
                  )}
                  {onItsWay(shipment) && editing !== shipment.key && <Box sx={{ mt: 1.5 }}><Tracking order={shipment} load={() => adminService.trackShipment(order.id, shipment.awb)} /></Box>}
                </Box>
              ))}
            </Stack>
            {/* How the delivery charge was worked out at checkout: one parcel per place it is sent from */}
            {order.parcels && order.parcels.length > 0 && (
              <Box data-order-parcels sx={{ mt: 2 }}>
                <Parcels parcels={order.parcels} always courier title="Delivery charged for" />
                {order.parcels.some((p) => p.from && p.from.seller_id) && (
                  <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Sellers send their own parcels. The shipments created here hold only the shop's own items.</Typography>
                )}
              </Box>
            )}
            {shipments.length > 0 && !shipments.some((x) => x.shiprocket_shipment_id || onItsWay(x)) && (
              <Typography variant="body2" color="text.secondary" data-shipment-hint sx={{ mt: 1.5 }}>
                With <b>Shiprocket</b>, &ldquo;Choose courier&rdquo; shows what each courier charges for {several ? 'that parcel' : 'this order'}: pick one and it is sent to your Shiprocket account and booked with that courier, which gives the tracking number.
                {' '}&ldquo;Create shipment only&rdquo; sends it to Shiprocket without booking (<Link component={RouterLink} to="/settings/delivery">Shipping settings</Link>).
                {' '}<b>Own delivery</b> is for parcels you deliver yourself; <b>Other courier</b> for one you booked yourself (DTDC, India Post…): type its name and tracking number.
                {' '}The customer is told the order is on its way, with the courier and tracking number, once every parcel is.
              </Typography>
            )}
          </Panel>
        )}

        {/* Worked out at once while the order waits to be sent; on request after that */}
        {!cancelled && <OrderRates order={order} auto={paid && order.status === 'processing'} onShipWith={paid ? shipWith : null} booking={busy} request={ratesRequest} />}

        <Panel data-order-panel="customer">
          <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 1, mb: 2 }}>
            <Typography variant="h2">Customer and addresses</Typography>
            {order.customer_id && <Button component={RouterLink} to={`/customers/${order.customer_id}`} variant="outlined" size="small">View customer account</Button>}
          </Stack>
          <Box sx={{
            display: 'grid', gap: { xs: 2.5, md: 0 }, gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'repeat(3, minmax(0, 1fr))' },
            '& > *': { minWidth: 0, px: { md: 3 } }, '& > :first-of-type': { pl: { md: 0 } }, '& > :last-of-type': { pr: { md: 0 } },
            '& > * + *': { borderLeft: { md: '1px dashed #d5dbe5' }, borderTop: { xs: '1px dashed #d5dbe5', md: 'none' }, pt: { xs: 2.5, md: 0 } },
          }}>
            <Box data-order-part="contact">
              <PartLabel icon={<PersonOutlinedIcon />}>Contact</PartLabel>
              <Typography sx={{ fontWeight: 700 }}>{order.customer_name}</Typography>
              <Typography sx={{ overflowWrap: 'anywhere' }}><Link href={`mailto:${order.email}`} underline="hover">{order.email}</Link></Typography>
              <Typography><Link href={`tel:${order.phone}`} underline="hover">{order.phone}</Link></Typography>
              {order.notes && (
                <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: '#fff8e6', border: '1px solid #f2e2b6' }}>
                  <Typography variant="body2" sx={{ fontWeight: 700 }}>Note from the customer</Typography>
                  <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{order.notes}</Typography>
                </Box>
              )}
            </Box>
            <Box data-order-part="delivery">
              <PartLabel icon={<LocalShippingOutlinedIcon />}>Deliver to</PartLabel>
              <AddressLines address={deliveryOf(order)} />
            </Box>
            <Box data-order-part="billing">
              <PartLabel icon={<ReceiptLongOutlinedIcon />}>Bill to</PartLabel>
              <AddressLines address={billingOf(order)} />
            </Box>
          </Box>
        </Panel>

        <Panel data-order-panel="status">
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="h2">Update status</Typography>
              <Typography variant="body2" color="text.secondary">Move the order to another step, or cancel it.</Typography>
            </Box>
            {paid ? (
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.25 }}>
                {['processing', 'shipped', 'delivered', 'cancelled'].filter((s) => s !== order.status).map((s) => (
                  <Button key={s} variant="outlined" color={s === 'cancelled' ? 'error' : 'primary'} disabled={busy} onClick={() => setStatus(s)}>
                    {s === 'cancelled' ? 'Cancel order' : `Mark as ${STATUS_LABELS[s].toLowerCase()}`}
                  </Button>
                ))}
              </Stack>
            ) : cancelled ? <Typography color="text.secondary">This order was cancelled before it was paid.</Typography> : (
              <Button variant="outlined" color="error" disabled={busy} onClick={() => setStatus('cancelled')}>Cancel order</Button>
            )}
          </Stack>
        </Panel>
      </Stack>
    </>
  );
}
