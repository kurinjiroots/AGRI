import { useCallback, useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Switch from '@mui/material/Switch';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import ContentCopyIcon from '@mui/icons-material/ContentCopy';
import EmailOutlinedIcon from '@mui/icons-material/EmailOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { NoMatches, Pager, TableToolbar, useServerTable } from './tableTools.jsx';
import { messageLogColumns } from './exportColumns.js';
import { notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, storeLabel } from '../site.js';

const CHANNELS = [
  { key: 'email', label: 'Email', icon: <EmailOutlinedIcon fontSize="small" /> },
  { key: 'whatsapp', label: 'WhatsApp', icon: <WhatsAppIcon fontSize="small" /> },
];

// Whose mailboxes or number the shop sends from: its own (AGRO_… / HILLS_… in backend/.env) or the
// ones both shops share until it has its own
function AccountNote({ status, what }) {
  if (!status.ownNames || !status.ownNames.length) return null;
  const shop = storeLabel(currentStore());
  return (
    <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }} data-account-note>
      {status.shopOwn
        ? `${shop} sends from its own ${what} (${status.ownNames.join(', ')} in backend/.env).`
        : `${shop} sends from the ${what} both shops share. To give it its own, set ${status.ownNames.join(', ')} in backend/.env (or as GitHub secrets).`}
    </Typography>
  );
}

// What .env needs for each channel, shown while it is not set up
const SETUP = {
  email: 'In backend/.env on the server (or as GitHub secrets, see DEPLOY.md): SMTP_USER and SMTP_PASSWORD for the orders mailbox (e.g. orders@kurinjiroots.com), and SMTP_OFFERS_USER and SMTP_OFFERS_PASSWORD for registration and offers (e.g. hello@kurinjiroots.com). Titan’s server smtp.titan.email on port 465 is used unless SMTP_HOST / SMTP_PORT say otherwise. In Titan, turn on “Enable Titan on other apps” for each mailbox, or its login is refused.',
  whatsapp: 'In backend/.env on the server (or as GitHub secrets, see DEPLOY.md): WHATSAPP_TOKEN (a permanent System User token from Meta Business settings) and WHATSAPP_PHONE_NUMBER_ID (WhatsApp Manager › API setup). Then create the templates below in WhatsApp Manager.',
};

// The reminders' timing: which number each one's row asks for (`unit`: after how many)
const TIMING_FIELDS = {
  cart_reminder: { key: 'cart_hours', unit: 'hours after the cart last changed' },
  wishlist_reminder: { key: 'wishlist_days', unit: 'days after the wishlist last changed' },
  review_request: { key: 'review_days', unit: 'days after the order is delivered' },
};

// The two mailboxes emails come from (backend/src/services/mailService.js)
const MAILBOXES = [
  { key: 'orders', label: 'Order emails', text: 'Order confirmed, shipped, delivered and cancelled; review requests; new order and new customer alerts' },
  { key: 'offers', label: 'Registration and offers', text: 'Welcomes to new customers and sellers; offers' },
];
// Where one mailbox's emails come from, in words
const fromText = (senders, key) => {
  const box = senders?.[key];
  if (!box) return '';
  if (!box.own) return senders.orders.from ? `${senders.orders.from} (the orders mailbox)` : 'the orders mailbox';
  return box.from || 'not set';
};

function StatusChip({ status }) {
  if (status.mode === 'log') return <Chip size="small" color="info" variant="outlined" label="Log only" />;
  const offers = status.senders?.offers;
  if (status.ready && offers && !offers.ready) return <Chip size="small" color="warning" variant="outlined" label="Partly set up" />;
  return status.ready ? <Chip size="small" color="success" label="Ready" /> : <Chip size="small" color="warning" variant="outlined" label="Not set up" />;
}

