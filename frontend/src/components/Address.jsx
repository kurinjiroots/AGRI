// Showing and editing the customer's address book. Every entry holds a delivery address
// and the billing address that goes with it.
import { useEffect, useRef, useState } from 'react';
import { useDispatch } from 'react-redux';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { saveAddress } from '../slices/accountSlice.js';
import { pincodePlace } from '../services/storeService.js';
import { ErrorAlert } from './ui.jsx';
import { brand } from '../brand.js';

export const INDIAN_STATES = [
  'Andaman and Nicobar Islands', 'Andhra Pradesh', 'Arunachal Pradesh', 'Assam', 'Bihar', 'Chandigarh', 'Chhattisgarh',
  'Dadra and Nagar Haveli and Daman and Diu', 'Delhi', 'Goa', 'Gujarat', 'Haryana', 'Himachal Pradesh', 'Jammu and Kashmir',
  'Jharkhand', 'Karnataka', 'Kerala', 'Ladakh', 'Lakshadweep', 'Madhya Pradesh', 'Maharashtra', 'Manipur', 'Meghalaya',
  'Mizoram', 'Nagaland', 'Odisha', 'Puducherry', 'Punjab', 'Rajasthan', 'Sikkim', 'Tamil Nadu', 'Telangana', 'Tripura',
  'Uttar Pradesh', 'Uttarakhand', 'West Bengal',
];

// What is known of each PIN code asked about: a promise of { state, district, town, places }, of
// null for one not on India Post's list, or of undefined when the server could not be asked (it is
// asked again the next time)
const PLACES = new Map();
export function placeOfPincode(pincode) {
  if (!/^\d{6}$/.test(pincode)) return Promise.resolve(null);
  if (!PLACES.has(pincode)) {
    PLACES.set(pincode, pincodePlace(pincode).catch((err) => {
      if (err.status === 404) return null;
      PLACES.delete(pincode);
      return undefined;
    }));
  }
  return PLACES.get(pincode);
}

// The fields of one postal address. The billing copy uses the same names with "billing_" in front.
const PARTS = ['name', 'phone', 'pincode', 'address', 'address2', 'landmark', 'district', 'city', 'state'];
const part = (entry, prefix) => Object.fromEntries(PARTS.map((name) => [name, entry[prefix + name]]));

// The delivery address of an address-book entry, and its billing address
export const deliveryPart = (entry) => part(entry, '');
export const billingPart = (entry) => (entry.billing_same ? part(entry, '') : part(entry, 'billing_'));

// "COIMBATORE, TAMIL NADU 641001", the way it is written on a parcel
export const cityLine = (a) => [[a.city, a.state].filter(Boolean).join(', '), a.pincode].filter(Boolean).join(' ').toUpperCase();

// The two addresses an order was placed with. Orders from before billing addresses
// existed have none, so the delivery address stands in.
export const deliveryOf = (order) => ({
  name: order.customer_name, phone: order.phone, address: order.address, city: order.city, state: order.state, pincode: order.pincode,
});
export const billingOf = (order) => (order.billing_address ? {
  name: order.billing_name, phone: order.billing_phone, address: order.billing_address, city: order.billing_city,
  state: order.billing_state, pincode: order.billing_pincode,
} : deliveryOf(order));

// An address-book entry's district, when it is not the town itself (Chennai, Chennai). An order
// keeps its district as a line of its address.
const bare = (name) => String(name || '').trim().toLowerCase().replace(/^the\s+/, '');
const districtOf = (a) => (a.district && bare(a.district) !== bare(a.city) ? a.district : '');

// The lines of one postal address
export function AddressLines({ address, sx }) {
  return (
    <Box sx={{ '& p': { lineHeight: 1.55 }, ...sx }}>
      <Typography sx={{ fontWeight: 700 }}>{address.name}</Typography>
      <Typography sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{address.address}</Typography>
      {address.address2 && <Typography sx={{ overflowWrap: 'anywhere' }}>{address.address2}</Typography>}
      {address.landmark && <Typography sx={{ overflowWrap: 'anywhere' }}>Landmark: {address.landmark}</Typography>}
      {districtOf(address) && <Typography sx={{ overflowWrap: 'anywhere' }}>District: {districtOf(address)}</Typography>}
      <Typography>{cityLine(address)}</Typography>
      <Typography>India</Typography>
      {address.phone && <Typography>Phone number: {address.phone}</Typography>}
    </Box>
  );
}

