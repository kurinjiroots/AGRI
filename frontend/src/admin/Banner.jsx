import { useEffect, useMemo, useState } from 'react';
import { useDispatch } from 'react-redux';
import Alert from '@mui/material/Alert';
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
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowDownwardIcon from '@mui/icons-material/ArrowDownward';
import ArrowUpwardIcon from '@mui/icons-material/ArrowUpward';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PhotoCameraOutlinedIcon from '@mui/icons-material/PhotoCameraOutlined';
import { useCategoryTree, useLoad } from '../hooks.js';
import { flatCategories } from '../utils/format.js';
import { deleteBanner, fetchBanners, reorderBanners, saveBanner } from '../slices/adminBannerSlice.js';
import { listProducts } from '../services/adminService.js';
import { BannerSlide } from '../components/HomeBanner.jsx';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { confirmAction, notifySuccess } from '../utils/alerts.js';
import { brand } from '../brand.js';

const FIELDS = ['badge', 'title', 'text', 'points', 'button_text', 'button_link', 'button2_text', 'button2_link'];
const EMPTY = { badge: '', title: '', text: '', points: '', button_text: '', button_link: '/shop', button2_text: '', button2_link: '/shop', text_place: 'over', active: true };
const formGrid = { display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } };

// A slide drawn small. It is laid out at full size and scaled down, so it looks exactly like the real one.
function Thumbnail({ banner, image, width = 300 }) {
  const full = 1100;
  const scale = width / full;
  return (
    <Box aria-hidden sx={{ width, height: 470 * scale, borderRadius: 2, overflow: 'hidden', flexShrink: 0, pointerEvents: 'none', bgcolor: brand.deep }}>
      <Box sx={{ width: full, height: 470, transform: `scale(${scale})`, transformOrigin: 'top left' }}>
        <BannerSlide banner={banner} image={image} animate={false} />
      </Box>
    </Box>
  );
}

// Where a banner button can take the shopper
const DESTINATIONS = [
  ['shop', 'All products'],
  ['categories', 'All categories'],
  ['category', 'A particular category'],
  ['product', 'A particular product'],
  ['custom', 'Another page or website'],
];
const categoryLink = (slug) => `/shop?category=${slug}`;
const productLink = (slug) => `/product/${slug}`;