// Email: which address sends what, each mailbox ready or why not
function Mailboxes({ status }) {
  return (
    <Stack spacing={1} sx={{ mb: 1.5 }} data-mailboxes>
      {MAILBOXES.map((box) => {
        const sender = status.senders[box.key];
        return (
          <Box key={box.key} data-mailbox={box.key} sx={{ p: 1.25, borderRadius: 1.5, border: 1, borderColor: 'divider' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline', justifyContent: 'space-between', flexWrap: 'wrap', rowGap: 0.25 }}>
              <Typography variant="body2" sx={{ fontWeight: 700 }}>{box.label}</Typography>
              <Typography variant="body2" sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>{fromText(status.senders, box.key)}</Typography>
            </Stack>
            <Typography variant="caption" color="text.secondary">{box.text}</Typography>
            {status.mode !== 'log' && !sender.ready && <Typography variant="body2" color="warning.dark" sx={{ mt: 0.5 }}>{sender.error}</Typography>}
          </Box>
        );
      })}
    </Stack>
  );
}

// One channel: whether it can send, and a test (`onTried` once it has gone or failed: it is in the log)
function ChannelCard({ channel, status, adminEmail, onTried }) {
  const isEmail = channel.key === 'email';
  const [to, setTo] = useState(isEmail ? adminEmail : '');
  const [sender, setSender] = useState('orders');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const ready = isEmail ? status.senders[sender].ready : status.ready;

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const answer = isEmail ? await adminService.testEmail(to, sender) : await adminService.testWhatsApp(to);
      setResult({ severity: 'success', text: answer.message });
    } catch (err) {
      setResult({ severity: 'error', text: err.message });
    }
    setBusy(false);
    onTried();
  }

  return (
    <Panel data-channel={channel.key} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1.5 }}>
        <Box sx={{ display: 'grid', placeItems: 'center', color: 'primary.main' }}>{channel.icon}</Box>
        <Typography variant="h2" sx={{ flex: 1 }}>{channel.label}</Typography>
        <StatusChip status={status} />
      </Stack>
      {status.mode === 'log' && <Alert severity="info" sx={{ mb: 1.5 }}>{isEmail ? 'MAIL_MODE=log' : 'WHATSAPP_MODE=log'} is set: messages are only written to the log below, nothing is sent.</Alert>}
      {!status.ready && status.mode !== 'log' && <Alert severity="warning" sx={{ mb: 1.5 }}>{status.error}. {SETUP[channel.key]}</Alert>}
      <AccountNote status={status} what={isEmail ? 'mailboxes' : 'WhatsApp number'} />
      {isEmail && <Mailboxes status={status} />}
      {!isEmail && status.ready && status.mode !== 'log' && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Templates in “{status.lang}”.</Typography>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        {isEmail && (
          <TextField select size="small" label="Test from" value={sender} onChange={(e) => { setSender(e.target.value); setResult(null); }} sx={{ minWidth: { sm: 170 } }}
            SelectProps={{ native: true }} inputProps={{ 'aria-label': 'Mailbox to test' }}>
            {MAILBOXES.map((box) => <option key={box.key} value={box.key}>{box.label}</option>)}
          </TextField>
        )}
        <TextField size="small" fullWidth label={isEmail ? 'Send a test to' : 'Mobile number for a test'} value={to} onChange={(e) => setTo(e.target.value)}
          type={isEmail ? 'email' : 'tel'} disabled={!ready}
          helperText={isEmail ? '' : 'Sends Meta’s own “hello_world” template'} />
        <Button variant="outlined" onClick={test} disabled={busy || !ready || !to} sx={{ flexShrink: 0, alignSelf: { sm: 'flex-start' }, mt: { sm: '1px' } }}>Send test</Button>
      </Stack>
      {result && <Alert severity={result.severity} sx={{ mt: 1.5 }}>{result.text}</Alert>}
    </Panel>
  );
}

function Templates({ templates }) {
  const copy = (text) => navigator.clipboard?.writeText(text).then(() => notifySuccess('Copied'));
  return (
    <Panel sx={{ mt: 3 }} data-templates>
      <Typography variant="h2" sx={{ mb: 0.5 }}>WhatsApp templates</Typography>
      <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
        WhatsApp only delivers messages a business starts from templates Meta has approved. In WhatsApp Manager › Message templates,
        create each of these with exactly this name, category and text (language English), giving the sample values when asked.
        Approval usually takes minutes; until a template is approved, its messages fail and show in the log below.
      </Typography>
      <Stack spacing={1.5}>
        {templates.map((t) => (
          <Box key={t.name} sx={{ p: 1.75, border: 1, borderColor: 'divider', borderRadius: 2 }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75, flexWrap: 'wrap', rowGap: 0.5 }}>
              <Typography sx={{ fontFamily: 'monospace', fontWeight: 700 }}>{t.name}</Typography>
              <Tooltip title="Copy the name"><IconButton size="small" onClick={() => copy(t.name)} aria-label={`Copy ${t.name}`}><ContentCopyIcon sx={{ fontSize: 16 }} /></IconButton></Tooltip>
              <Chip size="small" variant="outlined" label={t.category} />
            </Stack>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'flex-start' }}>
              <Typography variant="body2" sx={{ flex: 1, fontFamily: 'monospace', bgcolor: 'action.hover', p: 1, borderRadius: 1, whiteSpace: 'pre-wrap' }}>{t.body}</Typography>
              <Tooltip title="Copy the text"><IconButton size="small" onClick={() => copy(t.body)} aria-label={`Copy the text of ${t.name}`}><ContentCopyIcon sx={{ fontSize: 16 }} /></IconButton></Tooltip>
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.75 }}>
              Samples: {t.sample.map((value, i) => `{{${i + 1}}} ${value}`).join(' · ')}
            </Typography>
          </Box>
        ))}
      </Stack>
    </Panel>
  );
}

