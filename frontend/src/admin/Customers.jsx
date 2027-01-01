import { useState } from 'react';
import { Link as RouterLink, useParams } from 'react-router';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import InputAdornment from '@mui/material/InputAdornment';
import TextField from '@mui/material/TextField';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import KeyOutlinedIcon from '@mui/icons-material/KeyOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { fetchCustomer } from '../slices/adminCustomerSlice.js';
import * as adminService from '../services/adminService.js';
import { formatDate } from '../utils/format.js';
import { AddressEntry, AddressHeading } from '../components/Address.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { StatCard } from './Dashboard.jsx';
import { OrderTable } from './Orders.jsx';
import { BackLink } from './Products.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { CUSTOMER_COLUMNS, orderReport } from './exportColumns.js';
import { brand } from '../brand.js';
import { CustomerSaved } from './Carts.jsx';
import { currentStore, storeLabel } from '../site.js';
import { notifyError, notifySuccess } from '../utils/alerts.js';

// Free delivery given to this one customer (asked for on 26 Dec 2026: "For free delivery i can set
// for all customers and particular customers also"): their orders are delivered free whatever they
// come to, but for products whose delivery is always charged. The whole shop can have it too
// (Settings › Shipping), where the customers given it are listed.
function FreeDelivery({ customer, onChanged }) {
  const [on, setOn] = useState(!!customer.free_delivery);
  const [busy, setBusy] = useState(false);
  async function change(event) {
    const wanted = event.target.checked;
    setBusy(true);
    try {
      await adminService.setFreeDelivery(customer.id, wanted);
      setOn(wanted);
      notifySuccess(wanted ? `${customer.name} now gets free delivery` : `${customer.name} pays for delivery again`);
      onChanged();
    } catch (err) {
      notifyError(err.message);
    }
    setBusy(false);
  }
  return (
    <Panel data-free-delivery={on ? 'on' : 'off'}>
      <Stack direction="row" spacing={2} sx={{ alignItems: 'center' }}>
        <Avatar sx={{ bgcolor: on ? 'success.light' : 'action.hover', color: on ? 'success.dark' : 'text.secondary', flexShrink: 0 }}><LocalShippingOutlinedIcon /></Avatar>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 600 }}>Free delivery {on ? 'for this customer' : ''}</Typography>
          <Typography variant="body2" color="text.secondary">
            {on ? 'Every order they place is delivered free, whatever it comes to.' : 'Turn on to deliver every order they place free, whatever it comes to.'}
            {' '}Products whose delivery is always charged are still charged. For every customer at once, use <Link component={RouterLink} to="/settings/delivery">Settings › Shipping</Link>.
          </Typography>
        </Box>
        <Switch checked={on} disabled={busy} onChange={change} slotProps={{ input: { 'aria-label': 'Free delivery for this customer', 'data-free-delivery-switch': true } }} />
      </Stack>
    </Panel>
  );
}

// A new password set by the shop for a customer who cannot sign in (asked for on 1 Jan 2027: "if
// customer dont know admin set password for customers and sent email with them"): made here or
// typed, and emailed to them when they have an email. Once signed in they can choose their own.
const PASSWORD_LETTERS = 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makePassword = () => Array.from(crypto.getRandomValues(new Uint8Array(10)), (n) => PASSWORD_LETTERS[n % PASSWORD_LETTERS.length]).join('');

