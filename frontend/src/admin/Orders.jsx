import { useEffect, useMemo, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useNavigate, useParams, useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import PersonOutlinedIcon from '@mui/icons-material/PersonOutlined';
import HourglassEmptyOutlinedIcon from '@mui/icons-material/HourglassEmptyOutlined';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import TaskAltOutlinedIcon from '@mui/icons-material/TaskAltOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import CloseIcon from '@mui/icons-material/Close';
import VisibilityOutlinedIcon from '@mui/icons-material/VisibilityOutlined';
import { useLoad } from '../hooks.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { assignAwb, bookDirect, cancelBooking, changeTracking, chooseShipping, createShipment, fetchAdminOrder, packParcel, sendManually, setOrderStatus, verifyOrderPayment } from '../slices/adminOrderSlice.js';
import { OrderShipping, pickupTime, planOf } from './OrderShipping.jsx';
import { formatDate, formatMoney, STATUS_LABELS } from '../utils/format.js';
import { AddressLines, billingOf, deliveryOf } from '../components/Address.jsx';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Initials, Loading, OrderItems, OrderProgress, PageHeader, Panel, PaymentChip, Row, StatusChip, TablePanel } from '../components/ui.jsx';
import { admin as look, statusTones } from '../theme.js';

// An order paid (or to be paid) with the gateway's test keys: no real money
// How an order the shop took itself (Offline sales › By courier) was paid
const PAID_WITH = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque' };

const TestChip = () => (
  <Tooltip title="A test order: paid with the payment gateway's test keys, so no real money was taken">
    <Chip size="small" color="warning" label="Test" data-test-order-chip sx={{ ml: 1, height: 20, fontSize: 11, fontWeight: 700, verticalAlign: 'middle' }} />
  </Tooltip>
);
import { askApproval, confirmAction, notifyError, notifyInfo, notifySuccess } from '../utils/alerts.js';
import { BackLink } from './Products.jsx';
import { AdminEmpty, NoMatches, OrderTile, Pager, TabLabel, TableToolbar, useServerTable } from './tableTools.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { orderReport } from './exportColumns.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';

const FILTERS = [
  ['paid', 'Paid'],
  ['processing', 'To approve'],
  ['ready', 'Ready to ship'],
  ['shipped', 'Shipped'],
  ['delivered', 'Delivered'],
  ['unpaid', 'Unpaid'],
  ['cancelled', 'Cancelled'],
  ['all', 'All'],
];

// A paid order is placed, then approved by the shop (ready for shipment), then shipped, then
// delivered. It is marked shipped only by sending its parcels (the Shipment panel on its page:
// through Shiprocket, by your own delivery or with another courier), so the customer is always told
// how it travels; and nothing can be sent before it is approved. Once sent it is not put back to
// ready either: it could not be marked shipped again.
// What comes next for a paid order by hand, and what the button that does it is called
const NEXT_STEP = { processing: ['ready', 'Approve order'], shipped: ['delivered', 'Mark delivered'] };
// Every step a paid order can be moved to by hand from each status, the next one first
const MOVES = {
  processing: [NEXT_STEP.processing], ready: [['processing', 'Undo approval']], shipped: [NEXT_STEP.shipped],
  delivered: [['shipped', 'Not delivered yet']], cancelled: [['processing', 'Restore order (to approve again)']],
};

// Marking an order delivered tells the customer so (email and WhatsApp), so it asks first, and is
// done from the order's own page only, never from a row of the list where it is easily clicked by mistake
const confirmDelivered = (order) => confirmAction({
  title: `Mark order ${order.order_no} as delivered?`,
  text: 'The customer is told it has been delivered, by email and WhatsApp. Do this only once the parcel has reached them.',
  confirmText: 'Mark delivered', cancelText: 'Not yet', icon: 'question', danger: false,
});

// Approving an order asks whether to book its parcels too, as chosen on its page (each with its
// pickup asked for), or to approve only. `lines`: what is booked, one line for each parcel (the
// order's page), none from the list. Resolves to 'book', 'only' or null (not approved).
const askToApprove = (order, lines = []) => askApproval({
  title: `Approve order ${order.order_no}?`,
  text: lines.length
    ? 'Approve and book books each parcel as chosen under Shipment, on your account with the courier, with the pickup arranged:'
    : 'Approve and book books the shop’s parcels as chosen on the order’s page (else the shop’s way, Settings › Shipping), on your account with the courier, with the pickup arranged. Approve only leaves them to book on its page.',
  lines,
});

