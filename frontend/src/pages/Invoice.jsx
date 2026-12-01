// The invoice of an order, laid out for printing on one A4 page. It exists once the order
// has been shipped; "Print / Save as PDF" uses the browser's own print window.
import { useEffect } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import GlobalStyles from '@mui/material/GlobalStyles';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import BrandIcon from '../components/BrandIcon.jsx';
import { useLoad } from '../hooks.js';
import { fetchOrder } from '../slices/orderSlice.js';
import { formatMoney } from '../utils/format.js';
import { AddressLines, billingOf, deliveryOf } from '../components/Address.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { displayFont } from '../theme.js';
import { brand } from '../brand.js';

// "9 Oct 2026" from the server's "YYYY-MM-DD HH:MM:SS" (UTC)
const day = (value) => new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const PROVIDERS = { razorpay: 'Online payment (Razorpay)', mock: 'Online payment (test)', stripe: 'Card (Stripe)', moyasar: 'Card (Moyasar)' };

const Label = ({ children }) => (
  <Typography sx={{ fontSize: '.72rem', fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: 'text.secondary', mb: 0.5 }}>{children}</Typography>
);

function Fact({ label, children }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 0.35 }}>
      <Typography variant="body2" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ fontWeight: 600, textAlign: 'right' }}>{children}</Typography>
    </Stack>
  );
}

