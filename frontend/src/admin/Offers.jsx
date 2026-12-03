import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';

const BLANK = { title: '', message: '', code: '', link: '', email: true, whatsapp: false };
const SHOP = currentStore();

// The WhatsApp message as the customer will see it (the offer_message template, filled in)
function whatsappText(form, shopName) {
  const extra = form.code ? ` Use code ${form.code.toUpperCase()} at checkout.` : '';
  return `Hi Ravi! ${form.title || '(title)'} at ${shopName}. ${form.message || '(message)'}${extra} Shop now: ${form.link || siteUrl(SHOP)} Happy shopping!`;
}

function Preview({ form, shopName }) {
  return (
    <Panel data-preview sx={{ bgcolor: 'action.hover' }}>
      <Typography variant="overline" color="text.secondary">Email preview</Typography>
      <Box sx={{ bgcolor: '#fff', borderRadius: 2, border: 1, borderColor: 'divider', p: 2, mb: 2 }}>
        <Typography variant="body2" color="text.secondary">From {shopName}</Typography>
        <Typography sx={{ fontWeight: 700, fontSize: '1.15rem', my: 1 }}>{form.title || 'Your title'}</Typography>
        <Typography variant="body2" sx={{ mb: 1 }}>Hi Ravi,</Typography>
        <Typography variant="body2" sx={{ mb: 1.5, whiteSpace: 'pre-wrap' }}>{form.message || 'Your message'}</Typography>
        {form.code && (
          <Box sx={{ border: '1px dashed', borderColor: 'primary.main', borderRadius: 1.5, p: 1.25, mb: 1.5 }}>
            <Typography variant="caption" color="text.secondary">USE THIS CODE AT CHECKOUT</Typography>
            <Typography sx={{ fontWeight: 800, color: 'primary.main', letterSpacing: '.04em' }}>{form.code.toUpperCase()}</Typography>
          </Box>
        )}
        <Button size="small" variant="contained" disableElevation tabIndex={-1}>Shop now</Button>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>With an “Unsubscribe” link at the bottom.</Typography>
      </Box>
      <Typography variant="overline" color="text.secondary">WhatsApp preview</Typography>
      <Box sx={{ bgcolor: '#dcf8c6', borderRadius: 2, p: 1.5, maxWidth: 360 }}>
        <Typography variant="body2" sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{whatsappText(form, shopName)}</Typography>
      </Box>
    </Panel>
  );
}

const STATUS = { sending: ['Sending…', 'info'], sent: ['Sent', 'success'], stopped: ['Stopped', 'warning'] };
const counts = (offer, channel) => (offer.channels?.[channel] ? `${offer[channel].sent} sent${offer[channel].failed ? `, ${offer[channel].failed} failed` : ''}` : '—');

