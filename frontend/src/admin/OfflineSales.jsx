// Sales outside the website: at the counter (in person, by phone or WhatsApp) and wholesale (to
// shops and distributors, loose stock by the kg too). Their goods leave stock at what they cost,
// so the accounts know the profit; what a buyer still owes is kept until they pay.
import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import FormControlLabel from '@mui/material/FormControlLabel';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import PointOfSaleOutlinedIcon from '@mui/icons-material/PointOfSaleOutlined';
import ReceiptLongOutlinedIcon from '@mui/icons-material/ReceiptLongOutlined';
import { useMoney } from '../hooks.js';
import { createSale, deleteSale, getSale, listSales, paySale } from '../services/adminService.js';
import { DayTile, ErrorAlert, Loading, PageHeader, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { saleColumns } from './exportColumns.js';
import { fieldErrors, KG, linesText, MethodSelect, PaidChip, per, qtyText, rupees, StockSelect, stockChoices, todayIndia, useAccountOptions, useStock } from './stockTools.jsx';
import { PaymentForm, Payments } from './Purchases.jsx';
import CourierOrder from './CourierOrder.jsx';

const BLANK_LINE = { ref: '', qty: '', price: '', gst_rate: '' };
const KINDS = { counter: 'Counter', wholesale: 'Wholesale' };

// ---- A new sale ----
function SaleDialog({ open, onClose, onSaved }) {
  const money = useMoney();
  const options = useAccountOptions();
  const { data: stock, reload: reloadStock } = useStock();
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!open) return;
    setForm({ kind: 'counter', buyer_name: '', buyer_phone: '', buyer_gstin: '', buyer_address: '', inclusive: options ? options.tax.inclusive : true, lines: [{ ...BLANK_LINE }], paid_in_full: true, paid_now: '', method: 'cash', day: todayIndia(), note: '' });
    setErrors({});
    reloadStock();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  const choices = useMemo(() => stockChoices(stock, form && form.kind === 'wholesale' ? ['product', 'loose'] : ['product']), [stock, form && form.kind]);
  if (!form) return null;

  const defaultRate = (choice) => {
    if (!options || !options.tax.enabled) return 0;
    return choice && choice.tax_rate !== null && choice.tax_rate !== undefined ? choice.tax_rate : options.tax.rate;
  };
  const set = (name) => (value) => { setForm((f) => ({ ...f, [name]: value && value.target ? (value.target.type === 'checkbox' ? value.target.checked : value.target.value) : value })); setErrors((e) => ({ ...e, [name]: undefined })); };
  const setLine = (index, field, value) => {
    setForm((f) => ({
      ...f,
      lines: f.lines.map((l, i) => {
        if (i !== index) return l;
        const next = { ...l, [field]: value };
        // A product chosen: its price to start with
        if (field === 'ref') {
          const choice = choices.find((c) => c.ref === value);
          next.price = choice && choice.price ? rupees(choice.price) : '';
        }
        return next;
      }),
    }));
    setErrors((e) => ({ ...e, [`lines.${index}`]: undefined, lines: undefined }));
  };
  const priced = form.lines.map((line) => {
    const choice = choices.find((c) => c.ref === line.ref);
    const gross = Math.round((Number(line.qty) || 0) * (Number(line.price) || 0) * 100);
    const rate = line.gst_rate === '' ? defaultRate(choice) : Number(line.gst_rate) || 0;
    const gst = rate ? Math.round(form.inclusive ? (gross * rate) / (100 + rate) : (gross * rate) / 100) : 0;
    return { choice, gross, rate, gst, amount: form.inclusive ? gross - gst : gross };
  });
  const amount = priced.reduce((t, p) => t + p.amount, 0);
  const gst = priced.reduce((t, p) => t + p.gst, 0);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const body = { ...form, inclusive: form.inclusive ? '1' : '0' };
      // A counter sale paid in full needs no amount; otherwise what was paid (none: on credit)
      if (form.kind === 'counter' && form.paid_in_full) body.paid_now = '';
      else body.on_credit = true;
      const sale = await createSale(body);
      notifySuccess(`${sale.no} saved: ${money(sale.total)}`);
      onSaved();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }

  const wholesale = form.kind === 'wholesale';
  // By courier: an order for one of the shop's customers, sent to them (CourierOrder.jsx), which
  // then goes through Orders like a website order
  const courier = form.kind === 'courier';
  const kinds = (
    <ToggleButtonGroup exclusive value={form.kind} onChange={(_, kind) => kind && setForm((f) => ({ ...f, kind, lines: [{ ...BLANK_LINE }] }))} sx={{ mb: 2, flexWrap: 'wrap' }}>
      <ToggleButton value="counter" data-kind="counter">Counter (in person, phone, WhatsApp)</ToggleButton>
      <ToggleButton value="wholesale" data-kind="wholesale">Wholesale</ToggleButton>
      <ToggleButton value="courier" data-kind="courier">By courier (sent to the customer)</ToggleButton>
    </ToggleButtonGroup>
  );
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg" component="form" onSubmit={(event) => (courier ? event.preventDefault() : save(event))} noValidate data-sale-dialog>
      <DialogTitle>{courier ? 'New order by courier' : 'New sale'}</DialogTitle>
      {courier ? <CourierOrder kinds={kinds} onClose={onClose} /> : (<>
      <DialogContent>
        {kinds}
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr 1fr' } }}>
          <TextField label={wholesale ? 'Buyer' : 'Customer (optional)'} value={form.buyer_name} onChange={set('buyer_name')} required={wholesale} error={!!errors.buyer_name} helperText={errors.buyer_name} />
          <TextField label="Phone" value={form.buyer_phone} onChange={set('buyer_phone')} />
          {wholesale ? <TextField label="Buyer's GSTIN" value={form.buyer_gstin} onChange={set('buyer_gstin')} error={!!errors.buyer_gstin} helperText={errors.buyer_gstin || 'Optional'} />
            : <TextField type="date" label="Day" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />}
          {wholesale && <TextField label="Buyer's address" value={form.buyer_address} onChange={set('buyer_address')} sx={{ gridColumn: { sm: '1 / 3' } }} />}
          {wholesale && <TextField type="date" label="Day" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />}
        </Box>

        <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', mt: 3, mb: 1 }}>
          <Typography sx={{ fontWeight: 600 }}>What was sold</Typography>
          <FormControlLabel control={<Switch checked={!!form.inclusive} onChange={set('inclusive')} />} label="Prices include GST" />
        </Stack>
        {errors.lines && <Alert severity="error" sx={{ mb: 1.5 }}>{errors.lines}</Alert>}
        <Stack spacing={1.5}>
          {form.lines.map((line, index) => {
            const { choice, gross, rate } = priced[index];
            return (
              <Stack key={index} direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'flex-start' } }} data-sale-line={index}>
                <StockSelect choices={choices} value={line.ref} onChange={(value) => setLine(index, 'ref', value)} label="Item" sx={{ flex: 3 }} error={errors[`lines.${index}`]} />
                <TextField label={choice && choice.unit === KG ? 'Kg' : 'Quantity'} value={line.qty} onChange={(e) => setLine(index, 'qty', e.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                <TextField label={choice && choice.unit === KG ? 'Price per kg' : 'Price each'} value={line.price} onChange={(e) => setLine(index, 'price', e.target.value)} sx={{ flex: 1.2 }}
                  slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
                <TextField label="GST" value={line.gst_rate} onChange={(e) => setLine(index, 'gst_rate', e.target.value)} placeholder={String(rate)} sx={{ flex: 0.7 }}
                  slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">%</InputAdornment> } }} />
                <Typography sx={{ flex: 1, pt: { md: 2 }, textAlign: { md: 'right' }, fontWeight: 600 }}>{gross ? money(gross) : ''}</Typography>
                <IconButton aria-label="Remove line" disabled={form.lines.length === 1} onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, i) => i !== index) }))} sx={{ mt: { md: 1 } }}><DeleteOutlinedIcon /></IconButton>
              </Stack>
            );
          })}
        </Stack>
        <Button size="small" startIcon={<AddIcon />} sx={{ mt: 1 }} onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, { ...BLANK_LINE }] }))}>Add a line</Button>
        {wholesale && <Typography variant="caption" color="text.secondary" component="p">Loose stock can be sold by the kg wholesale.</Typography>}

        <Divider sx={{ my: 2.5 }} />
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <Stack spacing={2}>
            {form.kind === 'counter' && <FormControlLabel control={<Switch checked={!!form.paid_in_full} onChange={set('paid_in_full')} />} label="Paid in full now" />}
            {(wholesale || !form.paid_in_full) && (
              <TextField label="Paid now" value={form.paid_now} onChange={set('paid_now')} error={!!errors.paid_now} helperText={errors.paid_now || 'Leave empty if nothing is paid yet (on credit)'}
                slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
            )}
            <MethodSelect methods={options && options.methods} value={form.method} onChange={set('method')} label="Paid by" />
            <TextField label="Note" value={form.note} onChange={set('note')} placeholder="Optional" />
          </Stack>
          <Box sx={{ bgcolor: 'action.hover', borderRadius: 2, p: 2 }} data-sale-totals>
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}><Typography color="text.secondary">Before GST</Typography><Typography>{money(amount)}</Typography></Stack>
            <Stack direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}><Typography color="text.secondary">GST</Typography><Typography>{money(gst)}</Typography></Stack>
            <Divider sx={{ my: 1 }} />
            <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography sx={{ fontWeight: 700 }}>Total</Typography><Typography sx={{ fontWeight: 700 }}>{money(amount + gst)}</Typography></Stack>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>Save sale</Button>
      </DialogActions>
      </>)}
    </Dialog>
  );
}

