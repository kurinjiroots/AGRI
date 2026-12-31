// Purchases: suppliers' bills. What comes in on a bill goes into stock at what it cost (with its
// share of transport and other charges); what has been paid of it, and what is still owed.
import { useEffect, useMemo, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import LocalMallOutlinedIcon from '@mui/icons-material/LocalMallOutlined';
import { useMoney } from '../hooks.js';
import { createPurchase, createSupplier, deletePurchase, getPurchase, listPurchases, listSuppliers, payPurchase, updatePurchase, updateSupplier } from '../services/adminService.js';
import { DayTile, ErrorAlert, Loading, PageHeader, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { ExportButton } from './ExportMenu.jsx';
import { billColumns, SUPPLIER_COLUMNS } from './exportColumns.js';
import { fieldErrors, KG, linesText, MethodSelect, PaidChip, per, qtyText, rupees, StockSelect, stockChoices, todayIndia, useAccountOptions, useStock } from './stockTools.jsx';

const BLANK_LINE = { ref: '', qty: '', rate: '', gst_rate: '' };
// A line's amount in paise, from what is typed: kg or pieces, and rupees per kg or each
const amountOf = (qty, rate) => Math.round(qty * rate * 100);

// ---- A supplier ----
function SupplierDialog({ open, supplier, onClose, onSaved }) {
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (open) { setForm(supplier ? { ...supplier } : { name: '', phone: '', gstin: '', address: '', note: '' }); setErrors({}); }
  }, [open, supplier]);
  const set = (name) => (event) => { setForm({ ...form, [name]: event.target.value }); setErrors({ ...errors, [name]: undefined }); };
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const saved = supplier ? await updateSupplier(supplier.id, form) : await createSupplier(form);
      notifySuccess(supplier ? 'Supplier saved' : `${saved.name} added`);
      onSaved(saved);
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={save} noValidate data-supplier-dialog>
      <DialogTitle>{supplier ? `Edit ${supplier.name}` : 'New supplier'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1, gridTemplateColumns: { sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
          <TextField className="wide" label="Name" value={form.name || ''} onChange={set('name')} required error={!!errors.name} helperText={errors.name} autoFocus />
          <TextField label="Phone" value={form.phone || ''} onChange={set('phone')} />
          <TextField label="GSTIN" value={form.gstin || ''} onChange={set('gstin')} error={!!errors.gstin} helperText={errors.gstin || 'Optional'} />
          <TextField className="wide" label="Address" value={form.address || ''} onChange={set('address')} multiline minRows={2} />
          <TextField className="wide" label="Note" value={form.note || ''} onChange={set('note')} placeholder="Optional, e.g. payment terms" />
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{supplier ? 'Save' : 'Add supplier'}</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---- A new bill ----
function BillDialog({ open, onClose, onSaved }) {
  const money = useMoney();
  const options = useAccountOptions();
  const { data: stock, reload: reloadStock } = useStock();
  const [suppliers, setSuppliers] = useState([]);
  const [form, setForm] = useState(null);
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [newSupplier, setNewSupplier] = useState(false);
  const choices = useMemo(() => stockChoices(stock), [stock]);

  useEffect(() => {
    if (!open) return;
    setForm({ supplier_id: '', bill_no: '', day: todayIndia(), lines: [{ ...BLANK_LINE }], other: '', paid_now: '', method: 'bank', note: '' });
    setErrors({});
    reloadStock();
    listSuppliers().then(setSuppliers).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
  if (!form) return null;

  const set = (name) => (value) => { setForm((f) => ({ ...f, [name]: value && value.target ? value.target.value : value })); setErrors((e) => ({ ...e, [name]: undefined })); };
  const setLine = (index, field, value) => {
    setForm((f) => ({ ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, [field]: value } : l)) }));
    setErrors((e) => ({ ...e, [`lines.${index}`]: undefined, lines: undefined }));
  };
  const priced = form.lines.map((line) => {
    const choice = choices.find((c) => c.ref === line.ref);
    const amount = choice ? amountOf(Number(line.qty) || 0, Number(line.rate) || 0) : 0;
    return { choice, amount, gst: Math.round((amount * (Number(line.gst_rate) || 0)) / 100) };
  });
  const goods = priced.reduce((t, p) => t + p.amount, 0);
  const gst = priced.reduce((t, p) => t + p.gst, 0);
  const other = Math.round((Number(form.other) || 0) * 100);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      const bill = await createPurchase(form);
      notifySuccess(`Bill from ${bill.supplier_name} entered: its goods are in stock`);
      onSaved();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }

  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="lg" component="form" onSubmit={save} noValidate data-bill-dialog>
      <DialogTitle>New bill from a supplier</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1, gridTemplateColumns: { sm: '2fr 1fr 1fr' } }}>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
            <TextField select label="Supplier" value={form.supplier_id} onChange={set('supplier_id')} error={!!errors.supplier_id} helperText={errors.supplier_id} fullWidth>
              {!suppliers.length && <MenuItem value="" disabled>No suppliers yet: add one</MenuItem>}
              {suppliers.map((s) => <MenuItem key={s.id} value={s.id}>{s.name}</MenuItem>)}
            </TextField>
            <Button onClick={() => setNewSupplier(true)} sx={{ mt: 1, flexShrink: 0 }} startIcon={<AddIcon />}>New</Button>
          </Stack>
          <TextField label="Bill number" value={form.bill_no} onChange={set('bill_no')} placeholder="As on the bill" />
          <TextField type="date" label="Bill date" value={form.day} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />
        </Box>

        <Typography sx={{ fontWeight: 600, mt: 3, mb: 1 }}>What came in</Typography>
        {errors.lines && <Alert severity="error" sx={{ mb: 1.5 }}>{errors.lines}</Alert>}
        {!choices.length && <Alert severity="info" sx={{ mb: 1.5 }}>Add the loose stock or packing material under Stock first, so it can be chosen here.</Alert>}
        <Stack spacing={1.5}>
          {form.lines.map((line, index) => {
            const { choice, amount } = priced[index];
            return (
              <Box key={index} data-bill-line={index}>
                <Stack direction={{ xs: 'column', md: 'row' }} spacing={1.5} sx={{ alignItems: { md: 'flex-start' } }}>
                  <StockSelect choices={choices} value={line.ref} onChange={(value) => setLine(index, 'ref', value)} label="Item" sx={{ flex: 3 }} error={errors[`lines.${index}`]} />
                  <TextField label={choice && choice.unit === KG ? 'Kg' : 'Quantity'} value={line.qty} onChange={(event) => setLine(index, 'qty', event.target.value)} sx={{ flex: 1 }} slotProps={{ htmlInput: { inputMode: 'decimal' } }} />
                  <TextField label={choice && choice.unit === KG ? 'Rate per kg' : 'Rate each'} value={line.rate} onChange={(event) => setLine(index, 'rate', event.target.value)} sx={{ flex: 1.2 }} helperText="Before GST"
                    slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
                  <TextField label="GST" value={line.gst_rate} onChange={(event) => setLine(index, 'gst_rate', event.target.value)} sx={{ flex: 0.7 }} placeholder="0"
                    slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { endAdornment: <InputAdornment position="end">%</InputAdornment> } }} />
                  <Typography sx={{ flex: 1, pt: { md: 2 }, textAlign: { md: 'right' }, fontWeight: 600 }}>{amount ? money(amount) : ''}</Typography>
                  <IconButton aria-label="Remove line" disabled={form.lines.length === 1} onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, i) => i !== index) }))} sx={{ mt: { md: 1 } }}><DeleteOutlinedIcon /></IconButton>
                </Stack>
              </Box>
            );
          })}
        </Stack>
        <Button size="small" startIcon={<AddIcon />} sx={{ mt: 1 }} onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, { ...BLANK_LINE }] }))}>Add a line</Button>

        <Divider sx={{ my: 2.5 }} />
        <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { sm: '1fr 1fr' } }}>
          <Stack spacing={2}>
            <TextField label="Transport and other charges" value={form.other} onChange={set('other')} error={!!errors.other} helperText={errors.other || 'Shared over the goods, so it is part of what they cost'}
              slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
            <Stack direction="row" spacing={1.5}>
              <TextField label="Paid now" value={form.paid_now} onChange={set('paid_now')} error={!!errors.paid_now} helperText={errors.paid_now || 'Leave empty if not paid yet'} sx={{ flex: 1 }}
                slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
              <MethodSelect methods={options && options.methods} value={form.method} onChange={set('method')} sx={{ flex: 1 }} />
            </Stack>
            <TextField label="Note" value={form.note} onChange={set('note')} placeholder="Optional" />
          </Stack>
          <Box sx={{ bgcolor: 'action.hover', borderRadius: 2, p: 2 }} data-bill-totals>
            {[['Goods', goods], ['GST', gst], ['Transport and other', other]].map(([label, value]) => (
              <Stack key={label} direction="row" sx={{ justifyContent: 'space-between', mb: 0.5 }}><Typography color="text.secondary">{label}</Typography><Typography>{money(value)}</Typography></Stack>
            ))}
            <Divider sx={{ my: 1 }} />
            <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography sx={{ fontWeight: 700 }}>Bill total</Typography><Typography sx={{ fontWeight: 700 }}>{money(goods + gst + other)}</Typography></Stack>
            <Typography variant="caption" color="text.secondary" component="p" sx={{ mt: 1 }}>The goods go into stock at their cost before GST: the GST paid is claimed back, and counted under Accounts › GST.</Typography>
          </Box>
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>Save bill</Button>
      </DialogActions>
      <SupplierDialog open={newSupplier} supplier={null} onClose={() => setNewSupplier(false)} onSaved={(s) => { setSuppliers((list) => [...list, s].sort((a, b) => a.name.localeCompare(b.name))); setForm((f) => ({ ...f, supplier_id: s.id })); }} />
    </Dialog>
  );
}