const PartTitle = ({ icon, children }) => (
  <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mb: 0.5, color: 'primary.dark', fontWeight: 700, fontSize: '.8rem', letterSpacing: '.06em', textTransform: 'uppercase', '& svg': { fontSize: 18 } }}>
    {icon} <span>{children}</span>
  </Stack>
);

const DASHED = `1px dashed ${brand.lineStrong}`;

// Both halves of an address-book entry: where the order goes, and who it is billed to.
// `wide` is for full-width cards: the two addresses sit side by side.
export function AddressEntry({ entry, wide = false }) {
  const delivery = deliveryPart(entry);

  return (
    <Stack direction={wide ? { xs: 'column', sm: 'row' } : 'column'} spacing={wide ? { xs: 1.5, sm: 3 } : 1.5}>
      <Box data-part="delivery" sx={{ flex: 1, minWidth: 0 }}>
        <PartTitle icon={<LocalShippingOutlinedIcon />}>Delivery address</PartTitle>
        <AddressLines address={delivery} />
      </Box>
      <Box data-part="billing" sx={{
        flex: 1, minWidth: 0,
        ...(wide ? { pt: { xs: 1.5, sm: 0 }, pl: { sm: 3 }, borderTop: { xs: DASHED, sm: 'none' }, borderLeft: { sm: DASHED } } : { pt: 1.5, borderTop: DASHED }),
      }}>
        <PartTitle icon={<ReceiptLongOutlinedIcon />}>Billing address</PartTitle>
        <AddressLines address={billingPart(entry)} />
      </Box>
    </Stack>
  );
}

// A chip over the customer's default address; nothing over the others
export function AddressHeading({ address }) {
  if (address.is_default !== 1) return null;
  return <Chip size="small" color="primary" label="Default" sx={{ mb: 1 }} />;
}

const EMPTY_PART = { name: '', phone: '', pincode: '', address: '', address2: '', landmark: '', district: '', city: '', state: '' };
const EMPTY = {
  ...EMPTY_PART,
  // Most bills go to the delivery address, so a new entry starts with "same as delivery" ticked
  billing_same: true,
  ...Object.fromEntries(PARTS.map((name) => [`billing_${name}`, ''])),
  is_default: false,
};
const FIELDS = Object.keys(EMPTY);
const copyOfDelivery = (form) => Object.fromEntries(PARTS.map((name) => [`billing_${name}`, form[name]]));

// Add or edit an entry. `address` is the one being edited, or null for a new one;
// `defaults` pre-fills a new one (name and phone from the profile). `onSaved(entry)` runs after saving.
// `save(values)`: the admin panel saving it to a customer's book (Offline sales › By courier), in
// place of the signed-in customer's own; the form then speaks of "their" address.
export function AddressDialog({ open, address, defaults, onClose, onSaved, save }) {
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" scroll="body">
      {/* Mounted afresh each time it opens, so the form always starts from the right values */}
      {open && <AddressForm address={address} defaults={defaults} onClose={onClose} onSaved={onSaved} save={save} />}
    </Dialog>
  );
}

const SectionTitle = ({ icon, children }) => (
  <Stack direction="row" spacing={1} sx={{ alignItems: 'center', color: 'primary.dark', '& svg': { fontSize: 22 } }}>
    {icon} <Typography variant="h3" component="h3" sx={{ color: 'inherit' }}>{children}</Typography>
  </Stack>
);