// ---- A sale: what it held, what it made, its payments ----
function SaleView({ id, onClose, onChanged }) {
  const money = useMoney();
  const options = useAccountOptions();
  const [sale, setSale] = useState(null);
  useEffect(() => {
    setSale(null);
    if (id) getSale(id).then(setSale).catch((err) => notifyError(err.message));
  }, [id]);
  if (!id) return null;

  async function remove() {
    if (!await confirmAction({ title: `Delete ${sale.no}?`, text: 'Its goods go back into stock. Use this for a sale entered by mistake, or goods brought back.', confirmText: 'Delete sale' })) return;
    try {
      await deleteSale(sale.id);
      notifySuccess('Sale deleted');
      onChanged();
      onClose();
    } catch (err) {
      notifyError(err.message);
    }
  }
  const cost = sale ? sale.lines.reduce((t, l) => t + l.cost, 0) : 0;
  return (
    <Dialog open={!!id} onClose={onClose} fullWidth maxWidth="md" data-sale-view>
      {!sale ? <DialogContent><Loading /></DialogContent> : (
        <>
          <DialogTitle>
            {sale.no} · {KINDS[sale.kind]}{sale.buyer.name ? ` to ${sale.buyer.name}` : ''}
            <Typography color="text.secondary">{sale.day}{sale.buyer.phone ? ` · ${sale.buyer.phone}` : ''}{sale.buyer.gstin ? ` · GSTIN ${sale.buyer.gstin}` : ''}</Typography>
          </DialogTitle>
          <DialogContent>
            <TablePanel>
              <Table size="small">
                <TableHead><TableRow><TableCell>Item</TableCell><TableCell align="right">Quantity</TableCell><TableCell align="right">Price</TableCell><TableCell align="right">Before GST</TableCell><TableCell align="right">GST</TableCell><TableCell align="right">Cost</TableCell></TableRow></TableHead>
                <TableBody>
                  {sale.lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell>{l.name}{l.label ? ` · ${l.label}` : ''}</TableCell>
                      <TableCell align="right">{qtyText(l.qty, l.unit, 'packs')}</TableCell>
                      <TableCell align="right">{money(l.price)}{per(l.unit)}</TableCell>
                      <TableCell align="right">{money(l.amount)}</TableCell>
                      <TableCell align="right">{l.gst ? `${money(l.gst)} (${l.gst_rate}%)` : '—'}</TableCell>
                      <TableCell align="right">{money(l.cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TablePanel>
            <Box sx={{ display: 'grid', gap: 3, mt: 2.5, gridTemplateColumns: { sm: '1fr 1fr' } }}>
              <Box>
                {[['Before GST', sale.amount], ['GST', sale.gst], ['Total', sale.total]].map(([label, value]) => (
                  <Stack key={label} direction="row" sx={{ justifyContent: 'space-between' }}><Typography color={label === 'Total' ? undefined : 'text.secondary'} sx={{ fontWeight: label === 'Total' ? 700 : 400 }}>{label}</Typography><Typography sx={{ fontWeight: label === 'Total' ? 700 : 400 }}>{money(value)}</Typography></Stack>
                ))}
                <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 1 }}><Typography color="text.secondary">Goods cost</Typography><Typography>{money(cost)}</Typography></Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography sx={{ fontWeight: 600 }}>Profit on it</Typography><Typography sx={{ fontWeight: 600, color: sale.amount - cost >= 0 ? 'success.dark' : 'error.main' }}>{money(sale.amount - cost)}</Typography></Stack>
                {sale.note && <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>{sale.note}</Typography>}
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 600, mb: 1 }}>Payments</Typography>
                <Payments payments={sale.payments} methods={options && options.methods} money={money} />
                {sale.total > sale.paid && <Typography sx={{ fontWeight: 700, mt: 1, color: 'error.main' }}>Still owed: {money(sale.total - sale.paid)}</Typography>}
              </Box>
            </Box>
            {sale.total > sale.paid && (
              <Box sx={{ mt: 2.5 }}>
                <PaymentForm due={sale.total - sale.paid} label="Record payment received" onPay={async (payment) => { const saved = await paySale(sale.id, payment); setSale(saved); notifySuccess('Payment recorded'); onChanged(); }} />
              </Box>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
            <Button color="error" startIcon={<DeleteOutlinedIcon />} onClick={remove}>Delete sale</Button>
            <Stack direction="row" spacing={1}>
              <Button variant="outlined" component="a" href={`/sales/${sale.id}/invoice`} target="_blank" rel="noreferrer" startIcon={<ReceiptLongOutlinedIcon />} data-sale-invoice>Invoice</Button>
              <Button onClick={onClose}>Close</Button>
            </Stack>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

export default function OfflineSales() {
  const money = useMoney();
  const options = useAccountOptions();
  const [kind, setKind] = useState('');
  const [state, setState] = useState('');
  const [version, setVersion] = useState(0);
  const [creating, setCreating] = useState(false);
  const [viewing, setViewing] = useState(null);
  const period = usePeriod('all');
  const table = useServerTable(listSales, { filters: { kind, state, from: period.from, to: period.to, v: version }, pageSize: 25 });
  const changed = () => setVersion((n) => n + 1);
  return (
    <>
      <PageHeader title="Offline sales" subtitle="Sold at the counter, by phone or WhatsApp, and wholesale: out of stock at its cost, with what buyers still owe."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setCreating(true)} data-new-sale>New sale</Button>} />
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!table.rows ? (!table.error && <Loading />) : table.all === 0 ? (
        <AdminEmpty icon={<PointOfSaleOutlinedIcon />} title="No offline sales yet" text="Record what is sold outside the website, so stock and profit stay right." />
      ) : (
        <TablePanel>
          <TableToolbar {...table.search} dates={<PeriodFilter period={period} />} placeholder="Search by number, buyer, item…"
            download={async () => ({ title: 'Offline sales', subtitle: [kind === 'counter' ? 'Counter' : kind === 'wholesale' ? 'Wholesale' : '', state === 'due' ? 'Still owed' : state === 'paid' ? 'Paid' : '', period.label].filter(Boolean).join(' · ') || undefined, columns: saleColumns(options && options.methods), rows: await table.everyRow() })}>
            <TextField select size="small" label="Kind" value={kind} onChange={(e) => setKind(e.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Every sale</MenuItem>
              <MenuItem value="counter">Counter</MenuItem>
              <MenuItem value="wholesale">Wholesale</MenuItem>
            </TextField>
            <TextField select size="small" label="Paid" value={state} onChange={(e) => setState(e.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Paid or not</MenuItem>
              <MenuItem value="due">Still owed</MenuItem>
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setKind(''); setState(''); period.setKey('all'); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>Day</TableCell><TableCell>Sale</TableCell><TableCell>Buyer</TableCell><TableCell>Items</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Paid</TableCell></TableRow></TableHead>
            <TableBody>
              {table.rows.map((s) => (
                <TableRow key={s.id} hover onClick={() => setViewing(s.id)} sx={{ cursor: 'pointer' }} data-sale-row={s.no}>
                  <TableCell><DayTile day={s.day} /></TableCell>
                  <TableCell><Typography sx={{ fontWeight: 600 }}>{s.no}</Typography><Typography variant="caption" color="text.secondary">{KINDS[s.kind]}</Typography></TableCell>
                  <TableCell>{s.buyer.name || '—'}</TableCell>
                  <TableCell><Typography variant="body2" color="text.secondary">{linesText(s.lines)}</Typography></TableCell>
                  <TableCell align="right">{money(s.total)}</TableCell>
                  <TableCell align="right"><PaidChip record={s} money={money} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
      <SaleDialog open={creating} onClose={() => setCreating(false)} onSaved={changed} />
      <SaleView id={viewing} onClose={() => setViewing(null)} onChanged={changed} />
    </>
  );
}
