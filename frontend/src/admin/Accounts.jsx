// Accounts: the shop's profit and loss for a period (what was sold, what the goods cost, what
// was spent), the GST collected and paid, the money in and out, and, as things stand now, what
// the stock is worth and who owes what.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMoney } from '../hooks.js';
import { getAccountsReport } from '../services/adminService.js';
import { ExportButton } from './ExportMenu.jsx';
import { accountsReport } from './exportColumns.js';
import { ErrorAlert, Loading, PageHeader, Panel } from '../components/ui.jsx';
import { admin as look } from '../theme.js';
import { currentStore, storeLabel } from '../site.js';
import { todayIndia } from './stockTools.jsx';

const pad = (n) => String(n).padStart(2, '0');
const lastDay = (year, month) => new Date(Date.UTC(year, month, 0)).getUTCDate(); // month 1–12

// The periods to choose from. India's financial year runs from 1 April to 31 March.
function periods() {
  const today = todayIndia();
  const [y, m] = today.split('-').map(Number);
  const prevY = m === 1 ? y - 1 : y;
  const prevM = m === 1 ? 12 : m - 1;
  const fy = m >= 4 ? y : y - 1;
  return {
    month: { label: 'This month', from: `${y}-${pad(m)}-01`, to: today },
    last_month: { label: 'Last month', from: `${prevY}-${pad(prevM)}-01`, to: `${prevY}-${pad(prevM)}-${lastDay(prevY, prevM)}` },
    fy: { label: `This financial year (${fy}–${String(fy + 1).slice(2)})`, from: `${fy}-04-01`, to: today },
    last_fy: { label: `Last financial year (${fy - 1}–${String(fy).slice(2)})`, from: `${fy - 1}-04-01`, to: `${fy}-03-31` },
    custom: { label: 'Choose the days', from: null, to: null },
  };
}

// A line of the statement: a label, an amount, and a note or link
function Line({ label, value, money, strong, minus, note, to, color }) {
  if (!strong && !value && !note) return null;
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', gap: 2, py: 0.6, pl: strong ? 0 : 2 }}>
      <Box>
        <Typography sx={{ fontWeight: strong ? 700 : 400 }}>{to ? <Link component={RouterLink} to={to} underline="hover" color="inherit">{label}</Link> : label}</Typography>
        {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
      </Box>
      <Typography sx={{ fontWeight: strong ? 700 : 400, whiteSpace: 'nowrap', color }}>{minus && value ? '−' : ''}{money(Math.abs(value))}{value < 0 && !minus ? ' (gain)' : ''}</Typography>
    </Stack>
  );
}