// Works out which kind of destination a saved link is
function destinationOf(link) {
  if (!link || link === '/shop') return { type: 'shop' };
  if (link === '/categories') return { type: 'categories' };
  const category = /^\/shop\?category=([^&#]+)$/.exec(link);
  if (category) return { type: 'category', slug: decodeURIComponent(category[1]) };
  const product = /^\/product\/([^/?#]+)$/.exec(link);
  if (product) return { type: 'product', slug: decodeURIComponent(product[1]) };
  return { type: 'custom' };
}

// A product shoppers can open (switched on), found by the server as the admin types: by name,
// brand, SKU or barcode. `slug` is the one the link points at now.
function ProductPicker({ name, slug, error, onChange }) {
  const [typed, setTyped] = useState('');
  const [options, setOptions] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saved, setSaved] = useState(null); // { slug, name } of the product the link points at
  useEffect(() => {
    let live = true;
    setLoading(true);
    const timer = setTimeout(() => {
      listProducts({ q: typed, show: 'active', page: 0, limit: 20 })
        .then((found) => { if (live) setOptions((found.rows || []).map((p) => ({ slug: p.slug, name: p.name, sku: p.sku || '' }))); })
        .catch(() => { if (live) setOptions([]); })
        .finally(() => { if (live) setLoading(false); });
    }, typed ? 250 : 0);
    return () => { live = false; clearTimeout(timer); };
  }, [typed]);
  // The name of the product a saved link points at (asked for by its address)
  useEffect(() => {
    if (!slug || (saved && saved.slug === slug)) return undefined;
    let live = true;
    listProducts({ q: slug, show: 'active', page: 0, limit: 10 })
      .then((found) => {
        const product = (found.rows || []).find((p) => p.slug === slug);
        if (live) setSaved(product ? { slug, name: product.name } : { slug, name: `${slug} (not on sale)` });
      })
      .catch(() => { if (live) setSaved({ slug, name: slug }); });
    return () => { live = false; };
  }, [slug, saved]);
  const value = slug ? (saved && saved.slug === slug ? saved : { slug, name: slug }) : null;
  return (
    <Autocomplete options={options} value={value} loading={loading} filterOptions={(x) => x}
      getOptionLabel={(option) => option.name} isOptionEqualToValue={(option, chosen) => option.slug === chosen.slug}
      onInputChange={(event, text, reason) => { if (reason === 'input' || reason === 'clear') setTyped(text); }}
      onChange={(event, chosen) => { if (chosen) setSaved(chosen); onChange(chosen ? productLink(chosen.slug) : ''); }}
      noOptionsText={typed ? 'No product found' : 'No products on sale yet'}
      renderOption={(props, option) => {
        const { key, ...rest } = props;
        return <li key={key} {...rest} data-product-option={option.slug}>{option.name}{option.sku ? <Typography component="span" variant="body2" color="text.secondary" sx={{ ml: 1 }}>{option.sku}</Typography> : null}</li>;
      }}
      renderInput={(params) => <TextField {...params} name={`${name}_product`} label="Product" size="medium" placeholder="Type to search" error={!!error} helperText={error ? 'Choose a product' : ''} />} />
  );
}

// Chooses where a button goes: a kind of destination, then the category, product or address.
// `value` is the link that is saved, e.g. "/shop?category=seeds".
function LinkPicker({ name, value, error, categories, onChange }) {
  const current = destinationOf(value);
  // Kept separately because "a particular category" has no link until a category is picked
  const [type, setType] = useState(current.type);

  function changeType(next) {
    setType(next);
    onChange(next === 'shop' ? '/shop' : next === 'categories' ? '/categories' : '');
  }

  const categoryOptions = flatCategories(categories).map((c) => ({ slug: c.slug, label: c.path, sub: c.depth > 0 }));
  const slug = current.type === type ? current.slug || '' : '';
  // A saved category or product that has since been deleted is still shown, marked as missing
  if (type === 'category' && slug && !categoryOptions.some((option) => option.slug === slug)) categoryOptions.unshift({ slug, label: `${slug} (no longer exists)` });

  return (
    <Box data-link-picker={name} sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, alignItems: 'start' }}>
      <TextField select name={`${name}_type`} label="Goes to" size="medium" value={type} onChange={(event) => changeType(event.target.value)}>
        {DESTINATIONS.map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
      </TextField>

      {type === 'category' && (
        <TextField select name={`${name}_category`} label="Category" size="medium" value={slug} error={!!error} helperText={error ? 'Choose a category' : ''}
          onChange={(event) => onChange(categoryLink(event.target.value))}>
          {categoryOptions.map((option) => <MenuItem key={option.slug} value={option.slug} sx={{ pl: option.sub ? 4 : 2, fontWeight: option.sub ? 400 : 600 }}>{option.label}</MenuItem>)}
        </TextField>
      )}
      {type === 'product' && (
        <ProductPicker name={name} slug={slug} error={error} onChange={onChange} />
      )}
      {type === 'custom' && (
        <TextField name={name} label="Address" size="medium" value={value} onChange={(event) => onChange(event.target.value)} placeholder="/account or https://…"
          error={!!error} helperText={error || 'A page on this site (/…) or https://…'} />
      )}
      {(type === 'shop' || type === 'categories') && (
        <Typography variant="body2" color="text.secondary" sx={{ alignSelf: 'center' }}>
          {type === 'shop' ? 'Opens the shop page with every product.' : 'Opens the page that lists every category.'}
        </Typography>
      )}
    </Box>
  );
}

export default function Banners() {
  const dispatch = useDispatch();
  const { data: banners, error } = useLoad(fetchBanners, (state) => state.adminBanners.list);
  const [editing, setEditing] = useState(undefined); // undefined = closed, null = new banner
  const [message, setMessage] = useState(null); // { type, text }
  const [busy, setBusy] = useState(false);

  async function run(action, done) {
    setBusy(true);
    setMessage(null);
    try {
      await dispatch(action).unwrap();
      if (done) notifySuccess(done);
    } catch (err) {
      setMessage({ type: 'error', text: err.message });
    }
    setBusy(false);
  }

  function move(index, step) {
    const ids = banners.map((b) => b.id);
    [ids[index], ids[index + step]] = [ids[index + step], ids[index]];
    run(reorderBanners(ids));
  }

  const remove = async (banner, position) => {
    const agreed = await confirmAction({
      title: `Delete banner ${position}?`,
      text: `${banner.title ? `"${banner.title}" ` : 'It '}will be taken off the home page. This cannot be undone.`,
    });
    if (agreed) run(deleteBanner(banner.id), 'Banner deleted');
  };

  return (
    <>
      <PageHeader title="Home banners" subtitle="The sliding banners at the top of the store's home page, shown in this order."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)}>Add banner</Button>} />

      {message && <Alert severity={message.type} sx={{ mb: 2 }} onClose={() => setMessage(null)}>{message.text}</Alert>}
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!banners && !error && <Loading />}
      {banners && banners.length === 0 && (
        <Panel>
          <Typography>There are no banners yet, so the home page shows a plain banner with the store name.</Typography>
          <Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)} sx={{ mt: 2 }}>Add your first banner</Button>
        </Panel>
      )}

      <Stack spacing={2}>
        {(banners || []).map((banner, index) => (
          <Panel key={banner.id} data-banner={banner.id} sx={{ p: 2, opacity: banner.active ? 1 : 0.6 }}>
            <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
              <Thumbnail banner={banner} image={banner.image ? `/uploads/${banner.image}` : null} />
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.5, flexWrap: 'wrap', rowGap: 0.5 }}>
                  <Typography variant="h3">Banner {index + 1}</Typography>
                  {banner.active ? <Chip size="small" color="success" variant="outlined" label="Shown" /> : <Chip size="small" label="Hidden" />}
                  {banner.image ? <Chip size="small" variant="outlined" label="Photo" /> : <Chip size="small" variant="outlined" label="No photo" />}
                </Stack>
                <Typography noWrap sx={{ fontWeight: 600 }}>{banner.title || <Box component="span" sx={{ color: 'text.secondary', fontWeight: 400 }}>No heading</Box>}</Typography>
                {banner.text && <Typography variant="body2" color="text.secondary" sx={{ display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{banner.text}</Typography>}
              </Box>
              <Stack direction="row" spacing={0.5} sx={{ flexShrink: 0 }}>
                <Tooltip title="Move up"><span><IconButton aria-label={`Move banner ${index + 1} up`} disabled={busy || index === 0} onClick={() => move(index, -1)}><ArrowUpwardIcon /></IconButton></span></Tooltip>
                <Tooltip title="Move down"><span><IconButton aria-label={`Move banner ${index + 1} down`} disabled={busy || index === banners.length - 1} onClick={() => move(index, 1)}><ArrowDownwardIcon /></IconButton></span></Tooltip>
                <Tooltip title="Edit"><IconButton aria-label={`Edit banner ${index + 1}`} onClick={() => setEditing(banner)}><EditOutlinedIcon /></IconButton></Tooltip>
                <Tooltip title="Delete"><span><IconButton color="error" aria-label={`Delete banner ${index + 1}`} disabled={busy} onClick={() => remove(banner, index + 1)}><DeleteOutlinedIcon /></IconButton></span></Tooltip>
              </Stack>
            </Stack>
          </Panel>
        ))}
      </Stack>

      <Dialog open={editing !== undefined} onClose={() => setEditing(undefined)} fullWidth maxWidth="md" scroll="body">
        {/* Mounted afresh each time it opens, so the form always starts from the right values */}
        {editing !== undefined && (
          <BannerForm banner={editing} onClose={() => setEditing(undefined)}
            onSaved={() => notifySuccess('Banner saved. It is live on the home page.')} />
        )}
      </Dialog>
    </>
  );
}