// Moving an order from one status to another, used by the list and by the order page.
// Cancelling and marking delivered ask first. Resolves to true when the status was changed.
// `book`: approving books the parcels as chosen (the answer tells how each went).
function useOrderStatus() {
  const dispatch = useDispatch();
  return async (order, status, { book = false } = {}) => {
    if (status === 'delivered' && !(await confirmDelivered(order))) return false;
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
      const updated = await dispatch(setOrderStatus({ id: order.id, status, book })).unwrap();
      const failed = (updated.booking || []).filter((b) => !b.booked);
      const sent = (updated.booking || []).filter((b) => b.booked).map((b) => (updated.shipments || []).find((x) => x.key === b.key)).filter(Boolean);
      if (failed.length) notifyError(`Order ${order.order_no} approved, but ${failed.length === (updated.booking || []).length ? 'not booked' : `${failed.length} parcel${failed.length === 1 ? '' : 's'} not booked`}: ${failed[0].error}`);
      else if (sent.length) notifySuccess(`Order ${order.order_no} approved and booked`, sent.map((x) => `${x.courier || 'Courier'}${x.awb ? `, tracking number ${x.awb}` : ''}${x.pickup_at ? `, pickup ${pickupTime(x.pickup_at)}` : ''}`).join(' · '));
      else notifySuccess(`Order ${order.order_no}: ${STATUS_LABELS[updated.status || status].toLowerCase()}`);
      // The "waiting to ship" counts in the sidebar and top bar
      dispatch(fetchDashboard());
      return true;
    } catch (err) {
      notifyError(err.message);
      return false;
    }
  };
}

// Deleting test orders (asked for on 26 Dec 2026: "I want to remove test orders", "It need to come
// only for test orders"): only orders marked Test, paid with the gateway's test keys, offer it, and
// the server refuses any other. Each goes from both panels and the customer's orders, its goods back
// in stock if it was paid, with a copy kept on the server. A parcel booked for real with a courier
// (not a TEST tracking number) is still booked there, so the question says so.
const TEST_GOES = 'No real money was taken for it. It goes from the admin and seller panels and from the customer’s orders; if it was paid, its items go back into stock. A copy is kept on the server.';
const realParcels = (order) => [...new Set([order.awb, ...(order.shipments || []).map((s) => s.awb)].filter((awb) => awb && !/^TEST/i.test(String(awb))))];
const courierNote = (parcels) => (parcels.length ? ` Its parcel was booked with a courier (tracking number ${parcels.join(', ')}): cancel that booking with the courier too.` : '');

// Asks, then deletes one test order. Resolves to true once it is deleted.
function useDeleteTestOrder() {
  const dispatch = useDispatch();
  return async (order) => {
    const agreed = await confirmAction({
      title: `Delete test order ${order.order_no}?`, text: TEST_GOES + courierNote(realParcels(order)),
      confirmText: 'Delete test order', cancelText: 'Keep it',
    });
    if (!agreed) return false;
    try {
      const done = await adminService.deleteTestOrder(order.id);
      notifySuccess(`Test order ${order.order_no} deleted`, done.note);
      dispatch(fetchDashboard());
      return true;
    } catch (err) {
      notifyError(err.message);
      return false;
    }
  };
}