export default function Invoice() {
  const { token } = useParams();
  const settings = useSelector((state) => state.store.settings);
  const { data: order, error, loading } = useLoad(fetchOrder, (state) => state.orders.current, token);
  const invoice = order?.invoice;

  // The file name the browser suggests when the invoice is saved as a PDF
  useEffect(() => {
    if (!invoice) return undefined;
    const before = document.title;
    document.title = `${invoice.number} ${settings.store_name}`;
    return () => { document.title = before; };
  }, [invoice, settings.store_name]);

  if (loading && !order) return <Loading fullPage label="Preparing the invoice…" />;
  if (error) return <EmptyState text={error.status === 404 ? 'We could not find that order.' : error.message} to="/" action="Back to the store" />;
  if (!invoice) {
    return <EmptyState title="No invoice yet" text="The invoice is issued when the order is shipped." to={`/order/${token}`} action="Back to the order" />;
  }

  const money = (minor) => formatMoney(minor, order.currency);

  // Tax, as the order was placed. Each line's taxable value is its amount without the tax.
  const taxed = order.tax > 0;
  const taxName = order.tax_label || 'Tax';
  const lines = order.items.map((item) => {
    const listed = item.price * item.quantity;
    const taxable = order.tax_inclusive ? listed - item.tax : listed;
    return { ...item, taxable, amount: taxable + item.tax };
  });
  const taxableTotal = lines.reduce((sum, line) => sum + line.taxable, 0);
  // GST is split by where the parcel goes: half central and half state inside the store's
  // own state, one integrated amount to any other state
  const same = (a, b) => a.trim().toLowerCase() === b.trim().toLowerCase();
  let taxRows = [[taxName, order.tax]];
  if (taxed && taxName.toUpperCase() === 'GST' && settings.store_state && order.state) {
    const half = Math.floor(order.tax / 2);
    taxRows = same(settings.store_state, order.state) ? [['CGST', half], ['SGST', order.tax - half]] : [['IGST', order.tax]];
  }
  const cell = { py: 1.1, px: 1.25, borderColor: brand.lineSoft };

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: brand.canvas, py: { xs: 2, sm: 4 }, px: { xs: 1.5, sm: 3 }, '@media print': { bgcolor: '#fff', p: 0, minHeight: 0 } }}>
      {/* On paper: just the sheet. The white space round it is the sheet's own padding, so it is
          the same whatever margins are chosen in the print window (even "None"). */}
      <GlobalStyles styles={{ '@media print': { '@page': { size: 'A4', margin: 0 }, body: { background: '#fff !important' }, '.no-print': { display: 'none !important' } } }} />

      <Stack className="no-print" direction="row" spacing={1.5} sx={{ maxWidth: 820, mx: 'auto', mb: 2, justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1 }}>
        <Button component={RouterLink} to={`/order/${token}`} startIcon={<ArrowBackIcon />}>Back to the order</Button>
        <Button variant="contained" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>Print / Save as PDF</Button>
      </Stack>

      <Box data-invoice={invoice.number}
        sx={{ maxWidth: 820, mx: 'auto', bgcolor: '#fff', color: brand.ink, borderRadius: 3, boxShadow: `0 18px 44px rgba(${brand.rgb.shadow},.12)`, p: { xs: 2.5, sm: 5 }, '@media print': { maxWidth: 'none', boxShadow: 'none', borderRadius: 0, p: '14mm 15mm' } }}>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} sx={{ justifyContent: 'space-between', pb: 3, borderBottom: `3px solid ${brand.primary.main}` }}>
          <Box data-invoice-seller sx={{ minWidth: 0 }}>
            <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1 }}>
              <Box sx={{ display: 'grid', placeItems: 'center', width: 40, height: 40, borderRadius: 2.5, color: '#fff', bgcolor: brand.primary.main, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}><BrandIcon /></Box>
              <Typography sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.5rem', letterSpacing: '-.02em', color: brand.primary.dark }}>{settings.store_name}</Typography>
            </Stack>
            {settings.store_address && <Typography variant="body2" sx={{ whiteSpace: 'pre-line', maxWidth: 320 }}>{settings.store_address}</Typography>}
            {settings.contact_phone && <Typography variant="body2">Phone: {settings.contact_phone}</Typography>}
            {settings.contact_email && <Typography variant="body2" sx={{ overflowWrap: 'anywhere' }}>Email: {settings.contact_email}</Typography>}
            {settings.gstin && <Typography variant="body2" sx={{ fontWeight: 600, mt: 0.5 }}>GSTIN: {settings.gstin}</Typography>}
          </Box>
          <Box sx={{ minWidth: { sm: 260 } }}>
            <Typography sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.9rem', letterSpacing: '.06em', color: brand.primary.main, textAlign: { sm: 'right' }, lineHeight: 1.1, mb: 1 }}>{taxed && settings.gstin ? 'TAX INVOICE' : 'INVOICE'}</Typography>
            <Fact label="Invoice no.">{invoice.number}</Fact>
            <Fact label="Invoice date">{day(invoice.date)}</Fact>
            <Fact label="Order no.">{order.order_no}</Fact>
            <Fact label="Order date">{day(order.created_at)}</Fact>
          </Box>
        </Stack>

        <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, py: 3 }}>
          <Box data-invoice-part="billing"><Label>Billed to</Label><AddressLines address={billingOf(order)} /></Box>
          <Box data-invoice-part="delivery"><Label>Shipped to</Label><AddressLines address={deliveryOf(order)} /></Box>
        </Box>

        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small" sx={{ '& th': { ...cell, bgcolor: brand.tintMid, color: brand.primary.dark, fontWeight: 700, fontSize: '.74rem', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }, '& td': cell }}>
            <TableHead>
              <TableRow>
                <TableCell sx={{ width: 36 }}>#</TableCell><TableCell>Item</TableCell><TableCell align="right">Qty</TableCell>
                <TableCell align="right">Price</TableCell>
                {taxed && <><TableCell align="right">Taxable value</TableCell><TableCell align="right">{taxName}</TableCell></>}
                <TableCell align="right">Amount</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {lines.map((item, index) => (
                <TableRow key={item.id} data-invoice-line sx={{ breakInside: 'avoid' }}>
                  <TableCell>{index + 1}</TableCell>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600 }}>{item.name}</Typography>
                    {(item.unit || item.hsn) && <Typography variant="body2" color="text.secondary">{[item.unit, item.hsn && `HSN ${item.hsn}`].filter(Boolean).join(' · ')}</Typography>}
                  </TableCell>
                  <TableCell align="right">{item.quantity}</TableCell>
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(item.price)}</TableCell>
                  {taxed && (
                    <>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>{money(item.taxable)}</TableCell>
                      <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                        {money(item.tax)}
                        <Typography variant="body2" color="text.secondary">{item.tax_rate}%</Typography>
                      </TableCell>
                    </>
                  )}
                  <TableCell align="right" sx={{ whiteSpace: 'nowrap', fontWeight: 600 }}>{money(item.amount)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>

        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={3} sx={{ justifyContent: 'space-between', mt: 3, breakInside: 'avoid' }}>
          <Box sx={{ minWidth: 0 }}>
            <Label>Payment</Label>
            <Typography variant="body2"><b>Paid</b>{order.paid_at ? ` on ${day(order.paid_at)}` : ''}</Typography>
            <Typography variant="body2" color="text.secondary">{PROVIDERS[order.payment_provider] || 'Online payment'}</Typography>
            {taxed && settings.store_state && order.state && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>Place of supply: {order.state}</Typography>}
          </Box>
          <Box data-invoice-totals sx={{ minWidth: { sm: 280 } }}>
            <Fact label={taxed ? 'Taxable value' : 'Subtotal'}>{money(taxed ? taxableTotal : order.subtotal)}</Fact>
            {taxed && taxRows.map(([name, amount]) => <Fact key={name} label={name}><span data-invoice-tax={name}>{money(amount)}</span></Fact>)}
            <Fact label="Delivery">{order.shipping > 0 ? money(order.shipping) : 'Free'}</Fact>
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mt: 1, pt: 1.25, borderTop: `2px solid ${brand.ink}` }}>
              <Typography sx={{ fontFamily: displayFont, fontWeight: 800 }}>Total paid</Typography>
              <Typography sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.35rem', color: brand.primary.dark }}>{money(order.total)}</Typography>
            </Stack>
          </Box>
        </Stack>

        <Box sx={{ mt: 5, pt: 2, borderTop: `1px solid ${brand.lineSoft}`, textAlign: 'center', breakInside: 'avoid' }}>
          <Typography sx={{ fontWeight: 600 }}>Thank you for shopping with {settings.store_name}.</Typography>
          <Typography variant="body2" color="text.secondary">This is a computer-generated invoice and does not need a signature.</Typography>
        </Box>
      </Box>
    </Box>
  );
}