function BannerForm({ banner, onClose, onSaved }) {
  const dispatch = useDispatch();
  const [form, setForm] = useState(() => (banner
    ? { ...Object.fromEntries(FIELDS.map((name) => [name, banner[name] ?? ''])), active: !!banner.active, text_place: banner.text_place || 'over', button_link: banner.button_link || '/shop', button2_link: banner.button2_link || '/shop' }
    : EMPTY));
  const categories = useCategoryTree();
  const [file, setFile] = useState(null);
  const [removeImage, setRemoveImage] = useState(false);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  // The photo the preview shows: the one just chosen, or the one already saved
  const chosen = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => { if (chosen) URL.revokeObjectURL(chosen); }, [chosen]);
  const saved = banner?.image && !removeImage ? `/uploads/${banner.image}` : null;
  const image = chosen || saved;

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
  };

  function choosePhoto(event) {
    const picked = event.target.files[0];
    event.target.value = '';
    if (!picked) return;
    setFile(picked);
    setRemoveImage(false);
  }

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    const body = new FormData();
    // A link is kept for a button with text; a finished design (a photo and no words) keeps the main one, for the picture
    const pictureOnly = !!image && !FIELDS.some((name) => !name.endsWith('_link') && form[name].trim());
    const linked = (name) => !!form[name.replace('_link', '_text')].trim() || (pictureOnly && name === 'button_link');
    for (const name of FIELDS) body.append(name, name.endsWith('_link') && !linked(name) ? '' : form[name]);
    body.append('text_place', form.text_place);
    body.append('active', form.active ? '1' : '0');
    if (removeImage && !file) body.append('remove_image', '1');
    // The file goes last so the server has read every other field before it
    if (file) body.append('image', file);
    try {
      await dispatch(saveBanner({ id: banner?.id, form: body })).unwrap();
      onSaved();
      onClose();
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, hint, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name] || hint} {...props} />
  );

  return (
    <Box component="form" onSubmit={submit} noValidate>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', bgcolor: 'background.default', borderBottom: 1, borderColor: 'divider' }}>
        {banner ? 'Edit banner' : 'Add a banner'}
        <IconButton aria-label="Close" onClick={onClose} edge="end"><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent>
        <Typography variant="h3" sx={{ mt: 2.5, mb: 1 }}>Preview</Typography>
        {/* Follows the form as it is typed. Its buttons are switched off here. */}
        <Box data-banner-preview sx={{ borderRadius: 3, overflow: 'hidden', pointerEvents: 'none', mb: 3 }}>
          <BannerSlide banner={form} image={image} animate={false} />
        </Box>

        {error && <ErrorAlert>{error}</ErrorAlert>}

        <Typography variant="h3" sx={{ mb: 0.5 }}>Photo</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Fills the whole banner, behind the text. A wide photo works best, about 1600 × 600 pixels. JPG, PNG or WebP, up to 4 MB.
          The edges are trimmed to fit different screens, so keep the important part near the middle.
          A finished banner design, with its words already in the picture, can be shown whole and never trimmed: choose &ldquo;Under the photo&rdquo; below, or leave all the text empty.
        </Typography>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 1, mb: 0.5 }}>
          <Button component="label" variant="outlined" startIcon={<PhotoCameraOutlinedIcon />}>
            {image ? 'Replace photo' : 'Choose photo'}
            <input type="file" name="banner_photo" hidden accept="image/jpeg,image/png,image/webp" onChange={choosePhoto} />
          </Button>
          {image && (
            <Button color="error" startIcon={<DeleteOutlinedIcon />} onClick={() => { setFile(null); setRemoveImage(true); }}>Remove photo</Button>
          )}
          {file && <Typography variant="body2" sx={{ wordBreak: 'break-all' }}>{file.name}</Typography>}
        </Stack>
        {errors.image && <Typography variant="body2" color="error">{errors.image}</Typography>}

        <Typography variant="h3" sx={{ mt: 3.5, mb: 0.5 }}>Text</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>All optional. Leave everything empty to show the photo on its own.</Typography>
        {image && (
          <Box data-text-place sx={{ mb: 2.5 }}>
            <Typography sx={{ fontWeight: 600, mb: 0.5 }}>Where the words go</Typography>
            <RadioGroup name="text_place" value={form.text_place} onChange={update}>
              <FormControlLabel value="over" control={<Radio />} label="On the photo: the photo fills the banner, its edges trimmed to fit each screen" />
              <FormControlLabel value="below" control={<Radio />} label="Under the photo: the photo is shown whole. Best for a finished banner design with words already in it" />
            </RadioGroup>
          </Box>
        )}
        <Box sx={formGrid}>
          {field('badge', 'Small label above the heading', '', { className: 'wide' })}
          {field('title', 'Heading', '', { className: 'wide' })}
          {field('text', 'Text under the heading', '', { className: 'wide', multiline: true, minRows: 2 })}
          {field('points', 'Bullet lines', 'One per line, up to 5', { className: 'wide', multiline: true, minRows: 3 })}
        </Box>

        <Typography variant="h3" sx={{ mt: 3.5, mb: 0.5 }}>Buttons</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Up to two. Give a button some text and choose where it takes the shopper. With a photo and no words at all, the main button&apos;s place is where the picture itself takes the shopper.
        </Typography>
        <Stack spacing={2}>
          {[['button', 'Main button'], ['button2', 'Second button']].map(([key, title]) => (
            <Box key={key} data-button={key} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 2 }}>
              <Typography sx={{ fontWeight: 600, mb: 1.5 }}>{title}</Typography>
              <Stack spacing={2}>
                {field(`${key}_text`, 'Button text', 'Leave empty for no button')}
                <LinkPicker name={`${key}_link`} value={form[`${key}_link`]} error={errors[`${key}_link`]} categories={categories}
                  onChange={(link) => setForm((now) => ({ ...now, [`${key}_link`]: link }))} />
              </Stack>
            </Box>
          ))}
        </Stack>

        <FormControlLabel label="Show this banner on the home page" sx={{ mt: 2.5 }}
          control={<Switch name="active" checked={form.active} onChange={update} />} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2.5 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{banner ? 'Save banner' : 'Add banner'}</Button>
      </DialogActions>
    </Box>
  );
}