// Above the orders list while the shop has test orders: says how many, and deletes them all
// (listed first, each with its customer, total and date)
function TestOrdersBar({ count, onDeleted }) {
  const dispatch = useDispatch();
  const [busy, setBusy] = useState(false);
  async function deleteAll() {
    setBusy(true);
    try {
      const list = await adminService.listTestOrders();
      if (!list.length) {
        notifyInfo('There are no test orders left');
        onDeleted();
        return;
      }
      const shown = list.slice(0, 12).map((o) => `${o.order_no} · ${o.customer_name || 'No name'} · ${formatMoney(o.total, o.currency)} · ${formatDate(o.created_at)}${o.parcels.length ? ` · courier booked (${o.parcels.join(', ')}): cancel it with the courier` : ''}`);
      if (list.length > shown.length) shown.push(`…and ${list.length - shown.length} more`);
      const many = list.length === 1 ? 'test order' : `${list.length} test orders`;
      const agreed = await confirmAction({
        title: `Delete ${list.length === 1 ? 'the' : 'all'} ${many}?`,
        text: 'They were paid with the payment gateway’s test keys, so no real money was taken. They go from the admin and seller panels and from the customers’ orders; the items of paid ones go back into stock. A copy is kept on the server. Orders with real money are never deleted.',
        lines: shown, confirmText: `Delete ${many}`, cancelText: 'Keep them',
      });
      if (!agreed) return;
      const done = await adminService.deleteTestOrders(list.map((o) => o.id));
      notifySuccess(`${done.removed.length === 1 ? 'Test order' : `${done.removed.length} test orders`} deleted`, done.note);
      dispatch(fetchDashboard());
      onDeleted();
    } catch (err) {
      notifyError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Alert severity="warning" sx={{ mb: 2.5, alignItems: 'center' }} data-test-orders={count}
      action={<Button color="error" variant="outlined" size="small" startIcon={<DeleteOutlinedIcon />} disabled={busy} onClick={deleteAll} sx={{ whiteSpace: 'nowrap', bgcolor: 'background.paper' }} data-delete-test-orders>Delete test orders</Button>}>
      {count === 1 ? 'One order is a test order' : `${count} orders are test orders`}, marked <b>Test</b>: paid with the payment gateway’s test keys, so no real money was taken.
    </Alert>
  );
}

// The buttons at the end of an order's row: the next step, plus a menu with everything else
function OrderActions({ order, onChanged }) {
  const dispatch = useDispatch();
  const changeStatus = useOrderStatus();
  const deleteTestOrder = useDeleteTestOrder();
  const [anchor, setAnchor] = useState(null);
  const [busy, setBusy] = useState(false);
  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';
  const test = order.payment_mode === 'test';
  // Delivered is marked on the order's own page only
  const next = paid && NEXT_STEP[order.status]?.[0] !== 'delivered' ? NEXT_STEP[order.status] : null;
  // Approved and not yet sent: its parcels are booked with a courier in the popup. (A row of the list
  // has only the parcels already booked, so one with all of them booked is left out.)
  const booked = order.shipments || [];
  const toBook = paid && order.status === 'ready' && !(booked.length && booked.every((x) => x.awb || x.method === 'direct'));
  // Its invoice is issued when it is approved (the same rule as the server's, invoiceService numberOf):
  // a row of the list does not carry the invoice itself
  const invoiced = !!order.invoice || (paid && !cancelled && (!!order.approved_at || ['ready', 'shipped', 'delivered'].includes(order.status)));

  // The popup with the whole order: its details, its invoice and booking its courier (asked for on
  // 2 Jan 2027). The list behind it is fetched again once it is closed, not while it is open, so an
  // order approved in it stays in its row, and the popup with it, until then.
  const [viewing, setViewing] = useState(false);
  const changedInPopup = useRef(false);
  const view = () => { setAnchor(null); setViewing(true); };
  const closeView = () => {
    setViewing(false);
    if (changedInPopup.current) {
      changedInPopup.current = false;
      onChanged();
    }
  };

  async function change(status) {
    setAnchor(null);
    const answer = status === 'ready' && order.status === 'processing' ? await askToApprove(order) : 'only';
    if (!answer) return;
    setBusy(true);
    if (await changeStatus(order, status, { book: answer === 'book' })) onChanged();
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

  async function removeTest() {
    setAnchor(null);
    setBusy(true);
    const gone = await deleteTestOrder(order);
    setBusy(false);
    if (gone) onChanged();
  }

  // The other steps a paid order can be moved to, e.g. back to shipped after a mistake
  const others = paid ? (MOVES[order.status] || []).filter(([status]) => status !== next?.[0] && status !== 'delivered') : [];

  return (
    <Stack direction="row" spacing={0.5} sx={{ justifyContent: 'flex-end', alignItems: 'center' }} data-order-actions={order.id}>
      {next && <Button size="small" variant="contained" disabled={busy} onClick={() => change(next[0])} sx={{ whiteSpace: 'nowrap' }}>{next[1]}</Button>}
      {!next && toBook && <Button size="small" variant="contained" disabled={busy} startIcon={<LocalShippingOutlinedIcon />} onClick={view} sx={{ whiteSpace: 'nowrap' }} data-book-delivery={order.id}>Book delivery</Button>}
      {!paid && !cancelled && <Button size="small" variant="outlined" disabled={busy} onClick={checkPayment} sx={{ whiteSpace: 'nowrap' }}>Check payment</Button>}
      <Tooltip title="Details, invoice and delivery">
        <IconButton size="small" aria-label={`Details of order ${order.order_no}`} disabled={busy} onClick={view} data-open-popup={order.id}><VisibilityOutlinedIcon /></IconButton>
      </Tooltip>
      <Tooltip title="More actions">
        <IconButton size="small" aria-label={`More actions for order ${order.id}`} disabled={busy} onClick={(event) => setAnchor(event.currentTarget)}><MoreVertIcon /></IconButton>
      </Tooltip>
      <OrderPopup open={viewing} row={order} onClose={closeView} onChanged={() => { changedInPopup.current = true; }} />
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)} anchorOrigin={{ vertical: 'bottom', horizontal: 'right' }} transformOrigin={{ vertical: 'top', horizontal: 'right' }}>
        <MenuItem onClick={view} data-menu-popup>Details, invoice and delivery</MenuItem>
        {invoiced && <MenuItem component="a" href={`/orders/${order.id}/invoice`} target="_blank" rel="noreferrer" onClick={() => setAnchor(null)} data-menu-invoice>Open invoice</MenuItem>}
        <MenuItem component={RouterLink} to={`/orders/${order.id}`}>Open order page</MenuItem>
        {others.map(([status, label]) => <MenuItem key={status} onClick={() => change(status)}>{label}</MenuItem>)}
        {(!cancelled || test) && <Divider />}
        {!cancelled && <MenuItem onClick={() => change('cancelled')} sx={{ color: 'error.main' }}>Cancel order</MenuItem>}
        {test && <MenuItem onClick={removeTest} sx={{ color: 'error.main' }} data-delete-test={order.id}>Delete test order</MenuItem>}
      </Menu>
    </Stack>
  );
}