function History({ offers }) {
  if (!offers.length) return <Typography color="text.secondary">No offers sent from this shop yet.</Typography>;
  return (
    <TablePanel>
      <Table size="small">
        <TableHead><TableRow><TableCell>Sent</TableCell><TableCell>Offer</TableCell><TableCell align="right">Customers</TableCell><TableCell>Email</TableCell><TableCell>WhatsApp</TableCell><TableCell>Status</TableCell></TableRow></TableHead>
        <TableBody>
          {offers.map((o) => {
            const [label, color] = STATUS[o.status] || [o.status, 'default'];
            return (
              <TableRow key={o.id} hover data-offer-row={o.id}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</TableCell>
                <TableCell><Typography sx={{ fontWeight: 600 }}>{o.title}</Typography>{o.code && <Typography variant="body2" color="text.secondary">Code {o.code}</Typography>}</TableCell>
                <TableCell align="right">{o.audience}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{counts(o, 'email')}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{counts(o, 'whatsapp')}</TableCell>
                <TableCell><Chip size="small" color={color} variant={o.status === 'sent' ? 'filled' : 'outlined'} label={label} /></TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TablePanel>
  );
}

// Offers: the admin writes an offer and sends it to the shop's customers who asked for offers
export default function Offers() {
  const shopName = useSelector((state) => state.store.settings.store_name);
  const adminEmail = useSelector((state) => state.adminAuth.admin?.email || '');
  const [data, setData] = useState(null);
  const [form, setForm] = useState(BLANK);
  const [test, setTest] = useState({ email: '', phone: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tested, setTested] = useState(null);
  const timer = useRef(null);

  const load = useCallback(() => adminService.getOffers().then(setData).catch((err) => setError(err.message)), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { setTest((t) => ({ ...t, email: t.email || adminEmail })); }, [adminEmail]);
  // While an offer is going out, its counts are refreshed every few seconds
  const sending = !!data?.offers.some((o) => o.status === 'sending');
  useEffect(() => {
    if (!sending) return undefined;
    timer.current = setInterval(load, 3000);
    return () => clearInterval(timer.current);
  }, [sending, load]);

  const update = (event) => setForm({ ...form, [event.target.name]: event.target.value });
  const tick = (event) => setForm({ ...form, [event.target.name]: event.target.checked });
  const failed = (err) => {
    setErrors(err.data?.errors || {});
    if (!err.data?.errors) setTested({ severity: 'error', text: err.message });
  };
  // A way that is not set up is never sent, even if it was ticked before
  const chosen = data ? { ...form, email: form.email && data.channels.email.ready, whatsapp: form.whatsapp && data.channels.whatsapp.ready } : form;

  async function sendTest() {
    setBusy(true);
    setErrors({});
    setTested(null);
    try {
      const { results } = await adminService.testOffer({ ...chosen, test_email: test.email, test_phone: test.phone });
      const lines = results.map((r) => `${r.channel === 'email' ? 'Email' : 'WhatsApp'} to ${r.to}: ${r.ok ? (r.logged ? 'logged only (log mode)' : 'sent') : `failed (${r.error})`}`);
      setTested({ severity: results.every((r) => r.ok) ? 'success' : 'warning', text: lines.join(' · ') || 'Nothing to send: add where the test should go.' });
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  async function send() {
    const reach = [chosen.email && `${data.audience.email} by email`, chosen.whatsapp && `${data.audience.whatsapp} on WhatsApp`].filter(Boolean).join(' and ');
    if (!await confirmAction({ title: 'Send this offer?', text: `“${form.title}” goes to the customers of ${storeLabel(SHOP)} who asked for offers: ${reach}. It cannot be called back.`, confirmText: 'Send now', danger: false, icon: 'question' })) return;
    setBusy(true);
    setErrors({});
    setTested(null);
    try {
      await adminService.sendOffer(chosen);
      notifySuccess('The offer is on its way');
      setForm(BLANK);
      await load();
    } catch (err) {
      failed(err);
    }
    setBusy(false);
  }

  if (error) return <ErrorAlert>{error}</ErrorAlert>;
  if (!data) return <Loading />;
  const { audience, channels } = data;
  const off = (key) => (channels[key].ready ? '' : `${key === 'email' ? 'Email' : 'WhatsApp'} is not set up yet`);

  return (
    <>
      <PageHeader title="Offers" subtitle={`Write an offer or sale and send it to the customers of ${storeLabel(SHOP)} who asked for offers.`} />
      <Alert severity={audience.customers ? 'info' : 'warning'} sx={{ mb: 3 }} data-audience>
        {audience.customers
          ? <><strong>{audience.customers}</strong> customer{audience.customers === 1 ? '' : 's'} of this shop asked for offers: {audience.email} by email, {audience.whatsapp} on WhatsApp.</>
          : 'No customer of this shop has asked for offers yet. They tick the box when they register, or switch it on in their account.'}
        {' '}Each message goes only to them, with a way to stop.
      </Alert>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.25fr) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Panel component="form" noValidate onSubmit={(e) => { e.preventDefault(); send(); }} data-offer-form>
          <Stack spacing={2}>
            <TextField name="title" label="Title" required value={form.title} onChange={update} inputProps={{ maxLength: 80 }}
              error={!!errors.title} helperText={errors.title || 'The email’s subject, e.g. “Diwali sale: 20% off all spices”'} />
            <TextField name="message" label="Message" required multiline minRows={3} value={form.message} onChange={update} inputProps={{ maxLength: 600 }}
              error={!!errors.message} helperText={errors.message || `${form.message.length} / 600. Keep it to one paragraph: WhatsApp shows it on one line.`} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField name="code" label="Discount code (optional)" fullWidth value={form.code} onChange={update} inputProps={{ maxLength: 20, style: { textTransform: 'uppercase' } }}
                error={!!errors.code} helperText={errors.code || <>One from <Link component={RouterLink} to="/coupons">Discount codes</Link></>} />
              <TextField name="link" label="Link (optional)" fullWidth value={form.link} onChange={update} placeholder={siteUrl(SHOP)}
                error={!!errors.link} helperText={errors.link || 'Where “Shop now” goes; the shop’s home page if empty'} />
            </Stack>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Send by</Typography>
              <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }}>
                {['email', 'whatsapp'].map((key) => (
                  <FormControlLabel key={key} control={<Checkbox name={key} checked={chosen[key]} onChange={tick} disabled={!channels[key].ready} />}
                    label={<>{key === 'email' ? 'Email' : 'WhatsApp'} <Typography component="span" variant="body2" color="text.secondary">({key === 'email' ? audience.email : audience.whatsapp}){off(key) ? ` · ${off(key)}` : ''}</Typography></>} />
                ))}
              </Stack>
              {errors.channels && <FormHelperText error>{errors.channels}</FormHelperText>}
              {(off('email') || off('whatsapp')) && <FormHelperText>Set it up in <Link component={RouterLink} to="/settings/notifications">Settings › Notifications</Link>.</FormHelperText>}
            </Box>

            <Box sx={{ p: 2, borderRadius: 2, bgcolor: 'action.hover' }}>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 1 }}>Send yourself a test first</Typography>
              <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1.5}>
                {chosen.email && <TextField size="small" fullWidth label="Your email" type="email" value={test.email} onChange={(e) => setTest({ ...test, email: e.target.value })} error={!!errors.test_email} helperText={errors.test_email} />}
                {chosen.whatsapp && <TextField size="small" fullWidth label="Your mobile number" type="tel" value={test.phone} onChange={(e) => setTest({ ...test, phone: e.target.value })} error={!!errors.test_phone} helperText={errors.test_phone} />}
                <Button variant="outlined" onClick={sendTest} disabled={busy || (!chosen.email && !chosen.whatsapp)} sx={{ flexShrink: 0, alignSelf: { sm: 'flex-start' } }}>Send test</Button>
              </Stack>
              {tested && <Alert severity={tested.severity} sx={{ mt: 1.5 }}>{tested.text}</Alert>}
            </Box>

            <Box>
              <Button type="submit" variant="contained" size="large" startIcon={<SendOutlinedIcon />} disabled={busy || !audience.customers || (!chosen.email && !chosen.whatsapp)}>
                Send to customers
              </Button>
            </Box>
          </Stack>
        </Panel>
        <Preview form={form} shopName={shopName} />
      </Box>

      <Typography variant="h2" sx={{ mt: 4, mb: 1.5 }}>Sent offers</Typography>
      <History offers={data.offers} />
    </>
  );
}
