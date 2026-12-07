import { useEffect, useState } from 'react';
import { useDispatch } from 'react-redux';
import { Link as RouterLink, useSearchParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import IconButton from '@mui/material/IconButton';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import CloseIcon from '@mui/icons-material/Close';
import DeleteOutlineIcon from '@mui/icons-material/DeleteOutlined';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import * as adminService from '../services/adminService.js';
import { confirmAction, notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';
import { ErrorAlert, Loading, PageHeader, Row, TablePanel } from '../components/ui.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { ENQUIRY_COLUMNS, ENQUIRY_STATUS } from './exportColumns.js';

const FILTERS = [['new', 'New'], ['contacted', 'Contacted'], ['closed', 'Closed'], ['all', 'All enquiries']];
const COLOURS = { new: 'warning', contacted: 'info', closed: 'default' };
const NOTE_MAX = 1000;

export const EnquiryStatusChip = ({ status }) => <Chip size="small" color={COLOURS[status] || 'default'} label={ENQUIRY_STATUS[status] || status} data-enquiry-status={status} />;

// The enquiry's product and pack size: "Nilgiris Mace · 100 g"
const productOf = (e) => [e.product_name, e.size].filter(Boolean).join(' · ');
// A wa.me link to the shopper, with a first line already typed
function whatsappTo(e) {
  const digits = String(e.phone || '').replace(/\D/g, '');
  const number = digits.length === 10 ? `91${digits}` : digits.replace(/^0+/, '');
  if (number.length < 11) return '';
  const hello = `Hi ${e.name}, thank you for your enquiry about ${e.quantity} of ${productOf(e)} at ${storeLabel(e.store || currentStore())}.`;
  return `https://wa.me/${number}?text=${encodeURIComponent(hello)}`;
}

// Call, WhatsApp and email buttons for one enquiry
function ContactButtons({ enquiry, size = 'small' }) {
  const whatsapp = whatsappTo(enquiry);
  return (
    <Stack direction="row" spacing={0.5} onClick={(event) => event.stopPropagation()}>
      <Tooltip title={`Call ${enquiry.phone}`}><IconButton size={size} component="a" href={`tel:${enquiry.phone}`} aria-label={`Call ${enquiry.name}`}><PhoneOutlinedIcon fontSize="small" /></IconButton></Tooltip>
      {whatsapp && <Tooltip title="WhatsApp them"><IconButton size={size} component="a" href={whatsapp} target="_blank" rel="noopener noreferrer" aria-label={`WhatsApp ${enquiry.name}`} sx={{ color: '#128c4a' }}><WhatsAppIcon fontSize="small" /></IconButton></Tooltip>}
      {enquiry.email && <Tooltip title={`Email ${enquiry.email}`}><IconButton size={size} component="a" href={`mailto:${enquiry.email}?subject=${encodeURIComponent(`Your enquiry for ${enquiry.product_name}`)}`} aria-label={`Email ${enquiry.name}`}><EmailOutlinedIcon fontSize="small" /></IconButton></Tooltip>}
    </Stack>
  );
}

// One enquiry: everything they sent, where it stands and the shop's note on it
function EnquiryDialog({ enquiry, onClose, onSaved }) {
  const [status, setStatus] = useState(enquiry.status);
  const [note, setNote] = useState(enquiry.note || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  // A new enquiry opened is usually one being dealt with: Contacted is offered straight away
  const suggested = enquiry.status === 'new' && status === 'new';

  async function save() {
    setBusy(true);
    setError(null);
    try {
      await adminService.updateEnquiry(enquiry.id, { status, note });
      notifySuccess('Enquiry saved');
      onSaved();
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }

  async function remove() {
    if (!await confirmAction({ title: `Delete enquiry #${enquiry.id}?`, text: `From ${enquiry.name}, for ${enquiry.quantity} of ${productOf(enquiry)}. This cannot be undone.` })) return;
    setBusy(true);
    try {
      await adminService.deleteEnquiry(enquiry.id);
      notifySuccess('Enquiry deleted');
      onSaved();
    } catch (err) {
      notifyError(err.message);
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="sm" data-enquiry-dialog={enquiry.id}>
      <DialogTitle sx={{ display: 'flex', alignItems: 'center', gap: 1.5 }}>
        <Box sx={{ flex: 1, minWidth: 0 }}>
          Enquiry #{enquiry.id}
          <Typography variant="body2" color="text.secondary">Sent {formatDate(enquiry.created_at)}</Typography>
        </Box>
        <EnquiryStatusChip status={enquiry.status} />
        <IconButton aria-label="Close" onClick={onClose} edge="end"><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <Typography variant="overline" color="text.secondary">What they want</Typography>
        <Row label="Product">
          <Link href={siteUrl(enquiry.store || currentStore(), `/product/${enquiry.product_slug}`)} target="_blank" rel="noopener noreferrer" underline="hover">{enquiry.product_name}</Link>
        </Row>
        {enquiry.size && <Row label="Pack size">{enquiry.size}</Row>}
        <Row label="Quantity" strong>{enquiry.quantity}</Row>
        {enquiry.seller_name && <Row label="Seller">{enquiry.seller_name}</Row>}
        {enquiry.message && (
          <Box sx={{ mt: 1.5, p: 1.5, borderRadius: 2, bgcolor: 'action.hover' }} data-enquiry-message>
            <Typography variant="body2" sx={{ whiteSpace: 'pre-line', overflowWrap: 'anywhere' }}>{enquiry.message}</Typography>
          </Box>
        )}

        <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mt: 2.5 }}>Who sent it</Typography>
        <Row label="Name">{enquiry.name}</Row>
        {enquiry.business && <Row label="Business">{enquiry.business}</Row>}
        <Row label="Phone"><Link href={`tel:${enquiry.phone}`} underline="hover">{enquiry.phone}</Link></Row>
        {enquiry.email && <Row label="Email"><Link href={`mailto:${enquiry.email}`} underline="hover" sx={{ overflowWrap: 'anywhere' }}>{enquiry.email}</Link></Row>}
        {enquiry.city && <Row label="Town / city">{enquiry.city}</Row>}
        {enquiry.customer_id && <Row label="Account"><Link component={RouterLink} to={`/customers/${enquiry.customer_id}`} underline="hover" onClick={onClose}>See their account</Link></Row>}
        <Box sx={{ mt: 1 }}><ContactButtons enquiry={enquiry} size="medium" /></Box>

        <Typography variant="overline" color="text.secondary" sx={{ display: 'block', mt: 2.5, mb: 0.75 }}>Where it stands</Typography>
        <ToggleButtonGroup exclusive size="small" color="primary" value={status} onChange={(e, value) => value && setStatus(value)} aria-label="Status" data-enquiry-set-status>
          {FILTERS.filter(([value]) => value !== 'all').map(([value, label]) => <ToggleButton key={value} value={value} data-status={value}>{label}</ToggleButton>)}
        </ToggleButtonGroup>
        {suggested && <Typography variant="body2" color="text.secondary" sx={{ mt: 0.75 }}>Called or written back? Mark it Contacted.</Typography>}
        <TextField fullWidth multiline minRows={2} label="Your note" placeholder="What you offered, when to call back…" value={note}
          onChange={(e) => setNote(e.target.value.slice(0, NOTE_MAX))} helperText={`Only you see this · ${note.length} / ${NOTE_MAX}`}
          sx={{ mt: 2 }} slotProps={{ htmlInput: { 'data-enquiry-note': true } }} />
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 2 }}>
        <Button color="error" startIcon={<DeleteOutlineIcon />} onClick={remove} disabled={busy} sx={{ mr: 'auto' }} data-enquiry-delete>Delete</Button>
        <Button onClick={onClose}>Cancel</Button>
        <Button variant="contained" onClick={save} disabled={busy} data-enquiry-save>Save</Button>
      </DialogActions>
    </Dialog>
  );
}

export default function Enquiries() {
  const dispatch = useDispatch();
  const [params] = useSearchParams();
  const requested = params.get('status');
  const filter = FILTERS.some(([value]) => value === requested) ? requested : 'new';
  // The server searches the enquiries under the tab and sends one page of them at a time
  const table = useServerTable(adminService.listEnquiries, { filters: { status: filter === 'all' ? '' : filter } });
  const enquiries = table.rows;
  const { error } = table;
  const [open, setOpen] = useState(null);
  // The menu's count of new enquiries follows the list
  useEffect(() => { if (enquiries) dispatch(fetchDashboard()); }, [dispatch, enquiries]);

  return (
    <>
      <PageHeader title="Bulk enquiries" subtitle="Shoppers asking for a price on a larger quantity, from a product’s page. Call or write back, then mark where each one stands." />
      <Tabs value={filter} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        {FILTERS.map(([value, label]) => <Tab key={value} value={value} label={label} component={RouterLink} to={`/enquiries?status=${value}`} />)}
      </Tabs>
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!enquiries && !error && <Loading />}
      {enquiries && table.all === 0 && (
        filter === 'new'
          ? <AdminEmpty tone="good" title="All caught up" text="No new bulk enquiry is waiting. Shoppers send them with the “Bulk enquiry” button on any product’s page." action={<Button component={RouterLink} to="/enquiries?status=all" variant="outlined">See all enquiries</Button>} />
          : <AdminEmpty title="No enquiries here" text="Bulk enquiries shoppers send from a product’s page show up in this list." />
      )}
      {enquiries && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by name, phone, product, quantity or message…"
            download={async () => ({ title: 'Bulk enquiries', columns: ENQUIRY_COLUMNS, rows: await table.everyRow() })} />
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow>
                <TableCell>Enquiry</TableCell><TableCell>Product and quantity</TableCell><TableCell>From</TableCell>
                <TableCell>Contact</TableCell><TableCell>Status</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {enquiries.map((e) => (
                <TableRow key={e.id} hover data-enquiry-row={e.id} onClick={() => setOpen(e)} sx={{ cursor: 'pointer' }}>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    <Typography sx={{ fontWeight: 600 }}>#{e.id}</Typography>
                    <Typography variant="body2" color="text.secondary">{formatDate(e.created_at)}</Typography>
                  </TableCell>
                  <TableCell sx={{ maxWidth: 320 }}>
                    <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{e.quantity}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{productOf(e)}</Typography>
                    {e.message && <Typography variant="body2" color="text.secondary" noWrap sx={{ fontStyle: 'italic' }}>“{e.message}”</Typography>}
                  </TableCell>
                  <TableCell sx={{ maxWidth: 240 }}>
                    <Typography sx={{ fontWeight: 500, overflowWrap: 'anywhere' }}>{e.name}</Typography>
                    <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>{[e.business, e.city].filter(Boolean).join(' · ')}</Typography>
                  </TableCell>
                  <TableCell>
                    <Typography variant="body2" sx={{ whiteSpace: 'nowrap' }}>{e.phone}</Typography>
                    <ContactButtons enquiry={e} />
                  </TableCell>
                  <TableCell><EnquiryStatusChip status={e.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
      {open && <EnquiryDialog key={open.id} enquiry={open} onClose={() => setOpen(null)} onSaved={() => { setOpen(null); table.reload(); }} />}
    </>
  );
}
