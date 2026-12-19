// The pieces both invoices are made of: an online order's (pages/Invoice.jsx) and a sale's outside
// the website (admin/SaleInvoice.jsx), so the two look the same on paper.
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import { brand } from '../brand.js';

export const TITLES = { tax_invoice: 'Tax Invoice', bill_of_supply: 'Bill of Supply', invoice: 'Invoice' };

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
export const rupeesInWords = (minor) => `Indian Rupees ${inWords(Math.floor(minor / 100))}${minor % 100 ? ` and ${upTo99(minor % 100)} Paise` : ''} Only`;

// The lines of an address, each once (an address typed with the same line twice prints it once)
export const linesOf = (text) => {
  const seen = new Set();
  return String(text || '').split('\n').map((line) => line.trim()).filter((line) => line && !seen.has(line.toLowerCase()) && seen.add(line.toLowerCase()));
};

// The hairline between the invoice's parts
export const line = brand.lineSoft;
export const small = { fontSize: '.8rem', lineHeight: 1.55 };

export const Label = ({ children, sx }) => (
  <Typography sx={{ fontSize: '.68rem', fontWeight: 700, letterSpacing: '.12em', textTransform: 'uppercase', color: brand.primary.main, mb: 0.75, ...sx }}>{children}</Typography>
);

// A label and its value on one line
export function Fact({ label, children, strong }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 0.3 }}>
      <Typography sx={{ fontSize: '.8rem', color: 'text.secondary' }}>{label}</Typography>
      <Typography sx={{ fontSize: '.8rem', fontWeight: strong ? 700 : 600, textAlign: 'right' }}>{children}</Typography>
    </Stack>
  );
}

// A table of the invoice: `columns` are [heading, align?, width?]; `rows` are arrays of cells
// `lines`: its rows are the invoice's lines (marked for the tests)
export function Grid({ columns, rows, footer, lines, sx }) {
  const cell = { px: 1, py: 0.85, fontSize: '.78rem', borderBottom: `1px solid ${line}`, verticalAlign: 'top' };
  return (
    <Box component="table" sx={{ width: '100%', borderCollapse: 'collapse', '& th': { ...cell, bgcolor: brand.tintMid, color: brand.primary.dark, fontWeight: 700, fontSize: '.66rem', letterSpacing: '.06em', textTransform: 'uppercase', whiteSpace: 'nowrap', printColorAdjust: 'exact', WebkitPrintColorAdjust: 'exact' }, '& td': cell, '& tfoot td': { fontWeight: 700, borderBottom: 0, borderTop: `1.5px solid ${brand.ink}` }, '@media print': { '& th, & td': { py: 0.6 }, '& tr': { breakInside: 'avoid' } }, ...sx }}>
      <thead><tr>{columns.map(([heading, align, width]) => <th key={heading} style={{ textAlign: align || 'left', width }}>{heading}</th>)}</tr></thead>
      <tbody>{rows.map((cells, r) => <tr key={r} {...(lines && { 'data-invoice-line': true })}>{cells.map((value, c) => <td key={c} style={{ textAlign: columns[c][1] || 'left' }}>{value}</td>)}</tr>)}</tbody>
      {footer && <tfoot><tr>{footer.map((value, c) => <td key={c} style={{ textAlign: columns[c][1] || 'left' }}>{value}</td>)}</tr></tfoot>}
    </Box>
  );
}

// Who sold it: the supplier's name, address, GSTIN, FSSAI number, state, phone and email
export function SoldBy({ supplier, children }) {
  const stateWithCode = supplier.state ? `${supplier.state}${supplier.state_code ? ` (${supplier.state_code})` : ''}` : '—';
  return (
    <>
      <Label>Sold by</Label>
      <Typography sx={{ fontWeight: 800, fontSize: '1rem' }}>{supplier.name}</Typography>
      {supplier.trade_name && supplier.trade_name !== supplier.name && <Typography sx={{ ...small, color: 'text.secondary' }}>Trading as {supplier.trade_name}</Typography>}
      {linesOf(supplier.address).map((text) => <Typography key={text} sx={{ ...small, overflowWrap: 'anywhere' }}>{text}</Typography>)}
      <Box sx={{ mt: 1, display: 'grid', gridTemplateColumns: 'auto 1fr', columnGap: 1.5, rowGap: 0.2, '& p': small }}>
        <Typography sx={{ color: 'text.secondary' }}>GSTIN</Typography><Typography data-invoice-gstin sx={{ fontWeight: 700, letterSpacing: '.03em' }}>{supplier.gstin || 'Not registered'}</Typography>
        {supplier.fssai && <><Typography sx={{ color: 'text.secondary' }}>FSSAI Lic. No.</Typography><Typography sx={{ fontWeight: 600 }}>{supplier.fssai}</Typography></>}
        <Typography sx={{ color: 'text.secondary' }}>State</Typography><Typography>{stateWithCode}</Typography>
        {supplier.phone && <><Typography sx={{ color: 'text.secondary' }}>Phone</Typography><Typography>{supplier.phone}</Typography></>}
        {supplier.email && <><Typography sx={{ color: 'text.secondary' }}>Email</Typography><Typography sx={{ overflowWrap: 'anywhere' }}>{supplier.email}</Typography></>}
      </Box>
      {children}
    </>
  );
}

// The tax lines of the totals box: CGST and SGST, IGST, or the one tax
export function TaxFacts({ sheet, money, taxName }) {
  return (
    <>
      {sheet.split === 'cgst_sgst' && <><Fact label="CGST"><span data-invoice-tax="CGST">{money(sheet.cgst)}</span></Fact><Fact label="SGST"><span data-invoice-tax="SGST">{money(sheet.sgst)}</span></Fact></>}
      {sheet.split === 'igst' && <Fact label="IGST"><span data-invoice-tax="IGST">{money(sheet.igst)}</span></Fact>}
      {sheet.split === 'single' && <Fact label={taxName}><span data-invoice-tax={taxName}>{money(sheet.tax)}</span></Fact>}
    </>
  );
}

// The page's sheet of paper: A4 when printed, the white space round it its own padding. On paper
// the spacing inside is tighter than on screen (pages/Invoice.jsx), so an order's invoice fits one page.
export const sheetSx = (last) => ({
  maxWidth: 840, mx: 'auto', mb: last ? 0 : 3, bgcolor: '#fff', color: brand.ink, borderRadius: 3, boxShadow: `0 18px 44px rgba(${brand.rgb.shadow},.12)`, p: { xs: 2, sm: 4.5 },
  '@media print': { maxWidth: 'none', boxShadow: 'none', borderRadius: 0, p: '9mm 12mm', mb: 0, breakAfter: last ? 'auto' : 'page' },
});
export const pageSx = { minHeight: '100vh', bgcolor: brand.canvas, py: { xs: 2, sm: 4 }, px: { xs: 1.5, sm: 3 }, '@media print': { bgcolor: '#fff', p: 0, minHeight: 0 } };
export const printStyles = { '@media print': { '@page': { size: 'A4', margin: 0 }, body: { background: '#fff !important' }, '.no-print, .MuiFab-root': { display: 'none !important' } } };
