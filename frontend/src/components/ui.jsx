// Small building blocks shared by the storefront and the admin panel
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Divider from '@mui/material/Divider';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Step from '@mui/material/Step';
import StepLabel from '@mui/material/StepLabel';
import Stepper from '@mui/material/Stepper';
import TableContainer from '@mui/material/TableContainer';
import Typography from '@mui/material/Typography';
import { alpha, darken } from '@mui/material/styles';
import { admin, panel, statusTones } from '../theme.js';
import { formatMoney, STATUS_LABELS } from '../utils/format.js';
import { brand } from '../brand.js';
import { Ornament } from './boutique/parts.jsx';

export { Loading } from './Loader.jsx';

// Kurinji Roots' boutique look (brand.js) centres page titles under an ornament
const boutique = brand.style === 'boutique';

export const ErrorAlert = ({ children, sx }) => <Alert severity="error" sx={{ mb: 2, ...sx }}>{children}</Alert>;

// Bordered white box
export function Panel({ children, sx, ...props }) {
  return <Paper sx={{ ...panel, p: { xs: 2, sm: 3 }, ...sx }} {...props}>{children}</Paper>;
}

// Wraps a list's <Table>; wide tables scroll sideways on small screens instead of breaking the page.
// The look picked on 31 Dec 2026 from three drawn options ("C · Soft rows"): the list's toolbar is a
// white card of its own, then each row a white rounded card on the page, under plain column names;
// a totals row in the shop's deep colour; round page buttons.
export function TablePanel({ children }) {
  return <TableContainer data-table-panel sx={softRows}>{children}</TableContainer>;
}
const line = `1px solid ${admin.line}`;
const softRows = {
  pb: 0.5,
  '& [data-table-toolbar]': { bgcolor: '#fff', border: line, borderRadius: '16px', boxShadow: admin.shadow, mb: 0.75 },
  '& .MuiTable-root': { borderCollapse: 'separate', borderSpacing: '0 8px' },
  '& .MuiTableHead-root .MuiTableCell-root': { bgcolor: 'transparent', border: 0, pt: 1.25, pb: 0, color: admin.muted, fontSize: '.78rem', fontWeight: 600 },
  '& .MuiTableBody-root .MuiTableCell-root': { bgcolor: '#fff', borderTop: line, borderBottom: line, transition: 'background-color .15s' },
  '& .MuiTableBody-root .MuiTableCell-sizeMedium': { py: 1.4 },
  '& .MuiTableBody-root .MuiTableCell-root:first-of-type': { borderLeft: line, borderTopLeftRadius: 12, borderBottomLeftRadius: 12 },
  '& .MuiTableBody-root .MuiTableCell-root:last-of-type': { borderRight: line, borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  '& .MuiTableBody-root .MuiTableRow-hover:hover .MuiTableCell-root': { bgcolor: admin.thead },
  '& .MuiTableBody-root .MuiIconButton-root': { bgcolor: admin.canvas, '&:hover': { bgcolor: admin.line } },
  '& .MuiTableFooter-root .MuiTableCell-root': { bgcolor: admin.sideTop, color: '#fff', border: 0, fontWeight: 700, fontSize: '.9rem' },
  '& .MuiTableFooter-root .MuiTableCell-root:first-of-type': { borderTopLeftRadius: 12, borderBottomLeftRadius: 12 },
  '& .MuiTableFooter-root .MuiTableCell-root:last-of-type': { borderTopRightRadius: 12, borderBottomRightRadius: 12 },
  '& .MuiTablePagination-actions .MuiIconButton-root': { border: line, bgcolor: '#fff', width: 34, height: 34, ml: 0.75 },
};

// A day as a small tile in a list (the same look): the day of the month over its month, with the
// year when it is not this one. `day`: "2026-12-31" (a time after it is left out).
export function DayTile({ day }) {
  const text = String(day || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return <span>{day || '—'}</span>;
  const date = new Date(`${text}T00:00:00Z`);
  const month = date.toLocaleDateString('en-GB', { month: 'short', timeZone: 'UTC' });
  const thisYear = text.slice(0, 4) === String(new Date().getFullYear());
  return (
    <Box title={date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })} data-day-tile={text}
      sx={{ width: 46, py: 0.6, borderRadius: '10px', textAlign: 'center', lineHeight: 1.1, bgcolor: alpha(admin.accent, 0.16), color: darken(admin.accent, 0.45) }}>
      <Box sx={{ fontSize: '1rem', fontWeight: 700 }}>{Number(text.slice(8))}</Box>
      <Box sx={{ fontSize: '.64rem', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '.04em', whiteSpace: 'nowrap' }}>{month}{thisYear ? '' : ` ’${text.slice(2, 4)}`}</Box>
    </Box>
  );
}

