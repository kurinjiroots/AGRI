// Expenses: what the shop spends that is not stock (rent, salaries, electricity, ads…), with any
// GST paid on it. Goods for stock are purchases; couriers booked from the order pages are counted
// from the orders.
import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import ButtonBase from '@mui/material/ButtonBase';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import MenuItem from '@mui/material/MenuItem';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import { useMoney } from '../hooks.js';
import { createExpense, deleteExpense, expenseCategories, listExpenses, updateExpense } from '../services/adminService.js';
import { DayTile, ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { ExportButton } from './ExportMenu.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { EXPENSE_CATEGORY_COLUMNS, expenseColumns } from './exportColumns.js';
import { fieldErrors, MethodSelect, rupees, todayIndia, useAccountOptions } from './stockTools.jsx';

function ExpenseDialog({ open, expense, onClose, onSaved }) {
  const options = useAccountOptions();
  const [form, setForm] = useState({});
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!open) return;
    setErrors({});
    setForm(expense ? { ...expense, amount: rupees(expense.amount), gst: rupees(expense.gst) } : { day: todayIndia(), category: '', payee: '', amount: '', gst: '', method: 'cash', bill_no: '', note: '' });
  }, [open, expense]);
  const set = (name) => (value) => { setForm((f) => ({ ...f, [name]: value && value.target ? value.target.value : value })); setErrors((e) => ({ ...e, [name]: undefined })); };
  async function save(event) {
    event.preventDefault();
    setBusy(true);
    try {
      await (expense ? updateExpense(expense.id, form) : createExpense(form));
      notifySuccess(expense ? 'Expense saved' : 'Expense added');
      onSaved();
      onClose();
    } catch (err) {
      setErrors(fieldErrors(err));
      if (!Object.keys(fieldErrors(err)).length) notifyError(err.message);
    }
    setBusy(false);
  }
  const rupeeInput = () => ({ htmlInput: { inputMode: 'decimal' }, input: { startAdornment: <InputAdornment position="start">₹</InputAdornment> } });
  return (
    <Dialog open={open} onClose={onClose} fullWidth maxWidth="sm" component="form" onSubmit={save} noValidate data-expense-dialog>
      <DialogTitle>{expense ? 'Edit expense' : 'New expense'}</DialogTitle>
      <DialogContent>
        <Box sx={{ display: 'grid', gap: 2, pt: 1, gridTemplateColumns: { sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
          <TextField select label="What for" value={form.category || ''} onChange={set('category')} error={!!errors.category} helperText={errors.category} className="wide">
            {Object.entries((options && options.categories) || {}).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
          </TextField>
          {form.category === 'courier' && <Alert severity="info" className="wide">Couriers booked through Shiprocket from the order pages are already counted from the orders: enter only other couriers here. A Shiprocket wallet top-up is not an expense.</Alert>}
          {form.category === 'packing' && <Alert severity="info" className="wide">Pouches and labels kept as stock (Stock › Packing materials) go in through Purchases instead, so they are counted in what each pack cost.</Alert>}
          <TextField label="Amount before GST" value={form.amount || ''} onChange={set('amount')} error={!!errors.amount} helperText={errors.amount} slotProps={rupeeInput()} />
          <TextField label="GST paid" value={form.gst || ''} onChange={set('gst')} error={!!errors.gst} helperText={errors.gst || 'If the bill shows GST'} slotProps={rupeeInput()} />
          <TextField label="Paid to" value={form.payee || ''} onChange={set('payee')} placeholder="e.g. TNEB, landlord" />
          <MethodSelect methods={options && options.methods} value={form.method || 'cash'} onChange={set('method')} />
          <TextField type="date" label="Day" value={form.day || ''} onChange={set('day')} slotProps={{ inputLabel: { shrink: true } }} />
          <TextField label="Bill or receipt number" value={form.bill_no || ''} onChange={set('bill_no')} />
          <TextField className="wide" label="Note" value={form.note || ''} onChange={set('note')} placeholder="Optional" />
        </Box>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{expense ? 'Save' : 'Add expense'}</Button>
      </DialogActions>
    </Dialog>
  );
}

// What was spent on each kind of expense in the days chosen below (asked for on 31 Dec 2026: "how
// much we spent for each category"): a bar for each, the most first. A click on one shows only its
// expenses in the list; again, all of them.
function CategorySplit({ period, version, category, onCategory }) {
  const money = useMoney();
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    expenseCategories({ from: period.from, to: period.to })
      .then((answer) => { if (live) { setData(answer); setError(null); } })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [period.from, period.to, version]);
  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!data) return null;
  const most = data.categories.length ? data.categories[0].total : 0;
  const share = (total) => (data.total ? Math.round((total * 1000) / data.total) / 10 : 0);
  return (
    <Panel sx={{ mb: 2.5 }} data-expense-split>
      <Stack direction={{ xs: 'column', sm: 'row' }} sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' }, gap: 1.5, mb: 1.5 }}>
        <Box>
          <Typography sx={{ fontWeight: 700, fontSize: '1.05rem' }}>Spent on each kind</Typography>
          <Typography variant="body2" color="text.secondary" data-expense-split-total>
            {money(data.total)} on {data.count} expense{data.count === 1 ? '' : 's'}{data.gst ? `, GST ${money(data.gst)} of it` : ''} · {period.label || 'all dates'}
          </Typography>
        </Box>
        <ExportButton size="small" disabled={!data.categories.length}
          report={async () => ({ title: 'Expenses by kind', subtitle: period.label || 'All dates', columns: EXPENSE_CATEGORY_COLUMNS, rows: data.categories.map((c) => ({ ...c, share: share(c.total) })) })} />
      </Stack>
      {!data.categories.length ? (
        <Typography variant="body2" color="text.secondary">Nothing spent in these days.</Typography>
      ) : (
        <Stack spacing={0.5}>
          {data.categories.map((c) => {
            const picked = category === c.category;
            const faded = category && !picked;
            return (
              <ButtonBase key={c.category} onClick={() => onCategory(picked ? '' : c.category)} data-expense-category={c.category} aria-pressed={picked}
                sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr auto', md: 'minmax(180px, 240px) 1fr 130px' }, alignItems: 'center', columnGap: 2, rowGap: 0.5,
                  textAlign: 'left', px: 1.25, py: 0.9, borderRadius: 2, opacity: faded ? 0.55 : 1, bgcolor: picked ? 'action.selected' : 'transparent', '&:hover': { bgcolor: 'action.hover' } }}>
                <Box sx={{ minWidth: 0 }}>
                  <Typography sx={{ fontWeight: 600, fontSize: '.92rem' }} noWrap>{c.label}</Typography>
                  <Typography variant="caption" color="text.secondary">{c.count} expense{c.count === 1 ? '' : 's'}{c.gst ? ` · GST ${money(c.gst)}` : ''}</Typography>
                </Box>
                <Box sx={{ gridColumn: { xs: '1 / -1', md: 'auto' }, gridRow: { xs: 2, md: 'auto' }, height: 10, borderRadius: 5, bgcolor: 'action.hover', overflow: 'hidden' }}>
                  <Box sx={{ height: '100%', width: `${most ? Math.max(2, (c.total * 100) / most) : 0}%`, borderRadius: 5, bgcolor: 'primary.main' }} />
                </Box>
                <Box sx={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <Typography sx={{ fontWeight: 700, fontSize: '.95rem', fontVariantNumeric: 'tabular-nums' }}>{money(c.total)}</Typography>
                  <Typography variant="caption" color="text.secondary">{share(c.total)}%</Typography>
                </Box>
              </ButtonBase>
            );
          })}
        </Stack>
      )}
    </Panel>
  );
}

