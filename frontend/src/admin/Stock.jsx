// Stock: what the shop has and what it cost. Loose stock (tea by the kg) is packed into the packs
// sold; packing materials go into them; online orders, counter and wholesale sales, samples, own
// use and damage take stock out. Every movement is recorded with its value (Movements).
import { useEffect, useMemo, useRef, useState } from 'react';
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
import InputAdornment from '@mui/material/InputAdornment';
import Menu from '@mui/material/Menu';
import MenuItem from '@mui/material/MenuItem';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import MoreVertIcon from '@mui/icons-material/MoreVert';
import WarehouseOutlinedIcon from '@mui/icons-material/WarehouseOutlined';
import { useMoney } from '../hooks.js';
import { countStock, createStockItem, getPackingSuggestion, listStockMoves, listStockProducts, packStock, setStockCost, takeOutStock, undoPacking, updateStockItem } from '../services/adminService.js';
import { DayTile, ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { admin as look } from '../theme.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { currentStore, storeLabel } from '../site.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { ExportButton } from './ExportMenu.jsx';
import { moveColumns, STOCK_PRODUCT_COLUMNS, stockReport } from './exportColumns.js';
import { choiceName, fieldErrors, KG, per, qtyText, refOfItem, refOfProduct, rupees, StockSelect, stockChoices, todayIndia, useAccountOptions, useStock } from './stockTools.jsx';

const OUT_REASONS = [['sample', 'A sample', 'Given away to try'], ['own_use', 'Own use', 'Used by the shop or at home'], ['damaged', 'Damaged or expired', 'Torn, spoilt or past its date']];

// A figure across the top of the page
function Figure({ label, value, note }) {
  return (
    <Panel sx={{ p: { xs: 2, sm: 2.25 } }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography sx={{ ...look.figure, fontSize: '1.45rem', mt: 0.5 }}>{value}</Typography>
      {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
    </Panel>
  );
}

// The actions of a row, in a menu
function RowMenu({ actions }) {
  const [anchor, setAnchor] = useState(null);
  return (
    <>
      <IconButton size="small" aria-label="More" onClick={(event) => setAnchor(event.currentTarget)}><MoreVertIcon fontSize="small" /></IconButton>
      <Menu anchorEl={anchor} open={!!anchor} onClose={() => setAnchor(null)}>
        {actions.filter(Boolean).map(([label, run]) => <MenuItem key={label} onClick={() => { setAnchor(null); run(); }}>{label}</MenuItem>)}
      </Menu>
    </>
  );
}

// ---- Dialogs ----
function useForm(initial, open) {
  const [form, setForm] = useState(initial);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (open) { setForm(initial); setErrors({}); setError(''); } }, [open]);
  const set = (name) => (event) => {
    setForm((before) => ({ ...before, [name]: event && event.target ? (event.target.type === 'checkbox' ? event.target.checked : event.target.value) : event }));
    setErrors((before) => ({ ...before, [name]: undefined }));
  };
  async function submit(run, done) {
    setBusy(true);
    setError('');
    try {
      const result = await run();
      done(result);
    } catch (err) {
      setErrors(fieldErrors(err));
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  return { form, setForm, set, errors, error, busy, submit };
}

// New loose stock or packing material, or one being renamed
function ItemDialog({ open, item, onClose, onSaved }) {
  const money = useMoney();
  const { form, set, errors, error, busy, submit } = useForm(item
    ? { name: item.name, kind: item.kind, unit: item.unit, low_at: item.low_at ? String(item.unit === KG ? item.low_at / 1000 : item.low_at) : '', active: !!item.active }
    : { name: '', kind: 'loose', unit: KG, stock: '', cost: '', low_at: '', active: true }, open);
  const unit = form.kind === 'loose' ? KG : form.unit;
  const save = (event) => {
    event.preventDefault();
    submit(() => (item ? updateStockItem(item.id, form) : createStockItem({ ...form, unit })), (saved) => {
      notifySuccess(item ? 'Saved' : `${saved.name} added`);
      onSaved();
      onClose();
    });
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={save} noValidate data-stock-item-dialog>
      <DialogTitle>{item ? `Edit ${item.name}` : 'New loose stock or packing material'}</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        <Stack spacing={2} sx={{ pt: 1 }}>
          {!item && (
            <RadioGroup row value={form.kind} onChange={set('kind')}>
              <FormControlLabel value="loose" control={<Radio />} label="Loose stock (bought by the kg, packed here)" />
              <FormControlLabel value="material" control={<Radio />} label="Packing material (pouches, labels, boxes)" />
            </RadioGroup>
          )}
          <TextField name="name" label="Name" value={form.name} onChange={set('name')} required error={!!errors.name}
            helperText={errors.name || (form.kind === 'loose' ? 'e.g. Darmona Premium Tea (loose)' : 'e.g. 250 g stand-up pouch')} />
          {!item && form.kind === 'material' && (
            <TextField select label="Counted in" value={form.unit} onChange={set('unit')}>
              <MenuItem value="pcs">Pieces</MenuItem>
              <MenuItem value={KG}>Kilograms</MenuItem>
            </TextField>
          )}
          {!item && (
            <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
              <TextField label={unit === KG ? 'In stock now (kg)' : 'In stock now'} value={form.stock} onChange={set('stock')} error={!!errors.stock} helperText={errors.stock || 'Leave empty for none'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
              <TextField label={unit === KG ? 'What a kg cost' : 'What each cost'} value={form.cost} onChange={set('cost')} error={!!errors.cost} helperText={errors.cost || 'Before GST, with transport'}
                slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
            </Box>
          )}
          <TextField label={unit === KG ? 'Warn me below (kg)' : 'Warn me below'} value={form.low_at} onChange={set('low_at')} error={!!errors.low_at} helperText={errors.low_at || 'Optional: marked as running low under this'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
          {item && <FormControlLabel control={<Switch checked={form.active} onChange={set('active')} />} label={form.active ? 'In use' : 'Not in use (hidden from the lists to choose from)'} />}
          {item && <Typography variant="body2" color="text.secondary">In stock: {qtyText(item.stock, item.unit)} at {money(item.cost)}{per(item.unit)}. Stock changes through bills, packing and the other actions, so every change is recorded.</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{item ? 'Save' : 'Add'}</Button>
      </DialogActions>
    </Dialog>
  );
}

// Loose stock made into packs, with the packing materials used
function PackDialog({ open, stock, start, onClose, onSaved }) {
  const money = useMoney();
  const loose = useMemo(() => (stock ? stock.items.filter((i) => i.kind === 'loose' && i.active) : []), [stock]);
  const materials = useMemo(() => (stock ? stock.items.filter((i) => i.kind === 'material' && i.active) : []), [stock]);
  const products = useMemo(() => stockChoices(stock, ['product']), [stock]);
  const { form, setForm, set, errors, error, busy, submit } = useForm({ ref: start || '', item_id: '', packs: '', grams_each: '', used: '', materials: [], note: '', day: todayIndia() }, open);
  const [suggested, setSuggested] = useState(null);

  // A pack size chosen: what was done the last time, or the grams in its name
  useEffect(() => {
    if (!open || !form.ref) return;
    let current = true;
    getPackingSuggestion(form.ref).then((s) => {
      if (!current) return;
      setSuggested(s);
      setForm((before) => ({
        ...before,
        grams_each: before.grams_each || (s.grams_each ? String(s.grams_each) : ''),
        item_id: before.item_id || (s.last && loose.some((i) => i.id === s.last.item_id) ? String(s.last.item_id) : (loose.length === 1 ? String(loose[0].id) : '')),
        materials: before.materials.length ? before.materials : (s.last ? s.last.materials.filter((m) => materials.some((x) => x.id === m.item_id)).map((m) => ({ item_id: String(m.item_id), qty: '' })) : []),
      }));
    }).catch(() => setSuggested(null));
    return () => { current = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, form.ref]);

  const item = loose.find((i) => String(i.id) === String(form.item_id));
  const packs = Number(form.packs) || 0;
  const grams = Number(form.grams_each) || 0;
  const usedGrams = form.used ? Math.round(Number(form.used) * 1000) : packs * grams;
  const teaCost = item ? Math.round((usedGrams * item.cost) / 1000) : 0;
  const materialCost = form.materials.reduce((sum, m) => {
    const material = materials.find((x) => String(x.id) === String(m.item_id));
    const qty = m.qty === '' ? packs : Number(m.qty) || 0;
    return sum + (material ? Math.round(material.unit === KG ? (qty * 1000 * material.cost) / 1000 : qty * material.cost) : 0);
  }, 0);
  const setMaterial = (index, field, value) => setForm((before) => ({ ...before, materials: before.materials.map((m, i) => (i === index ? { ...m, [field]: value } : m)) }));

  const save = (event) => {
    event.preventDefault();
    // A material's quantity left empty is one for each pack
    const body = { ...form, materials: form.materials.filter((m) => m.item_id).map((m) => ({ item_id: m.item_id, qty: m.qty === '' ? String(packs) : m.qty })) };
    submit(() => packStock(body), (packing) => {
      notifySuccess(`${packing.packs} packs of ${packing.name}${packing.label ? ` ${packing.label}` : ''} at ${money(packing.cost_each)} each`);
      onSaved();
      onClose();
    });
  };
  const target = products.find((p) => p.ref === form.ref);
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="md" component="form" onSubmit={save} noValidate data-pack-dialog>
      <DialogTitle>Pack loose stock</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        {!loose.length && <Alert severity="info" sx={{ mb: 2 }}>Add the loose stock first (New loose stock or material), or enter the supplier&rsquo;s bill under Purchases.</Alert>}
        <Box sx={{ display: 'grid', gap: 2, pt: 1, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <StockSelect choices={products} value={form.ref} onChange={set('ref')} label="Packed into" error={errors.ref} helperText="The product and pack size made" />
          <TextField select label="Packed from" value={form.item_id} onChange={set('item_id')} error={!!errors.item_id} helperText={errors.item_id || (item ? `${qtyText(item.stock, KG)} in stock at ${money(item.cost)}/kg` : 'The loose stock used')}>
            {loose.map((i) => <MenuItem key={i.id} value={String(i.id)}>{i.name} · {qtyText(i.stock, KG)}</MenuItem>)}
          </TextField>
          <TextField label="Packs made" value={form.packs} onChange={set('packs')} error={!!errors.packs} helperText={errors.packs} slotProps={{ htmlInput: { inputMode: 'numeric' } }} />
          <TextField label="Grams in each pack" value={form.grams_each} onChange={set('grams_each')} error={!!errors.grams_each} helperText={errors.grams_each || (suggested && suggested.last ? 'As the last time' : 'What the pack holds, not its shipping weight')}
            slotProps={{ htmlInput: { inputMode: 'numeric' }, input: { endAdornment: <InputAdornment position="end">g</InputAdornment> } }} />
          <TextField label="Loose stock really used (kg)" value={form.used} onChange={set('used')} error={!!errors.used} placeholder={packs && grams ? String(Number(((packs * grams) / 1000).toFixed(3))) : ''}
            helperText={errors.used || 'Leave empty if nothing was lost. Tea spilt or lost in packing counts in the pack cost.'} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
          <TextField type="date" label="Packed on" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />
        </Box>
        <Typography sx={{ fontWeight: 600, mt: 3, mb: 1 }}>Packing materials used</Typography>
        <Stack spacing={1.5}>
          {form.materials.map((m, index) => (
            <Stack key={index} direction="row" spacing={1.5} sx={{ alignItems: 'flex-start' }}>
              <TextField select label="Material" value={m.item_id} onChange={(event) => setMaterial(index, 'item_id', event.target.value)} sx={{ flex: 2 }} error={!!errors[`materials.${index}`]} helperText={errors[`materials.${index}`]}>
                {materials.map((x) => <MenuItem key={x.id} value={String(x.id)}>{x.name} · {qtyText(x.stock, x.unit)}</MenuItem>)}
              </TextField>
              <TextField label="How many" value={m.qty} onChange={(event) => setMaterial(index, 'qty', event.target.value)} placeholder={packs ? `${packs} (one a pack)` : 'One a pack'} sx={{ flex: 1 }} slotProps={{ htmlInput: { inputMode: 'numeric' }, inputLabel: { shrink: true } }} />
              <IconButton aria-label="Remove" onClick={() => setForm((before) => ({ ...before, materials: before.materials.filter((_, i) => i !== index) }))} sx={{ mt: 1 }}><DeleteOutlinedIcon /></IconButton>
            </Stack>
          ))}
          <Box>
            <Button size="small" startIcon={<AddIcon />} disabled={!materials.length} onClick={() => setForm((before) => ({ ...before, materials: [...before.materials, { item_id: materials.length === 1 ? String(materials[0].id) : '', qty: '' }] }))}>Add a material</Button>
            {!materials.length && <Typography variant="caption" color="text.secondary" sx={{ ml: 1 }}>Add pouches and labels as packing materials to count them in the pack cost.</Typography>}
          </Box>
        </Stack>
        <TextField label="Note" value={form.note} onChange={set('note')} fullWidth sx={{ mt: 2.5 }} placeholder="Optional, e.g. batch number" />
        {packs > 0 && item && (
          <Alert severity="info" icon={false} sx={{ mt: 2.5 }} data-pack-cost>
            {qtyText(usedGrams, KG)} of {item.name} ({money(teaCost)}){materialCost ? ` + materials (${money(materialCost)})` : ''} → {packs} packs of {choiceName(target)} at <b>{money(Math.round((teaCost + materialCost) / packs))}</b> each
            {target && target.price ? ` (sold at ${money(target.price)})` : ''}
          </Alert>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy || !loose.length}>Pack</Button>
      </DialogActions>
    </Dialog>
  );
}

// Taken out without being sold
function TakeOutDialog({ open, choice, onClose, onSaved }) {
  const money = useMoney();
  const { form, set, errors, error, busy, submit } = useForm({ reason: 'sample', qty: '', note: '', day: todayIndia() }, open);
  if (!choice) return null;
  const save = (event) => {
    event.preventDefault();
    submit(() => takeOutStock({ ...form, ref: choice.ref }), (moved) => {
      notifySuccess(`${qtyText(-moved.qty, moved.unit, choice.kind === 'product' ? 'packs' : 'pcs')} taken out (${money(-moved.value)})`);
      onSaved();
      onClose();
    });
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" component="form" onSubmit={save} noValidate data-take-out-dialog>
      <DialogTitle>Take out {choiceName(choice)}</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>{qtyText(choice.stock, choice.unit, choice.kind === 'product' ? 'packs' : 'pcs')} in stock. It goes out at its cost ({money(choice.cost)}{per(choice.unit)}), which the accounts count as a cost.</Typography>
        <RadioGroup value={form.reason} onChange={set('reason')}>
          {OUT_REASONS.map(([key, label, help]) => <FormControlLabel key={key} value={key} control={<Radio />} label={<span>{label} <Typography component="span" variant="body2" color="text.secondary">· {help}</Typography></span>} />)}
        </RadioGroup>
        <Stack spacing={2} sx={{ mt: 1.5 }}>
          <TextField label={choice.unit === KG ? 'How much (kg)' : 'How many'} value={form.qty} onChange={set('qty')} error={!!errors.qty} helperText={errors.qty} autoFocus slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
          <TextField label="Note" value={form.note} onChange={set('note')} placeholder="Optional, e.g. who it was for" />
          <TextField type="date" label="Day" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>Take out</Button>
      </DialogActions>
    </Dialog>
  );
}

// What is really there, after counting
function CountDialog({ open, choice, onClose, onSaved }) {
  const { form, set, errors, error, busy, submit } = useForm({ counted: '', note: '', day: todayIndia() }, open);
  if (!choice) return null;
  const save = (event) => {
    event.preventDefault();
    submit(() => countStock({ ...form, ref: choice.ref }), (moved) => {
      notifySuccess(moved.unchanged ? 'The count matches' : `Corrected by ${moved.qty > 0 ? '+' : ''}${qtyText(moved.qty, moved.unit, choice.kind === 'product' ? 'packs' : 'pcs')}`);
      onSaved();
      onClose();
    });
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" component="form" onSubmit={save} noValidate data-count-dialog>
      <DialogTitle>Count {choiceName(choice)}</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>The records say {qtyText(choice.stock, choice.unit, choice.kind === 'product' ? 'packs' : 'pcs')}. Type what is really there: the difference is recorded as a count correction.</Typography>
        <Stack spacing={2}>
          <TextField label={choice.unit === KG ? 'Counted (kg)' : 'Counted'} value={form.counted} onChange={set('counted')} error={!!errors.counted} helperText={errors.counted} autoFocus slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
          <TextField label="Note" value={form.note} onChange={set('note')} placeholder="Optional, e.g. monthly count" />
          <TextField type="date" label="Day" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>Save count</Button>
      </DialogActions>
    </Dialog>
  );
}

// The cost of stock from before costs were kept
function CostDialog({ open, choice, onClose, onSaved }) {
  const { form, set, errors, error, busy, submit } = useForm({ cost: choice && choice.cost ? rupees(choice.cost) : '' }, open);
  if (!choice) return null;
  const save = (event) => {
    event.preventDefault();
    submit(() => setStockCost(choice.ref, form.cost), () => {
      notifySuccess('Cost saved');
      onSaved();
      onClose();
    });
  };
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="xs" component="form" onSubmit={save} noValidate data-cost-dialog>
      <DialogTitle>What {choiceName(choice)} cost</DialogTitle>
      <DialogContent>
        {error && !Object.keys(errors).length && <ErrorAlert>{error}</ErrorAlert>}
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>For stock that was there before costs were kept. Packing and bills keep the cost up to date after this.</Typography>
        <TextField label={choice.unit === KG ? 'Cost per kg' : 'Cost of each'} value={form.cost} onChange={set('cost')} error={!!errors.cost} helperText={errors.cost || 'Before GST'} autoFocus fullWidth
          slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---- The tabs ----
// The list is searched by the server, a page at a time, and asked for again when the stock changes
function ProductsTab({ stock, open, showMoves }) {
  const money = useMoney();
  const table = useServerTable(listStockProducts, { pageSize: 25 });
  const { reload } = table;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) { first.current = false; return; }
    reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stock]);
  if (!stock.products.length) return <AdminEmpty title="No products of the shop's own yet" text="The shop's own products are added in the seller panel with the house account. Sellers' products are their own stock." />;
  if (table.error && !table.rows) return <ErrorAlert>{table.error.message}</ErrorAlert>;
  if (!table.rows) return <Loading />;
  return (
    <TablePanel>
      <TableToolbar {...table.search} placeholder="Search by name, pack size, SKU or barcode…" download={async () => ({ title: 'Packed products in stock', columns: STOCK_PRODUCT_COLUMNS, rows: await table.everyRow() })} />
      {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
      <Table size="small" sx={{ display: table.total ? 'table' : 'none' }}>
        <TableHead><TableRow><TableCell>Product</TableCell><TableCell align="right">In stock</TableCell><TableCell align="right">Cost each</TableCell><TableCell align="right">Value</TableCell><TableCell align="right">Sold at</TableCell><TableCell align="right">Margin</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>
          {table.rows.map((p) => {
            const ref = refOfProduct(p);
            const choice = { ref, kind: 'product', name: p.name, label: p.label, unit: 'pcs', stock: p.stock, cost: p.cost };
            const margin = p.cost && p.price ? Math.round(((p.price - p.cost) / p.price) * 100) : null;
            return (
              <TableRow key={ref} hover data-stock-product={ref}>
                <TableCell><Typography sx={{ fontWeight: 600 }}>{p.name}</Typography><Typography variant="body2" color="text.secondary">{p.label}{!p.active ? ' · switched off' : ''}</Typography></TableCell>
                <TableCell align="right"><Typography sx={{ fontWeight: 600, color: p.stock < 1 ? 'error.main' : p.stock <= 5 ? 'warning.dark' : undefined }}>{p.stock}</Typography></TableCell>
                <TableCell align="right">{p.cost ? money(p.cost) : (p.stock > 0 ? <Chip size="small" color="warning" variant="outlined" label="No cost" onClick={() => open('cost', choice)} /> : '—')}</TableCell>
                <TableCell align="right">{p.value ? money(p.value) : '—'}</TableCell>
                <TableCell align="right">{money(p.price)}</TableCell>
                <TableCell align="right">{margin === null ? '—' : <Typography variant="body2" sx={{ fontWeight: 600, color: margin < 15 ? 'error.main' : 'success.dark' }}>{margin}%</Typography>}</TableCell>
                <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                  <RowMenu actions={[
                    ['Pack more', () => open('pack', ref)],
                    p.stock > 0 && ['Take out (sample, own use, damaged)', () => open('out', choice)],
                    ['Correct the count', () => open('count', choice)],
                    ['Set its cost', () => open('cost', choice)],
                    ['Movements', () => showMoves(ref, choiceName(choice))],
                  ]} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
      <Pager {...table.pager} />
    </TablePanel>
  );
}

function ItemsTab({ stock, open, showMoves }) {
  const money = useMoney();
  const rows = stock.items;
  if (!rows.length) {
    return <AdminEmpty icon={<WarehouseOutlinedIcon />} title="No loose stock or materials yet" text="Add the loose tea you pack (by the kg) and the pouches and labels you pack it in. Or enter a supplier's bill under Purchases." action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => open('item', null)}>New loose stock or material</Button>} />;
  }
  return (
    <TablePanel>
      <Table size="small">
        <TableHead><TableRow><TableCell>Name</TableCell><TableCell>Kind</TableCell><TableCell align="right">In stock</TableCell><TableCell align="right">Average cost</TableCell><TableCell align="right">Value</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>
          {rows.map((item) => {
            const choice = { ref: refOfItem(item), kind: item.kind, name: item.name, label: '', unit: item.unit, stock: item.stock, cost: item.cost };
            const low = item.low_at !== null && item.stock < item.low_at;
            return (
              <TableRow key={item.id} hover data-stock-item={item.id} sx={{ opacity: item.active ? 1 : 0.55 }}>
                <TableCell><Typography sx={{ fontWeight: 600 }}>{item.name}</Typography>{!item.active && <Typography variant="body2" color="text.secondary">Not in use</Typography>}</TableCell>
                <TableCell>{item.kind === 'loose' ? 'Loose stock' : 'Packing material'}</TableCell>
                <TableCell align="right">
                  <Typography sx={{ fontWeight: 600, color: item.stock <= 0 ? 'error.main' : low ? 'warning.dark' : undefined }}>{qtyText(item.stock, item.unit)}</Typography>
                  {low && <Typography variant="caption" sx={{ color: 'warning.dark' }}>Running low</Typography>}
                </TableCell>
                <TableCell align="right">{item.cost ? `${money(item.cost)}${per(item.unit)}` : '—'}</TableCell>
                <TableCell align="right">{item.value ? money(item.value) : '—'}</TableCell>
                <TableCell align="right">
                  <RowMenu actions={[
                    item.kind === 'loose' && ['Pack', () => open('pack', '')],
                    item.stock > 0 && ['Take out (sample, own use, damaged)', () => open('out', choice)],
                    ['Correct the count', () => open('count', choice)],
                    !item.stock && ['Set its cost', () => open('cost', choice)],
                    ['Rename, warning, in use', () => open('item', item)],
                    ['Movements', () => showMoves(choice.ref, item.name)],
                  ]} />
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TablePanel>
  );
}

function PackingsTab({ stock, reload }) {
  const money = useMoney();
  const rows = stock.packings;
  async function undo(packing) {
    if (!await confirmAction({ title: 'Undo this packing?', text: `The ${packing.packs} packs go back out of stock, and the ${qtyText(packing.used, KG)} of ${packing.item_name} and the materials come back.`, confirmText: 'Undo packing' })) return;
    try {
      await undoPacking(packing.id);
      notifySuccess('Packing undone');
      reload();
    } catch (err) {
      notifyError(err.message);
    }
  }
  if (!rows.length) return <AdminEmpty title="Nothing packed yet" text="Packing turns loose stock into the packs sold, and works out what each pack cost." />;
  return (
    <TablePanel>
      <Table size="small">
        <TableHead><TableRow><TableCell>Day</TableCell><TableCell>Packed</TableCell><TableCell>From</TableCell><TableCell align="right">Cost each</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>
          {rows.map((p) => (
            <TableRow key={p.id} hover data-packing={p.id}>
              <TableCell><DayTile day={p.day} /></TableCell>
              <TableCell><Typography sx={{ fontWeight: 600 }}>{p.packs} × {p.name}{p.label ? ` ${p.label}` : ''}</Typography>{p.note && <Typography variant="body2" color="text.secondary">{p.note}</Typography>}</TableCell>
              <TableCell>
                {qtyText(p.used, KG)} {p.item_name}{p.used > p.packs * p.grams_each ? ` (${qtyText(p.used - p.packs * p.grams_each, KG)} lost)` : ''}
                {p.materials.length > 0 && <Typography variant="body2" color="text.secondary">{p.materials.map((m) => `${m.qty} ${m.name}`).join(', ')}</Typography>}
              </TableCell>
              <TableCell align="right">{money(p.cost_each)}</TableCell>
              <TableCell align="right"><Tooltip title="Undo"><IconButton size="small" aria-label="Undo packing" onClick={() => undo(p)}><DeleteOutlinedIcon fontSize="small" /></IconButton></Tooltip></TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TablePanel>
  );
}

function MovesTab({ types, item, clearItem }) {
  const money = useMoney();
  const [type, setType] = useState('');
  const period = usePeriod('all');
  const table = useServerTable(listStockMoves, { filters: { type, item: item ? item.ref : '', from: period.from, to: period.to }, pageSize: 25 });
  return (
    <>
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!table.rows ? (!table.error && <Loading />) : table.all === 0 ? <AdminEmpty title="No movements yet" text="Bills, packing, sales and everything else that moves stock is listed here." /> : (
        <TablePanel>
          <TableToolbar {...table.search} dates={<PeriodFilter period={period} />} placeholder="Search by name, bill or order number, note…"
            download={async () => ({ title: item ? `Stock movements of ${item.name}` : 'Stock movements', subtitle: [type && types ? `Kind: ${types[type] || type}` : '', period.label].filter(Boolean).join(' · ') || undefined, columns: moveColumns(types), rows: await table.everyRow() })}>
            {item && <Chip label={`Only ${item.name}`} onDelete={clearItem} sx={{ alignSelf: 'center' }} data-moves-item />}
            <TextField select size="small" label="Kind" value={type} onChange={(event) => setType(event.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Every kind</MenuItem>
              {Object.entries(types || {}).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setType(''); clearItem(); period.setKey('all'); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>Day</TableCell><TableCell>What</TableCell><TableCell>Kind</TableCell><TableCell align="right">In / out</TableCell><TableCell align="right">Value</TableCell><TableCell align="right">Left</TableCell><TableCell>Reference</TableCell></TableRow></TableHead>
            <TableBody>
              {table.rows.map((m) => {
                const word = m.item.kind === 'product' ? 'packs' : 'pcs';
                return (
                  <TableRow key={m.id} hover data-move={m.type}>
                    <TableCell><DayTile day={m.day} /></TableCell>
                    <TableCell><Typography variant="body2" sx={{ fontWeight: 600 }}>{m.name}{m.label ? ` · ${m.label}` : ''}</Typography>{m.note && <Typography variant="caption" color="text.secondary">{m.note}</Typography>}</TableCell>
                    <TableCell>{(types && types[m.type]) || m.type}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600, color: m.qty > 0 ? 'success.dark' : m.qty < 0 ? 'error.main' : undefined }}>{m.qty > 0 ? '+' : m.qty < 0 ? '−' : ''}{qtyText(Math.abs(m.qty), m.unit, word)}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{m.value ? `${m.value < 0 ? '−' : ''}${money(Math.abs(m.value))}` : '—'}</TableCell>
                    <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{qtyText(m.balance, m.unit, word)}</TableCell>
                    <TableCell><Typography variant="body2">{m.ref_no || '—'}</Typography>{m.by && <Typography variant="caption" color="text.secondary">{m.by}</Typography>}</TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

// ---- The page ----
export default function Stock() {
  const money = useMoney();
  const options = useAccountOptions();
  const { data: stock, error, reload } = useStock();
  const [tab, setTab] = useState('products');
  const [dialog, setDialog] = useState(null); // { kind: 'pack' | 'item' | 'out' | 'count' | 'cost', value }
  const [movesOf, setMovesOf] = useState(null);
  const open = (kind, value) => setDialog({ kind, value });
  const close = () => setDialog(null);
  const showMoves = (ref, name) => { setMovesOf({ ref, name }); setTab('moves'); };

  if (error && !stock) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!stock) return <Loading />;
  const lowItems = stock.items.filter((i) => i.active && i.low_at !== null && i.stock < i.low_at).length;
  const noCost = stock.products.filter((p) => p.stock > 0 && !p.cost).length;
  return (
    <>
      <PageHeader title="Stock" subtitle={`What ${storeLabel(currentStore())} has, what it cost, and every movement in and out.`}
        action={(
          <Stack direction="row" spacing={1}>
            <ExportButton report={async () => stockReport(stock)} />
            <Button variant="outlined" startIcon={<AddIcon />} onClick={() => open('item', null)}>Loose stock or material</Button>
            <Button variant="contained" onClick={() => open('pack', '')} data-open-pack>Pack</Button>
          </Stack>
        )} />
      <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, mb: 2.5 }} data-stock-worth>
        <Figure label="Stock value" value={money(stock.worth.total)} note="At what it cost" />
        <Figure label="Packed products" value={money(stock.worth.products)} />
        <Figure label="Loose stock" value={money(stock.worth.loose)} note={lowItems ? `${lowItems} running low` : undefined} />
        <Figure label="Packing materials" value={money(stock.worth.materials)} />
      </Box>
      {noCost > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }} data-no-cost>
          {noCost} product{noCost === 1 ? ' has' : 's have'} stock without a cost (stock from before costs were kept). Set their cost from the product&rsquo;s menu, so the profit is right. Packing and bills keep costs up to date from now on.
        </Alert>
      )}
      <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }} variant="scrollable" allowScrollButtonsMobile>
        <Tab value="products" label="Packed products" />
        <Tab value="items" label="Loose stock and materials" />
        <Tab value="packing" label="Packing" />
        <Tab value="moves" label="Movements" />
      </Tabs>
      {tab === 'products' && <ProductsTab stock={stock} open={open} showMoves={showMoves} />}
      {tab === 'items' && <ItemsTab stock={stock} open={open} showMoves={showMoves} />}
      {tab === 'packing' && <PackingsTab stock={stock} reload={reload} />}
      {tab === 'moves' && <MovesTab types={options && options.types} item={movesOf} clearItem={() => setMovesOf(null)} />}

      <PackDialog open={dialog?.kind === 'pack'} stock={stock} start={dialog?.kind === 'pack' ? dialog.value : ''} onClose={close} onSaved={reload} />
      <ItemDialog open={dialog?.kind === 'item'} item={dialog?.kind === 'item' ? dialog.value : null} onClose={close} onSaved={reload} />
      <TakeOutDialog open={dialog?.kind === 'out'} choice={dialog?.kind === 'out' ? dialog.value : null} onClose={close} onSaved={reload} />
      <CountDialog open={dialog?.kind === 'count'} choice={dialog?.kind === 'count' ? dialog.value : null} onClose={close} onSaved={reload} />
      <CostDialog open={dialog?.kind === 'cost'} choice={dialog?.kind === 'cost' ? dialog.value : null} onClose={close} onSaved={reload} />
    </>
  );
}
