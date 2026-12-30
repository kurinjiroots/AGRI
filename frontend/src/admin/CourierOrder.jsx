// An order taken by phone, WhatsApp or at the counter, and sent by courier (Offline sales › New sale ›
// By courier; asked for on 30 Dec 2026): for one of the shop's customers, found or added here, to an
// address in their book (added here too), paid outside the website. Once placed it is an order like
// any other, opened on its page in Orders: approved there, its courier booked, tracked and
// delivered, the customer told at each step. Shown inside the New sale dialog: `kinds` is its
// Counter / Wholesale / By courier switch.
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Radio from '@mui/material/Radio';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PersonAddAltOutlinedIcon from '@mui/icons-material/PersonAddAltOutlined';
import { useMoney } from '../hooks.js';
import { createCustomer, createOfflineOrder, getCustomer, listCustomers, quoteOfflineOrder, saveCustomerAddress } from '../services/adminService.js';
import { AddressDialog, AddressLines } from '../components/Address.jsx';
import { notifyError, notifySuccess } from '../utils/alerts.js';
import { fieldErrors, MethodSelect, rupees, StockSelect, stockChoices, useAccountOptions, useStock } from './stockTools.jsx';

const BLANK = { ref: '', qty: '1', price: '' };
// "product:12:3" → { id: 12, variant: 3 } (a product without sizes has no variant)
const itemOf = (ref) => {
  const [, id, variant] = String(ref).split(':');
  return { id: Number(id), variant: variant === undefined ? null : Number(variant) };
};
const current = (customer) => (customer ? (customer.addresses || []).filter((a) => !a.removed_at) : []);

// One of the shop's customers, found by name, phone number or email as it is typed
function CustomerSearch({ value, onChange, error }) {
  const [typed, setTyped] = useState('');
  const [found, setFound] = useState([]);
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    const q = typed.trim();
    if (q.length < 2 || (value && q === value.name)) { setFound([]); return undefined; }
    let live = true;
    setLoading(true);
    const wait = setTimeout(() => {
      listCustomers({ q, page: 0, limit: 10 })
        .then((answer) => { if (live) setFound(Array.isArray(answer) ? answer : answer.rows || []); })
        .catch(() => { if (live) setFound([]); })
        .finally(() => { if (live) setLoading(false); });
    }, 250);
    return () => { live = false; clearTimeout(wait); };
  }, [typed, value]);
  return (
    <Autocomplete value={value} onChange={(_, picked) => onChange(picked)} inputValue={typed} onInputChange={(_, text) => setTyped(text)}
      options={found} filterOptions={(all) => all} loading={loading} getOptionLabel={(c) => c.name || ''} isOptionEqualToValue={(a, b) => a.id === b.id}
      noOptionsText={typed.trim().length < 2 ? 'Type a name, phone number or email' : 'No customer found: add them as a new customer'}
      renderOption={({ key, ...props }, c) => (
        <Box component="li" key={key} {...props} data-customer-option={c.id}>
          <Box>
            <Typography sx={{ fontWeight: 600 }}>{c.name}</Typography>
            <Typography variant="body2" color="text.secondary">{[c.phone, c.email, c.city].filter(Boolean).join(' · ') || 'No phone or email'}</Typography>
          </Box>
        </Box>
      )}
      renderInput={(params) => <TextField {...params} label="Customer" placeholder="Search by name, phone number or email" error={!!error} helperText={error} />}
      sx={{ flex: 1 }} data-customer-search />
  );
}