// Who an order is for, with their initials, and their town under the name
function Customer({ order }) {
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Initials name={order.customer_name} />
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontSize: 'inherit', fontWeight: 500 }} noWrap>{order.customer_name}</Typography>
        {order.city && <Typography variant="body2" color="text.secondary" noWrap sx={{ fontSize: '.8rem' }}>{order.city}</Typography>}
      </Box>
    </Stack>
  );
}

// An order from the other shop says so (a customer from before each shop had its own customers may have one)
const OtherShop = ({ order }) => (order.store && order.store !== currentStore()
  ? <Typography variant="caption" color="secondary.dark" sx={{ display: 'block', fontWeight: 600 }}>{storeLabel(order.store)} shop</Typography>
  : null);

// Phones: an order as a card, so nothing runs off the side of the screen
function OrderCard({ order: o, onChanged }) {
  return (
    <Box data-order-card={o.order_no} sx={{ px: 2, py: 1.75, '& + &': { borderTop: `1px solid ${look.rowLine}` } }}>
      <Stack direction="row" spacing={1} sx={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <Box sx={{ minWidth: 0 }}>
          <Link component={RouterLink} to={`/orders/${o.id}`} sx={{ fontWeight: 700 }}>{o.order_no}</Link>
          {o.payment_mode === 'test' && <TestChip />}
          <OtherShop order={o} />
        </Box>
        <Typography sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{formatMoney(o.total, o.currency)}</Typography>
      </Stack>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mt: 1 }}>
        <Initials name={o.customer_name} />
        <Box sx={{ minWidth: 0, flex: 1 }}>
          <Typography noWrap sx={{ fontSize: '.9rem', fontWeight: 500 }}>{o.customer_name}</Typography>
          <Typography noWrap variant="caption" color="text.secondary" sx={{ display: 'block' }}>{[o.city, formatDate(o.created_at)].filter(Boolean).join(' · ')}</Typography>
        </Box>
      </Stack>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center', mt: 1.25, flexWrap: 'wrap', rowGap: 1 }}>
        <StatusChip status={o.status} />
        <PaymentChip order={o} />
        {onChanged && <Box sx={{ ml: 'auto !important' }}><OrderActions order={o} onChanged={onChanged} /></Box>}
      </Stack>
    </Box>
  );
}