export default function Expenses() {
  const money = useMoney();
  const options = useAccountOptions();
  const [category, setCategory] = useState('');
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(undefined);
  const period = usePeriod('all');
  const table = useServerTable(listExpenses, { filters: { category, from: period.from, to: period.to, v: version }, pageSize: 25 });
  const changed = () => setVersion((n) => n + 1);
  async function remove(expense) {
    if (!await confirmAction({ title: 'Delete this expense?', text: `${money(expense.total)} on ${expense.day}.` })) return;
    await deleteExpense(expense.id);
    notifySuccess('Expense deleted');
    changed();
  }
  const categories = (options && options.categories) || {};
  return (
    <>
      <PageHeader title="Expenses" subtitle="What the shop spends that is not stock: rent, salaries, electricity, ads and the rest."
        action={<Button variant="contained" startIcon={<AddIcon />} onClick={() => setEditing(null)} data-new-expense>New expense</Button>} />
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!table.rows ? (!table.error && <Loading />) : table.all === 0 ? (
        <AdminEmpty icon={<PaymentsOutlinedIcon />} title="No expenses yet" text="Add the shop's running costs, so the profit and loss is complete." />
      ) : (
        <>
        <CategorySplit period={period} version={version} category={category} onCategory={setCategory} />
        <TablePanel>
          <TableToolbar {...table.search} dates={<PeriodFilter period={period} />} placeholder="Search by who was paid, bill number, note…"
            download={async () => ({ title: 'Expenses', subtitle: [category ? (options && options.categories[category]) || category : '', period.label].filter(Boolean).join(' · ') || undefined, columns: expenseColumns(options && options.categories, options && options.methods), rows: await table.everyRow() })}>
            <TextField select size="small" label="What for" value={category} onChange={(e) => setCategory(e.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Everything</MenuItem>
              {Object.entries(categories).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setCategory(''); period.setKey('all'); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>Day</TableCell><TableCell>What for</TableCell><TableCell>Paid to</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">GST</TableCell><TableCell>How</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {table.rows.map((e) => (
                <TableRow key={e.id} hover data-expense-row={e.id}>
                  <TableCell><DayTile day={e.day} /></TableCell>
                  <TableCell><Typography sx={{ fontWeight: 600, display: 'flex', alignItems: 'center', gap: 1 }}><Box component="span" sx={{ width: 8, height: 8, borderRadius: 99, bgcolor: 'primary.main', flexShrink: 0 }} />{categories[e.category] || e.category}</Typography>{e.note && <Typography variant="caption" color="text.secondary">{e.note}</Typography>}</TableCell>
                  <TableCell>{e.payee || '—'}{e.bill_no ? <Typography variant="caption" color="text.secondary" component="div">{e.bill_no}</Typography> : null}</TableCell>
                  <TableCell align="right">{money(e.amount)}</TableCell>
                  <TableCell align="right">{e.gst ? money(e.gst) : '—'}</TableCell>
                  <TableCell>{(options && options.methods[e.method]) || e.method}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                    <Tooltip title="Edit"><IconButton size="small" onClick={() => setEditing(e)} aria-label="Edit"><EditOutlinedIcon fontSize="small" /></IconButton></Tooltip>
                    <Tooltip title="Delete"><IconButton size="small" onClick={() => remove(e).catch((err) => notifyError(err.message))} aria-label="Delete"><DeleteOutlinedIcon fontSize="small" /></IconButton></Tooltip>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
        </>
      )}
      <ExpenseDialog open={editing !== undefined} expense={editing || null} onClose={() => setEditing(undefined)} onSaved={changed} />
    </>
  );
}
