// Sellers, from the store's side: who may sell, at what commission, and what they are owed
import { useCallback, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Tooltip from '@mui/material/Tooltip';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Checkbox from '@mui/material/Checkbox';
import FormControlLabel from '@mui/material/FormControlLabel';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import PercentOutlinedIcon from '@mui/icons-material/PercentOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import SavingsOutlinedIcon from '@mui/icons-material/SavingsOutlined';
import ShoppingBagOutlinedIcon from '@mui/icons-material/ShoppingBagOutlined';
import { useLoad, useMoney } from '../hooks.js';
import { fetchSellerDetail, recordPayout, saveSeller, setSellerApproval } from '../slices/adminSellerSlice.js';
import * as adminService from '../services/adminService.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate, placeOf } from '../utils/format.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import PickupPoints from '../components/PickupPoints.jsx';
import { StatCard } from './Dashboard.jsx';
import { BackLink } from './Products.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable, useTable } from './tableTools.jsx';
import { ExportButton } from './ExportMenu.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import SellerSplit from './SellerSplit.jsx';
import { PAYOUT_COLUMNS, PRODUCT_COLUMNS, productSizes, sellerColumns } from './exportColumns.js';
import { currentStore, siteUrl, storeLabel, STORES, switchAdminStore } from '../site.js';
import { brand } from '../brand.js';

const initial = (name) => name.trim().charAt(0).toUpperCase();
const formGrid = { display: 'grid', gap: 2.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } };
const EMPTY = { name: '', contact_name: '', email: '', phone: '', address: '', gstin: '', fssai: '', pickup_pincode: '', pickup_city: '', pickup_state: '', commission_rate: '', password: '', active: true, stores: [] };

// Add a seller, or change one. `seller` is the one being edited, or null for a new one.
function SellerDialog({ open, seller, usual, onClose }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" scroll="body">
      {open && <SellerForm seller={seller} usual={usual} onClose={onClose} />}
    </Dialog>
  );
}

