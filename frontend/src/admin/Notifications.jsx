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
import { notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { STORES } from '../site.js';

const CHANNELS = [
  { key: 'email', label: 'Email', icon: <EmailOutlinedIcon fontSize="small" /> },
  { key: 'whatsapp', label: 'WhatsApp', icon: <WhatsAppIcon fontSize="small" /> },
];

// What .env needs for each channel, shown while it is not set up
const SETUP = {
  email: 'In backend/.env on the server: SMTP_USER (the mailbox, e.g. orders@kurinjiroots.com), SMTP_PASSWORD and, if it differs, MAIL_FROM. Titan’s server smtp.titan.email on port 465 is used unless SMTP_HOST / SMTP_PORT say otherwise.',
  whatsapp: 'In backend/.env on the server: WHATSAPP_TOKEN (a permanent System User token from Meta Business settings) and WHATSAPP_PHONE_NUMBER_ID (WhatsApp Manager › API setup). Then create the templates below in WhatsApp Manager.',
};

function StatusChip({ status }) {
  if (status.mode === 'log') return <Chip size="small" color="info" variant="outlined" label="Log only" />;
  return status.ready ? <Chip size="small" color="success" label="Ready" /> : <Chip size="small" color="warning" variant="outlined" label="Not set up" />;
}

// One channel: whether it can send, and a test
function ChannelCard({ channel, status, adminEmail }) {
  const [to, setTo] = useState(channel.key === 'email' ? adminEmail : '');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function test() {
    setBusy(true);
    setResult(null);
    try {
      const answer = channel.key === 'email' ? await adminService.testEmail(to) : await adminService.testWhatsApp(to);
      setResult({ severity: 'success', text: answer.message });
    } catch (err) {
      setResult({ severity: 'error', text: err.message });
    }
    setBusy(false);
  }

  return (
    <Panel data-channel={channel.key} sx={{ flex: 1, minWidth: 0 }}>
      <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', mb: 1.5 }}>
        <Box sx={{ display: 'grid', placeItems: 'center', color: 'primary.main' }}>{channel.icon}</Box>
        <Typography variant="h2" sx={{ flex: 1 }}>{channel.label}</Typography>
        <StatusChip status={status} />
      </Stack>
      {status.mode === 'log' && <Alert severity="info" sx={{ mb: 1.5 }}>{channel.key === 'email' ? 'MAIL_MODE=log' : 'WHATSAPP_MODE=log'} is set: messages are only written to the log below, nothing is sent.</Alert>}
      {!status.ready && status.mode !== 'log' && <Alert severity="warning" sx={{ mb: 1.5 }}>{status.error}. {SETUP[channel.key]}</Alert>}
      {status.ready && status.mode !== 'log' && (
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          {channel.key === 'email' ? <>Sent from <strong>{status.from}</strong> through {status.host}.</> : <>Sent from the WhatsApp Business number in backend/.env, with templates in “{status.lang}”.</>}
        </Typography>
      )}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1}>
        <TextField size="small" fullWidth label={channel.key === 'email' ? 'Send a test to' : 'Mobile number for a test'} value={to} onChange={(e) => setTo(e.target.value)}
          type={channel.key === 'email' ? 'email' : 'tel'} disabled={!status.ready}
          helperText={channel.key === 'whatsapp' ? 'Sends Meta’s own “hello_world” template' : ''} />
        <Button variant="outlined" onClick={test} disabled={busy || !status.ready || !to} sx={{ flexShrink: 0, alignSelf: { sm: 'flex-start' }, mt: { sm: '1px' } }}>Send test</Button>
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

function Log({ log, events }) {
  const label = (key) => (events.find((e) => e.key === key) || {}).label || { offer: 'Offer', offer_test: 'Offer (test)', test: 'Test' }[key] || key;
  return (
    <Box sx={{ mt: 3 }} data-log>
      <Typography variant="h2" sx={{ mb: 1 }}>Recent messages</Typography>
      {log.length === 0 ? <Typography color="text.secondary">Nothing sent yet.</Typography> : (
        <TablePanel>
          <Table size="small">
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
  const [alerts, setAlerts] = useState({});
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const show = useCallback((answer) => {
    setData(answer);
    setOn(Object.fromEntries(answer.events.map((e) => [e.key, e.on])));
    setAlerts(answer.alerts);
  }, []);
  useEffect(() => { adminService.getNotifications().then(show).catch((err) => setError(err.message)); }, [show]);

  async function save() {
    setBusy(true);
    setErrors({});
    try {
      show(await adminService.saveNotifications({ on, alerts }));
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
      <PageHeader title="Notifications" subtitle="The emails and WhatsApp messages the store sends by itself, in both shops." />
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={3}>
        {CHANNELS.map((channel) => <ChannelCard key={channel.key} channel={channel} status={data[channel.key]} adminEmail={adminEmail} />)}
      </Stack>

      <Panel sx={{ mt: 3 }} data-events>
        <Typography variant="h2" sx={{ mb: 0.5 }}>Messages</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>
          Turn off any you do not want. Each goes once per order, however often its status is changed. WhatsApp order messages go only to
          customers who left “updates on WhatsApp” ticked at checkout; offers are sent from Offers.
        </Typography>
        <Box sx={{ overflowX: 'auto' }}>
          <Table size="small">
            <TableHead><TableRow><TableCell>Message</TableCell><TableCell>To</TableCell>{CHANNELS.map((c) => <TableCell key={c.key} align="center">{c.label}</TableCell>)}</TableRow></TableHead>
            <TableBody>
              {data.events.map((event) => (
                <TableRow key={event.key} data-event={event.key}>
                  <TableCell><Typography sx={{ fontWeight: 600 }}>{event.label}</Typography><Typography variant="body2" color="text.secondary">{event.when}</Typography></TableCell>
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

        <Typography variant="h3" sx={{ fontSize: '1rem', fontWeight: 700, mt: 3, mb: 0.5 }}>New order alerts</Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 1.5 }}>Where each shop’s “New order” email goes. Left empty, it goes to the shop’s sales email (Store details).</Typography>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
          {STORES.map((store) => (
            <TextField key={store.id} fullWidth size="small" type="email" label={`${store.name} shop`} value={alerts[store.id] || ''}
              onChange={(e) => setAlerts({ ...alerts, [store.id]: e.target.value })} error={!!errors[`alert_${store.id}`]} helperText={errors[`alert_${store.id}`]} />
          ))}
        </Stack>
        <Button variant="contained" onClick={save} disabled={busy} sx={{ mt: 2.5 }}>Save</Button>
      </Panel>

      <Templates templates={data.templates} />
      <Log log={data.log} events={data.events} />
    </>
  );
}