function AddressForm({ address, defaults, onClose, onSaved, save }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState(() => {
    if (!address) return { ...EMPTY, ...defaults };
    const saved = Object.fromEntries(FIELDS.map((name) => [name, address[name] ?? EMPTY[name]]));
    // An entry billed to its delivery address, by the box or by typing it twice, opens with the box ticked
    const same = !!address.billing_same || PARTS.every((name) => saved[name] === saved[`billing_${name}`]);
    return { ...EMPTY, ...saved, billing_same: same, is_default: !!address.is_default };
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // Where the PIN code of each address is, by prefix ('' delivery, 'billing_' billing):
  // { pincode, place }, the place null when India Post's list does not have the PIN code
  const [where, setWhere] = useState({});
  // The place last looked up for each address: a town in the Town/City box that is one of its
  // places came from it (filled in or picked), not typed by the customer
  const known = useRef({});

  // Looks the PIN code up; `fill` (the customer typed it) fills in its town, district and state,
  // which the customer can still change. A PIN code not on the list takes away the ones the last one
  // filled in, for the customer to type; a town they typed themselves stays. Without `fill` (an
  // address opened to edit) only an empty district is filled in: one saved before addresses had one.
  const lookUp = (prefix, pincode, fill) => placeOfPincode(pincode).then((place) => {
    if (place === undefined) return;
    setWhere((now) => ({ ...now, [prefix]: { pincode, place } }));
    const before = known.current[prefix];
    if (place) known.current[prefix] = place;
    const key = (name) => `${prefix}${name}`;
    setForm((now) => {
      if (now[key('pincode')] !== pincode) return now;
      if (!fill) return place && !String(now[key('district')] || '').trim() ? { ...now, [key('district')]: place.district } : now;
      if (place) return { ...now, [key('city')]: place.town, [key('district')]: place.district, [key('state')]: place.state };
      if (!before) return now;
      const filled = before.places.includes(now[key('city')].trim());
      return {
        ...now,
        ...(filled ? { [key('city')]: '' } : {}),
        ...(now[key('district')] === before.district ? { [key('district')]: '' } : {}),
        ...(now[key('state')] === before.state ? { [key('state')]: '' } : {}),
      };
    });
  });

  // The places of the PIN codes already there: an address being edited, a billing address copied
  useEffect(() => {
    for (const prefix of ['', 'billing_']) {
      const pincode = form[`${prefix}pincode`];
      if (/^\d{6}$/.test(pincode) && where[prefix]?.pincode !== pincode) lookUp(prefix, pincode, false);
    }
  }, [form.pincode, form.billing_pincode]); // eslint-disable-line react-hooks/exhaustive-deps

  const update = (event) => {
    const { name, type, checked } = event.target;
    let { value } = event.target;
    const pin = name.endsWith('pincode');
    // A PIN code is digits only ("643 217" pasted is 643217)
    if (pin) value = value.replace(/\D/g, '').slice(0, 6);
    const next = { ...form, [name]: type === 'checkbox' ? checked : value };
    // Unticking "same as delivery" starts the billing address as a copy of the delivery address typed so far,
    // unless it holds one of its own (an entry billed elsewhere, or the box ticked and unticked again)
    if (name === 'billing_same' && !checked && PARTS.every((part) => !form[`billing_${part}`])) Object.assign(next, copyOfDelivery(form));
    setForm(next);
    if (pin && value.length === 6 && value !== form[name]) lookUp(name.slice(0, -'pincode'.length), value, true);
  };

  async function submit(event) {
    event.preventDefault();
    // On the checkout page this dialog is a child of the checkout form; this keeps the two apart
    event.stopPropagation();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const values = Object.fromEntries(FIELDS.map((name) => [name, form[name]]));
      const saved = save ? await save({ id: address?.id, ...values }) : await dispatch(saveAddress({ id: address?.id, ...values })).unwrap();
      onSaved?.(saved);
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

  // The place of an address's PIN code as typed now: an object, null (not on the list) or undefined
  const placeNow = (prefix) => {
    const at = where[prefix];
    return at && at.pincode === form[`${prefix}pincode`] ? at.place : undefined;
  };

  // Town/City: filled in from the PIN code, with the other places it serves to pick from; or typed
  const townField = (prefix) => {
    const name = `${prefix}city`;
    const places = placeNow(prefix)?.places || [];
    const set = (value) => setForm((now) => ({ ...now, [name]: value }));
    return (
      <Autocomplete freeSolo disableClearable options={places} inputValue={form[name]} data-town-field={prefix || 'delivery'}
        // Opened on a town already there, the list shows every place; typing narrows it
        filterOptions={(options, { inputValue }) => {
          const typed = inputValue.trim().toLowerCase();
          if (!typed || options.some((option) => option.toLowerCase() === typed)) return options;
          return options.filter((option) => option.toLowerCase().includes(typed));
        }}
        onInputChange={(event, text, reason) => { if (reason === 'input') set(text); }}
        onChange={(event, chosen) => { if (typeof chosen === 'string') set(chosen); }}
        renderInput={(params) => (
          <TextField {...params} name={name} label="Town/City" required size="medium" error={!!errors[name]}
            helperText={errors[name] || (places.length > 1 ? 'Pick another place from the list, or type it' : undefined)} />
        )}
      />
    );
  };

  // The inputs of one postal address. `prefix` is '' for delivery and 'billing_' for billing.
  const partFields = (prefix) => {
    const saved = form[`${prefix}state`];
    const place = placeNow(prefix);
    // A saved state that is not in the list (older data) stays selectable
    const states = saved && !INDIAN_STATES.includes(saved) ? [saved, ...INDIAN_STATES] : INDIAN_STATES;
    return (
      <>
        {field(`${prefix}name`, 'Full name (first and last name)', { required: true, autoComplete: prefix ? 'off' : 'name' })}
        {field(`${prefix}phone`, 'Mobile number', {
          required: true, type: 'tel', autoComplete: prefix ? 'off' : 'tel',
          helperText: errors[`${prefix}phone`] || (prefix ? '' : 'May be used to assist delivery'),
        })}
        {field(`${prefix}pincode`, 'Pincode', {
          required: true, placeholder: '6 digits [0-9] PIN code', slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 6 } },
          helperText: errors[`${prefix}pincode`] || (place === null ? 'Not on India Post\'s list. Check the PIN code, or type the town, district and state yourself.' : undefined),
        })}
        {field(`${prefix}address`, 'Flat, House no., Building, Company, Apartment', { required: true })}
        {field(`${prefix}address2`, 'Area, Street, Sector, Village', { required: true })}
        {field(`${prefix}landmark`, 'Landmark', { placeholder: 'E.g. near the bus stand' })}
        {townField(prefix)}
        <Box sx={{ display: 'grid', gap: 2.25, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' } }}>
          {field(`${prefix}district`, 'District')}
          {field(`${prefix}state`, 'State', { required: true, select: true, children: states.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>) })}
        </Box>
      </>
    );
  };

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', bgcolor: 'background.default', borderBottom: 1, borderColor: 'divider' }}>
        {address ? (save ? 'Change the address' : 'Edit your address') : 'Add a new address'}
        <IconButton aria-label="Close" onClick={onClose} edge="end"><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Stack spacing={2.25} sx={{ pt: 2.5 }}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}

          <SectionTitle icon={<LocalShippingOutlinedIcon />}>Delivery address</SectionTitle>
          <TextField label="Country/Region" size="medium" value="India" disabled />
          {partFields('')}

          <Box sx={{ pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
            <SectionTitle icon={<ReceiptLongOutlinedIcon />}>Billing address</SectionTitle>
            <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>The name and address that go on the bill for orders sent to this address.</Typography>
            <FormControlLabel label="Same as the delivery address" sx={{ display: 'flex', mt: 0.5 }}
              control={<Checkbox name="billing_same" checked={form.billing_same} onChange={update} />} />
          </Box>
          {!form.billing_same && (
            <>
              <TextField label="Country/Region" size="medium" value="India" disabled />
              {partFields('billing_')}
            </>
          )}

          <Box sx={{ pt: 1, borderTop: 1, borderColor: 'divider' }}>
            <FormControlLabel label={save ? 'Make it their default address' : 'Make this my default address'} sx={{ display: 'flex' }}
              control={<Checkbox name="is_default" checked={form.is_default} onChange={update} />} />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" color="secondary" disabled={busy}>{address ? 'Update address' : 'Add address'}</Button>
      </DialogActions>
    </Box>
  );
}
