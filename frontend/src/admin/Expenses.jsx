// Expenses: what the shop spends that is not stock (rent, salaries, electricity, ads…), with any
// GST paid on it. Goods for stock are purchases; couriers booked from the order pages are counted
// from the orders.
import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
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
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import DeleteOutlinedIcon from '@mui/icons-material/DeleteOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import PaymentsOutlinedIcon from '@mui/icons-material/PaymentsOutlined';
import { useMoney } from '../hooks.js';
import { createExpense, deleteExpense, listExpenses, updateExpense } from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { expenseColumns } from './exportColumns.js';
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

export default function Expenses() {
  const money = useMoney();
  const options = useAccountOptions();
  const [category, setCategory] = useState('');
  const [version, setVersion] = useState(0);
  const [editing, setEditing] = useState(undefined);
  const table = useServerTable(listExpenses, { filters: { category, v: version }, pageSize: 25 });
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
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by who was paid, bill number, note…"
            download={async () => ({ title: 'Expenses', subtitle: category ? (options && options.categories[category]) || category : undefined, columns: expenseColumns(options && options.categories, options && options.methods), rows: await table.everyRow() })}>
            <TextField select size="small" label="What for" value={category} onChange={(e) => setCategory(e.target.value)} fullWidth={false}
              slotProps={{ select: { displayEmpty: true }, inputLabel: { shrink: true } }}>
              <MenuItem value="">Everything</MenuItem>
              {Object.entries(categories).map(([key, label]) => <MenuItem key={key} value={key}>{label}</MenuItem>)}
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setCategory(''); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>Day</TableCell><TableCell>What for</TableCell><TableCell>Paid to</TableCell><TableCell align="right">Amount</TableCell><TableCell align="right">GST</TableCell><TableCell>How</TableCell><TableCell /></TableRow></TableHead>
            <TableBody>
              {table.rows.map((e) => (
                <TableRow key={e.id} hover data-expense-row={e.id}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{e.day}</TableCell>
                  <TableCell><Typography sx={{ fontWeight: 600 }}>{categories[e.category] || e.category}</Typography>{e.note && <Typography variant="caption" color="text.secondary">{e.note}</Typography>}</TableCell>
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
      )}
      <ExpenseDialog open={editing !== undefined} expense={editing || null} onClose={() => setEditing(undefined)} onSaved={changed} />
    </>
  );
}
