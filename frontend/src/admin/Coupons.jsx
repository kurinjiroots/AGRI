import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import ForwardToInboxOutlinedIcon from '@mui/icons-material/ForwardToInboxOutlined';
import { createCoupon, deleteCoupon, listCoupons, listCustomers, sendCoupon, updateCoupon } from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifyError, notifyInfo, notifySuccess } from '../utils/alerts.js';
import { formatMoney } from '../utils/format.js';
import { currentStore, storeLabel } from '../site.js';

const BLANK = { code: '', type: 'percent', value: '', min_order: '', max_discount: '', starts_at: '', ends_at: '', usage_limit: '', once_per_customer: false, active: true, store: '', audience: 'all', customers: [] };

// Who may use a code
const AUDIENCES = [
  ['all', 'Everyone', 'Anyone who has the code'],
  ['new', 'New customers', 'Only on a customer’s first order. The welcome email and the cart show it to new shoppers.'],
  ['chosen', 'Chosen customers', 'Only the customers you pick, signed in. Their cart shows it, and you can email it to them.'],
];
const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
// "For Asha Kumar, Ravi K and 3 more"
const namesOf = (customers) => {
  const names = customers.map((c) => c.name || c.email);
  return names.length > 3 ? `${names.slice(0, 2).join(', ')} and ${names.length - 2} more` : names.join(', ');
};

// Picks customers of the shop being managed, found by name, email or phone as the admin types
function CustomerPicker({ value, onChange, error }) {
  const [typed, setTyped] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      listCustomers({ q: typed, page: 0, limit: 20 })
        .then((found) => { if (live) setOptions(found.rows || []); })
        .catch(() => { if (live) setOptions([]); })
        .finally(() => { if (live) setLoading(false); });
    }, 250);
    return () => { live = false; clearTimeout(timer); };
  }, [typed]);
  return (
    <Autocomplete multiple value={value} options={options} loading={loading} filterOptions={(x) => x} filterSelectedOptions
      onChange={(event, picked) => onChange(picked)} onInputChange={(event, text, reason) => { if (reason === 'input' || reason === 'clear') setTyped(text); }}
      isOptionEqualToValue={(a, b) => a.id === b.id} getOptionLabel={(c) => c.name || c.email || `#${c.id}`}
      noOptionsText={typed ? 'No customer found' : 'No customers yet'}
      renderOption={(props, c) => {
        const { key, ...rest } = props;
        return (
          <li key={key} {...rest} data-customer-option={c.id}>
            <Box>
              <Typography>{c.name || c.email}</Typography>
              <Typography variant="body2" color="text.secondary">{[c.email, c.phone].filter(Boolean).join(' · ')}</Typography>
            </Box>
          </li>
        );
      }}
      renderInput={(params) => (
        <TextField {...params} label="Customers" placeholder={value.length ? '' : 'Search by name, email or phone'} error={!!error}
          helperText={error || `Customers of ${storeLabel(currentStore())}. Only they can use the code, signed in to their account.`} data-customer-picker />
      )} />
  );
}
const rupees = (minor) => (minor ? (minor / 100).toFixed(2) : '');

// What the code does, in a few words: "10% off, up to ₹200, on orders over ₹500"
function describe(c, currency) {
  const money = (minor) => formatMoney(minor, currency);
  const parts = [c.type === 'percent' ? `${c.value}% off` : `${money(c.value)} off`];
  if (c.type === 'percent' && c.max_discount) parts.push(`up to ${money(c.max_discount)}`);
  if (c.min_order) parts.push(`on orders over ${money(c.min_order)}`);
  return parts.join(', ');
}

