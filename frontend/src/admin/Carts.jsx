import { useCallback, useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import FavoriteBorderIcon from '@mui/icons-material/FavoriteBorder';
import ForwardToInboxOutlinedIcon from '@mui/icons-material/ForwardToInboxOutlined';
import ShoppingCartOutlinedIcon from '@mui/icons-material/ShoppingCartOutlined';
import { useMoney } from '../hooks.js';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useTable } from './tableTools.jsx';
import { notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { tinyPhoto } from '../utils/photos.js';
import { currentStore, storeLabel } from '../site.js';

const dash = <Typography component="span" color="text.secondary">—</Typography>;
const WHY = { not_sold: 'No longer for sale', out_of_stock: 'Out of stock' };

// Sends a reminder of a customer's cart or wishlist now (`what`), then `done(answer)`
function useRemind(done) {
  const [busy, setBusy] = useState('');
  const remind = useCallback(async (id, what) => {
    setBusy(`${id}:${what}`);
    try {
      const answer = await adminService.remindCustomer(id, what);
      notifySuccess(answer.message);
      done(answer);
    } catch (err) {
      notifyError(err.message);
    }
    setBusy('');
  }, [done]);
  return { remind, busy };
}

// Whether the automatic reminders are on in this shop, and when they go, with a link to change them
function ReminderNote() {
  const [state, setState] = useState(null);
  useEffect(() => { adminService.getNotifications().then(setState).catch(() => setState(null)); }, []);
  if (!state) return null;
  const on = (key) => !!(state.events.find((e) => e.key === key) || { on: {} }).on.email;
  const cart = on('cart_reminder');
  const wishlist = on('wishlist_reminder');
  const parts = [
    cart ? `cart reminders ${state.timing.cart_hours} hour${state.timing.cart_hours === 1 ? '' : 's'} after a cart last changed` : '',
    wishlist ? `wishlist reminders ${state.timing.wishlist_days} day${state.timing.wishlist_days === 1 ? '' : 's'} after a wishlist last changed` : '',
  ].filter(Boolean);
  return (
    <Alert severity={parts.length ? 'success' : 'info'} sx={{ mb: 2 }} data-reminder-note={parts.length ? 'on' : 'off'}>
      {parts.length ? `Sent by themselves: ${parts.join(', and ')}.` : 'Automatic reminders are off: you can still send one to a customer with the buttons below.'}
      {' '}<Link component={RouterLink} to="/settings/notifications">{parts.length ? 'Change them' : 'Turn them on'} in Notifications</Link>.
    </Alert>
  );
}

// When the last reminder of this cart or wishlist went: "Sent 24 Dec 2026, 10:30", or not since it changed
function remindedText(part) {
  if (!part.reminded_at) return 'No reminder yet';
  return part.saved_at && part.reminded_at < part.saved_at ? `Last reminder ${formatDate(part.reminded_at)}, before it changed` : `Reminder sent ${formatDate(part.reminded_at)}`;
}

// The same with a small first letter, after "Cart: "
const lower = (text) => text.charAt(0).toLowerCase() + text.slice(1);

// Admin › Carts & wishlists: the shop's signed-in customers with something in their cart or wishlist
export default function Carts() {
  const money = useMoney();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState('all');
  const load = useCallback(() => adminService.listCarts().then(setRows).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);
  const { remind, busy } = useRemind(load);
  const keep = { all: null, cart: (x) => x.cart.lines > 0, wishlist: (x) => x.wishlist.count > 0 }[show];
  const table = useTable(rows, { text: (x) => [x.name, x.email, x.phone].join(' '), keep, resetOn: show });

  const shop = storeLabel(currentStore());
  return (
    <>
      <PageHeader title="Carts & wishlists" subtitle={`What signed-in customers of ${shop} have left in their cart or wishlist. A guest's cart stays in their own browser, so it is not here.`} />
      <ReminderNote />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!rows && !error && <Loading />}
      {rows && rows.length === 0 && <AdminEmpty icon={<ShoppingCartOutlinedIcon />} title="No carts or wishlists yet" text={`They appear here when a signed-in customer of ${shop} puts something in their cart or wishlist.`} />}
      {rows && rows.length > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by name, email or phone…">
              <ToggleButtonGroup size="small" exclusive value={show} onChange={(e, value) => value && setShow(value)} aria-label="Show">
                <ToggleButton value="all">All</ToggleButton>
                <ToggleButton value="cart" data-show-carts>With a cart</ToggleButton>
                <ToggleButton value="wishlist" data-show-wishlists>With a wishlist</ToggleButton>
              </ToggleButtonGroup>
          </TableToolbar>
          {table.filtered.length === 0 && <NoMatches onClear={() => { table.setQuery(''); setShow('all'); }} />}
          <Box sx={{ overflowX: 'auto', display: table.filtered.length ? 'block' : 'none' }}>
            <Table data-carts>
              <TableHead>
                <TableRow>
                  <TableCell>Customer</TableCell><TableCell>Cart</TableCell><TableCell>Wishlist</TableCell><TableCell>Last change</TableCell><TableCell>Reminders</TableCell><TableCell align="right">Send a reminder</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {table.visible.map((x) => (
                  <TableRow key={x.id} hover data-cart-of={x.id}>
                    <TableCell sx={{ minWidth: 200 }}>
                      <Link component={RouterLink} to={`/customers/${x.id}`} underline="hover" sx={{ fontWeight: 600 }}>{x.name}</Link>
                      <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>{x.email}</Typography>
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {x.cart.lines ? (
                        <>
                          <Typography sx={{ fontWeight: 600 }}>{money(x.cart.value)}</Typography>
                          <Typography variant="body2" color="text.secondary">
                            {x.cart.items} item{x.cart.items === 1 ? '' : 's'}{x.cart.available < x.cart.lines ? ` · ${x.cart.lines - x.cart.available} not for sale now` : ''}
                          </Typography>
                        </>
                      ) : dash}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>
                      {x.wishlist.count ? `${x.wishlist.count} product${x.wishlist.count === 1 ? '' : 's'}` : dash}
                    </TableCell>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{x.changed_at ? formatDate(x.changed_at) : dash}</TableCell>
                    <TableCell sx={{ minWidth: 170 }}>
                      {!x.reminders ? <Chip size="small" label="Stopped by the customer" data-reminders-stopped /> : (
                        <Stack spacing={0.25}>
                          {x.cart.lines > 0 && <Typography variant="body2" color="text.secondary">Cart: {lower(remindedText(x.cart))}</Typography>}
                          {x.wishlist.count > 0 && <Typography variant="body2" color="text.secondary">Wishlist: {lower(remindedText(x.wishlist))}</Typography>}
                        </Stack>
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      <Stack direction="row" spacing={1} sx={{ justifyContent: 'flex-end' }}>
                        <Button size="small" variant="outlined" startIcon={<ShoppingCartOutlinedIcon />} disabled={!x.reminders || !x.cart.available || !!busy}
                          onClick={() => remind(x.id, 'cart')} data-remind-cart={x.id}>Cart</Button>
                        <Button size="small" variant="outlined" startIcon={<FavoriteBorderIcon />} disabled={!x.reminders || !x.wishlist.available || !!busy}
                          onClick={() => remind(x.id, 'wishlist')} data-remind-wishlist={x.id}>Wishlist</Button>
                      </Stack>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Box>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

// One product in a customer's cart or wishlist: its photo, name and size, and why it cannot be
// bought now
function ItemRow({ item, quantity, amount }) {
  return (
    <TableRow data-saved-item={item.product_id} sx={item.available ? undefined : { opacity: 0.6 }}>
      <TableCell sx={{ width: 56, pr: 0 }}>
        {item.image
          ? <Box component="img" src={tinyPhoto(item.image)} alt="" sx={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 1.5, display: 'block' }} />
          : <Box sx={{ width: 44, height: 44, borderRadius: 1.5, bgcolor: 'action.hover' }} />}
      </TableCell>
      <TableCell>
        <Typography sx={{ fontWeight: 600 }}>{item.name}</Typography>
        <Typography variant="body2" color="text.secondary">{[item.unit, quantity].filter(Boolean).join(' · ')}</Typography>
        {!item.available && <Chip size="small" label={WHY[item.why] || 'Not for sale now'} sx={{ mt: 0.5 }} data-not-available={item.why} />}
      </TableCell>
      <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{amount}</TableCell>
    </TableRow>
  );
}

// One of the two panels on a customer's page: what is in it, when it changed, its last reminder,
// and a button that sends one now
function SavedPanel({ title, icon, part, empty, rows, total, onRemind, busy, stopped }) {
  const available = rows.filter((row) => row.item.available).length;
  return (
    <Panel data-saved-panel={title.toLowerCase()}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1, '& svg': { color: 'primary.main' } }}>
        {icon}<Typography variant="h3" sx={{ fontSize: '1.05rem', fontWeight: 700 }}>{title}</Typography>
        {rows.length > 0 && <Typography color="text.secondary">({rows.length})</Typography>}
      </Stack>
      {rows.length === 0 ? <Typography color="text.secondary">{empty}</Typography> : (
        <>
          <Table size="small"><TableBody>{rows.map((row) => <ItemRow key={row.key} {...row} />)}</TableBody></Table>
          {total && <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 1.5 }}><Typography sx={{ fontWeight: 700 }}>Can be bought now</Typography><Typography sx={{ fontWeight: 700 }}>{total}</Typography></Stack>}
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            {part.saved_at ? `Last changed ${formatDate(part.saved_at)}. ` : ''}{remindedText(part)}.
          </Typography>
          <Button variant="outlined" size="small" startIcon={<ForwardToInboxOutlinedIcon />} sx={{ mt: 1.5 }} onClick={onRemind}
            disabled={stopped || !available || busy} data-send-reminder={title.toLowerCase()}>
            Send {title.toLowerCase()} reminder
          </Button>
          {!available && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Nothing in it can be bought now, so there is nothing to remind them of.</Typography>}
        </>
      )}
    </Panel>
  );
}

// A customer's cart and wishlist, on their page (`saved`: from the customer's answer), with
// reminders sent from here; `onSent` reloads the page
export function CustomerSaved({ customer, onSent }) {
  const money = useMoney();
  const { remind, busy } = useRemind(onSent);
  const { saved } = customer;
  if (!saved) return null;
  const cartRows = saved.cart.lines.map((line) => ({
    key: line.key, item: line,
    quantity: line.available && line.quantity < line.wanted ? `Qty ${line.wanted} (${line.quantity} in stock)` : `Qty ${line.wanted}`,
    amount: line.available ? money(line.price * line.quantity) : '',
  }));
  const wishRows = saved.wishlist.items.map((item) => ({ key: String(item.product_id), item, quantity: '', amount: item.available ? `${item.from ? 'from ' : ''}${money(item.price)}` : '' }));
  return (
    <Box data-customer-saved>
      <Typography variant="h2" sx={{ mb: 1.5 }}>Cart and wishlist</Typography>
      {!saved.reminders && <Alert severity="info" sx={{ mb: 2 }} data-reminders-stopped>{customer.name} asked not to get reminders of their cart and wishlist.</Alert>}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'repeat(2, minmax(0, 1fr))' } }}>
        <SavedPanel title="Cart" icon={<ShoppingCartOutlinedIcon />} part={saved.cart} rows={cartRows} empty="Nothing in their cart." total={money(saved.cart.value)}
          stopped={!saved.reminders} busy={!!busy} onRemind={() => remind(customer.id, 'cart')} />
        <SavedPanel title="Wishlist" icon={<FavoriteBorderIcon />} part={saved.wishlist} rows={wishRows} empty="Nothing in their wishlist."
          stopped={!saved.reminders} busy={!!busy} onRemind={() => remind(customer.id, 'wishlist')} />
      </Box>
    </Box>
  );
}