// Page title with an optional action on the right
export function PageHeader({ title, action, subtitle }) {
  if (boutique) {
    return (
      <Box data-page-header sx={{ textAlign: 'center', mb: { xs: 3.5, md: 5 } }}>
        <Typography variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.7rem' }, fontWeight: 600, overflowWrap: 'anywhere' }}>{title}</Typography>
        <Ornament sx={{ my: 1.5 }} />
        {subtitle && <Typography color="text.secondary">{subtitle}</Typography>}
        {action && <Box sx={{ mt: 2, display: 'flex', justifyContent: 'center' }}>{action}</Box>}
      </Box>
    );
  }
  return (
    <Stack direction="row" spacing={2} sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1, mb: 2.5 }}>
      <Box>
        <Typography variant="h1">{title}</Typography>
        {subtitle && <Typography color="text.secondary" sx={{ mt: 0.5 }}>{subtitle}</Typography>}
      </Box>
      {action}
    </Stack>
  );
}

// The top of a section inside a panel: an icon tile, the title with a line of help, and an optional action
export function SectionHead({ icon, title, text, action }) {
  return (
    <Stack direction="row" spacing={2} data-section-head
      sx={{ alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1.5, mb: 3, pb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
      <Stack direction="row" spacing={1.75} sx={{ alignItems: 'center', minWidth: 0 }}>
        {icon && (
          <Box sx={{ display: 'grid', placeItems: 'center', width: 48, height: 48, borderRadius: 3, flexShrink: 0, '& svg': { fontSize: 26 },
            // The panels: the icon in the shop's deep colour on a pale tile
            ...(brand.panel
              ? { color: brand.primary.dark, bgcolor: brand.panel.well, border: 1, borderColor: brand.panel.line }
              : { color: '#fff', background: `linear-gradient(135deg, ${brand.primary.main}, ${brand.primary.light})`, boxShadow: `0 8px 18px rgba(${brand.rgb.primary},.28)` }) }}>
            {icon}
          </Box>
        )}
        <Box sx={{ minWidth: 0 }}>
          <Typography variant="h2">{title}</Typography>
          {text && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.25 }}>{text}</Typography>}
        </Box>
      </Stack>
      {action}
    </Stack>
  );
}

export function EmptyState({ icon, title, text, to, action }) {
  return (
    <Stack spacing={1.5} sx={{ alignItems: 'center', textAlign: 'center', py: { xs: 6, md: 9 }, px: 2 }}>
      {icon && (
        <Box sx={{ display: 'grid', placeItems: 'center', width: 104, height: 104, borderRadius: '50%', bgcolor: brand.tint, color: 'primary.light', animation: 'float 6s ease-in-out infinite', '& svg': { fontSize: 52 } }}>
          {icon}
        </Box>
      )}
      {title && <Typography variant="h1">{title}</Typography>}
      {text && <Typography color="text.secondary">{text}</Typography>}
      {to && <Button component={RouterLink} to={to} variant="contained" size="large" sx={{ mt: 1 }}>{action}</Button>}
    </Stack>
  );
}

const STATUS_COLORS = { awaiting_payment: 'default', processing: 'warning', ready: 'secondary', shipped: 'info', delivered: 'success', cancelled: 'error' };
// In the admin and seller panels a status is a coloured dot and its name
const STATUS_TONES = { awaiting_payment: 'grey', processing: 'accent', ready: 'teal', shipped: 'blue', delivered: 'green', cancelled: 'red' };
const inPanel = !!brand.panel;