// `toolbar`, `footer` and `empty` let the full orders list add its search box, page controls
// and "nothing matches" note; the dashboard and customer pages show the plain table.
// With `onChanged`, each row gets its processing buttons; it is called after a change.
// `compact` is for narrow places: the date goes under the order number and the payment date is left out.
// On phones the orders are cards instead of a table.
export function OrderTable({ orders, toolbar, footer, empty, onChanged, compact = false }) {
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  if (phone) {
    return (
      <TablePanel>
        {toolbar}
        {empty}
        {!empty && <Box data-order-cards sx={{ borderTop: toolbar ? `1px solid ${look.rowLine}` : 0 }}>{orders.map((o) => <OrderCard key={o.id} order={o} onChanged={onChanged} />)}</Box>}
        {footer}
      </TablePanel>
    );
  }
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
                <OtherShop order={o} />
                {compact && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</Typography>}
              </TableCell>
              {!compact && <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</TableCell>}
              <TableCell sx={{ maxWidth: 260 }}><Customer order={o} /></TableCell>
              <TableCell><StatusChip status={o.status} /></TableCell>
              <TableCell>
                <PaymentChip order={o} />
                {o.paid_at && !compact && <Typography variant="caption" color="text.secondary" sx={{ display: 'block', whiteSpace: 'nowrap', mt: 0.25, pl: 2 }}>{formatDate(o.paid_at)}</Typography>}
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
  processing: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'No new orders', text: 'Every paid order has been approved. New ones appear here the moment a customer pays.' },
  ready: { tone: 'good', icon: <TaskAltOutlinedIcon />, title: 'All caught up', text: 'No approved order is waiting to be shipped. Approve a new order and it moves here.' },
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
  // The server searches the orders under the tab and sends one page of them at a time; `period`:
  // only those placed on the days chosen
  const period = usePeriod('all');
  const table = useServerTable(adminService.listOrders, { filters: { filter, from: period.from, to: period.to } });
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

      <Box data-order-tiles sx={{ display: 'grid', gap: 2, mb: 3, gridTemplateColumns: { xs: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))', xl: 'repeat(5, minmax(0, 1fr))' } }}>
        <OrderTile to="/orders?filter=processing" active={filter === 'processing'} icon={<ReceiptLongOutlinedIcon />} label="To approve" color={statusTones.accent}
          count={countOf('processing')} note={counts ? (counts.processing ? `${money(counts.processingValue)} placed, to approve` : 'No new orders') : ' '} />
        <OrderTile to="/orders?filter=ready" active={filter === 'ready'} icon={<Inventory2OutlinedIcon />} label="Ready to ship" color={statusTones.teal}
          count={countOf('ready')} note={counts ? (counts.ready ? `${money(counts.readyValue)} to send out` : 'Nothing to pack') : ' '} />
        <OrderTile to="/orders?filter=shipped" active={filter === 'shipped'} icon={<LocalShippingOutlinedIcon />} label="On the way" color={statusTones.blue}
          count={countOf('shipped')} note="Shipped, not yet delivered" />
        <OrderTile to="/orders?filter=delivered" active={filter === 'delivered'} icon={<TaskAltOutlinedIcon />} label="Delivered" color={statusTones.green}
          count={countOf('delivered')} note={counts ? `of ${counts.paid} paid order${counts.paid === 1 ? '' : 's'}` : ' '} />
        <OrderTile to="/orders?filter=unpaid" active={filter === 'unpaid'} icon={<HourglassEmptyOutlinedIcon />} label="Unpaid" color={statusTones.grey}
          count={countOf('unpaid')} note={counts ? (counts.unpaid ? `${money(counts.unpaidValue)} not paid yet` : 'No payment is pending') : ' '} />
      </Box>

      {counts?.test > 0 && <TestOrdersBar count={counts.test} onDeleted={changed} />}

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
          toolbar={<TableToolbar {...table.search} dates={<PeriodFilter period={period} label="Placed" />} placeholder="Search by order number, customer, phone, town, product or SKU…"
            download={async () => orderReport(await table.everyRow({ lines: 1 }), 'Orders', [`Showing: ${(FILTERS.find(([value]) => value === filter) || [])[1] || 'All'}`, period.label && `Placed: ${period.label}`].filter(Boolean).join(' · '))}>
          </TableToolbar>}
          footer={<Pager {...table.pager} />}
          empty={table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); period.setKey('all'); }} />} />
      )}
    </>
  );
}

const PartLabel = ({ icon, children }) => (
  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.75, color: 'primary.dark', fontWeight: 700, fontSize: '.8rem', letterSpacing: '.06em', textTransform: 'uppercase', '& svg': { fontSize: 18 } }}>
    {icon} <span>{children}</span>
  </Stack>
);

