import { useState } from 'react';
import { useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import CloseIcon from '@mui/icons-material/Close';
import Inventory2OutlinedIcon from '@mui/icons-material/Inventory2Outlined';
import { sendEnquiry } from '../services/productService.js';
import { brand } from '../brand.js';
import { ErrorAlert } from './ui.jsx';
import { enquired } from '../utils/metaPixel.js';

const MESSAGE_MAX = 1000;

// The form: what they need and how to reach them. A signed-in shopper's name, phone and email are
// filled in. `website` is a field people never see; robots fill it in (the server ignores those).
function EnquiryForm({ product, sizes, sizeId, onSent, onClose }) {
  const customer = useSelector((state) => state.account.customer);
  const [form, setForm] = useState({
    variant: sizeId || '', quantity: '', name: customer?.name || '', phone: customer?.phone || '', email: customer?.email || '',
    business: '', city: '', message: '', website: '',
  });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const update = (e) => setForm({ ...form, [e.target.name]: e.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      await sendEnquiry({ ...form, product: product.slug });
      // A bulk enquiry, for the shop's Meta Pixel
      enquired();
      const size = sizes.find((s) => s.id === form.variant);
      onSent({ quantity: form.quantity.trim(), size: size ? size.label : product.unit, phone: form.phone.trim(), email: form.email.trim() });
    } catch (err) {
      setError(err.message);
      setErrors(err.data?.errors || {});
      setBusy(false);
    }
  }

  const field = (name, label, { htmlInput, helperText, ...props } = {}) => (
    <TextField name={name} label={label} size="medium" fullWidth value={form[name]} onChange={update} {...props}
      error={!!errors[name]} helperText={errors[name] || helperText} slotProps={{ htmlInput: { 'data-enquiry-field': name, ...htmlInput } }} />
  );

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <DialogContent>
        <Stack spacing={2.25}>
          <Typography color="text.secondary">
            Tell us how much you need and we will call you back with a price. For shops, hotels, events and gifting.
          </Typography>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {sizes.length > 0 && field('variant', 'Pack size', { select: true, children: sizes.map((s) => <MenuItem key={s.id} value={s.id}>{s.label}</MenuItem>) })}
            {field('quantity', 'Quantity you need', { required: true, placeholder: 'e.g. 25 kg or 100 packs', htmlInput: { maxLength: 60 } })}
          </Stack>
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {field('name', 'Your name', { required: true, autoComplete: 'name', htmlInput: { maxLength: 120 } })}
            {field('phone', 'Mobile number', { required: true, type: 'tel', autoComplete: 'tel', htmlInput: { maxLength: 20 } })}
          </Stack>
          {field('email', 'Email (optional)', { type: 'email', autoComplete: 'email', helperText: 'We will send you a copy of your enquiry', htmlInput: { maxLength: 160 } })}
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
            {field('business', 'Business name (optional)', { autoComplete: 'organization', htmlInput: { maxLength: 120 } })}
            {field('city', 'Town / city (optional)', { autoComplete: 'address-level2', htmlInput: { maxLength: 80 } })}
          </Stack>
          {field('message', 'Anything else? (optional)', {
            multiline: true, minRows: 3, placeholder: 'When you need it, packing, delivery…',
            helperText: `${form.message.length} / ${MESSAGE_MAX}`, htmlInput: { maxLength: MESSAGE_MAX },
          })}
          {/* For robots only: hidden from people and from screen readers */}
          <Box aria-hidden sx={{ position: 'absolute', left: -10000, width: 1, height: 1, overflow: 'hidden' }}>
            <input name="website" tabIndex={-1} autoComplete="off" value={form.website} onChange={update} />
          </Box>
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy} data-enquiry-send>{busy ? 'Sending…' : 'Send enquiry'}</Button>
      </DialogActions>
    </Box>
  );
}

// "Buying in bulk?" on a product's page, opening a form that asks the shop for a price on a
// larger quantity. `sizeId` is the pack size chosen on the page, picked in the form to start with.
export default function BulkEnquiry({ product, sizes, sizeId }) {
  const [open, setOpen] = useState(false);
  const [sent, setSent] = useState(null);
  const close = () => { setOpen(false); setSent(null); };

  return (
    <>
      <Box data-bulk sx={{ my: 2, p: 2, borderRadius: 4, border: 1, borderColor: 'divider', bgcolor: 'background.paper', display: 'flex', alignItems: 'center', gap: 1.75, flexWrap: 'wrap' }}>
        <Box sx={{ width: 44, height: 44, flexShrink: 0, borderRadius: '50%', bgcolor: brand.tintSoft, color: 'primary.main', display: 'grid', placeItems: 'center' }}>
          <Inventory2OutlinedIcon />
        </Box>
        <Box sx={{ flex: '1 1 180px', minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700 }}>Buying in bulk?</Typography>
          <Typography variant="body2" color="text.secondary">Ask for a price on larger quantities, for shops, hotels and events.</Typography>
        </Box>
        <Button variant="outlined" onClick={() => setOpen(true)} data-bulk-open sx={{ borderWidth: 2, '&:hover': { borderWidth: 2 } }}>Bulk enquiry</Button>
      </Box>

      <Dialog open={open} onClose={close} fullWidth maxWidth="sm" scroll="body" data-bulk-dialog>
        <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1, bgcolor: 'background.default', borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ flex: 1, minWidth: 0 }}>
            Bulk enquiry
            <Typography variant="body2" color="text.secondary" noWrap>{product.name}</Typography>
          </Box>
          <IconButton aria-label="Close" onClick={close} edge="end"><CloseIcon /></IconButton>
        </DialogTitle>
        {sent ? (
          <>
            <DialogContent data-bulk-sent>
              <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center', py: 2 }}>
                <CheckCircleIcon sx={{ fontSize: 56, color: '#2f8f4e' }} />
                <Typography variant="h3" sx={{ fontSize: '1.25rem', fontWeight: 700 }}>Thank you, we have your enquiry</Typography>
                <Typography color="text.secondary">
                  {sent.quantity} of {product.name}{sent.size ? ` (${sent.size})` : ''}. We will call you on {sent.phone} soon with a price.
                  {sent.email ? ` A copy is on its way to ${sent.email}.` : ''}
                </Typography>
              </Stack>
            </DialogContent>
            <DialogActions sx={{ px: 3, pb: 2.5 }}><Button variant="contained" onClick={close}>Done</Button></DialogActions>
          </>
        ) : (
          <EnquiryForm product={product} sizes={sizes} sizeId={sizeId} onSent={setSent} onClose={close} />
        )}
      </Dialog>
    </>
  );
}