function Figure({ label, value, note, color }) {
  return (
    <Panel sx={{ p: { xs: 2, sm: 2.25 } }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography sx={{ ...look.figure, fontSize: '1.45rem', mt: 0.5, color }}>{value}</Typography>
      {note && <Typography variant="caption" color="text.secondary">{note}</Typography>}
    </Panel>
  );
}

export default function Accounts() {
  const money = useMoney();
  // Sellers sell in both shops when one app runs both; else each shop has its own
  const bothShops = useSelector((state) => (state.adminAuth.admin?.stores || []).length > 1);
  const choices = periods();
  const [period, setPeriod] = useState('month');
  const [custom, setCustom] = useState({ from: choices.month.from, to: choices.month.to });
  const [report, setReport] = useState(null);
  const [error, setError] = useState(null);
  const { from, to } = period === 'custom' ? custom : choices[period];

  useEffect(() => {
    if (!from || !to) return;
    let current = true;
    setError(null);
    getAccountsReport(from, to).then((r) => { if (current) setReport(r); }).catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [from, to]);

  const r = report;
  const margin = r && r.income.total ? Math.round((r.gross / r.income.total) * 100) : null;
  return (
    <>
      <PageHeader title="Accounts" subtitle={`Profit and loss, GST and dues for ${storeLabel(currentStore())}.`}
        action={(
          <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
            <TextField select size="small" value={period} onChange={(e) => setPeriod(e.target.value)} sx={{ minWidth: 260 }} data-period>
              {Object.entries(choices).map(([key, p]) => <MenuItem key={key} value={key}>{p.label}</MenuItem>)}
            </TextField>
            {period === 'custom' && (
              <>
                <TextField size="small" type="date" label="From" value={custom.from} onChange={(e) => setCustom({ ...custom, from: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
                <TextField size="small" type="date" label="To" value={custom.to} onChange={(e) => setCustom({ ...custom, to: e.target.value })} slotProps={{ inputLabel: { shrink: true } }} />
              </>
            )}
            <ExportButton size="small" disabled={!r} report={async () => accountsReport(r)} />
          </Stack>
        )} />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!r ? <Loading /> : (
        <Box data-accounts>
          <Box sx={{ display: 'grid', gap: 2, gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' }, mb: 2.5 }}>
            <Figure label="Income" value={money(r.income.total)} note={`${r.from} to ${r.to}`} />
            <Figure label="Gross profit" value={money(r.gross)} note={margin === null ? undefined : `${margin}% of income`} />
            <Figure label="Net profit" value={`${r.net < 0 ? '−' : ''}${money(Math.abs(r.net))}`} color={r.net < 0 ? 'error.main' : 'success.dark'} note="After expenses" />
            <Figure label={r.gst.payable >= 0 ? 'GST to pay' : 'GST credit'} value={money(Math.abs(r.gst.payable))} note="Collected less paid" />
          </Box>

          <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 3fr) minmax(0, 2fr)' }, alignItems: 'start' }}>
            <Panel data-profit-and-loss>
              <Typography variant="h2" sx={{ mb: 1.5 }}>Profit and loss</Typography>
              <Typography sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.8rem', letterSpacing: '0.06em' }}>INCOME</Typography>
              <Line money={money} label="Online sales of the shop's products" value={r.income.online} note={`${r.counts.orders} paid order${r.counts.orders === 1 ? '' : 's'}, before GST, after discounts`} to="/orders" />
              <Line money={money} label="Commission on sellers' sales" value={r.income.commission} />
              <Line money={money} label="Delivery charges paid by customers" value={r.income.delivery} />
              <Line money={money} label="Counter sales" value={r.income.counter} note={r.counts.counter ? `${r.counts.counter} sale${r.counts.counter === 1 ? '' : 's'}, before GST` : undefined} to="/sales" />
              <Line money={money} label="Wholesale" value={r.income.wholesale} note={r.counts.wholesale ? `${r.counts.wholesale} sale${r.counts.wholesale === 1 ? '' : 's'}, before GST` : undefined} to="/sales" />
              <Line money={money} label="Total income" value={r.income.total} strong />
              <Divider sx={{ my: 1.5 }} />
              <Typography sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.8rem', letterSpacing: '0.06em' }}>WHAT THE GOODS SOLD COST</Typography>
              <Line money={money} label="Sold online" value={r.cost.online} minus />
              <Line money={money} label="Sold at the counter" value={r.cost.counter} minus />
              <Line money={money} label="Sold wholesale" value={r.cost.wholesale} minus />
              <Line money={money} label="Gross profit" value={r.gross} strong color={r.gross < 0 ? 'error.main' : undefined} />
              <Divider sx={{ my: 1.5 }} />
              <Typography sx={{ fontWeight: 700, color: 'text.secondary', fontSize: '0.8rem', letterSpacing: '0.06em' }}>EXPENSES</Typography>
              {r.expenses.categories.map((c) => <Line key={c.key} money={money} label={c.label} value={c.amount} minus to="/expenses" />)}
              <Line money={money} label="Couriers booked through Shiprocket" value={r.expenses.courier} minus note={r.expenses.parcels ? `${r.expenses.parcels} parcel${r.expenses.parcels === 1 ? '' : 's'} booked from the order pages` : undefined} />
              <Line money={money} label="Samples" value={r.expenses.sample} minus to="/stock" />
              <Line money={money} label="Own use" value={r.expenses.own_use} minus to="/stock" />
              <Line money={money} label="Damaged or expired" value={r.expenses.damaged} minus to="/stock" />
              <Line money={money} label="Stock counts corrected" value={r.expenses.count} minus={r.expenses.count > 0} to="/stock" />
              <Line money={money} label="Total expenses" value={r.expenses.total} strong />
              <Divider sx={{ my: 1.5 }} />
              <Line money={money} label={r.net < 0 ? 'Net loss' : 'Net profit'} value={Math.abs(r.net)} strong color={r.net < 0 ? 'error.main' : 'success.dark'} />
              {!r.income.total && !r.expenses.total && <Alert severity="info" sx={{ mt: 2 }}>Nothing in this period yet.</Alert>}
              {r.income.online > 0 && !r.cost.online && (
                <Alert severity="warning" sx={{ mt: 2 }}>The goods sold online show no cost: their stock came in before costs were kept. Set their cost under <Link component={RouterLink} to="/stock">Stock</Link>, or pack and buy through the stock pages, for the profit to be right.</Alert>
              )}
            </Panel>

            <Stack spacing={2.5}>
              <Panel data-gst>
                <Typography variant="h2" sx={{ mb: 1.5 }}>GST</Typography>
                <Line money={money} label="Collected on online sales" value={r.gst.online} />
                <Line money={money} label="Collected on offline sales" value={r.gst.offline} />
                <Line money={money} label="GST collected" value={r.gst.output} strong />
                <Line money={money} label="Paid on suppliers' bills" value={r.gst.purchases} minus to="/purchases" />
                <Line money={money} label="Paid on expenses" value={r.gst.expenses} minus to="/expenses" />
                <Divider sx={{ my: 1 }} />
                <Line money={money} label={r.gst.payable >= 0 ? 'GST to pay' : 'GST credit to carry over'} value={Math.abs(r.gst.payable)} strong />
                <Typography variant="caption" color="text.secondary">From what is entered here; your accountant files the returns.</Typography>
              </Panel>

              <Panel data-money>
                <Typography variant="h2" sx={{ mb: 1.5 }}>Money in and out</Typography>
                <Line money={money} label="Online payments received" value={r.money.online} note="Order totals, delivery and GST included" />
                <Line money={money} label="Received for offline sales" value={r.money.sales} />
                <Line money={money} label="Paid to suppliers" value={r.money.suppliers} minus />
                <Line money={money} label="Paid for expenses" value={r.money.expenses} minus />
                <Line money={money} label="Bought for stock in the period" value={r.bought.total} note={r.counts.bills ? `${r.counts.bills} bill${r.counts.bills === 1 ? '' : 's'}, GST and transport included` : undefined} to="/purchases" />
              </Panel>

              <Panel data-now>
                <Typography variant="h2" sx={{ mb: 1.5 }}>As things stand today</Typography>
                <Line money={money} label="Stock, at what it cost" value={r.stock.total} strong to="/stock" />
                <Line money={money} label="Packed products" value={r.stock.products} />
                <Line money={money} label="Loose stock" value={r.stock.loose} />
                <Line money={money} label="Packing materials" value={r.stock.materials} />
                <Divider sx={{ my: 1 }} />
                <Line money={money} label="Owed to suppliers" value={r.owed.suppliers} to="/purchases" />
                <Line money={money} label="Owed by buyers" value={r.owed.buyers} to="/sales" />
                {!r.owed.sellers_hidden && <Line money={money} label="Owed to sellers" value={r.owed.sellers} note={bothShops ? 'Both shops' : undefined} to="/sellers" />}
              </Panel>
            </Stack>
          </Box>
        </Box>
      )}
    </>
  );
}