function SellerForm({ seller, usual, onClose }) {
  const dispatch = useDispatch();
  // The shops a seller can be given: both, or the one this app runs (each shop runs apart, the live server)
  const adminStores = useSelector((state) => state.adminAuth.admin?.stores);
  const shops = STORES.filter((store) => (adminStores || STORES.map((s) => s.id)).includes(store.id));
  const [form, setForm] = useState(() => (seller
    ? { ...EMPTY, ...Object.fromEntries(Object.keys(EMPTY).map((key) => [key, seller[key] ?? EMPTY[key]])), commission_rate: seller.commission_rate === null ? '' : String(seller.commission_rate), password: '', active: !!seller.active, stores: seller.stores || STORES.map((store) => store.id) }
    : EMPTY));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const values = { ...form };
      // An existing seller's pickup points are changed on their page, not here
      if (seller) for (const name of ['pickup_pincode', 'pickup_city', 'pickup_state']) delete values[name];
      await dispatch(saveSeller({ id: seller?.id, ...values })).unwrap();
      notifySuccess(seller ? 'Seller saved' : 'Seller added');
      onClose();
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name]} {...props} />
  );

  return (
    <Box component="form" onSubmit={submit} noValidate data-seller-form>
      <DialogTitle>{seller ? 'Edit seller' : 'Add a seller'}</DialogTitle>
      <DialogContent>
        <Box sx={{ ...formGrid, pt: 1 }}>
          {error && <ErrorAlert sx={{ mb: 0, gridColumn: '1 / -1' }}>{error}</ErrorAlert>}
          {field('name', 'Business name', { required: true, className: 'wide', helperText: errors.name || 'Shown to shoppers as "Sold by …"' })}
          {field('contact_name', 'Contact person')}
          {field('phone', 'Phone', { type: 'tel' })}
          {field('email', 'Email', { required: true, type: 'email', helperText: errors.email || 'The seller signs in with this' })}
          {field('password', seller ? 'New password' : 'Password', {
            required: !seller, type: 'text', autoComplete: 'off',
            helperText: errors.password || (seller ? 'Leave empty to keep the current password' : 'At least 8 characters. Pass it on to the seller.'),
          })}
          {field('address', 'Business address', { className: 'wide', multiline: true, minRows: 2 })}
          {/* Printed as "Sold by" on the invoices of the seller's goods */}
          {field('gstin', 'GSTIN', { helperText: errors.gstin || 'The 15-character GST number, printed on their invoices' })}
          {field('fssai', 'FSSAI licence number', { helperText: errors.fssai || '14 digits, for a seller of food', slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 14 } } })}
          {/* A new seller's first pickup point: delivery to shoppers is worked out from this PIN code to theirs.
              More points are added on the seller's page (or by the seller). */}
          {!seller && field('pickup_pincode', 'Pickup PIN code', { helperText: errors.pickup_pincode || 'Where couriers collect the parcels. More places can be added later.', slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 6 } } })}
          {!seller && field('pickup_city', 'Pickup town or city')}
          {!seller && field('pickup_state', 'Pickup state', { className: 'wide' })}
          {/* The shops the seller may sell in: they add products, and see them, only there */}
          {!seller?.house && shops.length > 1 && (
            <Box className="wide" data-seller-stores={form.stores.join(',')}>
              <Typography sx={{ fontWeight: 600 }}>Sells in</Typography>
              <Stack direction="row" sx={{ flexWrap: 'wrap', columnGap: 2 }}>
                {shops.map((store) => (
                  <FormControlLabel key={store.id} label={`${store.name} — ${store.description}`}
                    control={<Checkbox name={`store_${store.id}`} checked={form.stores.includes(store.id)}
                      onChange={(event) => setForm({ ...form, stores: STORES.map((s) => s.id).filter((id) => (id === store.id ? event.target.checked : form.stores.includes(id))) })} />} />
                ))}
              </Stack>
              <Typography variant="body2" color={errors.stores ? 'error' : 'text.secondary'}>
                {errors.stores || 'The seller adds and sees products only in these shops. Taking a shop away takes their products there off sale (orders already placed stay theirs to send).'}
              </Typography>
            </Box>
          )}
          {field('commission_rate', 'Commission (%)', { placeholder: `Store's usual: ${usual}%`, helperText: errors.commission_rate || `Leave empty to use the store's usual ${usual}%`, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {seller && (
            <FormControlLabel className="wide" label="May sell: products show in the store and the seller can sign in"
              control={<Switch name="active" checked={form.active} onChange={update} />} />
          )}
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{seller ? 'Save seller' : 'Add seller'}</Button>
      </DialogActions>
    </Box>
  );
}

// Where a seller stands: waiting for the store, turned down, switched off, or selling
function SellerStatus({ seller }) {
  // The store's own login to the seller panel, for the shop's own products
  if (seller.house) {
    return seller.active
      ? <Chip size="small" color="primary" variant="outlined" label="The shop’s own account" data-seller-status="house" />
      : <Chip size="small" label="Shop’s own account, switched off" data-seller-status="off" />;
  }
  if (seller.approval === 'pending') return <Chip size="small" color="warning" label="Waiting for approval" data-seller-status="pending" />;
  if (seller.approval === 'rejected') return <Chip size="small" color="error" variant="outlined" label="Rejected" data-seller-status="rejected" />;
  return seller.active
    ? <Chip size="small" color="success" variant="outlined" label="Selling" data-seller-status="selling" />
    : <Chip size="small" label="Switched off" data-seller-status="off" />;
}

// Approve or reject a seller who signed up on the site; `done` runs once it is saved
function useSellerApproval(done) {
  const dispatch = useDispatch();
  return async (seller, approval) => {
    if (approval === 'rejected' && !(await confirmAction({ title: `Reject "${seller.name}"?`, text: 'They will not be able to sign in or sell. You can approve them later if you change your mind.', confirmText: 'Reject seller' }))) return;
    try {
      await dispatch(setSellerApproval({ id: seller.id, approval })).unwrap();
      if (done) done();
      notifySuccess(approval === 'approved' ? `${seller.name} can now sign in and sell` : 'Seller rejected');
    } catch (err) {
      notifyError(err.message);
    }
  };
}

// One page of sellers ({ rows, total, all, page, limit }) with the usual commission and how many wait
const loadSellers = async (params) => {
  const { sellers, ...rest } = await adminService.listSellers(params);
  return { ...sellers, ...rest };
};

export function SellerList() {
  const money = useMoney();
  // What they sold is shown for the days chosen (this month to start with); what is owed, whatever the days
  const period = usePeriod('month');
  // The server searches the sellers and sends one page of them at a time
  const table = useServerTable(loadSellers, { filters: { from: period.from, to: period.to } });
  const { data, error } = table;
  const sellers = table.rows;
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = a new seller
  const decide = useSellerApproval(table.reload);
  const waiting = data?.waiting || 0;

  return (
    <>
      <PageHeader title="Sellers" subtitle="Businesses that sell their own products through the store" action={(
        <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)} data-add-seller>Add seller</Button>
      )} />
      <Alert severity="info" sx={{ mb: 2.5 }}>
        Only you open seller accounts: add one here and give the seller its email and password. Sellers sign in at <Link href={siteUrl('seller')} target="_blank" rel="noreferrer"><b>{siteUrl('seller').replace(/^https?:\/\//, '')}</b></Link>,
        add and edit their products and choose the shop each is sold in, Agro or Hills; a product shows there once you approve it under that shop&rsquo;s Products.
        The shop&rsquo;s own products are added there too, with <b>the shop&rsquo;s own account</b>.
      </Alert>
      {waiting > 0 && <Alert severity="warning" sx={{ mb: 2.5 }} data-sellers-waiting>{waiting} seller{waiting === 1 ? '' : 's'} applied before signing up was closed and {waiting === 1 ? 'is' : 'are'} waiting for your answer.</Alert>}
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!sellers && !error && <Loading />}
      {sellers && table.all === 0 && <AdminEmpty title="No sellers yet" text="Add the first one with Add seller." />}
      {sellers && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} dates={<PeriodFilter period={period} label="Sales paid" />} placeholder="Search by business, contact, email, phone or GSTIN…"
            download={async () => ({ title: 'Sellers', subtitle: `Sales split for ${period.label || 'all dates'}, and what is owed now: both shops`, columns: sellerColumns(data.commission), rows: await table.everyRow() })}>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow>
                <TableCell>Seller</TableCell><TableCell align="right">Products</TableCell><TableCell align="right">Sales</TableCell>
                <TableCell align="right">Website&rsquo;s share</TableCell><TableCell align="right">Seller&rsquo;s share</TableCell><TableCell align="right">Owed now</TableCell><TableCell>Status</TableCell><TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {sellers.map((s) => (
                <TableRow key={s.id} hover data-seller-row={s.id}>
                  <TableCell>
                    <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', minWidth: 200 }}>
                      <Avatar sx={{ bgcolor: 'primary.main', width: 38, height: 38 }}>{initial(s.name)}</Avatar>
                      <Box sx={{ minWidth: 0 }}>
                        <Link component={RouterLink} to={`/sellers/${s.id}`} underline="hover" sx={{ fontWeight: 600 }}>{s.name}</Link>
                        <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>{s.email}</Typography>
                        {!s.house && s.stores && <Typography variant="caption" color="text.secondary" data-seller-sells-in>Sells in {s.stores.map(storeLabel).join(' and ')}</Typography>}
                      </Box>
                    </Stack>
                  </TableCell>
                  <TableCell align="right">
                    {s.products}
                    {s.pendingProducts > 0 && <Typography variant="body2"><Link component={RouterLink} to="/products?show=pending" underline="hover" color="warning.dark">{s.pendingProducts} to approve</Link></Typography>}
                  </TableCell>
                  {/* The shop's own account sells nothing of its own: its sales are the shop's */}
                  {s.house ? <><TableCell align="right" colSpan={4} sx={{ color: 'text.secondary' }}>The shop&rsquo;s sales are under Orders</TableCell></> : (
                    <>
                      {/* For the days chosen: the sales and the GST in them, the commission with the GST on it, and what is left */}
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-split-sales>
                        {money(s.split.sales)}
                        <Typography variant="body2" color="text.secondary">GST {money(s.split.gst)}</Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-split-website>
                        {money(s.split.commission + s.split.commission_gst)}
                        {/* The rate and the GST on it on two short lines, so the list fits the page */}
                        <Typography variant="body2" color="text.secondary">{s.commission_rate === null ? `${data.commission}% (usual)` : `${s.commission_rate}%`}</Typography>
                        <Typography variant="body2" color="text.secondary">+ {data.commission_gst_rate}% GST</Typography>
                      </TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }} data-split-net>{money(s.split.net)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 700, color: s.money.due > 0 ? 'warning.dark' : 'inherit' }}>{money(s.money.due)}</TableCell>
                    </>
                  )}
                  <TableCell><SellerStatus seller={s} /></TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    {s.approval === 'pending' && (
                      <>
                        <Button size="small" variant="contained" onClick={() => decide(s, 'approved')} sx={{ mr: 0.75 }}>Approve</Button>
                        <Button size="small" color="error" onClick={() => decide(s, 'rejected')} sx={{ mr: 0.75 }}>Reject</Button>
                      </>
                    )}
                    {s.approval === 'rejected' && <Button size="small" onClick={() => decide(s, 'approved')} sx={{ mr: 0.75 }}>Approve after all</Button>}
                    <Tooltip title="Edit"><IconButton size="small" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)} data-edit-seller={s.id}><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
      <SellerDialog open={editing !== undefined} seller={editing || null} usual={data?.commission ?? 0} onClose={() => { setEditing(undefined); table.reload(); }} />
    </>
  );
}