function CustomerPassword({ customer, onChanged }) {
  const [open, setOpen] = useState(false);
  const [password, setPassword] = useState('');
  const [send, setSend] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const hasEmail = !!customer.email;
  const emailing = send && hasEmail;
  function start() {
    setPassword(makePassword());
    setSend(hasEmail);
    setError('');
    setOpen(true);
  }
  async function save(event) {
    event.preventDefault();
    if (password.length < 8) { setError('At least 8 characters'); return; }
    setBusy(true);
    try {
      const answer = await adminService.setCustomerPassword(customer.id, password, emailing);
      setOpen(false);
      if (answer.emailed) notifySuccess(`Password set and emailed to ${customer.email}`);
      else if (answer.email_error) notifyError(`Password set, but the email could not be sent (${answer.email_error}). Tell ${customer.name} the password yourself.`);
      else notifySuccess(`Password set. Tell ${customer.name} the password yourself.`);
      onChanged();
    } catch (err) {
      setError((err.data && err.data.errors && err.data.errors.password) || err.message);
    }
    setBusy(false);
  }
  const how = customer.has_password ? 'They sign in with their email and a password.'
    : customer.google ? 'They sign in with Google and have no password yet.' : 'No password yet: the shop added this customer, or they never set one.';
  return (
    <Panel data-customer-password={customer.has_password ? 'set' : 'none'}>
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ alignItems: { sm: 'center' } }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', flex: 1, minWidth: 0 }}>
          <Avatar sx={{ bgcolor: 'action.hover', color: 'text.secondary', flexShrink: 0 }}><KeyOutlinedIcon /></Avatar>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600 }}>Password</Typography>
            <Typography variant="body2" color="text.secondary">{how} If they cannot sign in, set a new password{hasEmail ? ' and email it to them' : ''}.</Typography>
          </Box>
        </Stack>
        <Button variant="outlined" startIcon={<KeyOutlinedIcon />} onClick={start} data-set-password sx={{ flexShrink: 0, alignSelf: { xs: 'flex-start', sm: 'center' } }}>Set a new password</Button>
      </Stack>
      <Dialog open={open} onClose={() => { if (!busy) setOpen(false); }} fullWidth maxWidth="xs">
        <Box component="form" onSubmit={save} noValidate data-password-dialog>
          <DialogTitle>New password for {customer.name}</DialogTitle>
          <DialogContent>
            <TextField autoFocus label="New password" value={password} onChange={(e) => { setPassword(e.target.value); setError(''); }} error={!!error}
              helperText={error || 'At least 8 characters. One is made for you; type your own if you like.'} sx={{ mt: 1 }}
              slotProps={{
                htmlInput: { autoComplete: 'off', spellCheck: false, 'data-new-password': true },
                input: { endAdornment: <InputAdornment position="end"><Button size="small" onClick={() => { setPassword(makePassword()); setError(''); }}>Make another</Button></InputAdornment> },
              }} />
            <FormControlLabel sx={{ mt: 1.5 }} label={hasEmail ? `Email it to ${customer.email}` : 'No email on this account: tell them the password yourself'}
              control={<Checkbox checked={emailing} disabled={!hasEmail} onChange={(e) => setSend(e.target.checked)} slotProps={{ input: { 'data-email-password': true } }} />} />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>Their old password stops working. Once signed in, they can choose their own under My account › Change password.</Typography>
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2.5 }}>
            <Button onClick={() => setOpen(false)} disabled={busy}>Cancel</Button>
            <Button type="submit" variant="contained" disabled={busy} data-save-password>{emailing ? 'Set and email it' : 'Set password'}</Button>
          </DialogActions>
        </Box>
      </Dialog>
    </Panel>
  );
}

const initial = (name) => name.trim().charAt(0).toUpperCase();
const dash = <Typography component="span" color="text.secondary">—</Typography>;