// A customer added by the shop: name, mobile number and (optionally) email. An email that is already a
// customer's offers to choose that customer instead.
function NewCustomer({ onAdded, onCancel }) {
  const [form, setForm] = useState({ name: '', phone: '', email: '' });
  const [errors, setErrors] = useState({});
  const [existing, setExisting] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (name) => (event) => { setForm((f) => ({ ...f, [name]: event.target.value })); setErrors((e) => ({ ...e, [name]: undefined })); setExisting(null); };
  async function add() {
    setBusy(true);
    try {
      const customer = await createCustomer(form);
      notifySuccess(`${customer.name} added as a customer`);
      onAdded(customer);
    } catch (err) {
      setErrors(fieldErrors(err));
      setExisting(err.data && err.data.customer_id ? err.data.customer_id : null);
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }
  async function chooseExisting() {
    try { onAdded(await getCustomer(existing)); } catch (err) { notifyError(err.message); }
  }
  return (
    <Box data-new-customer sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2, mt: 1.5 }}>
      <Typography sx={{ fontWeight: 600, mb: 1.5 }}>New customer</Typography>
      <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { sm: '1fr 1fr 1.3fr' } }}>
        <TextField label="Name" value={form.name} onChange={set('name')} error={!!errors.name} helperText={errors.name} autoFocus />
        <TextField label="Mobile number" value={form.phone} onChange={set('phone')} error={!!errors.phone} helperText={errors.phone} slotProps={{ htmlInput: { inputMode: 'tel' } }} />
        <TextField label="Email (optional)" value={form.email} onChange={set('email')} error={!!errors.email}
          helperText={errors.email || 'For order emails, and to sign in to the shop later'} slotProps={{ htmlInput: { inputMode: 'email' } }} />
      </Box>
      <Stack direction="row" spacing={1} sx={{ mt: 1.5, justifyContent: 'flex-end' }}>
        {existing && <Button onClick={chooseExisting} data-choose-existing>Choose that customer</Button>}
        <Button onClick={onCancel}>Cancel</Button>
        <Button variant="contained" onClick={add} disabled={busy} data-add-customer>Add customer</Button>
      </Stack>
    </Box>
  );
}

