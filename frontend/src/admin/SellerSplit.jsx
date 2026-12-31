// What a seller sold on the days chosen, split up (asked for on 31 Dec 2026: "Each Seller Need split
// up for how much commision need to pay for website and how much gst and all in based on date
// filter"): what the items sold for and the GST in it (the seller's own to pay), the website's
// commission and the GST added on it (both come off), and what is left for the seller: theirs
// already for what was delivered, the rest once delivered. Then each item, to download. Shown on a
// seller's page in the admin panel and on the seller's own Earnings page.
import { useEffect, useMemo, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Divider from '@mui/material/Divider';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { ErrorAlert, Loading, Panel } from '../components/ui.jsx';
import { formatDate, formatMoney } from '../utils/format.js';
import { ExportButton } from './ExportMenu.jsx';
import { splitColumns } from './exportColumns.js';
import { PeriodFilter, usePeriod } from './PeriodFilter.jsx';
import { Pager, useTable } from './tableTools.jsx';

// One line of the split: a label (with a note under it) and an amount, shown taken off when `minus`;
// `aside` lines are for knowing only (they are not added or taken off)
function Line({ label, note, amount, minus, strong, aside, ...props }) {
  return (
    <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', gap: 2, py: 0.75, pl: aside ? 2 : 0, color: aside ? 'text.secondary' : 'text.primary' }} {...props}>
      <Box>
        <Typography sx={{ fontWeight: strong ? 700 : 500, fontSize: aside ? '.88rem' : '.95rem' }}>{label}</Typography>
        {note && <Typography variant="caption" color="text.secondary" component="div">{note}</Typography>}
      </Box>
      <Typography sx={{ fontWeight: strong ? 700 : 500, fontSize: strong ? '1.05rem' : aside ? '.88rem' : '.95rem', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
        {minus ? '− ' : ''}{amount}
      </Typography>
    </Stack>
  );
}

// `load` is a service call given { from, to } that answers the split (GET …/split), and stays the
// same between renders; `name` is the seller's, for the download; `forSeller`: the seller is
// looking at their own, so it speaks to them
export default function SellerSplit({ load, name, forSeller = false, sx }) {
  const period = usePeriod('month');
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    let live = true;
    setError(null);
    load({ from: period.from, to: period.to })
      .then((answer) => { if (live) setData(answer); })
      .catch((err) => { if (live) setError(err.message); });
    return () => { live = false; };
  }, [load, period.from, period.to]);
  // The newest first
  const rows = useMemo(() => (data ? [...data.lines].reverse() : null), [data]);
  const table = useTable(rows, { pageSize: 10, text: (line) => `${line.order_no} ${line.name} ${line.unit || ''}`, resetOn: `${period.from}|${period.to}` });
  const money = (minor) => formatMoney(minor || 0, data?.currency);
  const plural = (n, one) => `${n} ${one}${n === 1 ? '' : 's'}`;
  const yours = forSeller ? 'Yours' : 'The seller’s';
  const websiteShare = data ? data.commission + data.commission_gst : 0;

  return (
    <Panel data-seller-split sx={sx}>
      <Stack direction={{ xs: 'column', md: 'row' }} sx={{ justifyContent: 'space-between', alignItems: { md: 'flex-start' }, gap: 1.5, mb: 2 }}>
        <Box sx={{ maxWidth: 560 }}>
          <Typography variant="h3" sx={{ fontWeight: 700, fontSize: '1.1rem' }}>Sales split</Typography>
          <Typography variant="body2" color="text.secondary">
            {forSeller ? 'Your items' : 'The seller’s items'} in orders paid {period.label ? `in the days chosen (${period.label})` : 'so far'}: what the website keeps and what is {forSeller ? 'yours' : 'theirs'}.
          </Typography>
        </Box>
        <Stack direction="row" sx={{ gap: 1.5, flexWrap: 'wrap', alignItems: 'center' }}>
          <ExportButton size="small" disabled={!data || !data.lines.length}
            report={async () => ({
              title: `Sales split${name ? `: ${name}` : ''}`,
              subtitle: [period.label || 'All dates', `Commission ${data.commission_rate}%, GST on it ${data.commission_gst_rate}%`].join(' · '),
              columns: splitColumns(data.tax_inclusive), rows: data.lines,
            })} />
        </Stack>
      </Stack>
      <PeriodFilter period={period} label="Paid" sx={{ mb: 2.5 }} />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!data && !error && <Loading />}
      {data && (
        <>
          <Box sx={{ maxWidth: 640 }} data-split-statement>
            <Line strong label="Sales" amount={money(data.sales)} data-split="sales"
              note={`${plural(data.orders, 'order')}, ${plural(data.items, 'item')}${data.tax_inclusive ? ', GST included' : ''}`} />
            <Line aside label={data.tax_inclusive ? 'GST in these sales' : 'GST the customers paid on top'} amount={money(data.gst)} data-split="gst"
              note={`${yours} to pay to the government, from ${forSeller ? 'your' : 'their'} own GST number`} />
            <Line minus label={`Commission to the website (${data.commission_rate}%)`} amount={money(data.commission)} data-split="commission" />
            <Line minus label={`GST on the commission (${data.commission_gst_rate}%)`} amount={money(data.commission_gst)} data-split="commission-gst"
              note="Added by the website on its commission" />
            <Line aside label="The website keeps" amount={money(websiteShare)} data-split="website" note="The commission and the GST on it" />
            <Divider sx={{ my: 1 }} />
            <Line strong label={forSeller ? 'Yours' : 'Payable to the seller'} amount={money(data.net)} data-split="net"
              note={`${money(data.delivered)} for what was delivered; ${money(data.pending)} once the rest is delivered`} />
          </Box>

          <Typography sx={{ fontWeight: 700, mt: 3, mb: 1 }}>Each item</Typography>
          {!data.lines.length ? (
            <Typography variant="body2" color="text.secondary" data-split-empty>No items sold in these days.</Typography>
          ) : (
            <>
              <Box sx={{ overflowX: 'auto' }}>
                <Table size="small" data-split-lines>
                  <TableHead>
                    <TableRow>
                      <TableCell>Paid on</TableCell>
                      <TableCell>Order</TableCell>
                      <TableCell>Item</TableCell>
                      <TableCell align="right">Qty</TableCell>
                      <TableCell align="right">Sales</TableCell>
                      <TableCell align="right">GST</TableCell>
                      <TableCell align="right">Commission</TableCell>
                      <TableCell align="right">GST on it</TableCell>
                      <TableCell align="right">{forSeller ? 'Yours' : 'Seller’s'}</TableCell>
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {table.visible.map((line, index) => (
                      <TableRow key={`${line.order_id}-${line.name}-${index}`}>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(line.paid_at)}</TableCell>
                        <TableCell><Link component={RouterLink} to={`/orders/${line.order_id}`} sx={{ fontWeight: 700, whiteSpace: 'nowrap' }}>{line.order_no}</Link></TableCell>
                        <TableCell>{line.name}{line.unit ? <Typography component="span" variant="caption" color="text.secondary"> · {line.unit}</Typography> : null}</TableCell>
                        <TableCell align="right">{line.quantity}</TableCell>
                        <TableCell align="right">{money(line.sales)}</TableCell>
                        <TableCell align="right">{money(line.gst)}</TableCell>
                        <TableCell align="right">{money(line.commission)}</TableCell>
                        <TableCell align="right">{money(line.commission_gst)}</TableCell>
                        <TableCell align="right" sx={{ fontWeight: 700 }}>{money(line.net)}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
              <Pager {...table.pager} />
            </>
          )}
        </>
      )}
    </Panel>
  );
}
