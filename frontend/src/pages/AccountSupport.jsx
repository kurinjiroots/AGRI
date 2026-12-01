// The "Customer support" section of My account: the customer's requests, a form to raise
// a new one, and the conversation of one request. Which one shows is in ?ticket=
import { useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, useNavigate, useSearchParams } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Link from '@mui/material/Link';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AddIcon from '@mui/icons-material/Add';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import CheckCircleOutlinedIcon from '@mui/icons-material/CheckCircleOutlined';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import { useLoad } from '../hooks.js';
import { fetchMyOrders } from '../slices/accountSlice.js';
import { closeSupportTicket, createSupportTicket, fetchSupportTicket, fetchSupportTickets, replySupportTicket } from '../slices/supportSlice.js';
import { confirmAction, notifySuccess } from '../utils/alerts.js';
import { formatDate, formatMoney } from '../utils/format.js';
import { MESSAGE_MAX, ReplyBox, SUPPORT_TOPICS, SupportStatusChip, Thread } from '../components/Support.jsx';
import { EmptyState, ErrorAlert, Loading, Panel, SectionHead } from '../components/ui.jsx';
import { Pager, useTable } from '../admin/tableTools.jsx';
import { brand } from '../brand.js';

const LIST = '/account?tab=support';
const ticketPath = (id) => `${LIST}&ticket=${id}`;

const Back = () => <Button component={RouterLink} to={LIST} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1, ml: -0.5 }}>All requests</Button>;

function RequestList() {
  const { data: tickets, error } = useLoad(fetchSupportTickets, (state) => state.support.list);
  const table = useTable(tickets, { pageSize: 5 });

  return (
    <Panel sx={{ borderRadius: 4 }}>
      <SectionHead icon={<SupportAgentOutlinedIcon />} title="Customer support" text="Ask about an order, a delivery, a payment or a product. We reply here."
        action={<Button component={RouterLink} to={ticketPath('new')} variant="contained" startIcon={<AddIcon />}>New request</Button>} />

      {error && <ErrorAlert>{error.message}</ErrorAlert>}
      {!tickets && !error && <Loading />}
      {tickets && tickets.length === 0 && (
        <EmptyState icon={<SupportAgentOutlinedIcon />} text="You have not contacted support yet. Use New request to ask us something." />
      )}
      {tickets && tickets.length > 0 && (
        <>
        <Stack spacing={1.25}>
          {table.visible.map((t) => (
            <Box key={t.id} component={RouterLink} to={ticketPath(t.id)} data-ticket={t.id}
              sx={{
                display: 'flex', alignItems: 'center', gap: 1.5, p: 2, borderRadius: 3, border: 1, borderColor: 'divider', textDecoration: 'none', color: 'inherit',
                transition: 'border-color .2s, box-shadow .2s, transform .2s', '&:hover': { borderColor: 'primary.light', boxShadow: `0 8px 22px rgba(${brand.rgb.shadow},.10)`, transform: 'translateY(-1px)' },
              }}>
              <Box sx={{ flex: 1, minWidth: 0 }}>
                <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, mb: 0.25 }}>
                  <Typography sx={{ fontWeight: 700, overflowWrap: 'anywhere' }}>{t.subject}</Typography>
                  <SupportStatusChip status={t.status} />
                </Stack>
                <Typography variant="body2" color="text.secondary" noWrap>
                  {t.last_author === 'admin' ? 'Support: ' : 'You: '}{t.last_message}
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  #{t.id} · {t.topic}{t.order_id ? ` · Order ${t.order_no}` : ''} · {formatDate(t.updated_at)}
                </Typography>
              </Box>
              <ChevronRightIcon sx={{ color: 'text.secondary', flexShrink: 0 }} />
            </Box>
          ))}
        </Stack>
        <Box data-pager sx={{ mt: 2, '& .MuiTablePagination-root': { borderTop: 0 } }}><Pager {...table.pager} /></Box>
        </>
      )}
    </Panel>
  );
}

