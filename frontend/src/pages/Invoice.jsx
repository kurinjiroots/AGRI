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

// "9 Oct 2026" from the server's "YYYY-MM-DD HH:MM:SS" (UTC)
const day = (value) => new Date(value.replace(' ', 'T') + 'Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

const PROVIDERS = { razorpay: 'Online payment (Razorpay)', mock: 'Online payment (test)', stripe: 'Card (Stripe)', moyasar: 'Card (Moyasar)' };
const TITLES = { tax_invoice: 'Tax Invoice', bill_of_supply: 'Bill of Supply', invoice: 'Invoice' };

// ---- An amount in words, the Indian way (lakh, crore): "Indian Rupees Two Thousand Only" ----
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve', 'Thirteen',
  'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const upTo99 = (n) => (n < 20 ? ONES[n] : `${TENS[Math.floor(n / 10)]}${n % 10 ? ` ${ONES[n % 10]}` : ''}`);
const upTo999 = (n) => [n >= 100 && `${ONES[Math.floor(n / 100)]} Hundred`, n % 100 && upTo99(n % 100)].filter(Boolean).join(' ');
function inWords(n) {
  if (!n) return 'Zero';
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1000);
  return [crore && `${inWords(crore)} Crore`, lakh && `${upTo99(lakh)} Lakh`, thousand && `${upTo99(thousand)} Thousand`, n % 1000 && upTo999(n % 1000)].filter(Boolean).join(' ');
}
const rupeesInWords = (minor) => `Indian Rupees ${inWords(Math.floor(minor / 100))}${minor % 100 ? ` and ${upTo99(minor % 100)} Paise` : ''} Only`;

// The lines of an address, each once (an address typed with the same line twice prints it once)
const linesOf = (text) => {
  const seen = new Set();
  return String(text || '').split('\n').map((line) => line.trim()).filter((line) => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()));
};

const line = brand.lineSoft;
const Label = ({ children, sx }) => (
  <Typography sx={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: brand.primary.main, mb: 0.75, ...sx }}>{children}</Typography>
);
// A label and its value on one line
function Fact({ label, children, strong }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 0.3 }}>
      <Typography sx={{ fontSize: '.8rem', color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: '.8rem', fontWeight: strong ? 700 : 600, textAlign: 'right' }}>{children}</Typography>
    </Stack>
  );
}
const small = { fontSize: '.8rem', lineHeight: 1.55 };

function Party({ title, address }) {
  return (
    <Box sx={{ p: 2, minWidth: 0 }}>
      <Label>{title}</Label>
      <Typography sx={{ fontWeight: 700, fontSize: '.9rem' }}>{address.name}</Typography>
      {linesOf(address.address).map((text) => <Typography key={text} sx={{ ...small, overflowWrap: 'anywhere' }}>{text}</Typography>)}
      <Typography sx={small}>{cityLine(address)}, India</Typography>
      {address.phone && <Typography sx={small}>Phone: {address.phone}</Typography>}
    </Box>
  );
}

