// The places parcels are picked up from (backend/src/models/pickupModel.js). The shop has its own in
// each shop (admin Settings › Shipping), each seller theirs (seller panel, or admin Sellers). One is
// the main point; every product ships from one of them, chosen in the product form, and an order
// with products from several points travels as one parcel per point.
//
// `api` is { list(), save(id|null, values), remove(id) }. `shop` adds the field for the point's
// name in Shiprocket, and `chooseFrom` (the Shiprocket pickup addresses) fills a point in from one.
// Without `editable` the points are only listed.
import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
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
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PlaceOutlinedIcon from '@mui/icons-material/PlaceOutlined';
import { INDIAN_STATES } from './Address.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';

// "Spice market road, Kumily, Kerala 685509"
export const pointLine = (point) => [[point.address, point.city, point.state].filter(Boolean).join(', '), point.pincode].filter(Boolean).join(' ');

// The pickup addresses saved in Shiprocket, to fill a point in from: picking one gives its name
// exactly as Shiprocket knows it, with its PIN code, town and state
function ShiprocketChooser({ load, onPick }) {
  const [state, setState] = useState(null); // null, 'loading', { list } or { error }
  async function open() {
    setState('loading');
    try {
      setState({ list: await load() });
    } catch (err) {
      setState({ error: err.message });
    }
  }
  return (
    <Box data-pickup-chooser className="wide">
      <Button variant="outlined" size="small" onClick={open} disabled={state === 'loading'}>{state === 'loading' ? 'Loading…' : 'Fill in from my Shiprocket pickup addresses'}</Button>
      {state?.error && <Alert severity="warning" sx={{ mt: 1.5 }}>{state.error}</Alert>}
      {state?.list && state.list.length === 0 && <Alert severity="info" sx={{ mt: 1.5 }}>No pickup addresses in Shiprocket yet. Add one there under Settings → Pickup Addresses.</Alert>}
      {state?.list && state.list.length > 0 && (
        <Stack spacing={1} sx={{ mt: 1.5 }}>
          {state.list.map((pickup) => (
            <Stack key={pickup.name} direction="row" spacing={1.5} data-pickup-option={pickup.name}
              sx={{ alignItems: 'center', justifyContent: 'space-between', p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider' }}>
              <Box sx={{ minWidth: 0 }}>
                <Typography sx={{ fontWeight: 600 }}>{pickup.name}</Typography>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{[pickup.address, pickup.city, pickup.state, pickup.pincode].filter(Boolean).join(', ')}</Typography>
              </Box>
              <Button size="small" variant="contained" onClick={() => { onPick(pickup); setState(null); }}>Use this</Button>
            </Stack>
          ))}
        </Stack>
      )}
    </Box>
  );
}

const EMPTY = { name: '', address: '', pincode: '', city: '', state: '', location: '', is_default: false };

// Adding or changing one point
function PointForm({ point, first, shop, chooseFrom, api, onClose, onSaved }) {
  const [form, setForm] = useState(() => (point
    ? { ...EMPTY, ...point, is_default: !!point.is_default }
    : { ...EMPTY, name: first ? 'Main' : '', location: shop ? 'Primary' : '', is_default: first }));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
    setErrors({ ...errors, [name]: undefined });
  };

  async function submit(event) {
    event.preventDefault();
    event.stopPropagation(); // the admin settings page has a form of its own around this one
    setBusy(true);
    setError(null);
    try {
      const values = { name: form.name, address: form.address, pincode: form.pincode, city: form.city, state: form.state, is_default: form.is_default };
      if (shop) values.location = form.location;
      await api.save(point?.id || null, values);
      onSaved(point ? 'Pickup point saved' : 'Pickup point added');
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name] ?? ''} onChange={update} error={!!errors[name]} helperText={errors[name] || props?.helperText} {...props} />
  );
  // A saved state that is not in the list (older data) stays selectable
  const states = form.state && !INDIAN_STATES.includes(form.state) ? [form.state, ...INDIAN_STATES] : INDIAN_STATES;
  const wasMain = !!point?.is_default;

  return (
    <Box component="form" onSubmit={submit} noValidate data-pickup-form>
      <DialogTitle>{point ? 'Change pickup point' : 'Add a pickup point'}</DialogTitle>
      <DialogContent sx={{ display: 'grid', gap: 2.25, pt: '8px !important' }}>
        {error && <Alert severity="error">{error}</Alert>}
        {shop && chooseFrom && <ShiprocketChooser load={chooseFrom} onPick={(pickup) => setForm({ ...form, location: pickup.name, address: pickup.address || form.address, pincode: pickup.pincode || form.pincode, city: pickup.city || form.city, state: pickup.state || form.state })} />}
        {field('name', 'Name', { required: true, placeholder: 'e.g. Ooty factory', helperText: 'For you and the order pages, e.g. Ooty factory or Salem godown', slotProps: { htmlInput: { maxLength: 60 } } })}
        {field('address', 'Address', { placeholder: 'Building, street, area', slotProps: { htmlInput: { maxLength: 200 } } })}
        <Box sx={{ display: 'grid', gap: 2.25, gridTemplateColumns: { xs: '1fr', sm: '140px 1fr 1fr' } }}>
          {field('pincode', 'PIN code', { required: true, slotProps: { htmlInput: { inputMode: 'numeric', maxLength: 6 } } })}
          {field('city', 'Town or city', { required: true })}
          {field('state', 'State', { required: true, select: true, children: states.map((s) => <MenuItem key={s} value={s}>{s}</MenuItem>) })}
        </Box>
        {shop && field('location', 'Name in Shiprocket', { helperText: 'The nickname of this address under Settings → Pickup Addresses in Shiprocket, e.g. Primary. Couriers are booked with it.', slotProps: { htmlInput: { maxLength: 60 } } })}
        <FormControlLabel
          control={<Switch name="is_default" checked={form.is_default} onChange={update} disabled={wasMain || first} />}
          label={wasMain || first ? 'This is the main pickup point' : 'Make this the main pickup point'} />
        <Typography variant="body2" color="text.secondary" sx={{ mt: -1.5 }}>
          Products ship from the main point unless their own page says otherwise.
        </Typography>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{point ? 'Save' : 'Add pickup point'}</Button>
      </DialogActions>
    </Box>
  );
}

