// How one of the shop's parcels is sent, on an order's page: through Shiprocket (its buttons are
// passed in), by the shop itself ("Own delivery": no tracking number, an optional note for the
// customer), or with a courier the shop booked itself ("Other courier": its name, the tracking
// (AWB) number and maybe its tracking page). The customer is given these on their order page and
// in the "order shipped" email and WhatsApp message.
import { useEffect, useState } from 'react';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';

// Couriers often booked directly, offered as the name is typed (any other name works too)
const COURIERS = ['DTDC', 'India Post (Speed Post)', 'Professional Couriers', 'ST Courier', 'Blue Dart', 'Delhivery', 'Ecom Express', 'Xpressbees', 'Ekart',
  'Shree Maruti Courier', 'Trackon', 'Shadowfax'];

const METHODS = [['shiprocket', 'Shiprocket'], ['direct', 'Own delivery'], ['other', 'Other courier']];
// With delivery partners booked directly, on the shop's own account with each ([{ key, name }]:
// Delhivery, Shadowfax), and Shiprocket while the shop uses it. With more than one partner,
// "Cheapest" books whichever asks least: first (chosen to start with) when `cheapestFirst`, the
// shop charging delivery by the cheaper of them, else after Shiprocket.
export const methodsWith = (partners, shiprocket = true, cheapestFirst = false) => {
  const cheapest = partners.length > 1 ? [['cheapest', 'Cheapest']] : [];
  return [...(cheapestFirst ? cheapest : []), ...(shiprocket ? [['shiprocket', 'Shiprocket']] : []), ...(cheapestFirst ? [] : cheapest),
    ...partners.map(({ key, name }) => [key, name]), ['direct', 'Own delivery'], ['other', 'Other courier']];
};

// The choice of how a parcel not yet on its way is sent, with what that way needs below it.
// `methods`: the ways offered (a seller's parcels: own delivery or another courier only; with
// methodsWith(), delivery partners booked directly too, whose buttons are `partners`: { <key>: node },
// 'cheapest' among them). `initial`: the way to start on (the one chosen before the order is
// approved); `onMethod(method)` hears each change of it.
export function SendChoice({ shipment, busy, shiprocket, partners = {}, onSave, methods = METHODS, initial = null, onMethod = null }) {
  const offered = methods.map(([value]) => value);
  // Starts on the way already chosen, else the first courier booked from here (the cheapest partner
  // when the shop charges by it, Shiprocket, a delivery partner), else another courier
  const [method, setMethod] = useState(offered.includes(initial) ? initial : offered.includes(shipment.method) ? shipment.method : offered.find((m) => m !== 'direct' && m !== 'other') || offered[offered.length - 1]);
  // …and follows the way chosen elsewhere (a courier picked from the courier rates)
  useEffect(() => {
    if (initial && offered.includes(initial)) setMethod(initial);
  }, [initial]); // eslint-disable-line react-hooks/exhaustive-deps
  const change = (value) => {
    if (!value || value === method) return;
    setMethod(value);
    onMethod?.(value);
  };
  return (
    <Box data-send-choice={shipment.key} sx={{ mt: 1.5, pt: 1.5, borderTop: '1px dashed', borderColor: 'divider' }}>
      <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>How is it sent?</Typography>
      <ToggleButtonGroup exclusive size="small" color="primary" value={method} onChange={(event, value) => change(value)} sx={{ mb: 1.5, flexWrap: 'wrap' }}>
        {methods.map(([value, label]) => <ToggleButton key={value} value={value} data-send-method={value} sx={{ px: 2, textTransform: 'none', fontWeight: 600 }}>{label}</ToggleButton>)}
      </ToggleButtonGroup>
      {method === 'shiprocket' ? shiprocket : partners[method] ? partners[method] : <ManualForm key={method} method={method} shipment={shipment} busy={busy} onSave={onSave} />}
    </Box>
  );
}

// The details for own delivery or another courier. `onSave(shipment, body)` sends them and throws
// the server's error (with its field errors) when they are refused. Given `onCancel`, it corrects a
// parcel already on its way.
export function ManualForm({ method, shipment, busy, onSave, onCancel }) {
  const mine = shipment.method === method;
  const [values, setValues] = useState({
    courier: mine ? shipment.courier || '' : '', awb: mine ? shipment.awb || '' : '', tracking_url: mine ? shipment.tracking_url || '' : '', note: mine ? shipment.note || '' : '',
  });
  const [errors, setErrors] = useState({});
  const set = (name, value) => setValues((before) => ({ ...before, [name]: value }));

  async function submit(event) {
    event.preventDefault();
    setErrors({});
    const body = method === 'direct' ? { method, note: values.note } : { method, courier: values.courier, awb: values.awb, tracking_url: values.tracking_url };
    try {
      await onSave(shipment, body);
    } catch (err) {
      setErrors(err.data?.errors || {});
    }
  }

  const correcting = !!onCancel;
  return (
    <Box component="form" onSubmit={submit} noValidate data-manual-form={method}>
      {method === 'direct' ? (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            You deliver this parcel yourself, so there is no tracking number. The customer is told it is on its way with your own delivery team.
          </Typography>
          <TextField fullWidth size="small" label="Note for the customer (optional)" placeholder="For example: our van brings it on Saturday morning"
            value={values.note} onChange={(event) => set('note', event.target.value)} error={!!errors.note} helperText={errors.note}
            slotProps={{ htmlInput: { maxLength: 200, 'data-manual-note': true } }} />
        </>
      ) : (
        <>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
            You booked this parcel with a courier yourself. The customer gets the courier&rsquo;s name and the tracking number on their order page, and in the &ldquo;order shipped&rdquo; email and WhatsApp message.
          </Typography>
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', sm: 'repeat(2, minmax(0, 1fr))' } }}>
            <Autocomplete freeSolo options={COURIERS} inputValue={values.courier} onInputChange={(event, value) => set('courier', value)}
              renderInput={(params) => <TextField {...params} size="small" label="Courier" required error={!!errors.courier} helperText={errors.courier}
                slotProps={{ ...params.slotProps, htmlInput: { ...params.slotProps.htmlInput, maxLength: 60, 'data-manual-courier': true } }} />} />
            <TextField size="small" label="Tracking (AWB) number" required value={values.awb} onChange={(event) => set('awb', event.target.value)}
              error={!!errors.awb} helperText={errors.awb} slotProps={{ htmlInput: { maxLength: 48, 'data-manual-awb': true } }} />
            <TextField size="small" label="Courier's tracking page (optional)" placeholder="https://" value={values.tracking_url} onChange={(event) => set('tracking_url', event.target.value)}
              error={!!errors.tracking_url} helperText={errors.tracking_url || 'Where the customer can follow the parcel with this number'} sx={{ gridColumn: { sm: '1 / -1' } }}
              slotProps={{ htmlInput: { maxLength: 300, 'data-manual-link': true } }} />
          </Box>
        </>
      )}
      <Stack direction="row" spacing={1} sx={{ mt: 1.5 }}>
        <Button type="submit" variant="contained" disabled={busy} data-manual-save>
          {correcting ? 'Save changes' : method === 'direct' ? 'Mark as on its way' : 'Save and mark as on its way'}
        </Button>
        {onCancel && <Button onClick={onCancel} disabled={busy}>Cancel</Button>}
      </Stack>
    </Box>
  );
}