// Records money the store has paid to the seller outside the site (bank transfer, UPI, cash)
function PayoutForm({ seller }) {
  const dispatch = useDispatch();
  const money = useMoney();
  const [amount, setAmount] = useState((seller.money.due / 100).toFixed(2));
  const [note, setNote] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const after = await dispatch(recordPayout({ id: seller.id, amount, note })).unwrap();
      notifySuccess('Payout recorded');
      setAmount((after.money.due / 100).toFixed(2));
      setNote('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (seller.money.due <= 0) return <Typography color="text.secondary">Nothing is owed right now. Earnings become due when the seller's items are delivered.</Typography>;
  return (
    <Box component="form" onSubmit={submit} noValidate data-payout-form>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        {money(seller.money.due)} is owed. Pay the seller yourself, then record it here so both of you can see it.
      </Typography>
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '180px 1fr auto' }, alignItems: 'start' }}>
        <TextField name="amount" label="Amount paid" value={amount} onChange={(event) => setAmount(event.target.value)} error={!!error} helperText={error} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
        <TextField name="note" label="Note (optional)" value={note} onChange={(event) => setNote(event.target.value)} placeholder="e.g. Bank transfer, ref 4821" />
        <Button type="submit" variant="contained" disabled={busy} sx={{ height: 40, whiteSpace: 'nowrap' }}>Record payout</Button>
      </Box>
    </Box>
  );
}