function NewRequest() {
  const dispatch = useDispatch();
  const navigate = useNavigate();
  const { data: orders } = useLoad(fetchMyOrders, (state) => state.account.orders);
  const [form, setForm] = useState({ topic: '', order_id: '', subject: '', body: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const ticket = await dispatch(createSupportTicket({ ...form, order_id: form.order_id || null })).unwrap();
      notifySuccess('Request sent');
      navigate(ticketPath(ticket.id), { replace: true });
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.message);
      setBusy(false);
    }
  }

  const field = (name, label, props) => (
    <TextField name={name} label={label} size="medium" value={form[name]} onChange={update} error={!!errors[name]} helperText={errors[name]} {...props} />
  );

  return (
    <Panel component="form" onSubmit={submit} noValidate data-support-form sx={{ borderRadius: 4 }}>
      <Back />
      <SectionHead icon={<SupportAgentOutlinedIcon />} title="New support request" text="Tell us what happened and we will reply here in your account." />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, '& .wide': { gridColumn: { sm: '1 / -1' } } }}>
        {field('topic', 'What is it about?', { required: true, select: true, children: SUPPORT_TOPICS.map((t) => <MenuItem key={t} value={t}>{t}</MenuItem>) })}
        {field('order_id', 'Order (optional)', {
          select: true, disabled: !orders || orders.length === 0,
          helperText: errors.order_id || (orders && orders.length === 0 ? 'You have no orders yet' : 'Choose the order this is about, if any'),
          children: [
            <MenuItem key="none" value="">No particular order</MenuItem>,
            ...(orders || []).map((o) => <MenuItem key={o.id} value={o.id}>{o.order_no} · {formatDate(o.created_at)} · {formatMoney(o.total, o.currency)}</MenuItem>),
          ],
        })}
        {field('subject', 'Subject', { required: true, className: 'wide', placeholder: 'E.g. Parcel arrived damaged', slotProps: { htmlInput: { maxLength: 120 } } })}
        {field('body', 'How can we help?', {
          required: true, className: 'wide', multiline: true, minRows: 5, maxRows: 14,
          helperText: errors.body || `${form.body.length} / ${MESSAGE_MAX}`, slotProps: { htmlInput: { maxLength: MESSAGE_MAX } },
        })}
      </Box>
      <Stack direction="row" spacing={1.5} sx={{ mt: 3 }}>
        <Button type="submit" variant="contained" size="large" disabled={busy}>Send request</Button>
        <Button component={RouterLink} to={LIST} size="large">Cancel</Button>
      </Stack>
    </Panel>
  );
}

function Conversation({ id }) {
  const dispatch = useDispatch();
  const storeName = useSelector((state) => state.store.settings.store_name);
  const { data: ticket, error } = useLoad(fetchSupportTicket, (state) => state.support.detail, id);
  const [actionError, setActionError] = useState(null);

  if (error) return <Panel><Back /><ErrorAlert sx={{ mb: 0 }}>{error.message}</ErrorAlert></Panel>;
  if (!ticket) return <Loading />;

  const send = (body) => dispatch(replySupportTicket({ id: ticket.id, body })).unwrap();

  async function resolve() {
    const agreed = await confirmAction({
      title: 'Mark as resolved?', text: 'This closes the request. You can reopen it any time by sending another message.',
      confirmText: 'Mark as resolved', icon: 'question', danger: false,
    });
    if (!agreed) return;
    setActionError(null);
    try {
      await dispatch(closeSupportTicket(ticket.id)).unwrap();
      notifySuccess('Request closed');
    } catch (err) {
      setActionError(err.message);
    }
  }

  const closed = ticket.status === 'closed';

  return (
    <Panel data-support-ticket={ticket.id} sx={{ borderRadius: 4 }}>
      <Back />
      <Stack direction="row" spacing={2} sx={{ alignItems: 'flex-start', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 1.5, mb: 2.5, pb: 2, borderBottom: 1, borderColor: 'divider' }}>
        <Box sx={{ minWidth: 0 }}>
          <Stack direction="row" sx={{ alignItems: 'center', flexWrap: 'wrap', columnGap: 1, rowGap: 0.5, mb: 0.5 }}>
            <Typography variant="h2" sx={{ overflowWrap: 'anywhere' }}>{ticket.subject}</Typography>
            <SupportStatusChip status={ticket.status} />
          </Stack>
          <Typography variant="body2" color="text.secondary">
            Request #{ticket.id} · {ticket.topic} · opened {formatDate(ticket.created_at)}
            {ticket.order_token && <> · <Link component={RouterLink} to={`/order/${ticket.order_token}`}>Order {ticket.order_no}</Link></>}
          </Typography>
        </Box>
        {!closed && <Button variant="outlined" startIcon={<CheckCircleOutlinedIcon />} onClick={resolve}>Mark as resolved</Button>}
      </Stack>

      {actionError && <ErrorAlert>{actionError}</ErrorAlert>}
      <Thread ticket={ticket} viewer="customer" storeName={storeName} />

      <Box sx={{ mt: 3, pt: 2.5, borderTop: 1, borderColor: 'divider' }}>
        {closed && <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>This request is closed. Send a message to open it again.</Typography>}
        <ReplyBox onSend={send} label={closed ? 'Write to reopen this request' : 'Add a message'} />
      </Box>
    </Panel>
  );
}

export default function AccountSupport() {
  const [params] = useSearchParams();
  const ticket = params.get('ticket');
  if (ticket === 'new') return <NewRequest />;
  if (ticket) return <Conversation id={ticket} />;
  return <RequestList />;
}