const STATUS = { sent: ['Sent', 'success'], logged: ['Logged', 'info'], failed: ['Failed', 'error'] };
const STATUS_FILTERS = [['', 'All messages'], ['failed', 'Failed'], ['sent', 'Sent'], ['logged', 'Logged only']];

// Recent messages, newest first, a page at a time from the server (the log keeps 120 days).
// `version` changes when a test has just been sent, to show it.
function Log({ events, version }) {
  const [status, setStatus] = useState('');
  const table = useServerTable(adminService.listNotificationLog, { filters: { status } });
  const { reload } = table;
  const log = table.rows;
  useEffect(() => { if (version) reload(); }, [version]); // eslint-disable-line react-hooks/exhaustive-deps
  const label = (key) => (events.find((e) => e.key === key) || {}).label || { offer: 'Offer', offer_test: 'Offer (test)', coupon_offer: 'Code for chosen customers', seller_password_reset: 'Seller password reset', password_reset: 'Password reset', password_set: 'Password set by the shop', test: 'Test' }[key] || key;
  return (
    <Box sx={{ mt: 3 }} data-log>
      <Typography variant="h2" sx={{ mb: 1 }}>Recent messages</Typography>
      {table.error && <ErrorAlert>{table.error.message}</ErrorAlert>}
      {!log && !table.error && <Loading />}
      {log && table.all === 0 && <Typography color="text.secondary">Nothing sent yet.</Typography>}
      {log && table.all > 0 && (
        <TablePanel>
          <TableToolbar {...table.search} placeholder="Search by email, mobile number, subject or error…"
            download={async () => ({ title: 'Messages sent', columns: messageLogColumns(label), rows: await table.everyRow() })}>
            <TextField select size="small" label="Status" value={status} onChange={(event) => setStatus(event.target.value)}
              slotProps={{ select: { native: true }, inputLabel: { shrink: true }, htmlInput: { 'data-log-status': true } }}>
              {STATUS_FILTERS.map(([value, text]) => <option key={value || 'all'} value={value}>{text}</option>)}
            </TextField>
          </TableToolbar>
          {table.total === 0 && <NoMatches onClear={() => { table.setQuery(''); setStatus(''); }} />}
          <Table size="small" sx={{ display: table.total === 0 ? 'none' : 'table' }}>
            <TableHead><TableRow><TableCell>When</TableCell><TableCell>Message</TableCell><TableCell>To</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
            <TableBody>
              {log.map((entry) => {
                const [text, color] = STATUS[entry.status] || [entry.status, 'default'];
                return (
                  <TableRow key={entry.id} hover data-log-row={entry.event}>
                    <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(entry.created_at)}</TableCell>
                    <TableCell>
                      {label(entry.event)} · {entry.channel === 'email' ? 'Email' : 'WhatsApp'}
                      <Typography variant="body2" color="text.secondary" sx={{ maxWidth: 380 }} noWrap>{entry.subject || entry.template}</Typography>
                    </TableCell>
                    <TableCell sx={{ overflowWrap: 'anywhere' }}>{entry.to}</TableCell>
                    <TableCell>
                      <Chip size="small" color={color} variant={entry.status === 'sent' ? 'filled' : 'outlined'} label={text} />
                      {entry.error && <Typography variant="body2" color="error" sx={{ mt: 0.5, maxWidth: 320 }}>{entry.error}</Typography>}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <Pager {...table.pager} />
        </TablePanel>
      )}
    </Box>
  );
}

// Settings › Notifications: the emails and WhatsApp messages the store sends by itself
export default function Notifications() {
  const adminEmail = useSelector((state) => state.adminAuth.admin?.email || '');
  const [data, setData] = useState(null);
  const [on, setOn] = useState({});
  const [alertTo, setAlertTo] = useState('');
  const [timing, setTiming] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tests, setTests] = useState(0);

  const show = useCallback((answer) => {
    setData(answer);
    setOn(Object.fromEntries(answer.events.map((e) => [e.key, e.on])));
    setAlertTo(answer.alert || '');
    setTiming(Object.fromEntries(Object.entries(answer.timing || {}).map(([key, value]) => [key, String(value)])));
  }, []);
  useEffect(() => { adminService.getNotifications().then(show).catch((err) => setError(err.message)); }, [show]);

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      show(await adminService.saveNotifications({ on, alert: alertTo, timing: Object.fromEntries(Object.entries(timing).map(([key, value]) => [key, Number(value)])) }));
      notifySuccess('Notifications saved');
    } catch (err) {
      setErrors(err.data?.errors || {});
      if (!err.data?.errors) setError(err.message);
    }
    setBusy(false);
  }

  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!data) return <Loading />;
  const flip = (key, channel) => setOn({ ...on, [key]: { ...on[key], [channel]: !on[key][channel] } });

  return (
    <>
      <PageHeader title="Notifications" subtitle={`The emails and WhatsApp messages the ${storeLabel(currentStore())} shop sends by itself. Each shop has its own.`} />
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
        {CHANNELS.map((channel) => <ChannelCard key={channel.key} channel={channel} status={data[channel.key]} adminEmail={adminEmail} onTried={() => setTests((n) => n + 1)} />)}
      </Stack>

      <Panel sx={{ mt: 3 }} data-events>
        <Typography variant="h2" sx={{ mb: 0.5 }}>Messages</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Turn off any you do not want. Each goes once per order, however often its status is changed. WhatsApp order messages go only to
          customers who left “updates on WhatsApp” ticked at checkout; offers are sent from Offers. Cart and wishlist reminders are off
          until you turn them on; you can see every cart and wishlist, and send a reminder by hand, in Carts &amp; wishlists.
        </Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead><TableRow><TableCell>Message</TableCell><TableCell>To</TableCell>{CHANNELS.map((c) => <TableCell key={c.key} align="center">{c.label}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {data.events.map((event) => (
                <TableRow key={event.key} data-event={event.key}>
                  <TableCell>
                    <Typography sx={{ fontWeight: 600 }}>{event.label}</Typography>
                    <Typography variant="body2" color="text.secondary">{event.when}</Typography>
                    <Typography variant="caption" color="text.secondary" data-mailbox-of={event.key}>Email from {fromText(data.email.senders, event.mailbox)}</Typography>
                    {TIMING_FIELDS[event.key] && (() => {
                      const field = TIMING_FIELDS[event.key];
                      const [low, high] = (data.timing_limits || {})[field.key] || [1, 60];
                      return (
                        <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mt: 1 }}>
                          <Typography variant="body2">Send</Typography>
                          <TextField size="small" type="number" value={timing[field.key] ?? ''} onChange={(e) => setTiming({ ...timing, [field.key]: e.target.value })}
                            error={!!errors[field.key]} helperText={errors[field.key]} sx={{ width: 96 }}
                            inputProps={{ min: low, max: high, step: 1, 'aria-label': `${event.label}: ${field.unit}`, 'data-timing': field.key }} />
                          <Typography variant="body2">{field.unit}</Typography>
                        </Stack>
                      );
                    })()}
                  </TableCell>
                  <TableCell>{event.to}</TableCell>
                  {CHANNELS.map((c) => (
                    <TableCell key={c.key} align="center">
                      {event.channels.includes(c.key)
                        ? <Switch checked={!!on[event.key]?.[c.key]} onChange={() => flip(event.key, c.key)} inputProps={{ 'aria-label': `${event.label} by ${c.label}` }} />
                        : <Typography color="text.disabled">—</Typography>}
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </Box>

        <Typography variant="h3" sx={{ fontSize: '1rem', fontWeight: 700, mt: 3, mb: 0.5 }}>Alerts to you</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Where this shop’s “New order”, “New customer” and bulk enquiry emails go, such as your own email. Left empty, they go to the shop’s sales email (Store details). Turn each on or off above.</Typography>
        <TextField fullWidth size="small" type="email" label={`${storeLabel(currentStore())} alerts to`} value={alertTo} sx={{ maxWidth: 420 }}
          onChange={(e) => setAlertTo(e.target.value)} error={!!errors.alert} helperText={errors.alert} inputProps={{ 'data-alert-email': true }} />
        <Button variant="contained" onClick={save} disabled={busy} sx={{ mt: 2.5 }}>Save</Button>
      </Panel>

      <Templates templates={data.templates} />
      <Log events={data.events} version={tests} />
    </>
  );
}
