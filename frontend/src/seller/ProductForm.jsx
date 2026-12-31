// The product form of the seller panel: a seller adds and edits their products here (the shop's
// own products too, with the house account). The store approves each product, switches it on and
// off and features it in the admin panel, so those are not part of the form.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate } from 'react-router';
import Alert from '@mui/material/Alert';
import Autocomplete from '@mui/material/Autocomplete';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import AddPhotoAlternateOutlinedIcon from '@mui/icons-material/AddPhotoAlternateOutlined';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CloseIcon from '@mui/icons-material/Close';
import StarBorderIcon from '@mui/icons-material/StarBorder';
import { categoryTree, discountOf, flatCategories, formatWeight } from '../utils/format.js';
import { plainDescription } from '../utils/description.js';
import { getStore } from '../services/storeService.js';
import { hsnCodes, listPickups, suggestHsn } from '../services/sellerService.js';
import { pointLine } from '../components/PickupPoints.jsx';
import { storeLabel, STORES } from '../site.js';
import { ErrorAlert, PageHeader, Panel } from '../components/ui.jsx';
import { brand } from '../brand.js';
import GoogleFields from '../components/GoogleFields.jsx';

// `store` is the shop it is sold in, chosen by the seller
export const EMPTY = { store: 'agro', name: '', category_id: '', unit: '', price: '', stock: '0', description: '', images: [], tax_rate: '', hsn: '', brand: '', mrp: '', weight: '', sku: '', barcode: '', variants: [], pickup_id: '', seo_title: '', seo_description: '', other_names: '' };
const MAX_PHOTOS = 8;
const MAX_SIZES = 10;
const money2 = (minor) => (minor === null || minor === undefined ? '' : (minor / 100).toFixed(2));
// The start of the description, as Google is sent it when no description of its own is written:
// in plain sentences, without its marks of formatting
function googleDescription(text, max = 160) {
  const t = plainDescription(text);
  if (t.length <= max) return t;
  const cut = t.slice(0, max - 1);
  const space = cut.lastIndexOf(' ');
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s,.;:–-]+$/, '')}…`;
}
// What a typed weight (in grams) comes to, so that 8 typed for an 8 kg roll is caught before it is
// saved: the courier charge would be worked out for an 8 g parcel, far below what sending it
// costs. A very light weight is only questioned, not refused (a seed packet can weigh 10 g).
const LIGHT_GRAMS = 50;
export function weightNote(value) {
  const typed = String(value ?? '').trim();
  const grams = Number(typed);
  if (!typed || !Number.isFinite(grams) || grams <= 0) return null;
  if (grams < LIGHT_GRAMS) return { light: true, text: `Only ${grams} g? If it weighs ${grams} kg, type ${grams * 1000}.` };
  return { light: false, text: `That is ${formatWeight(grams)}.` };
}
const EMPTY_SIZE = { label: '', price: '', mrp: '', stock: '0', weight: '', sku: '', barcode: '' };

// The pack sizes of a product (50 g / 100 g / 250 g), each with its own price, MRP, stock,
// weight, SKU and barcode. Shoppers choose one on the product's page; lists show "From" the lowest price.
function SizesEditor({ sizes, onChange, currency, error }) {
  const set = (index, key, value) => onChange(sizes.map((size, i) => (i === index ? { ...size, [key]: value } : size)));
  const cell = (index, key, label, props = {}) => (
    <TextField size="small" label={label} value={sizes[index][key]} onChange={(e) => set(index, key, e.target.value)} {...props} />
  );
  return (
    <Box data-sizes-editor>
      <Stack spacing={1.25}>
        {sizes.map((size, index) => (
          <Box key={size.key} data-size-row sx={{ p: 1.5, borderRadius: 2, border: 1, borderColor: 'divider', bgcolor: 'background.paper' }}>
            <Box sx={{ display: 'grid', gap: 1, alignItems: 'center', gridTemplateColumns: { xs: '1fr 1fr', sm: '1.2fr 1fr 1fr .8fr .9fr auto' } }}>
              {cell(index, 'label', 'Size', { placeholder: 'e.g. 100 g', required: true })}
              {cell(index, 'price', `Price (${currency})`, { required: true, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
              {cell(index, 'mrp', `MRP (${currency})`, { placeholder: 'Optional', slotProps: { htmlInput: { inputMode: 'decimal' } } })}
              {cell(index, 'stock', 'Stock', { slotProps: { htmlInput: { inputMode: 'numeric' } } })}
              {cell(index, 'weight', 'Weight (g)', { placeholder: 'Optional', slotProps: { htmlInput: { inputMode: 'numeric' } } })}
              <IconButton aria-label={`Remove size ${size.label || index + 1}`} onClick={() => onChange(sizes.filter((_, i) => i !== index))} disabled={sizes.length === 1}><CloseIcon /></IconButton>
            </Box>
            <Box sx={{ display: 'grid', gap: 1, mt: 1, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, pr: { sm: 5.5 } }}>
              {cell(index, 'sku', 'SKU', { placeholder: 'Made automatically', slotProps: { inputLabel: { shrink: true } } })}
              {cell(index, 'barcode', 'Barcode', { placeholder: 'Made automatically', slotProps: { inputLabel: { shrink: true } } })}
            </Box>
            {weightNote(size.weight)?.light && (
              <Typography variant="body2" data-weight-light sx={{ mt: 1, color: 'warning.dark', fontWeight: 600 }}>Weight: {weightNote(size.weight).text}</Typography>
            )}
          </Box>
        ))}
      </Stack>
      {error && <Typography variant="body2" color="error" sx={{ mt: 1 }} data-sizes-error>{error}</Typography>}
      {sizes.length < MAX_SIZES && (
        <Button startIcon={<AddIcon />} onClick={() => onChange([...sizes, { ...EMPTY_SIZE, key: Math.random() }])} sx={{ mt: 1, ml: -0.75 }}>Add a size</Button>
      )}
      <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
        Shoppers pick a size on the product's page. Lists show the lowest price as "From". The weight is used for the courier charge. Every size has its own SKU and barcode: leave them empty and they are made when you save.
      </Typography>
    </Box>
  );
}

// What the product form starts from when a saved product is opened
export const formValues = (product) => ({
  ...product,
  category_id: product.category_id || '',
  price: (product.price / 100).toFixed(2),
  stock: String(product.stock),
  tax_rate: product.tax_rate === null || product.tax_rate === undefined ? '' : String(product.tax_rate),
  hsn: product.hsn || '',
  brand: product.brand || '',
  sku: product.sku || '',
  barcode: product.barcode || '',
  weight: product.weight ? String(product.weight) : '',
  pickup_id: product.pickup_id ? String(product.pickup_id) : '',
  seo_title: product.seo_title || '',
  seo_description: product.seo_description || '',
  other_names: product.other_names || '',
  mrp: product.mrp ? (product.mrp / 100).toFixed(2) : '',
  variants: (product.variants || []).map((size) => ({
    key: size.id, id: size.id, label: size.label, price: money2(size.price), mrp: money2(size.mrp), stock: String(size.stock), weight: size.weight ? String(size.weight) : '',
    sku: size.sku || '', barcode: size.barcode || '',
  })),
});

// The add / edit form of the seller panel. `save({ id, form })` sends it (a FormData); afterwards
// the panel goes back to `listPath`. Whether the product is switched on and featured is the
// store's decision (admin panel), so the form does not have them.
// The HSN code, printed on the invoice: typed, or picked from the list by its code or what it is
// for ("fungicide"). `guess` is the code of the product's kind as it is filled in, offered when the
// field holds another. `onChange(code, own)`: `own` when the seller typed or picked it themselves.
const hsnMatches = (entry, word) => (/^\d+$/.test(word) ? entry.code.startsWith(word) : entry.name.toLowerCase().includes(word));
function HsnField({ value, onChange, codes, guess, error }) {
  const known = codes.find((entry) => entry.code === value);
  const helper = error || (guess && guess.code !== value
    ? <>This kind of product has <b>{guess.code}</b> ({guess.name}). <Link component="button" type="button" onClick={() => onChange(guess.code, false)} sx={{ verticalAlign: 'baseline', fontSize: 'inherit', fontWeight: 600 }} data-hsn-use>Use it</Link></>
    : known ? `${known.name}${guess && guess.code === value ? ', from its category' : ''}. Printed on the invoice.`
      : 'Printed on the invoice. Type the code, or search by what the product is (e.g. fungicide).');
  return (
    <Autocomplete freeSolo disableClearable options={codes} inputValue={value} data-hsn-field
      getOptionLabel={(entry) => (typeof entry === 'string' ? entry : entry.code)}
      filterOptions={(entries, { inputValue }) => {
        const words = inputValue.toLowerCase().split(/\s+/).filter(Boolean);
        return (words.length ? entries.filter((entry) => words.every((word) => hsnMatches(entry, word))) : entries).slice(0, 50);
      }}
      onInputChange={(event, text, reason) => { if (reason === 'input') onChange(text, true); }}
      onChange={(event, chosen) => { if (chosen && typeof chosen === 'object') onChange(chosen.code, true); }}
      renderOption={({ key, ...props }, entry) => (
        <li key={key} {...props}>
          <Typography component="span" sx={{ fontWeight: 700, mr: 1, fontVariantNumeric: 'tabular-nums' }}>{entry.code}</Typography>
          <Typography component="span" variant="body2" color="text.secondary">{entry.name}</Typography>
        </li>
      )}
      renderInput={(params) => <TextField {...params} name="hsn" label="HSN code" size="medium" error={!!error} helperText={helper} />}
    />
  );
}

export function ProductForm({ id, initial, save, listPath = '/products' }) {
  const navigate = useNavigate();
  const panelSettings = useSelector((state) => state.store.settings);
  // The shops the store lets this seller sell in (both for the house account)
  const mine = useSelector((state) => state.seller.seller?.stores) || STORES.map((store) => store.id);
  const house = useSelector((state) => !!state.seller.seller?.house);
  const shops = STORES.filter((store) => mine.includes(store.id));
  // A new product starts in the seller's shop when they have only one
  const [form, setForm] = useState(() => (!id && !mine.includes(initial.store) ? { ...initial, store: shops[0]?.id || initial.store } : initial));
  // The categories and brands of the shop the product is sold in, fetched for the shop chosen
  const [chosenShop, setChosenShop] = useState(null);
  const shopStore = form.store || 'agro';
  useEffect(() => {
    let live = true;
    setChosenShop(null);
    getStore(shopStore).then((data) => { if (live) setChosenShop(data); }).catch(() => { if (live) setChosenShop({ categories: [], brands: [] }); });
    return () => { live = false; };
  }, [shopStore]);
  const shop = chosenShop || { categories: [], brands: [] };
  // Currency and tax are the chosen shop's own (each shop has its own settings)
  const { currency, tax_enabled: taxOn, tax_label: taxLabel = 'Tax', tax_rates: taxRates = [] } = shop.settings || panelSettings;
  // The rates from the shop's Taxes settings. A rate this product already has stays on offer even
  // if it has since been taken off that list.
  const rateChoices = initial.tax_rate !== '' && !taxRates.some((entry) => String(entry.rate) === initial.tax_rate)
    ? [...taxRates, { name: `${taxLabel} ${initial.tax_rate}%`, rate: Number(initial.tax_rate) }].sort((x, y) => x.rate - y.rate)
    : taxRates;
  const categories = useMemo(() => categoryTree(shop.categories || []), [shop.categories]);
  const knownBrands = [...new Set((shop.brands || []).map((brand) => brand.name))].sort((a, b) => a.localeCompare(b));
  // The places the product can ship from: the seller's pickup points, or for the house account the
  // shop's in the shop chosen (set on its Dashboard too). Empty means the main one.
  const [pickups, setPickups] = useState(null); // { points, editable }
  useEffect(() => { listPickups().then(setPickups).catch(() => setPickups({ points: [], editable: true })); }, []);
  const points = (pickups?.points || []).filter((point) => !point.store || point.store === shopStore);
  const mainPoint = points.find((point) => point.is_default) || points[0];
  // A point that is not in the list (deleted, or of the other shop) leaves the product on the main one
  const pickupValue = points.some((point) => String(point.id) === form.pickup_id) ? form.pickup_id : '';
  // No pickup point (in the shop chosen, for the house account): the product cannot be saved yet
  const noPoint = !!pickups && points.length === 0;
  // The product's photos in the order they will be shown; the first is the main one.
  // A saved photo has a `name`, one just chosen has its `file`. `url` is what to show.
  const [photos, setPhotos] = useState(() => (initial.images || []).map((name) => ({ key: name, name, url: `/uploads/${name}` })));
  // The photos the store keeps off the website (admin panel): marked, and kept off when saved
  const hiddenByShop = new Set(initial.hidden_images || []);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  // HSN codes (utils/hsn.js on the server): the list to pick from, and the code of the product's kind
  // as it is filled in (from its category, name and description). A product without a code takes its
  // kind's, and follows it, until the seller types or picks one of their own.
  const [codes, setCodes] = useState([]);
  useEffect(() => { hsnCodes().then(setCodes).catch(() => {}); }, []);
  const [hsnGuess, setHsnGuess] = useState(null);
  const followKind = useRef(!initial.hsn);
  useEffect(() => {
    let live = true;
    const timer = setTimeout(() => {
      const asked = { store: shopStore, category_id: form.category_id, name: form.name, description: String(form.description || '').slice(0, 600), tax_rate: form.tax_rate };
      suggestHsn(asked).then((found) => {
        if (!live) return;
        setHsnGuess(found.code ? found : null);
        if (followKind.current) setForm((now) => (now.hsn === found.code ? now : { ...now, hsn: found.code }));
      }).catch(() => {});
    }, 400);
    return () => { live = false; clearTimeout(timer); };
  }, [shopStore, form.category_id, form.name, form.description, form.tax_rate]);
  const setHsn = (code, own) => {
    followKind.current = !own;
    setForm((now) => ({ ...now, hsn: code }));
    if (errors.hsn) setErrors((now) => ({ ...now, hsn: undefined }));
  };

  const update = (event) => {
    const { name, type, checked, value } = event.target;
    // Each shop has its own categories, so moving to another shop starts the category afresh
    if (name === 'store') {
      setForm({ ...form, store: value, category_id: '', pickup_id: '' });
      if (errors.store || errors.category_id) setErrors({ ...errors, store: undefined, category_id: undefined });
      return;
    }
    setForm({ ...form, [name]: type === 'checkbox' ? checked : value });
    // A field that is being corrected stops showing its old error
    if (errors[name]) setErrors({ ...errors, [name]: undefined });
  };

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});

    const body = new FormData();
    for (const key of ['name', 'category_id', 'unit', 'price', 'stock', 'description', 'tax_rate', 'hsn', 'brand', 'mrp', 'weight', 'sku', 'barcode', 'seo_title', 'seo_description', 'other_names']) body.append(key, form[key] ?? '');
    body.append('store', shopStore);
    body.append('pickup_id', pickupValue);
    // Pack sizes, when the product is sold in them (an empty list sells it as one)
    body.append('variants', JSON.stringify(sized ? form.variants.map(({ key, ...size }) => size) : []));
    // The order to keep: saved photos by name, new ones by their place among the files sent
    const added = photos.filter((photo) => photo.file);
    body.append('order', JSON.stringify(photos.map((photo) => (photo.file ? `new:${added.indexOf(photo)}` : photo.name))));
    // The files go last so the server has read every other field before them
    for (const photo of added) body.append('images', photo.file);

    try {
      await save({ id, form: body });
      navigate(listPath);
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name]} {...props} />
  );
  // Sold in pack sizes: the sizes take over the price, MRP, stock, unit and weight
  const sized = form.variants.length > 0;
  const setSized = (on) => setForm({ ...form, variants: on ? [{ ...EMPTY_SIZE, key: Math.random(), label: form.unit, price: form.price, mrp: form.mrp, stock: form.stock, weight: form.weight, sku: form.sku, barcode: form.barcode }] : [] });
  // The offer as it will be shown, worked out from what is typed
  const offer = discountOf({ price: Number(form.price) || 0, mrp: Number(form.mrp) || 0 });
  // The weight typed, read back ("That is 8 kg"), and questioned when it looks far too light
  const weight = weightNote(form.weight);

  function addPhotos(event) {
    const room = MAX_PHOTOS - photos.length;
    const chosen = [...event.target.files].slice(0, room).map((file) => ({ key: `${file.name}-${file.size}-${Math.random()}`, file, url: URL.createObjectURL(file) }));
    setPhotos([...photos, ...chosen]);
    event.target.value = ''; // so the same file can be chosen again after removing it
  }
  const removePhoto = (key) => setPhotos(photos.filter((photo) => photo.key !== key));
  const makeMain = (key) => setPhotos([photos.find((photo) => photo.key === key), ...photos.filter((photo) => photo.key !== key)]);
  const photoError = errors.images || errors.image;

  return (
    <>
      <Button component={RouterLink} to={listPath} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, ml: -0.5 }}>My products</Button>
      <PageHeader title={id ? 'Edit product' : 'Add product'} />
      <Panel component="form" onSubmit={submit} noValidate sx={{ maxWidth: 760 }}>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {/* Delivery is worked out with Shiprocket from the pickup point's PIN code, so a product needs one */}
        {noPoint && (
          <Alert severity="warning" sx={{ mb: 2.5 }} data-needs-pickup
            action={<Button component={RouterLink} to="/" color="inherit" size="small" sx={{ whiteSpace: 'nowrap' }}>Go to Dashboard</Button>}>
            Add {house ? `a pickup point for the ${storeLabel(shopStore)} shop` : 'your pickup point'} on the Dashboard first.
            Delivery charges are worked out with Shiprocket from its PIN code to the customer&rsquo;s, so products cannot be saved without one.
          </Alert>
        )}
        <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
          {field('store', 'Shop', {
            select: true, className: 'wide', 'data-product-store': true,
            helperText: errors.store || (shops.length < 2 ? `You sell in the ${shops[0]?.name || ''} shop, as the store has set` : id ? 'Moving it to the other shop sends it back for approval.' : 'Where shoppers will find it'),
            disabled: shops.length < 2,
            children: shops.map((store) => <MenuItem key={store.id} value={store.id}>{store.name} — {store.description}</MenuItem>),
          })}
          {field('name', 'Name', { required: true, className: 'wide' })}
          {/* The names shoppers search for it by, in Tamil and other languages: shown under its name, found by search */}
          {field('other_names', 'Other names', {
            className: 'wide', placeholder: 'e.g. மிளகு, Milagu, Kurumilagu, Kali mirch', slotProps: { htmlInput: { maxLength: 200 } },
            helperText: errors.other_names || 'Optional. Tamil and local names people search for, separated by commas. Shown under the name, and Google and the shop’s search find the product by them.',
          })}
          {field('category_id', 'Category', {
            select: true, helperText: errors.category_id || 'The most exact one that fits. The product also shows under everything above it.',
            children: [
              <MenuItem key="none" value=""><em>No category</em></MenuItem>,
              ...flatCategories(categories).map((c) => (
                <MenuItem key={c.id} value={c.id} sx={{ pl: 2 + c.depth * 2.5, fontWeight: c.depth === 0 ? 700 : c.children.length ? 600 : 400 }}>{c.depth === 0 ? c.name : c.path}</MenuItem>
              )),
            ],
          })}
          {field('brand', 'Brand', {
            placeholder: 'e.g. Syngenta', helperText: errors.brand || 'Shoppers can browse and filter by brand',
            slotProps: { htmlInput: { list: 'known-brands', autoComplete: 'off' } },
          })}
          {/* Brands already in use, offered while typing so the same brand is always spelt the same */}
          <datalist id="known-brands">{knownBrands.map((name) => <option key={name} value={name} />)}</datalist>
          <Box className="wide" sx={{ p: 2, borderRadius: 2.5, bgcolor: 'action.hover' }}>
            <FormControlLabel label={<><b>Sold in pack sizes</b> <Typography component="span" variant="body2" color="text.secondary">(e.g. 50 g, 100 g, 250 g at different prices)</Typography></>}
              control={<Switch checked={sized} onChange={(e) => setSized(e.target.checked)} data-sized-switch />} />
            {sized && <Box sx={{ mt: 1.5 }}><SizesEditor sizes={form.variants} onChange={(variants) => { setForm({ ...form, variants }); if (errors.variants) setErrors({ ...errors, variants: undefined }); }} currency={currency} error={errors.variants} /></Box>}
          </Box>
          {!sized && field('unit', 'Sold as', { placeholder: 'e.g. 25 kg bag' })}
          {!sized && field('price', `Selling price (${currency})`, { required: true, slotProps: { htmlInput: { inputMode: 'decimal' } } })}
          {!sized && field('mrp', `MRP (${currency})`, {
            placeholder: 'Leave empty if not on offer', slotProps: { htmlInput: { inputMode: 'decimal' } },
            helperText: errors.mrp || (offer > 0 ? `Shown struck through, with "${offer}% OFF"` : 'The price before discount. Above the selling price, it shows as an offer.'),
          })}
          {!sized && field('stock', 'Stock', { required: true, slotProps: { htmlInput: { inputMode: 'numeric' } } })}
          {!sized && field('sku', 'SKU', {
            placeholder: 'Made automatically', slotProps: { inputLabel: { shrink: true } },
            helperText: errors.sku || (form.sku ? 'No two products can share a SKU' : 'Leave empty and one is made when you save, or type your own'),
          })}
          {!sized && field('barcode', 'Barcode', {
            placeholder: 'Made automatically', slotProps: { inputLabel: { shrink: true } },
            helperText: errors.barcode || (form.barcode ? 'Printed on labels and the courier booking' : 'Leave empty for a store barcode, or type the one printed on the pack'),
          })}
          {field('tax_rate', `${taxLabel} rate`, {
            select: true, required: true, 'data-tax-select': true,
            helperText: errors.tax_rate || (!taxRates.length ? 'Add your rates under Settings › Taxes first'
              : taxOn ? 'Each product has its own rate. The list of rates is under Settings › Taxes.' : 'Tax is switched off under Settings › Taxes, so this is not charged yet'),
            slotProps: { select: { displayEmpty: true }, inputLabel: { shrink: true } },
            children: [
              <MenuItem key="choose" value="" disabled><em>Choose a rate</em></MenuItem>,
              ...rateChoices.map((entry) => <MenuItem key={entry.rate} value={String(entry.rate)}>{entry.name} ({entry.rate}%)</MenuItem>),
            ],
          })}
          <HsnField value={form.hsn} onChange={setHsn} codes={codes} guess={hsnGuess} error={errors.hsn} />
          {!sized && field('weight', 'Weight packed (grams)', {
            placeholder: 'e.g. 1200 for 1.2 kg',
            helperText: errors.weight || (weight ? (weight.light ? weight.text : `${weight.text} Used to work out the courier charge.`)
              : 'In grams: 1 kg is 1000. Used to work out the courier charge. Leave empty to use the store\'s usual parcel weight.'),
            slotProps: { htmlInput: { inputMode: 'numeric' }, formHelperText: weight?.light && !errors.weight ? { 'data-weight-light': true, sx: { color: 'warning.dark', fontWeight: 600 } } : {} },
          })}
          {pickups && (
            <TextField select name="pickup_id" label="Ships from" size="medium" className="wide" value={pickupValue} onChange={update} data-product-pickup={points.length}
              error={!!errors.pickup_id} disabled={points.length === 0}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}
              helperText={errors.pickup_id || (points.length === 0
                ? `Add ${house ? `a pickup point for the ${storeLabel(shopStore)} shop` : 'your pickup point'} on the Dashboard first: delivery is worked out from its PIN code.`
                : 'Where couriers collect this product. An order with products from different places travels as one parcel from each.')}>
              <MenuItem value="">{mainPoint ? `The main pickup point: ${mainPoint.name} (${[mainPoint.city, mainPoint.pincode].filter(Boolean).join(' ')})` : 'The main pickup point'}</MenuItem>
              {points.filter((point) => point !== mainPoint).map((point) => (
                <MenuItem key={point.id} value={String(point.id)}>
                  <Box>
                    <Typography>{point.name}</Typography>
                    <Typography variant="body2" color="text.secondary">{pointLine(point)}</Typography>
                  </Box>
                </MenuItem>
              ))}
            </TextField>
          )}
          {field('description', 'Description', { multiline: true, rows: 5, className: 'wide',
            helperText: errors.description || 'A line starting with "- " shows as a bullet point, "### " starts a heading and **words** show in bold.' })}
          {/* How its page shows in Google: empty uses its name and the start of its description */}
          <Box className="wide" data-product-google>
            <Typography sx={{ fontWeight: 600 }}>In Google</Typography>
            <Typography variant="body2" color="text.secondary">Optional. How this product's page shows in Google search. Left empty, the grey text is used.</Typography>
          </Box>
          <GoogleFields className="wide" title={form.seo_title} description={form.seo_description} onChange={update} errors={errors}
            autoTitle={`${form.name.trim() || 'The product name'} – ${storeLabel(shopStore)}`}
            autoDescription={googleDescription(form.description) || `Buy ${form.name.trim() || 'it'} online from ${storeLabel(shopStore)}.`} />

          <Box className="wide" data-photos={photos.length}>
            <Stack direction="row" sx={{ alignItems: 'baseline', justifyContent: 'space-between', mb: 1 }}>
              <Typography sx={{ fontWeight: 600 }}>Photos</Typography>
              <Typography variant="body2" color="text.secondary">{photos.length} of {MAX_PHOTOS}</Typography>
            </Stack>
            <Box sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: 'repeat(auto-fill, minmax(132px, 1fr))' }}>
              {photos.map((photo, index) => (
                <Box key={photo.key} data-photo={photo.name || 'new'}
                  sx={{ position: 'relative', aspectRatio: '4 / 3', borderRadius: 2.5, overflow: 'hidden', bgcolor: brand.photoBg, border: '2px solid', borderColor: index === 0 ? 'primary.main' : 'divider',
                    '& .photo-tools': { opacity: { md: 0 }, transition: 'opacity .2s' }, '&:hover .photo-tools, &:focus-within .photo-tools': { opacity: 1 } }}>
                  <Box component="img" src={photo.url} alt="" sx={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }} />
                  {index === 0 && <Chip size="small" color="primary" label="Main photo" sx={{ position: 'absolute', left: 6, top: 6, fontWeight: 700 }} />}
                  {photo.name && hiddenByShop.has(photo.name) && (
                    <Tooltip title="The shop keeps this photo off the website">
                      <Chip size="small" label="Not on website" data-hidden-by-shop sx={{ position: 'absolute', left: 6, bottom: 6, fontWeight: 700, bgcolor: 'rgba(255,255,255,.94)' }} />
                    </Tooltip>
                  )}
                  <Stack className="photo-tools" direction="row" spacing={0.5} sx={{ position: 'absolute', right: 6, top: 6 }}>
                    {index > 0 && (
                      <Tooltip title="Make this the main photo">
                        <IconButton size="small" aria-label="Make this the main photo" onClick={() => makeMain(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'secondary.main' } }}><StarBorderIcon fontSize="small" /></IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Remove photo">
                      <IconButton size="small" aria-label="Remove photo" onClick={() => removePhoto(photo.key)} sx={{ bgcolor: 'rgba(255,255,255,.94)', '&:hover': { bgcolor: '#fff', color: 'error.main' } }}><CloseIcon fontSize="small" /></IconButton>
                    </Tooltip>
                  </Stack>
                </Box>
              ))}
              {photos.length < MAX_PHOTOS && (
                <ButtonBase component="label" data-add-photos
                  sx={{ aspectRatio: '4 / 3', borderRadius: 2.5, border: '2px dashed', borderColor: photoError ? 'error.main' : '#c5ccd6', color: 'text.secondary', flexDirection: 'column', gap: 0.5, fontWeight: 600, fontSize: '.9rem',
                    transition: 'border-color .2s, background-color .2s, color .2s', '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: `rgba(${brand.rgb.primary},.05)` } }}>
                  <AddPhotoAlternateOutlinedIcon />
                  {photos.length ? 'Add more' : 'Add photos'}
                  <input type="file" hidden multiple accept="image/jpeg,image/png,image/webp" onChange={addPhotos} />
                </ButtonBase>
              )}
            </Box>
            <Typography variant="body2" color={photoError ? 'error' : 'text.secondary'} sx={{ mt: 1 }}>
              {photoError || `Up to ${MAX_PHOTOS} photos, JPG, PNG or WebP, 4 MB each. The main photo is the one shown in lists; shoppers can swipe through the rest.`}
            </Typography>
          </Box>

          <Alert severity="info" className="wide" data-store-decides>
            {id
              ? 'Changing what shoppers read (name, price, photos, sizes…) sends the product back to the store for approval. Stock can be changed freely.'
              : 'The store checks every new product before shoppers can see it.'}
            {' '}Switching a product on or off and featuring it on the home page are the store’s decisions.
          </Alert>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
          <Button type="submit" variant="contained" size="large" disabled={busy || noPoint}>{id ? 'Save changes' : 'Add product'}</Button>
          <Button component={RouterLink} to={listPath} size="large">Cancel</Button>
        </Stack>
      </Panel>
    </>
  );
}
