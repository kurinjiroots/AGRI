// The invoice of a sale outside the website (Offline sales): the shop's, numbered as the sale, laid
// out as the online orders' invoices are (components/invoiceParts.jsx) on one A4 page. It opens on
// its own, without the panel round it, so "Print / Save as PDF" prints only the invoice.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { useParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import GlobalStyles from '@mui/material/GlobalStyles';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import PrintOutlinedIcon from '@mui/icons-material/PrintOutlined';
import Logo from '../components/Logo.jsx';
import { Fact, Grid, Label, SoldBy, TaxFacts, TITLES, line, linesOf, pageSx, printStyles, rupeesInWords, sheetSx, small } from '../components/invoiceParts.jsx';
import { EmptyState, Loading } from '../components/ui.jsx';
import { getSaleInvoice } from '../services/adminService.js';
import { formatMoney } from '../utils/format.js';
import { displayFont } from '../theme.js';
import { brand } from '../brand.js';
import { KG, qtyText } from './stockTools.jsx';

const KINDS = { counter: 'Counter sale', wholesale: 'Wholesale' };
// "13 Dec 2026" from the sale's "2026-12-13"
const dayText = (day) => new Date(`${day}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

export default function SaleInvoice() {
  const { id } = useParams();
  const settings = useSelector((state) => state.store.settings);
  const [invoice, setInvoice] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    getSaleInvoice(id).then(setInvoice).catch(setError);
  }, [id]);
  // The file name the browser suggests when the invoice is saved as a PDF
  useEffect(() => {
    if (!invoice) return undefined;
    const before = document.title;
    document.title = `${invoice.number} ${settings.store_name}`;
    return () => { document.title = before; };
  }, [invoice, settings.store_name]);

  if (error) return <EmptyState text={error.status === 404 ? 'We could not find that sale.' : error.message} to="/sales" action="Back to offline sales" />;
  if (!invoice) return <Loading fullPage label="Preparing the invoice…" />;

  const money = (minor) => formatMoney(minor, settings.currency || 'INR');
  const taxed = invoice.split !== 'none';
  const taxName = settings.tax_label || 'GST';
  const { buyer, place_of_supply: place } = invoice;
  const due = invoice.total - invoice.paid;

  const columns = [['#', 'left', 28], ['Description', 'left'], ['HSN', 'left'], ['Qty', 'right'], ['Rate', 'right'],
    ['Taxable value', 'right'], ...(taxed ? [[`${taxName} %`, 'right'], [taxName, 'right']] : []), ['Amount', 'right']];
  const rows = invoice.lines.map((item, index) => [
    index + 1,
    <Box key="d"><Typography sx={{ fontSize: '.82rem', fontWeight: 600 }}>{item.name}</Typography>{(item.label || item.sku) && <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>{[item.label, item.sku && `SKU ${item.sku}`].filter(Boolean).join(' · ')}</Typography>}</Box>,
    item.hsn || '—', qtyText(item.qty, item.unit, 'pcs'), `${money(item.price)}${item.unit === KG ? '/kg' : ''}`,
    money(item.taxable), ...(taxed ? [`${item.tax_rate || 0}%`, money(item.tax)] : []), <b key="a">{money(item.amount)}</b>,
  ]);
  const footer = ['', 'Total', '', '', '', money(invoice.taxable), ...(taxed ? ['', money(invoice.tax)] : []), money(invoice.total)];

  return (
    <Box sx={pageSx}>
      <GlobalStyles styles={printStyles} />
      <Stack className="no-print" direction="row" spacing={1.5} sx={{ maxWidth: 840, mx: 'auto', mb: 2, justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', rowGap: 1 }}>
        <Typography variant="body2" color="text.secondary">Invoice of offline sale {invoice.number}</Typography>
        <Button variant="contained" startIcon={<PrintOutlinedIcon />} onClick={() => window.print()} data-print-invoice>Print / Save as PDF</Button>
      </Stack>

      <Box data-invoice={invoice.number} data-invoice-kind={invoice.kind} sx={sheetSx(true)}>
        <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', alignItems: 'flex-start', pb: 2 }}>
          <Box data-invoice-logo sx={{ '& svg': { height: { xs: 36, sm: 46 } } }}><Logo /></Box>
          <Box sx={{ textAlign: 'right' }}>
            <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: { xs: '1.35rem', sm: '1.75rem' }, letterSpacing: '.04em', color: brand.primary.main, lineHeight: 1.1, textTransform: 'uppercase' }}>{TITLES[invoice.kind]}</Typography>
            <Typography sx={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.14em', textTransform: 'uppercase', color: 'text.secondary', mt: 0.5 }}>Original for recipient</Typography>
          </Box>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1.3fr 1fr' }, border: `1px solid ${line}`, borderRadius: 2, overflow: 'hidden' }}>
          <Box data-invoice-seller sx={{ p: 2, minWidth: 0, borderRight: { sm: `1px solid ${line}` }, borderBottom: { xs: `1px solid ${line}`, sm: 0 } }}>
            <SoldBy supplier={invoice.supplier} />
          </Box>
          <Box sx={{ p: 2, bgcolor: brand.tintSoft, printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }}>
            <Label>Invoice details</Label>
            <Fact label="Invoice no." strong>{invoice.number}</Fact>
            <Fact label="Invoice date">{dayText(invoice.date)}</Fact>
            <Fact label="Sale">{KINDS[invoice.sale_kind]}</Fact>
            <Fact label="Place of supply">{place.state ? `${place.state}${place.code ? ` (${place.code})` : ''}` : '—'}</Fact>
            <Fact label="Reverse charge">{invoice.reverse_charge ? 'Yes' : 'No'}</Fact>
            <Fact label="Payment">{due <= 0 ? 'Paid' : invoice.paid > 0 ? 'Part paid' : 'Due'}</Fact>
          </Box>
        </Box>

        <Box data-invoice-part="billing" sx={{ border: `1px solid ${line}`, borderTop: 0, borderRadius: '0 0 8px 8px', mb: 2.5, p: 2 }}>
          <Label>Bill to</Label>
          <Typography sx={{ fontWeight: 700, fontSize: '.9rem' }}>{buyer.name || (invoice.sale_kind === 'counter' ? 'Counter customer' : '—')}</Typography>
          {linesOf(buyer.address).map((text) => <Typography key={text} sx={{ ...small, overflowWrap: 'anywhere' }}>{text}</Typography>)}
          {buyer.phone && <Typography sx={small}>Phone: {buyer.phone}</Typography>}
          {buyer.gstin && <Typography sx={small}>GSTIN: <b data-invoice-buyer-gstin>{buyer.gstin}</b></Typography>}
        </Box>

        <Box sx={{ overflowX: 'auto' }}><Grid columns={columns} rows={rows} footer={footer} lines /></Box>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 270px' }, gap: 3, mt: 2.5, breakInside: 'avoid' }}>
          <Box sx={{ minWidth: 0 }}>
            {(settings.currency || 'INR') === 'INR' && (
              <>
                <Label>Amount in words</Label>
                <Typography data-invoice-words sx={{ ...small, fontWeight: 600 }}>{rupeesInWords(invoice.total)}</Typography>
              </>
            )}
            {invoice.inclusive && taxed && <Typography sx={{ ...small, mt: 1.5, color: 'text.secondary' }}>Rates include {taxName}.</Typography>}
            {invoice.note && <Typography sx={{ ...small, mt: 1, color: 'text.secondary' }}>{invoice.note}</Typography>}
          </Box>
          <Box data-invoice-totals sx={{ alignSelf: 'start', border: `1px solid ${line}`, borderRadius: 2, p: 1.75 }}>
            <Fact label="Taxable value">{money(invoice.taxable)}</Fact>
            <TaxFacts sheet={invoice} money={money} taxName={taxName} />
            <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'baseline', mt: 1, pt: 1, borderTop: `2px solid ${brand.ink}` }}>
              <Typography sx={{ fontWeight: 800, fontSize: '.9rem' }}>Total</Typography>
              <Typography data-invoice-total sx={{ fontFamily: displayFont, fontWeight: 800, fontSize: '1.25rem', color: brand.primary.dark }}>{money(invoice.total)}</Typography>
            </Stack>
            {invoice.paid > 0 && due > 0 && <Fact label="Paid">{money(invoice.paid)}</Fact>}
            {due > 0 && <Fact label="Balance due" strong>{money(due)}</Fact>}
          </Box>
        </Box>

        <Box sx={{ mt: 3, pt: 2, borderTop: `1px solid ${line}`, breakInside: 'avoid' }}>
          <Label>Declaration</Label>
          <Typography sx={{ ...small, color: 'text.secondary' }}>We declare that this invoice shows the actual price of the goods described and that all particulars are true and correct.</Typography>
        </Box>
        <Box sx={{ mt: 2.5, textAlign: 'center' }}>
          <Typography sx={{ fontSize: '.82rem', fontWeight: 600 }}>Thank you for buying from {settings.store_name}.</Typography>
          <Typography sx={{ fontSize: '.72rem', color: 'text.secondary' }}>
            This is a computer-generated invoice and needs no signature.{settings.contact_email ? ` Questions about it? Write to ${settings.contact_email}${settings.contact_phone ? ` or call ${settings.contact_phone}` : ''}.` : ''}
          </Typography>
        </Box>
      </Box>
    </Box>
  );
}