function CouponDialog({ open, coupon, onClose, onSaved }) {
  const currency = useSelector((state) => state.store.settings.currency);
  const [form, setForm] = useState(BLANK);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setErrors({});
    setError('');
    setForm(coupon ? {
      ...coupon, value: coupon.type === 'percent' ? String(coupon.value) : rupees(coupon.value), min_order: rupees(coupon.min_order), max_discount: rupees(coupon.max_discount),
      starts_at: coupon.starts_at || '', ends_at: coupon.ends_at || '', usage_limit: coupon.usage_limit ? String(coupon.usage_limit) : '',
      audience: coupon.audience || 'all', customers: coupon.customers || [],
    } : { ...BLANK, store: currentStore() });
  }, [open, coupon]);

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : name === 'code' ? value.toUpperCase() : value });
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  };
  const field = (name, label, props) => (
    <TextField name={name} label={label} value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name] || props?.helperText} {...props} />
  );

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const { customers, ...rest } = form;
      const values = { ...rest, customer_ids: form.audience === 'chosen' ? customers.map((c) => c.id) : [], once_per_customer: form.once_per_customer ? '1' : '0', active: form.active ? '1' : '0' };
      const saved = coupon ? await updateCoupon(coupon.id, values) : await createCoupon(values);
      notifySuccess(coupon ? 'Code saved' : `Code ${saved.code} created`);
      onSaved();
      onClose();
    } catch (err) {
      setErrors((err.data && err.data.errors) || {});
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const store = currentStore();
  // A shop's own admin login makes codes for its shop only
  // A shop's own login, or an app that runs one shop (the live server): its codes are its shop's
  const shopOnly = useSelector((state) => state.adminAuth.admin?.main === false || (state.adminAuth.admin?.stores || []).length < 2);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={submit} noValidate>
      <DialogTitle>{coupon ? `Edit ${coupon.code}` : 'New discount code'}</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, pt: 1, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
          {field('code', 'Code', { required: true, placeholder: 'e.g. WELCOME10', helperText: 'What shoppers type at checkout', slotProps: { htmlInput: { maxLength: 20 } } })}
          {field('store', 'Works in', {
            select: true,
            children: [<MenuItem key={store} value={store}>{storeLabel(store)} only</MenuItem>, ...(shopOnly ? [] : [<MenuItem key="both" value="both">Both shops</MenuItem>])],
          })}
          {field('audience', 'Who can use it', {
            select: true, className: 'wide', helperText: (AUDIENCES.find(([key]) => key === form.audience) || AUDIENCES[0])[2],
            children: AUDIENCES.map(([key, label]) => <MenuItem key={key} value={key} data-audience={key}>{label}</MenuItem>),
          })}
          {form.audience === 'chosen' && (
            <Box className="wide">
              <CustomerPicker value={form.customers} error={errors.customer_ids}
                onChange={(customers) => { setForm((now) => ({ ...now, customers })); if (errors.customer_ids) setErrors({ ...errors, customer_ids: undefined }); }} />
            </Box>
          )}
          {field('type', 'Discount', {
            select: true,
            children: [<MenuItem key="percent" value="percent">A percentage off</MenuItem>, <MenuItem key="amount" value="amount">An amount off</MenuItem>],
          })}
          {field('value', form.type === 'percent' ? 'Percentage off' : `Amount off (${currency})`, { required: true, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {field('min_order', `Minimum order (${currency})`, { placeholder: 'None', slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {form.type === 'percent' && field('max_discount', `Most it takes off (${currency})`, { placeholder: 'No limit', slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {field('starts_at', 'First day', { type: 'date', slotProps: { inputLabel: { shrink: true } }, helperText: 'Empty: from today' })}
          {field('ends_at', 'Last day', { type: 'date', slotProps: { inputLabel: { shrink: true } }, helperText: 'Empty: no end' })}
          {field('usage_limit', 'Can be used', { placeholder: 'Any number of times', helperText: 'Times in total, across all shoppers', slotProps: { htmlInput: { inputMode: 'numeric' } } })}
          <Box className="wide">
            <FormControlLabel control={<Switch name="once_per_customer" checked={!!form.once_per_customer} onChange={update} />} label="Once per customer" />
            <FormControlLabel control={<Switch name="active" checked={!!form.active} onChange={update} />} label="Switched on" />
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{coupon ? 'Save' : 'Create code'}</Button>
      </DialogActions>
    </Dialog>
  );
}

// Discount codes: shoppers type them in the cart or at checkout
export default function Coupons() {
  const currency = useSelector((state) => state.store.settings.currency);
  const [coupons, setCoupons] = useState(null);
  const [error, setError] = useState('');
  const [dialog, setDialog] = useState(undefined); // undefined: closed, null: new, a code: editing it

  const load = useCallback(() => {
    listCoupons().then(setCoupons).catch((err) => setError(err.message));
  }, []);
  useEffect(load, [load]);

  async function toggle(coupon) {
    await updateCoupon(coupon.id, { ...coupon, value: coupon.type === 'percent' ? coupon.value : rupees(coupon.value), min_order: rupees(coupon.min_order), max_discount: rupees(coupon.max_discount), active: coupon.active ? '0' : '1', once_per_customer: coupon.once_per_customer ? '1' : '0' });
    load();
  }
  // Emails a code for chosen customers to them (those who asked for offers)
  async function send(coupon) {
    const n = coupon.customers.length;
    if (!await confirmAction({
      title: `Email ${coupon.code} to ${plural(n, 'customer')}?`,
      text: 'Each gets an email with the code. Customers who have not asked for offer emails are skipped: they still see it in their cart when signed in.',
      confirmText: 'Send', icon: 'question', danger: false,
    })) return;
    try {
      const { sending, skipped } = await sendCoupon(coupon.id);
      if (!skipped.length) notifySuccess(`Emailing ${coupon.code} to ${plural(sending.length, 'customer')}`);
      else notifyInfo(sending.length ? `Emailing ${coupon.code} to ${plural(sending.length, 'customer')}` : 'Nobody was emailed',
        `Not emailed, as they have not asked for offers: ${skipped.join(', ')}. They see the code in their cart when signed in.`);
    } catch (err) {
      notifyError(err.message);
    }
  }
  async function remove(coupon) {
    if (!await confirmAction({ title: `Delete ${coupon.code}?`, text: 'Shoppers will no longer be able to use it. Orders that used it keep their discount.' })) return;
    await deleteCoupon(coupon.id);
    notifySuccess('Code deleted');
    load();
  }

  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!coupons) return <Loading />;
  const today = new Date().toISOString().slice(0, 10);
  return (
    <>
      <PageHeader title="Discount codes" subtitle={`Codes shoppers type in the cart. These work in ${storeLabel(currentStore())}.`}
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setDialog(null)}>New code</Button>} />
      {coupons.length === 0 ? (
        <Typography color="text.secondary">No discount codes yet. Create one, e.g. WELCOME10 for 10% off a first order.</Typography>
      ) : (
        <TablePanel>
          <Table>
            <TableHead><TableRow><TableCell>Code</TableCell><TableCell>Discount</TableCell><TableCell>Dates</TableCell><TableCell align="right">Used</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {coupons.map((c) => {
                const expired = c.ends_at && c.ends_at < today;
                const usedUp = c.usage_limit && c.used >= c.usage_limit;
                return (
                  <TableRow key={c.id} data-coupon-row={c.code} hover>
                    <TableCell><Typography sx={{ fontWeight: 800, fontFamily: 'monospace', fontSize: '1rem' }}>{c.code}</Typography>{c.store === 'both' && <Chip size="small" label="Both shops" sx={{ mt: 0.5 }} />}</TableCell>
                    <TableCell data-coupon-audience={c.audience}>
                      {describe(c, currency)}
                      {c.audience === 'new' && <Typography variant="body2" sx={{ color: 'primary.main', fontWeight: 600 }}>New customers: first order only</Typography>}
                      {c.audience === 'chosen' && (
                        <Typography variant="body2" sx={{ color: 'primary.main', fontWeight: 600 }}>
                          For {plural(c.customers.length, 'chosen customer')}{c.customers.length ? `: ${namesOf(c.customers)}` : ''}
                        </Typography>
                      )}
                      {c.once_per_customer && <Typography variant="body2" color="text.secondary">Once per customer</Typography>}
                    </TableCell>
                    <TableCell><Typography variant="body2">{c.starts_at || 'Now'} – {c.ends_at || 'no end'}</Typography></TableCell>
                    <TableCell align="right">{c.used}{c.usage_limit ? ` / ${c.usage_limit}` : ''}</TableCell>
                    <TableCell>
                      {expired ? <Chip size="small" label="Expired" /> : usedUp ? <Chip size="small" label="Used up" /> : (
                        <FormControlLabel control={<Switch size="small" checked={!!c.active} onChange={() => toggle(c)} />} label={c.active ? 'On' : 'Off'} />
                      )}
                    </TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                      {c.audience === 'chosen' && c.customers.length > 0 && (
                        <Tooltip title="Email it to them"><IconButton onClick={() => send(c)} aria-label={`Email ${c.code} to its customers`} data-coupon-send={c.code}><ForwardToInboxOutlinedIcon /></IconButton></Tooltip>
                      )}
                      <Tooltip title="Edit"><IconButton onClick={() => setDialog(c)} aria-label={`Edit ${c.code}`}><EditOutlinedIcon /></IconButton></Tooltip>
                      <Tooltip title="Delete"><IconButton onClick={() => remove(c)} aria-label={`Delete ${c.code}`}><DeleteOutlinedIcon /></IconButton></Tooltip>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </TablePanel>
      )}
      <CouponDialog open={dialog !== undefined} coupon={dialog || null} onClose={() => setDialog(undefined)} onSaved={load} />
    </>
  );
}