export default function PickupPoints({ api, shop = false, chooseFrom, editable = true, title = 'Pickup points', intro, onChange, sx }) {
  const [points, setPoints] = useState(null);
  const [error, setError] = useState(null);
  const [editing, setEditing] = useState(undefined); // undefined: closed; null: a new point; else the point

  async function load() {
    try {
      setPoints(await api.list());
      setError(null);
    } catch (err) {
      setError(err.message);
    }
  }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, []);

  async function saved(note) {
    setEditing(undefined);
    notifySuccess(note);
    await load();
    onChange?.();
  }

  async function makeMain(point) {
    try {
      await api.save(point.id, { ...point, is_default: true });
      await saved(`${point.name} is now the main pickup point`);
    } catch (err) {
      notifyError(err.message);
    }
  }

  async function remove(point) {
    const others = points.filter((p) => p.id !== point.id);
    const main = point.is_default ? others[0] : points.find((p) => p.is_default);
    const agreed = await confirmAction({
      title: `Delete ${point.name}?`,
      text: main ? `Products sent from here will be sent from ${main.name}${point.is_default ? ', which becomes the main point' : ', the main point'}. Orders already placed keep where they were sent from.`
        : 'This is the only pickup point. Without one, delivery cannot be worked out from where parcels start.',
    });
    if (!agreed) return;
    try {
      const { moved } = await api.remove(point.id);
      await saved(moved ? `Deleted. ${moved} product${moved === 1 ? '' : 's'} now ship from the main point` : 'Pickup point deleted');
    } catch (err) {
      notifyError(err.message);
    }
  }

  return (
    <Box data-pickup-points={points ? points.length : 'loading'} sx={sx}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1, mb: 1 }}>
        <Typography variant="h2">{title}</Typography>
        {editable && points && <Button startIcon={<AddIcon />} variant="outlined" size="small" onClick={() => setEditing(null)} data-add-pickup>Add a pickup point</Button>}
      </Stack>
      {intro && <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>{intro}</Typography>}
      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}
      {points && points.length === 0 && (
        <Alert severity="warning" data-no-pickup>
          No pickup point yet. {editable ? 'Add the place couriers collect parcels from: delivery charges and times are worked out from its PIN code.' : 'It is added in the admin panel.'}
        </Alert>
      )}
      {points && points.length > 0 && (
        <Stack spacing={1.25}>
          {points.map((point) => (
            <Stack key={point.id} direction="row" spacing={1.5} data-pickup-point={point.name}
              sx={{ alignItems: 'center', p: 1.75, borderRadius: 2.5, border: 1, borderColor: point.is_default ? 'primary.light' : 'divider', bgcolor: point.is_default ? 'action.hover' : 'transparent' }}>
              <PlaceOutlinedIcon color={point.is_default ? 'primary' : 'action'} />
              <Box sx={{ minWidth: 0, flex: 1 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
                  <Typography sx={{ fontWeight: 600 }}>{point.name}</Typography>
                  {point.is_default ? <Chip size="small" color="primary" label="Main" /> : null}
                  {point.store && !editable ? <Chip size="small" variant="outlined" label={point.store === 'hills' ? 'Kurinji Roots' : 'Agro'} /> : null}
                </Stack>
                <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{pointLine(point)}</Typography>
                {shop && point.location && <Typography variant="caption" color="text.secondary">In Shiprocket: {point.location}</Typography>}
              </Box>
              {editable && (
                <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center', flexShrink: 0 }}>
                  {!point.is_default && <Button size="small" onClick={() => makeMain(point)} sx={{ display: { xs: 'none', sm: 'inline-flex' } }}>Make main</Button>}
                  <Tooltip title="Change"><IconButton aria-label={`Change ${point.name}`} onClick={() => setEditing(point)}><EditOutlinedIcon /></IconButton></Tooltip>
                  <Tooltip title="Delete"><IconButton aria-label={`Delete ${point.name}`} color="error" onClick={() => remove(point)}><DeleteOutlinedIcon /></IconButton></Tooltip>
                </Stack>
              )}
            </Stack>
          ))}
        </Stack>
      )}
      <Dialog open={editing !== undefined} onClose={() => setEditing(undefined)} fullWidth maxWidth="sm" scroll="body">
        {editing !== undefined && (
          <PointForm point={editing} first={!editing && points?.length === 0} shop={shop} chooseFrom={chooseFrom} api={api}
            onClose={() => setEditing(undefined)} onSaved={saved} />
        )}
      </Dialog>
    </Box>
  );
}
