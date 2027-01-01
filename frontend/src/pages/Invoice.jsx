// The invoice of an order, laid out as an Indian GST tax invoice, one A4 page per supplier. It
// exists once the order has been shipped; "Print / Save as PDF" uses the browser's print window.
// Whoever sold the goods issues the invoice: the store for its own products, a seller for theirs,
// so an order with goods from more than one supplier has a page for each (backend invoiceService).
import { useEffect, useMemo } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink, useParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import GlobalStyles from '@mui/material/GlobalStyles';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import Logo from '../components/Logo.jsx';
import { useLoad } from '../hooks.js';
import { fetchOrder } from '../slices/orderSlice.js';
import { formatMoney } from '../utils/format.js';
import { billingOf, cityLine, deliveryOf } from '../components/Address.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { displayFont } from '../theme.js';
import { brand } from '../brand.js';
import { qrCode } from '../qr.js';
import { Fact, Grid, Label, SoldBy, TaxFacts, TITLES, line, linesOf, pageSx, printStyles, rupeesInWords, sheetSx, small } from '../components/invoiceParts.jsx';

// "9 Oct 2026" from the server's "YYYY-MM-DD HH:MM:SS" (UTC)
const day = (value) => new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const PROVIDERS = { razorpay: 'Online payment (Razorpay)', mock: 'Online payment (test)', stripe: 'Card (Stripe)', moyasar: 'Card (Moyasar)' };
// An order the shop took itself (admin › Offline sales › By courier), paid outside the website
const PAID_WITH = { cash: 'Cash', upi: 'UPI', bank: 'Bank transfer', card: 'Card', cheque: 'Cheque' };

function Party({ title, address }) {
  return (
    <Box sx={{ p: 2, minWidth: 0, '@media print': { px: 1.75, py: 1.25 } }}>
      <Label>{title}</Label>
      <Typography sx={{ fontWeight: 700, fontSize: '.9rem' }}>{address.name}</Typography>
      {linesOf(address.address).map((text) => <Typography key={text} sx={{ ...small, overflowWrap: 'anywhere' }}>{text}</Typography>)}
      <Typography sx={small}>{cityLine(address)}, India</Typography>
      {address.phone && <Typography sx={small}>Phone: {address.phone}</Typography>}
    </Box>
  );
}

// A QR code of `text`, drawn as one SVG path with the standard light margin round it
function QrCode({ text, size = 92, paper = 72 }) {
  const { path, width } = useMemo(() => {
    const qr = qrCode(text);
    const quiet = 4;
    let d = '';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.dark(x, y)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    return { path: d, width: qr.size + quiet * 2 };
  }, [text]);
  return (
    <Box component="svg" data-invoice-qr={text} viewBox={`0 0 ${width} ${width}`} role="img" aria-label="QR code that opens this invoice online"
      sx={{ width: size, height: size, flexShrink: 0, display: 'block', shapeRendering: 'crispEdges', '@media print': { width: paper, height: paper } }}>
      <rect width={width} height={width} fill="#fff" />
      <path d={path} fill="#000" />
    </Box>
  );
}