// One order as its page and its popup on the orders list show it, and what can be done to it there:
// checking its payment, moving it to another step, approving it (booking each parcel as chosen under
// Shipment) and sending its parcels. The slice keeps the order shown up to date with each answer.
// `onChanged()` runs after each change (the popup tells the list once it is closed).
function useOrderWork(id, onChanged = null) {
  const dispatch = useDispatch();
  const { data: order, error } = useLoad(fetchAdminOrder, (state) => state.adminOrders.detail, id);
  const [actionError, setActionError] = useState(null);
  const [busy, setBusy] = useState(false);
  // What the payment provider said when the payment was last checked from here
  const [paymentNote, setPaymentNote] = useState(null);
  const changeStatus = useOrderStatus();
  // The courier rates, once the Courier rates panel has worked them out: the prices of what approving books
  const [rates, setRates] = useState(null);
  const changed = () => onChanged?.();

  async function checkPayment() {
    setBusy(true);
    setActionError(null);
    setPaymentNote(null);
    try {
      const updated = await dispatch(verifyOrderPayment(id)).unwrap();
      if (updated.payment_status === 'paid') {
        notifySuccess(`Order ${updated.order_no} has been paid`);
        changed();
      } else setPaymentNote(updated.payment_check?.note || 'The payment provider shows this order as not paid yet.');
    } catch (err) {
      setPaymentNote(null);
      setActionError(err.message);
    }
    setBusy(false);
  }

  // Sending the parcels. The slice replaces the order shown here with the updated one the server
  // sends back.
  const shipping = useMemo(() => ({
    createShipment: (key, pickupId) => dispatch(createShipment({ id, key, pickupId })).unwrap(),
    assignAwb: (key, courierId, pickupId) => dispatch(assignAwb({ id, key, courierId, pickupId })).unwrap(),
    chooseShipping: (body) => dispatch(chooseShipping({ id, ...body })).unwrap(),
    pack: (key, body) => dispatch(packParcel({ id, key, ...body })).unwrap(),
    cancelBooking: (key, hereOnly) => dispatch(cancelBooking({ id, key, hereOnly })).unwrap(),
    changeTracking: (key, body) => dispatch(changeTracking({ id, key, ...body })).unwrap(),
    sendManually: (key, body) => dispatch(sendManually({ id, key, ...body })).unwrap(),
    bookDirect: (key, partner, location, pickupId) => dispatch(bookDirect({ id, key, partner, location, pickupId })).unwrap(),
    partnerLocations: (partner) => adminService.getPartnerLocations(partner),
    partnerLabel: (awb) => adminService.downloadLabel(id, awb),
    rates: () => adminService.orderRates(id),
    track: (awb) => adminService.trackShipment(id, awb),
  }), [dispatch, id]);

  const setStatus = async (status) => {
    setBusy(true);
    if (await changeStatus(order, status)) changed();
    setBusy(false);
  };

  // Approving books each parcel as chosen under Shipment (asked first, listing what is booked);
  // with nothing to book there, it only approves
  async function approve() {
    const plan = planOf(order, rates);
    const several = (order.shipments || []).length > 1;
    const answer = plan.length ? await askToApprove(order, plan.map((p) => `${several ? `From ${p.point || 'the shop'}: ` : ''}${p.text}${p.problem ? ` (${p.problem})` : ''}`)) : 'only';
    if (!answer) return;
    setBusy(true);
    if (await changeStatus(order, 'ready', { book: answer === 'book' })) changed();
    setBusy(false);
  }

  return { order, error, busy, setBusy, actionError, paymentNote, checkPayment, shipping, setStatus, approve, setRates, changed };
}

// The order's number, marked when it is a test order or one the shop took itself
const OrderTitle = ({ order }) => (
  <>Order {order.order_no}{order.payment_mode === 'test' && <TestChip />}{order.channel === 'offline' && <Chip size="small" variant="outlined" color="primary" label="Offline order" sx={{ ml: 1, verticalAlign: 'middle' }} data-offline-chip />}</>
);

// A test order says so at the top; on its page with the button that deletes it
function TestOrderAlert({ order, busy = false, onDelete = null }) {
  if (order.payment_mode !== 'test') return null;
  return (
    <Alert severity="warning" sx={{ mb: 2, alignItems: 'center' }} data-test-order
      action={onDelete && <Button color="error" variant="outlined" size="small" startIcon={<DeleteOutlinedIcon />} disabled={busy} onClick={onDelete} sx={{ whiteSpace: 'nowrap', bgcolor: 'background.paper' }} data-delete-test-order>Delete test order</Button>}>
      A test order: {order.payment_status === 'paid' ? 'it was paid' : 'it is paid'} with the payment gateway&rsquo;s test keys, so no real money was taken. Do not send real goods for it.
    </Alert>
  );
}