// A table of the invoice: `columns` are [heading, align?, width?]; `rows` are arrays of cells
// `lines`: its rows are the invoice's lines (marked for the tests)
function Grid({ columns, rows, footer, lines, sx }) {
  const cell = { px: 1, py: 0.85, fontSize: '.78rem', borderBottom: `1px solid ${line}`, verticalAlign: 'top' };
  return (
    <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& th': { ...cell, bgcolor: brand.tintMid, color: brand.primary.dark, fontWeight: 700, fontSize: '.66rem', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }, '& td': cell, '& tfoot td': { fontWeight: 700, borderBottom: 0, borderTop: `1.5px solid ${brand.ink}` }, ...sx }}>
      <thead><tr>{columns.map(([heading, align, width]) => <th key={heading} style={{ textAlign: align || 'left', width }}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((cells, r) => <tr key={r} {...(lines && { 'data-invoice-line': true })}>{cells.map((value, c) => <td key={c} style={{ textAlign: columns[c][1] || 'left' }}>{value}</td>)}</tr>)}</tbody>
      {footer && <tfoot><tr>{footer.map((value, c) => <td key={c} style={{ textAlign: columns[c][1] || 'left' }}>{value}</td>)}</tr></tfoot>}
    </Box>
  );
}

// A QR code of `text`, drawn as one SVG path with the standard light margin round it
function QrCode({ text, size = 92 }) {
  const { path, width } = useMemo(() => {
    const qr = qrCode(text);
    const quiet = 4;
    let d = '';
    for (let y = 0; y < qr.size; y++) for (let x = 0; x < qr.size; x++) if (qr.dark(x, y)) d += `M${x + quiet} ${y + quiet}h1v1h-1z`;
    return { path: d, width: qr.size + quiet * 2 };
  }, [text]);
  return (
    <Box component="svg" data-invoice-qr={text} viewBox={`0 0 ${width} ${width}`} role="img" aria-label="QR code that opens this invoice online"
      sx={{ width: size, height: size, flexShrink: 0, display: 'block', shapeRendering: 'crispEdges' }}>
      <rect width={width} height={width} fill="#fff" />
      <path d={path} fill="#000" />
    </Box>
  );
}

// One supplier's invoice, on its own page
// `first`: the sheet that carries the delivery charge; `last`: no page break after it
function Sheet({ sheet, invoice, order, settings, first, last }) {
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
    <Box data-invoice={sheet.number} data-invoice-kind={sheet.kind}
      sx={{ maxWidth: 840, mx: 'auto', mb: last ? 0 : 3, bgcolor: '#fff', color: brand.ink, borderRadius: 3, boxShadow: `0 18px 44px rgba(${brand.rgb.shadow},.12)`, p: { xs: 2, sm: 4.5 },
        '@media print': { maxWidth: 'none', boxShadow: 'none', borderRadius: 0, p: '12mm 13mm', mb: 0, breakAfter: last ? 'auto' : 'page' } }}>

      {/* The shop's logo and what the document is */}
      <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start', pb: 2 }}>
        <Box data-invoice-logo sx={{ '& svg': { height: { xs: 36, sm: 46 } } }}><Logo /></Box>
        <Box sx={{ textAlign: 'right' }}>
          <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: { xs: '1.35rem', sm: '1.75rem' }, letterSpacing: '.04em', color: brand.primary.main, lineHeight: 1.1, textTransform: 'uppercase' }}>{TITLES[sheet.kind]}</Typography>
          <Typography sx={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: 'text.secondary', mt: 0.5 }}>Original for recipient</Typography>
        </Box>
      </Stack>

      {/* Who sold it, and the invoice's own details */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.3fr 1fr' }, border: `1px solid ${line}`, borderRadius: 2, overflow: 'hidden' }}>
        <Box data-invoice-seller sx={{ p: 2, minWidth: 0, borderRight: { sm: `1px solid ${line}` }, borderBottom: { xs: `1px solid ${line}`, sm: 0 } }}>
          <Label>Sold by</Label>
          <Typography sx={{ fontWeight: 800, fontSize: '1rem' }}>{supplier.name}</Typography>
          {supplier.trade_name && supplier.trade_name !== supplier.name && <Typography sx={{ ...small, color: 'text.secondary' }}>Trading as {supplier.trade_name}</Typography>}
          {linesOf(supplier.address).map((text) => <Typography key={text} sx={{ ...small, overflowWrap: 'anywhere' }}>{text}</Typography>)}
          <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.2, '& p': small }}>
            <Typography sx={{ color: 'text.secondary' }}>GSTIN</Typography><Typography data-invoice-gstin sx={{ fontWeight: 700, letterSpacing: '.03em' }}>{supplier.gstin || 'Not registered'}</Typography>
            {supplier.fssai && <><Typography sx={{ color: 'text.secondary' }}>FSSAI Lic. No.</Typography><Typography sx={{ fontWeight: 600 }}>{supplier.fssai}</Typography></>}
            <Typography sx={{ color: 'text.secondary' }}>State</Typography><Typography>{stateWithCode(supplier.state, supplier.state_code)}</Typography>
            {supplier.phone && <><Typography sx={{ color: 'text.secondary' }}>Phone</Typography><Typography>{supplier.phone}</Typography></>}
            {supplier.email && <><Typography sx={{ color: 'text.secondary' }}>Email</Typography><Typography sx={{ overflowWrap: 'anywhere' }}>{supplier.email}</Typography></>}
          </Box>
          {supplier.seller_id && <Typography sx={{ ...small, mt: 1, color: 'text.secondary' }}>Sold on {settings.store_name}</Typography>}
        </Box>
        <Box sx={{ p: 2, bgcolor: brand.tintSoft, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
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
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, border: `1px solid ${line}`, borderTop: 0, borderRadius: '0 0 8px 8px', mb: 2.5, '& > div + div': { borderLeft: { sm: `1px solid ${line}` }, borderTop: { xs: `1px solid ${line}`, sm: 0 } } }}>
        <Box data-invoice-part="billing"><Party title="Bill to" address={billingOf(order)} /></Box>
        <Box data-invoice-part="delivery"><Party title="Ship to" address={deliveryOf(order)} /></Box>
      </Box>

      <Box sx={{ overflowX: 'auto' }}><Grid columns={columns} rows={rows} footer={footer} lines /></Box>

      {/* The amount in words, and what it all comes to */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 270px' }, gap: 3, mt: 2.5, breakInside: 'avoid' }}>
        <Box sx={{ minWidth: 0 }}>
          {order.currency === 'INR' && (
            <Box>
              <Label>Amount in words</Label>
              <Typography data-invoice-words sx={{ ...small, fontWeight: 600 }}>{rupeesInWords(sheet.total)}</Typography>
            </Box>
          )}
          <Typography sx={{ ...small, mt: 1.5, color: 'text.secondary' }}>
            {PROVIDERS[order.payment_provider] || 'Online payment'}{order.coupon_code && sheet.discount ? ` · Discount code ${order.coupon_code}` : ''}
          </Typography>
        </Box>
        <Box data-invoice-totals sx={{ alignSelf: 'start', border: `1px solid ${line}`, borderRadius: 2, p: 1.75 }}>
          <Fact label="Taxable value">{money(sheet.taxable)}</Fact>
          {sheet.split === 'cgst_sgst' && <><Fact label="CGST"><span data-invoice-tax="CGST">{money(sheet.cgst)}</span></Fact><Fact label="SGST"><span data-invoice-tax="SGST">{money(sheet.sgst)}</span></Fact></>}
          {sheet.split === 'igst' && <Fact label="IGST"><span data-invoice-tax="IGST">{money(sheet.igst)}</span></Fact>}
          {sheet.split === 'single' && <Fact label={taxName}><span data-invoice-tax={taxName}>{money(sheet.tax)}</span></Fact>}
          {first && <Fact label="Delivery charges">{sheet.delivery > 0 ? money(sheet.delivery) : 'Free'}</Fact>}
          <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mt: 1, pt: 1, borderTop: `2px solid ${brand.ink}` }}>
            <Typography sx={{ fontWeight: 800, fontSize: '.9rem' }}>{order.payment_status === 'paid' ? 'Total paid' : 'Total'}</Typography>
            <Typography data-invoice-total sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.25rem', color: brand.primary.dark }}>{money(sheet.total)}</Typography>
          </Stack>
        </Box>
      </Box>

      {/* The declaration, and a QR code that opens this invoice online (to check it, or get a copy) */}
      <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr auto' }, alignItems: 'center', gap: 3, mt: 3, pt: 2, borderTop: `1px solid ${line}`, breakInside: 'avoid' }}>
        <Box>
          <Label>Declaration</Label>
          <Typography sx={{ ...small, color: 'text.secondary' }}>
            We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.
            {supplier.seller_id ? ` These goods are sold by ${supplier.name} on ${settings.store_name}.` : ''}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', border: `1px solid ${line}`, borderRadius: 2, p: 1.25, justifySelf: { xs: 'start', sm: 'end' } }}>
          <QrCode text={`${window.location.origin}/order/${order.token}/invoice`} />
          <Box sx={{ maxWidth: 130 }}>
            <Typography sx={{ ...small, fontWeight: 700 }}>Scan to view online</Typography>
            <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>Opens this invoice on {settings.store_name}</Typography>
            <Typography sx={{ fontSize: '.72rem', fontWeight: 700, mt: 0.5 }}>{sheet.number}</Typography>
          </Box>
        </Stack>
      </Box>

      <Box sx={{ mt: 2.5, textAlign: 'center' }}>
        <Typography sx={{ fontSize: '.82rem', fontWeight: 600 }}>Thank you for shopping with {settings.store_name}.</Typography>
        <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>
          This is a computer-generated invoice and needs no signature.{settings.contact_email ? ` Questions about it? Write to ${settings.contact_email}${settings.contact_phone ? ` or call ${settings.contact_phone}` : ''}.` : ''}
        </Typography>
      </Box>
    </Box>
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
  const sheets = invoice.sheets || [];

  return (
    <Box sx={{ minHeight: '100vh', bgcolor: brand.canvas, py: { xs: 2, sm: 4 }, px: { xs: 1.5, sm: 3 }, '@media print': { bgcolor: '#fff', p: 0, minHeight: 0 } }}>
      {/* On paper: just the sheets. The white space round each is its own padding, so it is the
          same whatever margins are chosen in the print window (even "None"). */}
      <GlobalStyles styles={{ '@media print': { '@page': { size: 'A4', margin: 0 }, body: { background: '#fff !important' }, '.no-print': { display: 'none !important' } } }} />

      <Stack className="no-print" direction="row" spacing={1.5} sx={{ maxWidth: 840, mx: 'auto', mb: 2, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <Button component={RouterLink} to={`/order/${token}`} startIcon={<ArrowBackIcon />}>Back to the order</Button>
        {sheets.length > 1 && <Typography variant="body2" color="text.secondary">This order has {sheets.length} invoices, one from each seller.</Typography>}
        <Button variant="contained" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()}>Print / Save as PDF</Button>
      </Stack>

      {sheets.map((sheet, index) => <Sheet key={sheet.number} sheet={sheet} invoice={invoice} order={order} settings={settings} first={index === 0} last={index === sheets.length - 1} />)}
    </Box>
  );
}