// A payment against a bill or a sale: amount, how, when
export function PaymentForm({ due, onPay, label = 'Record payment' }) {
  const options = useAccountOptions();
  const [form, setForm] = useState({ amount: rupees(due), method: 'bank', day: todayIndia(), note: '' });
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => { setForm((f) => ({ ...f, amount: rupees(due) })); }, [due]);
  async function pay(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await onPay(form);
      setErrors({});
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }
  return (
    <Box component="form" onSubmit={pay} noValidate data-payment-form sx={{ display: 'grid', gap: 1.5, gridTemplateColumns: { sm: '1fr 1fr 1fr auto' }, alignItems: 'flex-start' }}>
      <TextField size="small" label="Amount" value={form.amount} onChange={(e) => setForm({ ...form, amount: e.target.value })} error={!!errors.amount} helperText={errors.amount}
        slotProps={{ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } }} />
      <MethodSelect size="small" methods={options && options.methods} value={form.method} onChange={(method) => setForm({ ...form, method })} label="How" />
      <TextField size="small" type="date" label="Day" value={form.day} onChange={(e) => setForm({ ...form, day: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
      <Button type="submit" variant="contained" disabled={busy} sx={{ height: 40 }}>{label}</Button>
    </Box>
  );
}

// The payments made so far
export function Payments({ payments, methods, money }) {
  if (!payments.length) return <Typography variant="body2" color="text.secondary">Nothing paid yet.</Typography>;
  return (
    <Stack spacing={0.5}>
      {payments.map((p) => (
        <Stack key={p.id} direction="row" sx={{ justifyContent: 'space-between' }}>
          <Typography variant="body2">{p.day} · {(methods && methods[p.method]) || p.method}{p.note ? ` · ${p.note}` : ''}</Typography>
          <Typography variant="body2" sx={{ fontWeight: 600 }}>{money(p.amount)}</Typography>
        </Stack>
      ))}
    </Stack>
  );
}

// ---- A bill: what it holds, its payments ----
function BillView({ id, onClose, onChanged }) {
  const money = useMoney();
  const options = useAccountOptions();
  const [bill, setBill] = useState(null);
  const [editing, setEditing] = useState(null);
  useEffect(() => {
    setBill(null);
    if (id) getPurchase(id).then(setBill).catch((err) => notifyError(err.message));
  }, [id]);
  if (!id) return null;

  async function remove() {
    if (!await confirmAction({ title: 'Delete this bill?', text: 'What came in on it goes back out of stock. Use this for a bill entered by mistake.', confirmText: 'Delete bill' })) return;
    try {
      await deletePurchase(bill.id);
      notifySuccess('Bill deleted');
      onChanged();
      onClose();
    } catch (err) {
      notifyError(err.message);
    }
  }
  async function saveDetails() {
    const saved = await updatePurchase(bill.id, editing);
    setBill(saved);
    setEditing(null);
    onChanged();
  }
  return (
    <Dialog open={!!id} onClose={onClose} fullWidth maxWidth="md" data-bill-view>
      {!bill ? <DialogContent><Loading /></DialogContent> : (
        <>
          <DialogTitle>
            Bill {bill.bill_no ? `${bill.bill_no} ` : ''}from {bill.supplier_name}
            <Typography color="text.secondary">{bill.day}{bill.by ? ` · entered by ${bill.by}` : ''}</Typography>
          </DialogTitle>
          <DialogContent>
            <TablePanel>
              <Table size="small">
                <TableHead><TableRow><TableCell>Item</TableCell><TableCell align="right">Quantity</TableCell><TableCell align="right">Rate</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">GST</TableCell><TableCell align="right">Into stock at</TableCell></TableRow></TableHead>
                <TableBody>
                  {bill.lines.map((l, i) => (
                    <TableRow key={i}>
                      <TableCell>{l.name}{l.label ? ` · ${l.label}` : ''}</TableCell>
                      <TableCell align="right">{qtyText(l.qty, l.unit)}</TableCell>
                      <TableCell align="right">{money(l.rate)}{per(l.unit)}</TableCell>
                      <TableCell align="right">{money(l.amount)}</TableCell>
                      <TableCell align="right">{l.gst ? `${money(l.gst)} (${l.gst_rate}%)` : '—'}</TableCell>
                      <TableCell align="right">{money(l.landed)}{per(l.unit)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TablePanel>
            <Box sx={{ display: 'grid', gap: 3, mt: 2.5, gridTemplateColumns: { sm: '1fr 1fr' } }}>
              <Box>
                {[['Goods', bill.amount], ['GST', bill.gst], ['Transport and other', bill.other]].map(([label, value]) => (
                  <Stack key={label} direction="row" sx={{ justifyContent: 'space-between' }}><Typography color="text.secondary">{label}</Typography><Typography>{money(value)}</Typography></Stack>
                ))}
                <Stack direction="row" sx={{ justifyContent: 'space-between', mt: 0.5 }}><Typography sx={{ fontWeight: 700 }}>Total</Typography><Typography sx={{ fontWeight: 700 }}>{money(bill.total)}</Typography></Stack>
                <Stack direction="row" sx={{ justifyContent: 'space-between' }}><Typography sx={{ fontWeight: 700 }}>Still owed</Typography><Typography sx={{ fontWeight: 700, color: bill.total > bill.paid ? 'error.main' : 'success.dark' }}>{money(bill.total - bill.paid)}</Typography></Stack>
                {editing ? (
                  <Stack spacing={1.5} sx={{ mt: 2 }}>
                    <TextField size="small" label="Bill number" value={editing.bill_no} onChange={(e) => setEditing({ ...editing, bill_no: e.target.value })} />
                    <TextField size="small" label="Note" value={editing.note} onChange={(e) => setEditing({ ...editing, note: e.target.value })} />
                    <Stack direction="row" spacing={1}><Button size="small" variant="contained" onClick={saveDetails}>Save</Button><Button size="small" onClick={() => setEditing(null)}>Cancel</Button></Stack>
                  </Stack>
                ) : (
                  <Box sx={{ mt: 1.5 }}>
                    {bill.note && <Typography variant="body2" color="text.secondary">{bill.note}</Typography>}
                    <Button size="small" startIcon={<EditOutlinedIcon />} onClick={() => setEditing({ bill_no: bill.bill_no, note: bill.note })}>Bill number and note</Button>
                  </Box>
                )}
              </Box>
              <Box>
                <Typography sx={{ fontWeight: 600, mb: 1 }}>Payments</Typography>
                <Payments payments={bill.payments} methods={options && options.methods} money={money} />
              </Box>
            </Box>
            {bill.total > bill.paid && (
              <Box sx={{ mt: 2.5 }}>
                <PaymentForm due={bill.total - bill.paid} onPay={async (payment) => { const saved = await payPurchase(bill.id, payment); setBill(saved); notifySuccess('Payment recorded'); onChanged(); }} />
              </Box>
            )}
          </DialogContent>
          <DialogActions sx={{ px: 3, pb: 2, justifyContent: 'space-between' }}>
            <Button color="error" startIcon={<DeleteOutlinedIcon />} onClick={remove}>Delete bill</Button>
            <Button onClick={onClose}>Close</Button>
          </DialogActions>
        </>
      )}
    </Dialog>
  );
}

// ---- The page ----
function Bills({ reloadKey, onOpen }) {
  const money = useMoney();
  const options = useAccountOptions();
  const [state, setState] = useState('');
  const period = usePeriod('all');
  const table = useServerTable(listPurchases, { filters: { state, from: period.from, to: period.to, v: reloadKey }, pageSize: 25 });
  return (
    <>
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!table.rows ? (!table.error && <Loading />) : table.all === 0 ? (
        <AdminEmpty icon={<LocalMallOutlinedIcon />} title="No bills yet" text="Enter each supplier's bill: its goods go into stock at what they cost, and what is still owed is kept." />
      ) : (
        <TablePanel>
          <TableToolbar {...table.search} dates={<PeriodFilter period={period} label="Bill dates" />} placeholder="Search by supplier, bill number, item…"
            download={async () => ({ title: 'Suppliers’ bills', subtitle: [state === 'due' ? 'Still to pay' : state === 'paid' ? 'Paid' : '', period.label].filter(Boolean).join(' · ') || undefined, columns: billColumns(options && options.methods), rows: await table.everyRow() })}>
            <TextField select size="small" label="Paid" value={state} onChange={(e) => setState(e.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Every bill</MenuItem>
              <MenuItem value="due">Still to pay</MenuItem>
              <MenuItem value="paid">Paid</MenuItem>
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setState(''); period.setKey('all'); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>Day</TableCell><TableCell>Supplier</TableCell><TableCell>Bill</TableCell><TableCell>Items</TableCell><TableCell align="right">Total</TableCell><TableCell align="right">Paid</TableCell></TableRow></TableHead>
            <TableBody>
              {table.rows.map((b) => (
                <TableRow key={b.id} hover onClick={() => onOpen(b.id)} sx={{ cursor: 'pointer' }} data-bill-row={b.id}>
                  <TableCell><DayTile day={b.day} /></TableCell>
                  <TableCell sx={{ fontWeight: 600 }}>{b.supplier_name}</TableCell>
                  <TableCell>{b.bill_no || '—'}</TableCell>
                  <TableCell><Typography variant="body2" color="text.secondary">{linesText(b.lines)}</Typography></TableCell>
                  <TableCell align="right">{money(b.total)}</TableCell>
                  <TableCell align="right"><PaidChip record={b} money={money} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

function Suppliers({ reloadKey }) {
  const money = useMoney();
  const [suppliers, setSuppliers] = useState(null);
  const [editing, setEditing] = useState(undefined);
  const load = () => listSuppliers().then(setSuppliers).catch((err) => notifyError(err.message));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { load(); }, [reloadKey]);
  if (!suppliers) return <Loading />;
  return (
    <>
      <Stack direction="row" sx={{ mb: 1.5, justifyContent: 'space-between', alignItems: 'center', gap: 1 }}>
        <Button startIcon={<AddIcon />} onClick={() => setEditing(null)}>New supplier</Button>
        {suppliers.length > 0 && <ExportButton size="small" report={async () => ({ title: 'Suppliers', subtitle: 'What each has billed and what is still owed', columns: SUPPLIER_COLUMNS, rows: suppliers })} />}
      </Stack>
      {!suppliers.length ? <AdminEmpty title="No suppliers yet" text="Add the people you buy from: their bills, what has been paid and what is owed are kept for each." /> : (
        <TablePanel>
          <Table size="small">
            <TableHead><TableRow><TableCell>Supplier</TableCell><TableCell>Phone</TableCell><TableCell>GSTIN</TableCell><TableCell align="right">Bills</TableCell><TableCell align="right">Billed</TableCell><TableCell align="right">Owed</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {suppliers.map((s) => (
                <TableRow key={s.id} hover data-supplier-row={s.id}>
                  <TableCell sx={{ fontWeight: 600 }}>{s.name}</TableCell>
                  <TableCell>{s.phone || '—'}</TableCell>
                  <TableCell>{s.gstin || '—'}</TableCell>
                  <TableCell align="right">{s.bills}</TableCell>
                  <TableCell align="right">{money(s.billed)}</TableCell>
                  <TableCell align="right"><Typography sx={{ fontWeight: 600, color: s.due > 0 ? 'error.main' : 'text.secondary' }}>{s.due > 0 ? money(s.due) : '—'}</Typography></TableCell>
                  <TableCell align="right"><IconButton size="small" aria-label={`Edit ${s.name}`} onClick={() => setEditing(s)}><EditOutlinedIcon fontSize="small" /></IconButton></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TablePanel>
      )}
      <SupplierDialog open={editing !== undefined} supplier={editing || null} onClose={() => setEditing(undefined)} onSaved={load} />
    </>
  );
}

export default function Purchases() {
  const [tab, setTab] = useState('bills');
  const [newBill, setNewBill] = useState(false);
  const [viewing, setViewing] = useState(null);
  const [version, setVersion] = useState(0);
  const changed = () => setVersion((n) => n + 1);
  return (
    <>
      <PageHeader title="Purchases" subtitle="Suppliers' bills: what came into stock, what it cost, and what is still owed."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setNewBill(true)} data-new-bill>New bill</Button>} />
      <Tabs value={tab} onChange={(_, value) => setTab(value)} sx={{ mb: 2 }}>
        <Tab value="bills" label="Bills" />
        <Tab value="suppliers" label="Suppliers" />
      </Tabs>
      {tab === 'bills' ? <Bills reloadKey={version} onOpen={setViewing} /> : <Suppliers reloadKey={version} />}
      <BillDialog open={newBill} onClose={() => setNewBill(false)} onSaved={changed} />
      <BillView id={viewing} onClose={() => setViewing(null)} onChanged={changed} />
    </>
  );
}
