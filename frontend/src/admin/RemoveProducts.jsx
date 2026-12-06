// Deleting switched-off products for good, with every order that has any of them: for clearing
// test products and test orders out of a shop. It opens on all the shop's switched-off products
// (or on one, `only`), shows exactly which orders go with the ones ticked (the paid ones marked),
// and deletes nothing until DELETE is typed. See backend services/productRemovalService.js.
import { useEffect, useRef, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import LinearProgress from '@mui/material/LinearProgress';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import { useMoney } from '../hooks.js';
import { deleteProducts, productRemoval } from '../services/adminService.js';
import { formatDate, STATUS_LABELS } from '../utils/format.js';
import { ErrorAlert } from '../components/ui.jsx';
import { notifySuccess } from '../utils/alerts.js';

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export default function RemoveProducts({ open, only = null, onClose, onDone }) {
  const money = useMoney();
  const [picked, setPicked] = useState(null); // the ids ticked; null until the first answer
  const [data, setData] = useState(null); // { products, orders }
  const [loading, setLoading] = useState(false);
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const answered = useRef(null); // the choice the orders shown are for

  useEffect(() => {
    if (!open) return;
    setPicked(only ? [only] : null);
    setData(null);
    setTyped('');
    setError('');
    answered.current = null;
  }, [open, only]);

  // The orders that go with the products ticked, asked again when the choice changes
  const key = picked ? picked.join(',') : 'all';
  useEffect(() => {
    if (!open || answered.current === key) return undefined;
    let live = true;
    setLoading(true);
    productRemoval(picked)
      .then((answer) => {
        if (!live) return;
        answered.current = answer.chosen.join(',');
        setData({ products: answer.products, orders: answer.orders });
        if (!picked) setPicked(answer.chosen);
      })
      .catch((err) => { if (live) setError(err.message); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, key]);

  const products = data ? data.products : [];
  const shown = only ? products.filter((p) => p.id === only) : products;
  const orders = data && answered.current === key ? data.orders : null;
  const paid = (orders || []).filter((o) => o.payment_status === 'paid');
  const chosen = picked || [];
  const toggle = (id) => setPicked((now) => (now.includes(id) ? now.filter((x) => x !== id) : [...now, id]));

  async function remove() {
    setBusy(true);
    setError('');
    try {
      const done = await deleteProducts(chosen, typed.trim());
      notifySuccess(`Deleted ${plural(done.products, 'product')} and ${plural(done.orders, 'order')}`);
      onDone();
      onClose();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = only ? `Delete ${(shown[0] && shown[0].name) || 'this product'} for good` : 'Delete switched-off products for good';
  return (
    <Dialog open={open} onClose={busy ? undefined : onClose} fullWidth maxWidth="md" data-remove-products>
      <DialogTitle>{title}</DialogTitle>
      <DialogContent>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Alert severity="error" sx={{ mb: 2 }}>
          This cannot be undone. With the products goes <b>every order that has any of them</b>, with its payment record, invoice and parcels,
          its stock movements and the emails about it. Use it to clear out test products and test orders.
          Stock those orders took from products you keep goes back. Payments and courier bookings are not cancelled with Razorpay or the courier.
        </Alert>
        {!data && <LinearProgress sx={{ my: 2 }} />}
        {data && !products.length && <Typography color="text.secondary">There are no switched-off products in this shop.</Typography>}

        {shown.length > 0 && (
          <>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>{only ? 'The product' : `Switched-off products (${chosen.length} of ${products.length} ticked)`}</Typography>
            <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, maxHeight: 220, overflowY: 'auto', px: 1.5, py: 0.5, mb: 2 }} data-remove-list>
              {shown.map((p) => (
                <FormControlLabel key={p.id} sx={{ display: 'flex', mr: 0 }} data-remove-product={p.id}
                  control={<Checkbox size="small" checked={chosen.includes(p.id)} disabled={!!only || busy} onChange={() => toggle(p.id)} />}
                  label={(
                    <Box component="span" sx={{ fontSize: '.95rem' }}>
                      <b>{p.name}</b>
                      <Box component="span" sx={{ color: 'text.secondary' }}>
                        {[p.sizes > 1 ? `${p.sizes} sizes` : p.unit, p.sku, p.seller_name && `sold by ${p.seller_name}`].filter(Boolean).map((x) => ` · ${x}`).join('')}
                        {` · ${p.orders ? `in ${plural(p.orders, 'order')}` : 'never ordered'}`}
                      </Box>
                    </Box>
                  )} />
              ))}
            </Box>
          </>
        )}

        {chosen.length > 0 && (
          <>
            <Typography variant="subtitle2" sx={{ mb: 0.5 }}>
              {orders === null || loading ? 'Finding the orders that go with them…' : orders.length ? `${plural(orders.length, 'order')} will be deleted with them` : 'No orders have them: only the products are deleted.'}
            </Typography>
            {paid.length > 0 && (
              <Alert severity="warning" sx={{ mb: 1.5 }} data-remove-paid>
                {plural(paid.length, 'of these orders was', 'of these orders were')} paid ({money(paid.reduce((sum, o) => sum + o.total, 0))} in all).
                If one is a real customer&rsquo;s order, its record and invoice are deleted too, and the money is not refunded.
              </Alert>
            )}
            {orders && orders.length > 0 && (
              <Box sx={{ border: 1, borderColor: 'divider', borderRadius: 2, maxHeight: 300, overflow: 'auto', mb: 2 }}>
                <Table size="small" stickyHeader data-remove-orders>
                  <TableHead>
                    <TableRow><TableCell>Order</TableCell><TableCell>Customer</TableCell><TableCell>What is in it</TableCell><TableCell align="right">Total</TableCell><TableCell>Payment</TableCell></TableRow>
                  </TableHead>
                  <TableBody>
                    {orders.map((o) => (
                      <TableRow key={o.id} data-remove-order={o.order_no}>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}><b>{o.order_no}</b><Typography variant="body2" color="text.secondary">{formatDate(o.created_at)}</Typography></TableCell>
                        <TableCell>{o.customer_name}<Typography variant="body2" color="text.secondary">{o.email}</Typography></TableCell>
                        <TableCell>
                          {o.lines.map((line, i) => (
                            <Typography key={i} variant="body2" sx={{ color: line.going ? 'text.primary' : 'text.secondary' }}>
                              {line.quantity} × {line.name}{line.label ? ` (${line.label})` : ''}{line.going ? '' : ' · product kept'}
                            </Typography>
                          ))}
                        </TableCell>
                        <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(o.total)}</TableCell>
                        <TableCell>
                          <Chip size="small" color={o.payment_status === 'paid' ? 'warning' : 'default'} variant="outlined" label={o.payment_status === 'paid' ? 'Paid' : 'Not paid'} />
                          <Typography variant="body2" color="text.secondary">{STATUS_LABELS[o.status] || o.status}</Typography>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </Box>
            )}
            <TextField label="Type DELETE to confirm" value={typed} onChange={(event) => setTyped(event.target.value)} disabled={busy} autoComplete="off"
              slotProps={{ htmlInput: { 'data-remove-confirm': true } }} sx={{ maxWidth: 320 }} fullWidth />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" color="error" onClick={remove} disabled={busy || loading || orders === null || !chosen.length || typed.trim() !== 'DELETE'} data-remove-go>
          {`Delete ${plural(chosen.length, 'product')}${orders && orders.length ? ` and ${plural(orders.length, 'order')}` : ''}`}
        </Button>
      </DialogActions>
    </Dialog>
  );
}