// How far a paid order has got, with the button for its next step
function ProgressPanel({ work: { order, busy, approve, setStatus } }) {
  if (order.payment_status !== 'paid' || order.status === 'cancelled') return null;
  return (
    <Panel sx={{ mb: 2.5 }} data-order-progress>
      <OrderProgress status={order.status}>
        {NEXT_STEP[order.status]
          ? <Button variant="contained" size="large" disabled={busy} onClick={() => (order.status === 'processing' ? approve() : setStatus(NEXT_STEP[order.status][0]))} sx={{ flexShrink: 0 }} data-next-step={NEXT_STEP[order.status][0]}>{NEXT_STEP[order.status][1]}</Button>
          : order.status === 'ready'
            ? <Typography variant="body2" sx={{ color: 'text.secondary', flexShrink: 0, textAlign: 'center', maxWidth: { md: 260 } }} data-ship-hint>
              {(order.shipments || []).length ? 'Marked shipped once its parcels are sent: see Shipment below.' : 'Marked shipped once the sellers send their parcels.'}
            </Typography>
            : <Box sx={{ flexShrink: 0, textAlign: 'center', maxWidth: { md: 260 } }}>
              <Typography color="success.main" sx={{ fontWeight: 600 }}>Order complete</Typography>
              {/* Marked delivered by itself once the courier said so (trackingService) */}
              {order.auto_delivered_at && <Typography variant="caption" color="text.secondary" sx={{ display: 'block' }} data-auto-delivered>Marked delivered automatically: {order.delivered_by || 'the courier'} delivered it</Typography>}
            </Box>}
      </OrderProgress>
    </Panel>
  );
}

// An order's items, payment and invoice, its shipment and its customer: on its page and in its popup.
// Every row runs the full width, and panels that share a row are the same height.
function OrderSections({ work }) {
  const { order, busy, approve, checkPayment, paymentNote, shipping, setRates, changed } = work;
  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';
  return (
    <>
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
          {order.channel === 'offline' ? (
            <>
              <Row label="Paid by">{PAID_WITH[order.paid_with] || 'Cash'} (offline order)</Row>
              <Row label="Taken by">{order.placed_by || '—'}</Row>
            </>
          ) : <Row label="Provider">{order.payment_provider || '—'}{order.payment_mode === 'test' ? ' (test: no real money)' : order.payment_mode === 'live' ? ' (live)' : ''}</Row>}
          <Row label="Reference">{order.payment_ref || '—'}</Row>
          <Row label="Invoice">{order.invoice ? order.invoice.number : paid && !cancelled ? 'Issued when approved' : '—'}</Row>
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
            <Button component="a" href={`/orders/${order.id}/invoice`} target="_blank" rel="noreferrer" variant="outlined" startIcon={<ReceiptLongOutlinedIcon />} data-admin-invoice sx={{ mt: 1.5 }}>Open invoice</Button>
          )}
        </Panel>
      </Box>

      {/* Shown on every paid order, so the shipment can be booked from here whichever way delivery is charged; the courier rates are worked out at once while the order waits to be sent, on request after that */}
      <OrderShipping order={order} api={shipping} canShip={paid && !cancelled} calculator onApprove={busy ? () => {} : approve} onRates={setRates} onChanged={changed} />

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
    </>
  );
}