// A coloured dot with a soft ring, and the words beside it
export function StatusDot({ tone = 'grey', label }) {
  const colour = statusTones[tone] || tone;
  return (
    <Box component="span" data-status-dot={tone} sx={{ display: 'inline-flex', alignItems: 'center', gap: 1, fontWeight: 500, fontSize: '.85rem', whiteSpace: 'nowrap', color: 'text.primary' }}>
      <Box component="span" sx={{ width: 8, height: 8, borderRadius: '50%', flexShrink: 0, bgcolor: colour, boxShadow: `0 0 0 3px ${colour}24` }} />
      {label}
    </Box>
  );
}

// A person's initials in a small round tile (the panels' lists of orders)
export function Initials({ name, size = 30 }) {
  const letters = String(name || '').trim().split(/\s+/).filter(Boolean).slice(0, 2).map((word) => word[0].toUpperCase()).join('') || '?';
  return (
    <Box component="span" aria-hidden sx={{ width: size, height: size, borderRadius: '50%', flexShrink: 0, display: 'inline-grid', placeItems: 'center', fontSize: size * 0.37, fontWeight: 700,
      color: brand.primary.dark, bgcolor: brand.panel ? brand.panel.well : brand.tint }}>{letters}</Box>
  );
}

export const StatusChip = ({ status }) => (inPanel
  ? <StatusDot tone={STATUS_TONES[status]} label={STATUS_LABELS[status] || status} />
  : <Chip size="small" variant="outlined" color={STATUS_COLORS[status] || 'default'} label={STATUS_LABELS[status] || status} />);

// Where a paid order is on its way: placed, approved and ready for shipment, shipped, delivered.
// The same bar on the admin panel, the seller panel and the customer's order page: only the steps
// the order has reached are coloured (ticked in the shop's colour, joined by a coloured line, the
// one it is at in bold); the steps still to come stay grey. `children` show beside it (the next
// step's button, or a note).
export const ORDER_STEPS = [['processing', 'Order placed'], ['ready', 'Ready for shipment'], ['shipped', 'Shipped'], ['delivered', 'Delivered']];
const PROGRESS_LOOK = {
  flex: 1,
  '& .MuiStepConnector-line': { borderTopWidth: 3, borderRadius: 2, borderColor: 'divider' },
  '& .MuiStepConnector-root.Mui-completed .MuiStepConnector-line': { borderColor: 'primary.main' },
  '& .MuiStepIcon-root': { color: 'action.disabled' },
  '& .MuiStepIcon-root.Mui-completed': { color: 'primary.main' },
  '& .MuiStepLabel-label': { color: 'text.disabled', fontWeight: 400 },
  '& .MuiStepLabel-label.Mui-completed': { color: 'text.primary', fontWeight: 500 },
  '& .MuiStepLabel-label.Mui-active': { color: 'primary.main', fontWeight: 700 },
};
export function OrderProgress({ status, children }) {
  const at = ORDER_STEPS.findIndex(([step]) => step === status);
  return (
    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' } }}>
      <Stepper activeStep={at} alternativeLabel sx={PROGRESS_LOOK} data-progress-at={status}>
        {ORDER_STEPS.map(([step, label], index) => (
          <Step key={step} completed={index <= at} active={index === at} data-step={step} data-reached={index <= at ? 'yes' : 'no'}><StepLabel>{label}</StepLabel></Step>
        ))}
      </Stepper>
      {children}
    </Stack>
  );
}

export const PaymentChip = ({ order }) => {
  const paid = order.payment_status === 'paid';
  if (inPanel) return <StatusDot tone={paid ? 'green' : 'grey'} label={paid ? 'Paid' : 'Not paid'} />;
  return paid ? <Chip size="small" color="success" variant="outlined" label="Paid" /> : <Chip size="small" variant="outlined" label="Not paid" />;
};