export default function CourierOrder({ kinds, onClose }) {
  const money = useMoney();
  const navigate = useNavigate();
  const options = useAccountOptions();
  const { data: stock } = useStock();
  const choices = useMemo(() => stockChoices(stock, ['product']).filter((c) => c.active !== false), [stock]);
  const [customer, setCustomer] = useState(null);
  const [adding, setAdding] = useState(false);
  const [addressId, setAddressId] = useState(null);
  // The address being added ({}) or changed ({ address }) in the address form
  const [editing, setEditing] = useState(null);
  const [lines, setLines] = useState([{ ...BLANK }]);
  const [shipping, setShipping] = useState('');
  const [method, setMethod] = useState('upi');
  const [reference, setReference] = useState('');
  const [notes, setNotes] = useState('');
  const [whatsapp, setWhatsapp] = useState(true);
  const [quote, setQuote] = useState(null);
  const [saveErrors, setSaveErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const addresses = current(customer);

  // A customer chosen (or added): their whole record, with their address book, the default address picked
  async function choose(picked) {
    setAdding(false);
    setSaveErrors({});
    if (!picked) { setCustomer(null); setAddressId(null); return; }
    try {
      const full = picked.addresses ? picked : await getCustomer(picked.id);
      setCustomer(full);
      const book = current(full);
      setAddressId((book.find((a) => a.is_default) || book[0] || {}).id ?? null);
      if (!book.length) setEditing({});
    } catch (err) { notifyError(err.message); }
  }

  const body = useMemo(() => ({
    customer_id: customer ? customer.id : null, address_id: addressId, shipping,
    // Every line, an empty one too, so a problem with one is told against the line it is on
    items: lines.map((line) => (line.ref ? { ...itemOf(line.ref), qty: line.qty, price: line.price } : { id: null })),
  }), [customer, addressId, lines, shipping]);
  const ready = !!(customer && addressId && lines.some((line) => line.ref));

  // What it comes to, asked again a moment after anything changes
  useEffect(() => {
    if (!ready) { setQuote(null); return undefined; }
    let live = true;
    const wait = setTimeout(() => {
      quoteOfflineOrder(body).then((answer) => { if (live) setQuote(answer); }).catch((err) => { if (live) { setQuote(null); setSaveErrors(fieldErrors(err)); } });
    }, 350);
    return () => { live = false; clearTimeout(wait); };
  }, [body, ready]);
  const errors = { ...(quote ? quote.errors : {}), ...saveErrors };

  const setLine = (index, field, value) => {
    setLines((now) => now.map((line, i) => {
      if (i !== index) return line;
      const next = { ...line, [field]: value };
      // A product chosen: its own price to start with
      if (field === 'ref') {
        const choice = choices.find((c) => c.ref === value);
        next.price = choice && choice.price ? rupees(choice.price) : '';
      }
      return next;
    }));
    setSaveErrors({});
  };

  async function place() {
    setBusy(true);
    try {
      const order = await createOfflineOrder({ ...body, method, payment_ref: reference, notes, whatsapp_updates: whatsapp });
      notifySuccess(`Order ${order.order_no} placed: approve it and book the courier on its page`);
      onClose();
      navigate(`/orders/${order.id}`);
    } catch (err) {
      setSaveErrors(fieldErrors(err));
      notifyError(err.message);
    }
    setBusy(false);
  }

  return (
    <>
      <DialogContent data-courier-order>
        {kinds}
        {/* Who it is for */}
        <Typography sx={{ fontWeight: 600, mb: 1 }}>Customer</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5} sx={{ alignItems: { sm: 'flex-start' } }}>
          <CustomerSearch value={customer} onChange={choose} error={errors.customer_id} />
          <Button variant="outlined" startIcon={<PersonAddAltOutlinedIcon />} onClick={() => setAdding(true)} sx={{ height: 40, whiteSpace: 'nowrap', mt: { sm: '4px !important' } }} data-new-customer-button>New customer</Button>
        </Stack>
        {adding && <NewCustomer onAdded={choose} onCancel={() => setAdding(false)} />}

        {/* Where it goes: an entry of their address book */}
        {customer && (
          <Box sx={{ mt: 2.5 }} data-courier-addresses>
            <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>Send to</Typography>
              <Button size="small" startIcon={<AddIcon />} onClick={() => setEditing({})} data-add-address>Add an address</Button>
            </Stack>
            {!addresses.length && <Alert severity="info">{customer.name} has no address yet: add the one it goes to.</Alert>}
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { sm: 'repeat(2, minmax(0, 1fr))', md: 'repeat(3, minmax(0, 1fr))' } }}>
              {addresses.map((a) => (
                <Box key={a.id} component="label" data-address-choice={a.id}
                  sx={{ display: 'flex', gap: 1, alignItems: 'flex-start', border: 2, borderColor: addressId === a.id ? 'primary.main' : 'divider', borderRadius: 2, p: 1.25, cursor: 'pointer', transition: 'border-color .2s' }}>
                  <Radio size="small" checked={addressId === a.id} onChange={() => setAddressId(a.id)} sx={{ p: 0.25 }} />
                  <AddressLines address={a} sx={{ flex: 1, minWidth: 0, '& p': { fontSize: '.86rem' } }} />
                  <IconButton size="small" aria-label="Change this address" onClick={(event) => { event.preventDefault(); setEditing({ address: a }); }}><EditOutlinedIcon fontSize="small" /></IconButton>
                </Box>
              ))}
            </Box>
            {errors.address_id && <Typography variant="body2" color="error" sx={{ mt: 1 }} data-address-error>{errors.address_id}</Typography>}
          </Box>
        )}

        {/* What was sold */}
        <Typography sx={{ fontWeight: 600, mt: 3, mb: 1 }}>What was sold</Typography>
        {errors.items && <Alert severity="error" sx={{ mb: 1.5 }}>{errors.items}</Alert>}
        <Stack spacing={1.5}>
          {lines.map((line, index) => {
            const quoted = quote && line.ref ? quote.lines.find((q) => q.id === itemOf(line.ref).id && (q.variant_id ?? null) === itemOf(line.ref).variant) : null;
            const typedTotal = Math.round((Number(line.qty) || 0) * (Number(line.price) || 0) * 100);
            return (
              <Stack key={index} direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'flex-start' } }} data-courier-line={index}>
                <StockSelect choices={choices} value={line.ref} onChange={(value) => setLine(index, 'ref', value)} label="Product" sx={{ flex: 3 }} error={errors[`items.${index}`]} />
                <TextField label="Quantity" value={line.qty} onChange={(e) => setLine(index, 'qty', e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { inputMode: 'numeric' } }} />
                <TextField label="Price each" value={line.price} onChange={(e) => setLine(index, 'price', e.target.value)} sx={{ flex: 1.2 }}
                  slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
                <Box sx={{ flex: 1, pt: { md: 1 }, textAlign: { md: 'right' } }}>
                  <Typography sx={{ fontWeight: 600 }}>{quoted ? money(quoted.total) : typedTotal ? money(typedTotal) : ''}</Typography>
                  {quoted && quoted.tax_rate > 0 && <Typography variant="caption" color="text.secondary">GST {quoted.tax_rate}%</Typography>}
                </Box>
                <IconButton aria-label="Remove line" disabled={lines.length === 1} onClick={() => setLines((now) => now.filter((_, i) => i !== index))} sx={{ mt: { md: 1 } }}><DeleteOutlinedIcon /></IconButton>
              </Stack>
            );
          })}
        </Stack>
        <Button size="small" startIcon={<AddIcon />} sx={{ mt: 1 }} onClick={() => setLines((now) => [...now, { ...BLANK }])}>Add a line</Button>

        <Divider sx={{ my: 2.5 }} />
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <Stack spacing={2}>
            <TextField label="Delivery charge" value={shipping} onChange={(e) => { setShipping(e.target.value); setSaveErrors({}); }} error={!!errors.shipping}
              placeholder={quote && quote.worked !== null ? rupees(quote.worked) || '0' : ''} data-courier-shipping
              helperText={errors.shipping || (shipping.trim() ? 'Typed by you: leave it empty for what the website charges'
                : quote && quote.worked !== null ? `What the website charges for this address${quote.courier ? ` (${quote.courier})` : ''}. Type to change it, 0 for free.` : 'Worked out from the address')}
              slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> }, inputLabel: { shrink: true } }} />
            <Stack direction="row" spacing={1.5}>
              <MethodSelect methods={options && options.methods} value={method} onChange={setMethod} label="Paid by" sx={{ flex: 1 }} error={!!errors.method} helperText={errors.method} />
              <TextField label="Reference" value={reference} onChange={(e) => setReference(e.target.value)} placeholder="UPI or bank reference" helperText="Optional" sx={{ flex: 1.3 }} />
            </Stack>
            <TextField label="Note on the order" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Optional: the customer sees it on their order" />
            <FormControlLabel control={<Switch checked={whatsapp} onChange={(e) => setWhatsapp(e.target.checked)} />} label="Order updates on WhatsApp too" />
          </Stack>
          <Box sx={{ bgcolor: 'action.hover', borderRadius: 2, p: 2, alignSelf: 'start' }} data-courier-totals>
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}><Typography color="text.secondary">Products</Typography><Typography>{quote ? money(quote.subtotal) : '—'}</Typography></Stack>
            {quote && quote.tax > 0 && (
              <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}>
                <Typography color="text.secondary">{quote.tax_inclusive ? `Includes ${quote.tax_label || 'GST'}` : quote.tax_label || 'GST'}</Typography><Typography>{money(quote.tax)}</Typography>
              </Stack>
            )}
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}><Typography color="text.secondary">Delivery</Typography><Typography>{quote && quote.shipping !== null ? (quote.shipping ? money(quote.shipping) : 'Free') : '—'}</Typography></Stack>
            <Divider sx={{ my: 1 }} />
            <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography sx={{ fontWeight: 700 }}>Total paid</Typography><Typography sx={{ fontWeight: 700 }} data-courier-total>{quote ? money(quote.total) : '—'}</Typography></Stack>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
              It is placed as paid and opens in Orders: approve it there and book the courier, as for a website order. The customer is sent the order confirmation now, and told when it ships.
            </Typography>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={place} disabled={busy || !ready} data-place-order>{busy ? 'Placing…' : 'Place order'}</Button>
      </DialogActions>
      {customer && (
        <AddressDialog open={!!editing} address={editing ? editing.address || null : null} defaults={{ name: customer.name, phone: customer.phone || '' }} onClose={() => setEditing(null)}
          save={(values) => saveCustomerAddress(customer.id, values)}
          onSaved={(entry) => { setCustomer((c) => ({ ...c, addresses: [entry, ...(c.addresses || []).filter((a) => a.id !== entry.id)] })); setAddressId(entry.id); }} />
      )}
    </>
  );
}