// One supplier's invoice, on its own page
// `first`: the sheet that carries the delivery charge; `last`: no page break after it
// `link`: the invoice on the shop's website, for its QR code
function Sheet({ sheet, invoice, order, settings, first, last, link }) {
  const money = (minor) => formatMoney(minor, order.currency);
  const { supplier } = sheet;
  const taxed = sheet.split !== 'none';
  const taxName = order.tax_label || 'Tax';
  const discounted = sheet.discount > 0;
  const place = invoice.place_of_supply;
  const stateWithCode = (state, code) => (state ? `${state}${code ? ` (${code})` : ''}` : '—');

  // The lines: their value before tax, the tax, and what they come to
  const columns = [['#', 'left', 28], ['Description', 'left'], ['HSN', 'left'], ['Qty', 'right'], ['Rate', 'right'],
    ...(discounted ? [['Discount', 'right']] : []), ['Taxable value', 'right'], ...(taxed ? [[`${taxName} %`, 'right'], [taxName, 'right']] : []), ['Amount', 'right']];
  const rows = sheet.lines.map((item, index) => [
    index + 1,
    <Box key="d"><Typography sx={{ fontSize: '.82rem', fontWeight: 600 }}>{item.name}</Typography>{(item.unit || item.sku) && <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>{[item.unit, item.sku && `SKU ${item.sku}`].filter(Boolean).join(' · ')}</Typography>}</Box>,
    item.hsn || '—', item.quantity, money(item.price),
    ...(discounted ? [item.discount ? `− ${money(item.discount)}` : '—'] : []),
    money(item.taxable), ...(taxed ? [`${item.tax_rate || 0}%`, money(item.tax)] : []), <b key="a">{money(item.amount)}</b>,
  ]);
  const footer = ['', 'Total', '', sheet.lines.reduce((n, item) => n + item.quantity, 0), '', ...(discounted ? [`− ${money(sheet.discount)}`] : []),
    money(sheet.taxable), ...(taxed ? ['', money(sheet.tax)] : []), money(sheet.taxable + sheet.tax)];

  return (
    <Box data-invoice={sheet.number} data-invoice-kind={sheet.kind} sx={sheetSx(last)}>

      {/* The shop's logo and what the document is */}
      <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start', pb: 2, '@media print': { pb: 1.25 } }}>
        <Box data-invoice-logo sx={{ '& svg': { height: { xs: 36, sm: 46 } } }}><Logo /></Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: { xs: '1.35rem', sm: '1.75rem' }, letterSpacing: '.04em', color: brand.primary.main, lineHeight: 1.1, textTransform: 'uppercase' }}>{TITLES[sheet.kind]}</Typography>
          <Typography sx={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: 'text.secondary', mt: 0.5 }}>Original for recipient</Typography>
        </Box>
      </Stack>

      {/* Who sold it, and the invoice's own details */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.3fr 1fr' }, border: `1px solid ${line}`, borderRadius: 2, overflow: 'hidden' }}>
        <Box data-invoice-seller sx={{ p: 2, '@media print': { px: 1.75, py: 1.25 }, minWidth: 0, borderRight: { sm: `1px solid ${line}` }, borderBottom: { xs: `1px solid ${line}`, sm: 0 } }}>
          <SoldBy supplier={supplier}>
            {supplier.seller_id && <Typography sx={{ ...small, mt: 1, color: 'text.secondary' }}>Sold on {settings.store_name}</Typography>}
          </SoldBy>
        </Box>
        <Box sx={{ p: 2, '@media print': { px: 1.75, py: 1.25 }, bgcolor: brand.tintSoft, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
          <Label>Invoice details</Label>
          <Fact label="Invoice no." strong>{sheet.number}</Fact>
          <Fact label="Invoice date">{day(invoice.date)}</Fact>
          <Fact label="Order no.">{order.order_no}</Fact>
          <Fact label="Order date">{day(order.created_at)}</Fact>
          <Fact label="Place of supply">{stateWithCode(place.state, place.code)}</Fact>
          <Fact label="Reverse charge">{invoice.reverse_charge ? 'Yes' : 'No'}</Fact>
          <Fact label="Payment">{order.payment_status === 'paid' ? `Paid${order.paid_at ? `, ${day(order.paid_at)}` : ''}` : 'Due'}</Fact>
        </Box>
      </Box>

      {/* Who it is billed and shipped to */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, border: `1px solid ${line}`, borderTop: 0, borderRadius: '0 0 8px 8px', mb: 2.5, '@media print': { mb: 1.5 }, '& > div + div': { borderLeft: { sm: `1px solid ${line}` }, borderTop: { xs: `1px solid ${line}`, sm: 0 } } }}>
        <Box data-invoice-part="billing"><Party title="Bill to" address={billingOf(order)} /></Box>
        <Box data-invoice-part="delivery"><Party title="Ship to" address={deliveryOf(order)} /></Box>
      </Box>

      <Box sx={{ overflowX: 'auto' }}><Grid columns={columns} rows={rows} footer={footer} lines /></Box>

      {/* The amount in words, and what it all comes to */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 270px' }, gap: 3, mt: 2.5, '@media print': { mt: 1.5 }, breakInside: 'avoid' }}>
        <Box sx={{ minWidth: 0 }}>
          {order.currency === 'INR' && (
            <Box>
              <Label>Amount in words</Label>
              <Typography data-invoice-words sx={{ ...small, fontWeight: 600 }}>{rupeesInWords(sheet.total)}</Typography>
            </Box>
          )}
          <Typography sx={{ ...small, mt: 1.5, color: 'text.secondary' }}>
            {order.paid_with ? `Paid by ${PAID_WITH[order.paid_with] || 'cash'}` : PROVIDERS[order.payment_provider] || 'Online payment'}{order.coupon_code && sheet.discount ? ` · Discount code ${order.coupon_code}` : ''}
          </Typography>
        </Box>
        <Box data-invoice-totals sx={{ alignSelf: 'start', border: `1px solid ${line}`, borderRadius: 2, p: 1.75 }}>
          <Fact label="Taxable value">{money(sheet.taxable)}</Fact>
          <TaxFacts sheet={sheet} money={money} taxName={taxName} />
          {first && <Fact label="Delivery charges">{sheet.delivery > 0 ? money(sheet.delivery) : 'Free'}</Fact>}
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mt: 1, pt: 1, borderTop: `2px solid ${brand.ink}` }}>
            <Typography sx={{ fontWeight: 800, fontSize: '.9rem' }}>{order.payment_status === 'paid' ? 'Total paid' : 'Total'}</Typography>
            <Typography data-invoice-total sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.25rem', color: brand.primary.dark }}>{money(sheet.total)}</Typography>
          </Stack>
        </Box>
      </Box>

      {/* The declaration, and a QR code that opens this invoice online (to check it, or get a copy) */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center', gap: 3, mt: 3, pt: 2, '@media print': { mt: 1.75, pt: 1.5 }, borderTop: `1px solid ${line}`, breakInside: 'avoid' }}>
        <Box>
          <Label>Declaration</Label>
          <Typography sx={{ ...small, color: 'text.secondary' }}>
            We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
            {supplier.seller_id ? ` These goods are sold by ${supplier.name} on ${settings.store_name}.` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', border: `1px solid ${line}`, borderRadius: 2, p: 1.25, justifySelf: { xs: 'start', sm: 'end' } }}>
          <QrCode text={link} />
          <Box sx={{ maxWidth: 130 }}>
            <Typography sx={{ ...small, fontWeight: 700 }}>Scan to view online</Typography>
            <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>Opens this invoice on {settings.store_name}</Typography>
            <Typography sx={{ fontSize: '.72rem', fontWeight: 700, mt: 0.5 }}>{sheet.number}</Typography>
          </Box>
        </Stack>
      </Box>

      <Box sx={{ mt: 2.5, textAlign: 'center', breakInside: 'avoid', '@media print': { mt: 1.5 } }}>
        <Typography sx={{ fontSize: '.82rem', fontWeight: 600 }}>Thank you for shopping with {settings.store_name}.</Typography>
        <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>
          This is a computer-generated invoice and needs no signature.{settings.contact_email ? ` Questions about it? Write to ${settings.contact_email}${settings.contact_phone ? ` or call ${settings.contact_phone}` : ''}.` : ''}
        </Typography>
      </Box>
    </Box>
  );
}

// The customer's invoice, from their order page: theirs once their delivery is booked (the admin
// opens it from the order as soon as it is approved: admin/OrderInvoice.jsx)
export default function Invoice() {
  const { token } = useParams();
  const { data: order, error, loading } = useLoad(fetchOrder, (state) => state.orders.current, token);

  if (loading && !order) return <Loading fullPage label="Preparing the invoice…" />;
  if (error) return <EmptyState text={error.status === 404 ? 'We could not find that order.' : error.message} to="/" action="Back to the store" />;
  if (!order.invoice) {
    return <EmptyState title="No invoice yet" text="Your invoice is ready once your delivery is booked." to={`/order/${token}`} action="Back to the order" />;
  }
  return <InvoiceSheets order={order} link={`${window.location.origin}/order/${token}/invoice`}
    back={<Button component={RouterLink} to={`/order/${token}`} startIcon={<ArrowBackIcon />}>Back to the order</Button>} />;
}

// An order's invoice sheets (order.invoice), with a button to print them or save them as a PDF.
// `link`: the invoice on the shop's website (its QR code); `back`: a way back, if any.
export function InvoiceSheets({ order, link, back = null }) {
  const settings = useSelector((state) => state.store.settings);
  const { invoice } = order;

  // The file name the browser suggests when the invoice is saved as a PDF
  useEffect(() => {
    const before = document.title;
    document.title = `${invoice.number} ${settings.store_name}`;
    return () => { document.title = before; };
  }, [invoice, settings.store_name]);

  const sheets = invoice.sheets || [];
  return (
    <Box sx={pageSx}>
      {/* On paper: just the sheets. The white space round each is its own padding, so it is the
          same whatever margins are chosen in the print window (even "None"). */}
      <GlobalStyles styles={printStyles} />

      <Stack className="no-print" direction="row" spacing={1.5} sx={{ maxWidth: 840, mx: 'auto', mb: 2, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        {back || <Box />}
        {sheets.length > 1 && <Typography variant="body2" color="text.secondary">This order has {sheets.length} invoices, one from each seller.</Typography>}
        <Button variant="contained" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>Print / Save as PDF</Button>
      </Stack>

      {sheets.map((sheet, index) => <Sheet key={sheet.number} sheet={sheet} invoice={invoice} order={order} settings={settings} link={link} first={index === 0} last={index === sheets.length - 1} />)}
    </Box>
  );
}