// Label on the left, value on the right
export function Row({ label, children, strong }) {
  return (
    <Stack direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 0.75, fontWeight: strong ? 700 : 400, fontSize: strong ? '1.1rem' : 'inherit' }}>
      <Box component="span" sx={{ color: strong ? 'text.primary' : 'text.secondary' }}>{label}</Box>
      <Box component="span" sx={{ textAlign: 'right', wordBreak: 'break-word' }}>{children}</Box>
    </Stack>
  );
}

// Subtotal, delivery and total. Works for a priced cart and for an order.
export function Totals({ of, currency }) {
  const money = (minor) => formatMoney(minor, currency);
  return (
    <Box>
      <Row label="Subtotal">{money(of.subtotal)}</Row>
      {/* A discount code: in a priced cart `coupon.code`, on an order `coupon_code` */}
      {of.discount > 0 && (
        <Row label={`Discount${(of.coupon_code || (of.coupon && of.coupon.code)) ? ` (${of.coupon_code || of.coupon.code})` : ''}`}>
          <Box component="span" data-discount-line sx={{ color: '#2f8f4e', fontWeight: 700 }}>−{money(of.discount)}</Box>
        </Row>
      )}
      {/* Tax charged on top of the listed prices is a line of its own… */}
      {of.tax > 0 && !of.tax_inclusive && <Row label={of.tax_label || 'Tax'}><span data-tax="added">{money(of.tax)}</span></Row>}
      <Row label="Delivery">
        <span data-shipping>
          {of.shipping === null || of.shipping === undefined
            ? (of.delivery?.serviceable === false ? 'Not available' : 'Worked out at checkout')
            : of.shipping > 0 ? money(of.shipping) : 'Free'}
        </span>
      </Row>
      <Divider sx={{ my: 1 }} />
      <Row label={of.shipping === null ? 'Total before delivery' : 'Total'} strong>{money(of.total)}</Row>
      {/* …and tax already inside the prices is mentioned under the total */}
      {of.tax > 0 && !!of.tax_inclusive && (
        <Typography variant="body2" color="text.secondary" data-tax="included" sx={{ textAlign: 'right' }}>Includes {of.tax_label || 'tax'} of {money(of.tax)}</Typography>
      )}
    </Box>
  );
}

// The lines of an order with its totals
// `codes` adds each line's SKU and barcode (for the admin, when packing)
export function OrderItems({ order, codes = false }) {
  const money = (minor) => formatMoney(minor, order.currency);
  const storeName = useSelector((state) => state.store.settings.store_name);
  const mixed = order.items.some((item) => item.seller_id);
  return (
    <Box>
      {order.items.map((item) => (
        <Stack key={item.id} direction="row" spacing={2} sx={{ justifyContent: 'space-between', py: 1.25, borderBottom: 1, borderColor: 'divider' }}>
          <Box component="span" sx={{ minWidth: 0 }}>
            {item.quantity} × {item.name}
            {item.unit && <Typography component="span" color="text.secondary"> ({item.unit})</Typography>}
            {codes && (item.sku || item.barcode) && (
              <Typography component="span" variant="body2" color="text.secondary" data-line-sku sx={{ display: 'block', fontSize: '.8rem' }}>
                {[item.sku && `SKU ${item.sku}`, item.barcode && `Barcode ${item.barcode}`].filter(Boolean).join(' · ')}
              </Typography>
            )}
            {/* With sellers involved, each line says who sends it and how far it has got */}
            {mixed && (
              <Typography component="span" variant="body2" color="text.secondary" data-line-seller sx={{ display: 'block' }}>
                Sold by {item.seller_name || storeName}
                {order.payment_status === 'paid' && order.status !== 'cancelled' && <> · <Box component="span" sx={{ fontWeight: 600, color: item.status === 'delivered' ? 'success.main' : item.status === 'shipped' ? 'info.main' : 'text.secondary' }}>{STATUS_LABELS[item.status] || item.status}</Box></>}
              </Typography>
            )}
          </Box>
          <Box component="span" sx={{ whiteSpace: 'nowrap' }}>{money(item.price * item.quantity)}</Box>
        </Stack>
      ))}
      <Box sx={{ mt: 1.5 }}><Totals of={order} currency={order.currency} /></Box>
    </Box>
  );
}