export function OrderDetail() {
  const { id } = useParams();
  const work = useOrderWork(id);
  const { order, error, busy, setBusy, actionError, setStatus } = work;
  const deleteTestOrder = useDeleteTestOrder();
  const navigate = useNavigate();

  async function removeTest() {
    setBusy(true);
    if (await deleteTestOrder(order)) navigate('/orders?filter=all');
    else setBusy(false);
  }

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!order) return <Loading />;

  const paid = order.payment_status === 'paid';
  const cancelled = order.status === 'cancelled';

  return (
    <>
      <BackLink to="/orders">Orders</BackLink>
      <PageHeader title={<OrderTitle order={order} />} subtitle={`Placed ${formatDate(order.created_at)} in the ${storeLabel(order.store)} shop`} action={<StatusChip status={order.status} />} />
      <TestOrderAlert order={order} busy={busy} onDelete={removeTest} />
      {actionError && <ErrorAlert>{actionError}</ErrorAlert>}
      <ProgressPanel work={work} />

      <Stack spacing={2.5}>
        <OrderSections work={work} />

        <Panel data-order-panel="status">
          <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
            <Box>
              <Typography variant="h2">Update status</Typography>
              <Typography variant="body2" color="text.secondary">Move the order to another step, or cancel it. It is marked shipped by sending its parcels (Shipment, above).</Typography>
            </Box>
            {paid ? (
              <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1.25 }}>
                {[...(MOVES[order.status] || []), ...(cancelled ? [] : [['cancelled', 'Cancel order']])].map(([s, label]) => (
                  <Button key={s} variant="outlined" color={s === 'cancelled' ? 'error' : 'primary'} disabled={busy} onClick={() => setStatus(s)} data-move-to={s}>{label}</Button>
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

// The popup on the orders list with the whole order (asked for on 2 Jan 2027: "in popup all details
// need to show and can book couriers"): all its page shows but the buttons that move it to another
// step by hand (the row's ⋮ menu has those), with its invoice a click away. `row`: the order as the
// list has it, for the title while the rest loads. On phones it fills the screen.
function OrderPopup({ open, row, onClose, onChanged }) {
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  return (
    // It does not keep the keyboard to itself: the questions asked from inside it (approving,
    // cancelling a booking, a reason) open on top of it and need it
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg" fullScreen={phone} scroll="paper" disableEnforceFocus
      aria-labelledby={`order-popup-${row.id}`} data-order-popup={row.order_no}>
      <OrderPopupBody row={row} onClose={onClose} onChanged={onChanged} />
    </Dialog>
  );
}

// What is in the popup: mounted only while it is open, so the order is fetched afresh each time
function OrderPopupBody({ row, onClose, onChanged }) {
  const work = useOrderWork(row.id, onChanged);
  const { order: loaded, error, actionError } = work;
  const order = loaded || row;
  return (
    <>
      <DialogTitle component="div" id={`order-popup-${row.id}`} sx={{ display: 'flex', alignItems: 'center', gap: 1.5, py: 1.75, pl: { xs: 2, sm: 3 }, pr: 1.5, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography variant="h2" component="h2"><OrderTitle order={order} /></Typography>
          <Typography variant="body2" color="text.secondary">
            {[`Placed ${formatDate(order.created_at)}`, order.customer_name, order.city, formatMoney(order.total, order.currency)].filter(Boolean).join(' · ')}
          </Typography>
          {/* Phones: the status under the words, so they keep the width */}
          <Box sx={{ display: { xs: 'block', sm: 'none' }, mt: 0.75 }}><StatusChip status={order.status} /></Box>
        </Box>
        <Box sx={{ display: { xs: 'none', sm: 'block' }, flexShrink: 0 }}><StatusChip status={order.status} /></Box>
        <IconButton aria-label="Close" onClick={onClose} sx={{ alignSelf: { xs: 'flex-start', sm: 'center' } }} data-close-popup><CloseIcon /></IconButton>
      </DialogTitle>
      {/* Relative: anything placed absolutely inside scrolls with the rest, never past the popup's edges */}
      <DialogContent sx={{ position: 'relative', bgcolor: 'background.default', pt: '20px !important', pb: 3, px: { xs: 1.5, sm: 3 } }}>
        {error && <ErrorAlert>{error.message}</ErrorAlert>}
        {!loaded && !error && <Loading />}
        {loaded && (
          <>
            <TestOrderAlert order={loaded} />
            {actionError && <ErrorAlert>{actionError}</ErrorAlert>}
            <ProgressPanel work={work} />
            <Stack spacing={2.5}><OrderSections work={work} /></Stack>
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: { xs: 2, sm: 3 }, py: 1.5, gap: 1, flexWrap: 'wrap', borderTop: 1, borderColor: 'divider' }}>
        <Button component={RouterLink} to={`/orders/${row.id}`} sx={{ mr: 'auto' }}>Open order page</Button>
        {order.invoice && (
          <Button component="a" href={`/orders/${row.id}/invoice`} target="_blank" rel="noreferrer" variant="outlined" startIcon={<ReceiptLongOutlinedIcon />} data-popup-invoice>Invoice: print or save PDF</Button>
        )}
        <Button variant="contained" onClick={onClose}>Close</Button>
      </DialogActions>
    </>
  );
}