export function CustomerList() {
  const money = useMoney();
  // The server searches the customers and sends one page of them at a time
  const table = useServerTable(adminService.listCustomers);
  const customers = table.rows;
  const { error } = table;

  return (
    <>
      {/* Each shop has its own customers: these are the ones of the shop chosen at the top */}
      <PageHeader title="Customers" subtitle={customers ? `${table.all} registered in ${storeLabel(currentStore())}` : undefined} />
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!customers && !error && <Loading />}
      {customers && table.all === 0 && <AdminEmpty title="No customers yet" text={`Customers appear here when they create an account in ${storeLabel(currentStore())}. Each shop has its own customers.`} />}
      {customers && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by name, email, phone, town or PIN code…"
            download={async () => ({ title: 'Customers', subtitle: `Registered in ${storeLabel(currentStore())}`, columns: CUSTOMER_COLUMNS, rows: await table.everyRow() })} />
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow>
                <TableCell>Customer</TableCell><TableCell>Phone</TableCell><TableCell>City</TableCell><TableCell>Joined</TableCell>
                <TableCell align="right">Orders</TableCell><TableCell align="right">Total paid</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {customers.map((c) => (
                <TableRow key={c.id} hover>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 220 }}>
                      <Avatar sx={{ bgcolor: 'primary.main', width: 38, height: 38 }}>{initial(c.name)}</Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Link component={RouterLink} to={`/customers/${c.id}`} underline="hover" sx={{ fontWeight: 600 }}>{c.name}</Link>
                        {c.free_delivery && <Chip size="small" color="success" variant="outlined" label="Free delivery" data-free-delivery-chip sx={{ ml: 1, height: 20, fontSize: 11 }} />}
                        <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>{c.email}</Typography>
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{c.phone || dash}</TableCell>
                  <TableCell>{c.city || dash}</TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(c.created_at)}</TableCell>
                  <TableCell align="right">{c.order_count}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{money(c.total_spent)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

export function CustomerDetail() {
  const { id } = useParams();
  const money = useMoney();
  const { data: customer, error, reload } = useLoad(fetchCustomer, (state) => state.adminCustomers.detail, id);
  // Their orders (in their own shop), searched and paged by the server
  const orderTable = useServerTable(adminService.listOrders, { filters: { filter: 'all', customer: id } });

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!customer) return <Loading />;

  const average = customer.order_count ? Math.round(customer.total_spent / customer.order_count) : 0;
  const many = customer.addresses.length > 1;
  // The addresses still in their address book; the ones they removed are kept and shown after them
  const current = customer.addresses.filter((a) => !a.removed_at).length;

  // One column all the way down, every block the full width, so no block leaves a gap beside it
  return (
    <Stack spacing={2.5}>
      <Box><BackLink to="/customers">Customers</BackLink></Box>

      <Panel data-customer-header>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Avatar sx={{ width: 60, height: 60, fontSize: '1.5rem', fontWeight: 700, flexShrink: 0, background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.light})` }}>{initial(customer.name)}</Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>{customer.name}</Typography>
              <Typography color="text.secondary">Customer since {formatDate(customer.created_at)}</Typography>
            </Box>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: { xs: 1, sm: 3 }, flexWrap: 'wrap', '& svg': { fontSize: 20, color: 'text.secondary' } }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
              <EmailOutlinedIcon /> <Link href={`mailto:${customer.email}`} underline="hover" sx={{ overflowWrap: 'anywhere' }}>{customer.email}</Link>
              <Chip size="small" variant="outlined" data-email-status={customer.email_confirmed ? 'confirmed' : 'unconfirmed'}
                color={customer.email_confirmed ? 'success' : 'warning'} label={customer.email_confirmed ? 'Confirmed' : 'Not confirmed'} />
              {customer.google && <Chip size="small" variant="outlined" label="Signs in with Google" data-google-customer />}
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
              <PhoneOutlinedIcon /> {customer.phone ? <Link href={`tel:${customer.phone}`} underline="hover">{customer.phone}</Link> : <Typography color="text.secondary">No phone number</Typography>}
            </Stack>
          </Stack>
        </Stack>
      </Panel>

      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, minmax(0, 1fr))' } }}>
        <StatCard icon={<ReceiptLongOutlinedIcon />} label="Orders" value={customer.order_count} />
        <StatCard icon={<PaymentsOutlinedIcon />} label="Total paid" value={money(customer.total_spent)} />
        <StatCard icon={<ShoppingBagOutlinedIcon />} label="Average order" value={money(average)} />
      </Box>

      <Box>
        <Typography variant="h2" sx={{ mb: 1.5 }}>Addresses {current > 0 && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({current})</Box>}</Typography>
        {customer.addresses.length === 0 ? <Panel><Typography color="text.secondary">This customer has not saved an address yet.</Typography></Panel> : (
          // One address takes the whole row; several go two to a row, and an odd last one takes a whole row
          <Box data-customer-addresses sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: many ? 'repeat(2, minmax(0, 1fr))' : 'minmax(0, 1fr)' }, '& > :last-child:nth-of-type(odd)': { gridColumn: '1 / -1' } }}>
            {customer.addresses.map((a) => (
              <Panel key={a.id} data-customer-address={a.id} data-removed={a.removed_at ? 'yes' : undefined} sx={a.removed_at ? { opacity: 0.7, borderStyle: 'dashed' } : undefined}>
                {a.removed_at && <Chip size="small" label={`Removed by the customer on ${formatDate(a.removed_at)}`} sx={{ mb: 1 }} />}
                <AddressHeading address={a} />
                <AddressEntry entry={a} wide />
              </Panel>
            ))}
          </Box>
        )}
      </Box>

      <CustomerPassword customer={customer} onChanged={reload} />

      <FreeDelivery customer={customer} onChanged={reload} />

      <CustomerSaved customer={customer} onSent={reload} />

      <Box>
        <Typography variant="h2" sx={{ mb: 1.5 }}>Orders {orderTable.all > 0 && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({orderTable.all})</Box>}</Typography>
        {orderTable.error && <ErrorAlert>{orderTable.error.message}</ErrorAlert>}
        {!orderTable.rows && !orderTable.error && <Loading />}
        {orderTable.rows && (orderTable.all > 0 ? (
          <OrderTable orders={orderTable.rows} toolbar={<TableToolbar {...orderTable.search} placeholder="Search this customer's orders…"
            download={async () => orderReport(await orderTable.everyRow({ lines: 1 }), `Orders of ${customer.name}`, customer.email)} />} footer={<Pager {...orderTable.pager} />}
            empty={orderTable.total === 0 && <NoMatches onClear={() => orderTable.setQuery('')} />} />
        ) : <Panel><Typography color="text.secondary">This customer has not placed an order yet.</Typography></Panel>)}
      </Box>
    </Stack>
  );
}