const APPROVAL = { approved: ['In the store', 'success'], pending: ['Waiting for approval', 'warning'], rejected: ['Rejected', 'error'] };

// "Parcels picked up from Coimbatore, Tamil Nadu 641001 and 1 more place"
function pickupSummary(points) {
  if (!points.length) return 'No pickup point yet: this seller’s products cannot be delivered or added until one is set';
  const main = points.find((point) => point.is_default) || points[0];
  const more = points.length - 1;
  return `Parcels picked up from ${placeOf(main)}${more ? ` and ${more} more place${more === 1 ? '' : 's'}` : ''}`;
}

// One seller's pickup points, through the admin panel's API
const pickupApi = (sellerId) => ({
  list: () => adminService.listPickups(sellerId),
  save: (id, values) => adminService.savePickup(id, values, sellerId),
  remove: (id) => adminService.removePickup(id, sellerId),
});

export function SellerDetail() {
  const { id } = useParams();
  const money = useMoney();
  const { data: seller, error, reload } = useLoad(fetchSellerDetail, (state) => state.adminSellers.detail, id);
  const loadSplit = useCallback((params) => adminService.getSellerSplit(id, params), [id]);
  const [editing, setEditing] = useState(false);
  const decide = useSellerApproval();
  // Their products in both shops, searched and paged by the server
  const productTable = useServerTable(adminService.listProducts, { filters: { seller: id } });
  const payoutTable = useTable(seller?.payouts, { pageSize: 5 });
  const usual = useSelector((state) => state.store.settings.commission_rate) ?? 0;

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!seller) return <Loading />;

  return (
    <Stack spacing={2.5}>
      <Box><BackLink to="/sellers">Sellers</BackLink></Box>

      <Panel data-seller-header>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2.5} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
          <Stack direction="row" spacing={2} sx={{ alignItems: 'center', minWidth: 0 }}>
            <Avatar sx={{ width: 60, height: 60, fontSize: '1.5rem', fontWeight: 700, flexShrink: 0, background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.light})` }}>{initial(seller.name)}</Avatar>
            <Box sx={{ minWidth: 0 }}>
              <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.5 }}>
                <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>{seller.name}</Typography>
                <SellerStatus seller={seller} />
              </Stack>
              <Typography color="text.secondary">
                {[seller.contact_name, `Seller since ${formatDate(seller.created_at)}`, !seller.house && seller.stores && `Sells in ${seller.stores.map(storeLabel).join(' and ')}`, seller.gstin && `GSTIN ${seller.gstin}`].filter(Boolean).join(' · ')}
              </Typography>
              <Typography variant="body2" color={seller.house || (seller.pickups || []).length ? 'text.secondary' : 'warning.main'} data-seller-pickup sx={{ mt: 0.25 }}>
                {seller.house ? 'The shop’s own products: added and edited in the seller panel with this account, shipped from the shop’s pickup points, which are set there too'
                  : pickupSummary(seller.pickups || [])}
              </Typography>
            </Box>
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ gap: { xs: 1, sm: 2.5 }, alignItems: { sm: 'center' }, flexWrap: 'wrap', '& svg': { fontSize: 20, color: 'text.secondary' } }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}><EmailOutlinedIcon /> <Link href={`mailto:${seller.email}`} underline="hover" sx={{ overflowWrap: 'anywhere' }}>{seller.email}</Link></Stack>
            {seller.phone && <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}><PhoneOutlinedIcon /> <Link href={`tel:${seller.phone}`} underline="hover">{seller.phone}</Link></Stack>}
            {seller.approval !== 'approved' && <Button variant="contained" onClick={() => decide(seller, 'approved')}>Approve</Button>}
            {seller.approval === 'pending' && <Button color="error" onClick={() => decide(seller, 'rejected')}>Reject</Button>}
            <Button variant="outlined" startIcon={<EditOutlinedIcon sx={{ color: 'inherit !important' }} />} onClick={() => setEditing(true)}>Edit</Button>
          </Stack>
        </Stack>
      </Panel>

      {!seller.house && (
        <Panel data-seller-pickups>
          <PickupPoints key={seller.id} api={pickupApi(seller.id)} onChange={reload}
            intro="Where couriers collect this seller’s parcels. Each of their products ships from the main point unless the seller chooses another on its page. The seller can change these in the seller panel too." />
        </Panel>
      )}

      {seller.house && (
        <Alert severity="info" data-house-note>
          This is the shop&rsquo;s own login to the seller panel ({seller.email}). With it the shop&rsquo;s own products are added and edited, the shop&rsquo;s pickup points set
          and their orders marked shipped. Booking couriers and the money stay in this admin panel. Use Edit to change its email or password.
        </Alert>
      )}
      {!seller.house && (<>
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <StatCard icon={<ShoppingBagOutlinedIcon />} label="Sales" value={money(seller.money.sales)} />
        <StatCard icon={<PercentOutlinedIcon />} label={`Store commission (${seller.commission}%) with its GST`} value={money(seller.money.commission + (seller.money.commission_gst || 0))} />
        <StatCard icon={<SavingsOutlinedIcon />} label="Owed now" value={money(seller.money.due)} />
        <StatCard icon={<PaymentsOutlinedIcon />} label="Paid out so far" value={money(seller.money.paid)} />
      </Box>

      <SellerSplit load={loadSplit} name={seller.name} />

      <Panel>
        <Typography variant="h2" sx={{ mb: 1 }}>Record a payout</Typography>
        <PayoutForm key={seller.money.due} seller={seller} />
        {seller.money.pending > 0 && <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>A further {money(seller.money.pending)} will be owed once items on the way are delivered.</Typography>}
      </Panel>

      <Box>
        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', gap: 1, mb: 1.5 }}>
          <Typography variant="h2">Payouts {seller.payouts.length > 0 && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({seller.payouts.length})</Box>}</Typography>
          {seller.payouts.length > 0 && (
            <ExportButton size="small" report={async () => ({ title: `Payouts to ${seller.name}`, subtitle: `Sales ${money(seller.money.sales)} · commission ${money(seller.money.commission)} · owed now ${money(seller.money.due)}`, columns: PAYOUT_COLUMNS, rows: seller.payouts })} />
          )}
        </Stack>
        {seller.payouts.length === 0 ? <Panel><Typography color="text.secondary">No payouts recorded yet.</Typography></Panel> : (
          <TablePanel>
            <Table>
              <TableHead><TableRow><TableCell>Date</TableCell><TableCell>Note</TableCell><TableCell align="right">Amount</TableCell></TableRow></TableHead>
              <TableBody>
                {payoutTable.visible.map((p) => (
                  <TableRow key={p.id} data-payout-row>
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
      </Box>
      </>)}

      <Box>
        <Typography variant="h2" sx={{ mb: 1.5 }}>Products {productTable.all > 0 && <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>({productTable.all})</Box>}</Typography>
        {productTable.error && <ErrorAlert>{productTable.error.message}</ErrorAlert>}
        {!productTable.rows && !productTable.error && <Loading />}
        {productTable.rows && (productTable.all === 0 ? <Panel><Typography color="text.secondary">{seller.house ? 'No products of the shop’s own yet.' : 'This seller has not added a product yet.'}</Typography></Panel> : (
          <TablePanel>
            <TableToolbar {...productTable.search} placeholder="Search this seller's products…"
              download={async () => ({ title: `Products of ${seller.name}`, subtitle: 'One row for each size', columns: PRODUCT_COLUMNS, rows: productSizes(await productTable.everyRow()) })} />
            {productTable.total === 0 && <NoMatches onClear={() => productTable.setQuery('')} />}
            <Table sx={{ display: productTable.total === 0 ? 'none' : 'table' }}>
              <TableHead><TableRow><TableCell>Product</TableCell><TableCell>Shop</TableCell><TableCell>Status</TableCell><TableCell align="right">Price</TableCell><TableCell align="right">Stock</TableCell></TableRow></TableHead>
              <TableBody>
                {productTable.rows.map((p) => {
                  const [label, color] = APPROVAL[p.approval] || [p.approval, 'default'];
                  // A product of the other shop is edited with the panel switched to that shop
                  const link = p.store && p.store !== currentStore()
                    ? <Link href={`/products/${p.id}`} onClick={(event) => { event.preventDefault(); switchAdminStore(p.store, `/products/${p.id}`); }} underline="hover" sx={{ fontWeight: 600 }}>{p.name}</Link>
                    : <Link component={RouterLink} to={`/products/${p.id}`} underline="hover" sx={{ fontWeight: 600 }}>{p.name}</Link>;
                  return (
                    <TableRow key={p.id} hover>
                      <TableCell>{link}</TableCell>
                      <TableCell>{storeLabel(p.store)}</TableCell>
                      <TableCell><Chip size="small" color={color} variant={p.approval === 'pending' ? 'filled' : 'outlined'} label={p.approval === 'approved' && !p.active ? 'Switched off' : label} /></TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(p.price)}</TableCell>
                      <TableCell align="right">{p.stock}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
            <Pager {...productTable.pager} />
          </TablePanel>
        ))}
      </Box>

      <SellerDialog open={editing} seller={seller} usual={usual} onClose={() => { setEditing(false); reload(); }} />
    </Stack>
  );
}
