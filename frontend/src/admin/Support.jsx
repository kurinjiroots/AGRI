import { useDispatch } from 'react-redux';
import { Link as RouterLink, useParams, useSearchParams } from 'react-router';
import Avatar from '@mui/material/Avatar';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Tabs from '@mui/material/Tabs';
import Typography from '@mui/material/Typography';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import PhoneOutlinedIcon from '@mui/icons-material/PhoneOutlined';
import ReplayIcon from '@mui/icons-material/Replay';
import { useLoad } from '../hooks.js';
import { fetchDashboard } from '../slices/adminDashboardSlice.js';
import { fetchAdminSupportTicket, replyAdminSupportTicket, setSupportStatus } from '../slices/adminSupportSlice.js';
import * as adminService from '../services/adminService.js';
import { notifyError, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { ReplyBox, SupportStatusChip, Thread } from '../components/Support.jsx';
import { ErrorAlert, Loading, PageHeader, Panel, Row, TablePanel } from '../components/ui.jsx';
import { BackLink } from './Products.jsx';
import { AdminEmpty, NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { SUPPORT_COLUMNS } from './exportColumns.js';

const FILTERS = [['open', 'Needs reply'], ['answered', 'Answered'], ['closed', 'Closed'], ['all', 'All requests']];
const initial = (name) => name.trim().charAt(0).toUpperCase();

export function SupportList() {
  const [params] = useSearchParams();
  const requested = params.get('status');
  const filter = FILTERS.some(([value]) => value === requested) ? requested : 'open';
  // The server searches the requests under the tab and sends one page of them at a time
  const table = useServerTable(adminService.listSupportTickets, { filters: { status: filter === 'all' ? '' : filter } });
  const tickets = table.rows;
  const { error } = table;

  return (
    <>
      <PageHeader title="Customer support" subtitle="Questions and problems customers have sent from their account" />
      <Tabs value={filter} variant="scrollable" scrollButtons="auto" allowScrollButtonsMobile sx={{ mb: 2.5, borderBottom: 1, borderColor: 'divider' }}>
        {FILTERS.map(([value, label]) => <Tab key={value} value={value} label={label} component={RouterLink} to={`/support?status=${value}`} />)}
      </Tabs>
      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!tickets && !error && <Loading />}
      {tickets && table.all === 0 && (
        filter === 'open'
          ? <AdminEmpty tone="good" title="All caught up" text="No support request is waiting for a reply." action={<Button component={RouterLink} to="/support?status=all" variant="outlined">See all requests</Button>} />
          : <AdminEmpty title="No requests here" text="Requests customers send from their account show up in this list." />
      )}
      {tickets && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by subject, customer, order number or message…"
            download={async () => ({ title: 'Support requests', columns: SUPPORT_COLUMNS, rows: await table.everyRow() })} />
          {table.total === 0 && <NoMatches onClear={() => table.setQuery('')} />}
          <Table sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead>
              <TableRow>
                <TableCell>Request</TableCell><TableCell>Customer</TableCell><TableCell>Topic</TableCell>
                <TableCell>Status</TableCell><TableCell>Last update</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {tickets.map((t) => (
                <TableRow key={t.id} hover data-support-row={t.id}>
                  <TableCell sx={{ maxWidth: 380 }}>
                    <Link component={RouterLink} to={`/support/${t.id}`} underline="hover" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>#{t.id} · {t.subject}</Link>
                    <Typography variant="body2" color="text.secondary" noWrap>{t.last_author === 'admin' ? 'You: ' : ''}{t.last_message}</Typography>
                  </TableCell>
                  <TableCell>
                    <Link component={RouterLink} to={`/customers/${t.customer_id}`} underline="hover" color="inherit" sx={{ fontWeight: 500 }}>{t.customer_name}</Link>
                    <Typography variant="body2" color="text.secondary" sx={{ wordBreak: 'break-all' }}>{t.customer_email}</Typography>
                  </TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>
                    {t.topic}
                    {t.order_id && <Typography variant="body2"><Link component={RouterLink} to={`/orders/${t.order_id}`} underline="hover">Order {t.order_no}</Link></Typography>}
                  </TableCell>
                  <TableCell><SupportStatusChip status={t.status} viewer="admin" /></TableCell>
                  <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(t.updated_at)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </>
  );
}

export function SupportDetail() {
  const { id } = useParams();
  const dispatch = useDispatch();
  const { data: ticket, error } = useLoad(fetchAdminSupportTicket, (state) => state.adminSupport.detail, id);

  if (error) return <ErrorAlert>{error.message}</ErrorAlert>;
  if (!ticket) return <Loading />;

  // The count beside "Customer support" in the menu follows every change
  const refreshCount = () => dispatch(fetchDashboard());

  async function send(body) {
    await dispatch(replyAdminSupportTicket({ id: ticket.id, body })).unwrap();
    notifySuccess('Reply sent');
    refreshCount();
  }

  async function changeStatus(status, done) {
    try {
      await dispatch(setSupportStatus({ id: ticket.id, status })).unwrap();
      notifySuccess(done);
      refreshCount();
    } catch (err) {
      notifyError(err.message);
    }
  }

  const closed = ticket.status === 'closed';

  return (
    <Stack spacing={2.5}>
      <Box><BackLink to="/support">Customer support</BackLink></Box>

      <Panel data-support-header>
        <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} sx={{ alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
          <Box sx={{ minWidth: 0 }}>
            <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1.25, rowGap: 0.5, mb: 0.5 }}>
              <Typography variant="h1" sx={{ overflowWrap: 'anywhere' }}>{ticket.subject}</Typography>
              <SupportStatusChip status={ticket.status} viewer="admin" />
            </Stack>
            <Typography color="text.secondary">Request #{ticket.id} · {ticket.topic} · opened {formatDate(ticket.created_at)}</Typography>
          </Box>
          <Box sx={{ flexShrink: 0 }}>
            {closed
              ? <Button variant="outlined" startIcon={<ReplayIcon />} onClick={() => changeStatus('open', 'Request reopened')}>Reopen</Button>
              : <Button variant="outlined" startIcon={<CheckCircleOutlinedIcon />} onClick={() => changeStatus('closed', 'Request closed')}>Close request</Button>}
          </Box>
        </Stack>
      </Panel>

      <Box sx={{ display: 'grid', gap: 2.5, alignItems: 'start', gridTemplateColumns: { xs: 'minmax(0, 1fr)', lg: 'minmax(0, 1fr) 320px' } }}>
        <Panel>
          <Typography variant="h2" sx={{ mb: 2 }}>Conversation</Typography>
          <Thread ticket={ticket} viewer="admin" />
          <Box sx={{ mt: 3, pt: 2.5, borderTop: 1, borderColor: 'divider' }}>
            {closed && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>This request is closed. Replying marks it answered again.</Typography>}
            <ReplyBox onSend={send} label="Reply to the customer" button="Send reply" />
          </Box>
        </Panel>

        <Stack spacing={2.5}>
          <Panel data-support-customer>
            <Typography variant="h2" sx={{ mb: 1.5 }}>Customer</Typography>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 1.5 }}>
              <Avatar sx={{ bgcolor: 'primary.main' }}>{initial(ticket.customer_name)}</Avatar>
              <Link component={RouterLink} to={`/customers/${ticket.customer_id}`} underline="hover" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{ticket.customer_name}</Link>
            </Stack>
            <Stack spacing={1} sx={{ '& svg': { fontSize: 20, color: 'text.secondary' } }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', minWidth: 0 }}>
                <EmailOutlinedIcon /> <Link href={`mailto:${ticket.customer_email}`} underline="hover" sx={{ overflowWrap: 'anywhere' }}>{ticket.customer_email}</Link>
              </Stack>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                <PhoneOutlinedIcon /> {ticket.customer_phone ? <Link href={`tel:${ticket.customer_phone}`} underline="hover">{ticket.customer_phone}</Link> : <Typography color="text.secondary">No phone number</Typography>}
              </Stack>
            </Stack>
          </Panel>

          <Panel>
            <Typography variant="h2" sx={{ mb: 1 }}>Details</Typography>
            <Row label="Topic">{ticket.topic}</Row>
            <Row label="Order">{ticket.order_id ? <Link component={RouterLink} to={`/orders/${ticket.order_id}`} underline="hover">{ticket.order_no}</Link> : 'None'}</Row>
            <Row label="Messages">{ticket.messages.length}</Row>
            <Row label="Last update">{formatDate(ticket.updated_at)}</Row>
          </Panel>
        </Stack>
      </Box>
    </Stack>
  );
}

