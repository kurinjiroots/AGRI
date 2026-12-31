// The store's own change to a product in the admin panel: its price, MRP and stock (each size's,
// for a product in sizes), and its photos: add, remove, choose the main one, and tick the photos the
// website shows. The product keeps its approval. Everything else is edited in the seller panel.
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import CloseIcon from '@mui/icons-material/Close';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import { saveProductChange } from '../slices/adminProductSlice.js';
import { ErrorAlert } from '../components/ui.jsx';
import { notifySuccess } from '../utils/alerts.js';
import { brand } from '../brand.js';

const MAX_PHOTOS = 8;
const money2 = (minor) => (minor === null || minor === undefined ? '' : (minor / 100).toFixed(2));
// A price, MRP and stock as the form shows them (the stock it started with is sent back as stock_was)
const rowOf = (item) => ({ price: money2(item.price), mrp: item.mrp ? money2(item.mrp) : '', stock: String(item.stock ?? 0), stock_was: String(item.stock ?? 0) });

export default function StoreChange({ product, open, onClose }) {
  const dispatch = useDispatch();
  const currency = useSelector((state) => state.store.settings.currency) || 'INR';
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  const sizes = product.variants || [];
  const hiddenNow = new Set(product.hidden_images || []);
  // The photos in order: a saved one has its `name`, one just chosen its `file`; `shown` on the website
  const [photos, setPhotos] = useState(() => (product.images || []).map((name) => ({ key: name, name, url: `/uploads/${name}`, shown: !hiddenNow.has(name) })));
  const [row, setRow] = useState(() => rowOf(product));
  const [rows, setRows] = useState(() => sizes.map((size) => ({ id: size.id, label: size.label, ...rowOf(size) })));
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const mainKey = (photos.find((photo) => photo.shown) || {}).key;
  const setPhoto = (key, changes) => setPhotos(photos.map((photo) => (photo.key === key ? { ...photo, ...changes } : photo)));
  // The main photo goes first, and is shown
  const makeMain = (key) => setPhotos([{ ...photos.find((photo) => photo.key === key), shown: true }, ...photos.filter((photo) => photo.key !== key)]);
  const removePhoto = (key) => setPhotos(photos.filter((photo) => photo.key !== key));
  function addPhotos(event) {
    const room = MAX_PHOTOS - photos.length;
    const chosen = [...event.target.files].slice(0, room).map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, url: URL.createObjectURL(file), shown: true }));
    setPhotos([...photos, ...chosen]);
    event.target.value = '';
  }
  const typeIn = (key, value) => {
    setRow({ ...row, [key]: value });
    if (errors[key]) setErrors({ ...errors, [key]: undefined });
  };
  const typeInSize = (id, key, value) => {
    setRows(rows.map((r) => (r.id === id ? { ...r, [key]: value } : r)));
    if (errors.variants) setErrors({ ...errors, variants: undefined });
  };

  async function save() {
    setBusy(true);
    setError(null);
    setErrors({});
    const body = new FormData();
    if (sizes.length) body.append('variants', JSON.stringify(rows.map(({ label, ...r }) => r)));
    else for (const key of ['price', 'mrp', 'stock', 'stock_was']) body.append(key, row[key]);
    const added = photos.filter((photo) => photo.file);
    const entry = (photo) => (photo.file ? `new:${added.indexOf(photo)}` : photo.name);
    body.append('order', JSON.stringify(photos.map(entry)));
    body.append('hidden', JSON.stringify(photos.filter((photo) => !photo.shown).map(entry)));
    // The files go last so the server has read every other field before them
    for (const photo of added) body.append('images', photo.file);
    try {
      await dispatch(saveProductChange({ id: product.id, form: body })).unwrap();
      notifySuccess('Saved', 'The website shows the new price, stock and photos.');
      onClose();
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const shownCount = photos.filter((photo) => photo.shown).length;
  const decimal = { htmlInput: { inputMode: 'decimal' } };
  const numeric = { htmlInput: { inputMode: 'numeric' } };

  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="md" fullScreen={phone} data-store-change-dialog>
      <DialogTitle>Price, stock and photos</DialogTitle>
      <DialogContent dividers>
        {error && <ErrorAlert>{error}</ErrorAlert>}

        <Typography sx={{ fontWeight: 700 }}>Photos</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Tick the photos to show on the website. The first ticked photo is the main one, shown in lists. Unticked photos stay here but shoppers do not see them.
        </Typography>
        <Box sx={{ display: 'grid', gap: 1.25, gridTemplateColumns: { xs: 'repeat(2, 1fr)', sm: 'repeat(4, 1fr)' } }} data-photos={photos.length}>
          {photos.map((photo) => (
            <Box key={photo.key} data-photo={photo.name || 'new'} data-shown={photo.shown ? 1 : 0}
              sx={{ position: 'relative', borderRadius: 2.5, overflow: 'hidden', bgcolor: brand.photoBg, border: '2px solid', borderColor: photo.key === mainKey ? 'primary.main' : 'divider' }}>
              <Box sx={{ position: 'relative' }}>
                <Box component="img" src={photo.url} alt="" sx={{ width: '100%', aspectRatio: '4 / 3', objectFit: 'contain', display: 'block', opacity: photo.shown ? 1 : 0.35, transition: 'opacity .2s' }} />
                {!photo.shown && <Chip size="small" label="Not on website" sx={{ position: 'absolute', left: 6, bottom: 6, fontWeight: 700, bgcolor: 'rgba(255,255,255,.94)' }} />}
              </Box>
              {photo.key === mainKey && <Chip size="small" color="primary" label="Main photo" sx={{ position: 'absolute', left: 6, top: 6, fontWeight: 700 }} />}
              <Stack direction="row" spacing={0.5} sx={{ position: 'absolute', right: 6, top: 6 }}>
                {photo.key !== mainKey && (
                  <Tooltip title="Make this the main photo">
                    <IconButton size="small" aria-label="Make this the main photo" onClick={() => makeMain(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'secondary.main' } }}><StarBorderIcon fontSize="small" /></IconButton>
                  </Tooltip>
                )}
                <Tooltip title="Remove photo">
                  <IconButton size="small" aria-label="Remove photo" onClick={() => removePhoto(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'error.main' } }}><CloseIcon fontSize="small" /></IconButton>
                </Tooltip>
              </Stack>
              <FormControlLabel sx={{ m: 0, px: 0.5, width: '100%', borderTop: 1, borderColor: 'divider', bgcolor: 'background.paper', '& .MuiFormControlLabel-label': { fontSize: '.85rem', fontWeight: 600 } }}
                control={<Checkbox size="small" checked={photo.shown} onChange={(event) => setPhoto(photo.key, { shown: event.target.checked })} data-photo-show />}
                label="Show on website" />
            </Box>
          ))}
          {photos.length < MAX_PHOTOS && (
            <ButtonBase component="label" data-add-photos
              sx={{ minHeight: 120, borderRadius: 2.5, border: '2px dashed', borderColor: errors.images ? 'error.main' : '#c5ccd6', color: 'text.secondary', flexDirection: 'column', gap: 0.5, fontWeight: 600, fontSize: '.9rem', '&:hover': { borderColor: 'primary.main', color: 'primary.main' } }}>
              <AddPhotoAlternateOutlinedIcon />
              {photos.length ? 'Add more' : 'Add photos'}
              <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} />
            </ButtonBase>
          )}
        </Box>
        <Typography variant="body2" color={errors.images ? 'error' : photos.length && !shownCount ? 'warning.dark' : 'text.secondary'} sx={{ mt: 1, mb: 3 }} data-photos-note>
          {errors.images || (photos.length && !shownCount ? 'No photo is ticked, so the website shows this product without a photo.' : `Up to ${MAX_PHOTOS} photos, JPG, PNG or WebP, 4 MB each. ${shownCount} of ${photos.length} shown on the website.`)}
        </Typography>

        <Typography sx={{ fontWeight: 700, mb: 1.5 }}>Price and stock</Typography>
        {sizes.length ? (
          <Stack spacing={1.25} data-size-rows>
            {rows.map((r) => (
              <Box key={r.id} data-size-row={r.label} sx={{ display: 'grid', gap: 1, alignItems: 'center', gridTemplateColumns: { xs: '1fr 1fr', sm: '1fr 1.2fr 1.2fr 1fr' } }}>
                <Typography sx={{ fontWeight: 700, gridColumn: { xs: '1 / -1', sm: 'auto' } }}>{r.label}</Typography>
                <TextField size="small" label={`Price (${currency})`} value={r.price} onChange={(e) => typeInSize(r.id, 'price', e.target.value)} slotProps={decimal} />
                <TextField size="small" label={`MRP (${currency})`} placeholder="Optional" value={r.mrp} onChange={(e) => typeInSize(r.id, 'mrp', e.target.value)} slotProps={decimal} />
                <TextField size="small" label="Stock" value={r.stock} onChange={(e) => typeInSize(r.id, 'stock', e.target.value)} slotProps={numeric} />
              </Box>
            ))}
            {errors.variants && <Typography variant="body2" color="error" data-sizes-error>{errors.variants}</Typography>}
          </Stack>
        ) : (
          <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' } }}>
            <TextField label={`Selling price (${currency})`} name="price" value={row.price} onChange={(e) => typeIn('price', e.target.value)} error={!!errors.price} helperText={errors.price} slotProps={decimal} />
            <TextField label={`MRP (${currency})`} name="mrp" placeholder="Leave empty if not on offer" value={row.mrp} onChange={(e) => typeIn('mrp', e.target.value)} error={!!errors.mrp} helperText={errors.mrp || 'Above the price, it shows as an offer'} slotProps={decimal} />
            <TextField label="Stock" name="stock" value={row.stock} onChange={(e) => typeIn('stock', e.target.value)} error={!!errors.stock} helperText={errors.stock} slotProps={numeric} />
          </Box>
        )}
        <Typography variant="body2" color="text.secondary" sx={{ mt: 2 }}>
          Saved straight to the website: the product does not need approving again.{!product.seller_id && ' A change of stock is recorded in Stock.'}
        </Typography>
      </DialogContent>
      <DialogActions>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy} data-store-change-save>{busy ? 'Saving…' : 'Save'}</Button>
      </DialogActions>
    </Dialog>
  );
}
