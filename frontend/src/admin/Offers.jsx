import { useCallback, useEffect, useRef, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Checkbox from '@mui/material/Checkbox';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import FormControlLabel from '@mui/material/FormControlLabel';
import FormHelperText from '@mui/material/FormHelperText';
import Link from '@mui/material/Link';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import ToggleButton from '@mui/material/ToggleButton';
import ToggleButtonGroup from '@mui/material/ToggleButtonGroup';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import PeopleAltOutlinedIcon from '@mui/icons-material/PeopleAltOutlined';
import { Pager, TableToolbar, useTable } from './tableTools.jsx';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel, TablePanel } from '../components/ui.jsx';
import { confirmAction, notifySuccess } from '../utils/alerts.js';
import { formatDate } from '../utils/format.js';
import { currentStore, siteUrl, storeLabel } from '../site.js';

// `to`: asked (the customers who asked for offers) or all (every customer but those who said no)
const BLANK = { title: '', message: '', code: '', link: '', to: 'asked', email: true, whatsapp: false };
const SHOP = currentStore();

// The WhatsApp message as the customer will see it (the offer_message template, filled in)
function whatsappText(form, shopName) {
  const extra = form.code ? ` Use code ${form.code.toUpperCase()} at checkout.` : '';
  // WhatsApp cannot take line breaks in a template, so the message comes on one line
  const message = form.message.trim().replace(/\s*\n\s*/g, ' ');
  return `Hi Ravi! ${form.title || '(title)'} at ${shopName}. ${message || '(message)'}${extra} Shop now: ${form.link || siteUrl(SHOP)} Happy shopping!`;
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
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
          With an “Unsubscribe” link at the bottom.{form.to === 'all' && ' A customer who never asked for offers reads that it comes because they have an account.'}
        </Typography>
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

// How each message of an offer went: sent, failed (with why), or only written to the log (test mode)
const RESULT = { sent: ['Sent', 'success'], failed: ['Failed', 'error'], logged: ['Test mode: not sent', 'default'] };
const CHANNEL = { email: 'Email', whatsapp: 'WhatsApp' };

// Who one offer went to: each customer, by email and by WhatsApp, and how each message went
function Recipients({ offer, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [show, setShow] = useState('all');
  useEffect(() => {
    let live = true;
    adminService.getOffer(offer.id).then((answer) => live && setData(answer), (err) => live && setError(err.message));
    return () => { live = false; };
  }, [offer.id]);
  const rows = data?.recipients || [];
  const failed = rows.filter((x) => x.status === 'failed').length;
  const table = useTable(rows, { text: (x) => [x.name, x.to, CHANNEL[x.channel]].join(' '), keep: show === 'failed' ? (x) => x.status === 'failed' : null, resetOn: show });
  const people = new Set(rows.map((x) => x.customer_id || x.to)).size;

  return (
    <Dialog open onClose={onClose} fullWidth maxWidth="md" data-offer-recipients={offer.id}>
      <DialogTitle sx={{ pb: 0.5 }}>Who got “{offer.title}”</DialogTitle>
      <DialogContent>
        <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
          Sent {formatDate(offer.created_at)}.{' '}
          {data && `${people} customer${people === 1 ? '' : 's'}, ${rows.length} message${rows.length === 1 ? '' : 's'}${failed ? `, ${failed} failed` : ''}.`}
        </Typography>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        {!data && !error && <Loading />}
        {data && !rows.length && (
          <Alert severity="info">
            {offer.status === 'sending' ? 'It is still going out: the list fills in as each message is sent.'
              : `No messages are listed for this offer. The list of sent messages is kept for ${data.kept_days} days, so an older offer's is cleared.`}
          </Alert>
        )}
        {rows.length > 0 && (
          <>
            <TableToolbar {...table.search} placeholder="Search name, email or number">
              {failed > 0 && (
                <ToggleButtonGroup size="small" exclusive value={show} onChange={(event, next) => next && setShow(next)} aria-label="Which messages">
                  <ToggleButton value="all" sx={{ textTransform: 'none', px: 1.5 }}>All</ToggleButton>
                  <ToggleButton value="failed" sx={{ textTransform: 'none', px: 1.5 }}>Failed ({failed})</ToggleButton>
                </ToggleButtonGroup>
              )}
            </TableToolbar>
            {/* Phones: a card per message */}
            <Stack spacing={1.25} sx={{ display: { sm: 'none' } }}>
              {table.visible.map((x, index) => {
                const [label, color] = RESULT[x.status] || [x.status, 'default'];
                return (
                  <Box key={`${x.channel}-${x.to}-${index}`} data-recipient-card={x.status} sx={{ border: 1, borderColor: 'divider', borderRadius: 2, p: 1.5 }}>
                    <Stack direction="row" spacing={1} sx={{ alignItems: 'center', justifyContent: 'space-between' }}>
                      <Typography noWrap sx={{ fontWeight: 600, minWidth: 0 }}>{x.name || 'Account removed'}</Typography>
                      <Chip size="small" color={color} variant={x.status === 'sent' ? 'filled' : 'outlined'} label={label} sx={{ flexShrink: 0 }} />
                    </Stack>
                    <Typography variant="body2" sx={{ mt: 0.5, overflowWrap: 'anywhere' }}>{CHANNEL[x.channel] || x.channel} · {x.to}</Typography>
                    <Typography variant="caption" color="text.secondary">{formatDate(x.at)}</Typography>
                    {x.error && <Typography variant="caption" color="error" sx={{ display: 'block' }}>{x.error}</Typography>}
                  </Box>
                );
              })}
            </Stack>
            <Box sx={{ display: { xs: 'none', sm: 'block' }, overflowX: 'auto', border: 1, borderColor: 'divider', borderRadius: 2 }}>
              <Table size="small" sx={{ minWidth: 560 }}>
                <TableHead><TableRow><TableCell>Customer</TableCell><TableCell>Sent to</TableCell><TableCell>By</TableCell><TableCell>Result</TableCell><TableCell>Time</TableCell></TableRow></TableHead>
                <TableBody>
                  {table.visible.map((x, index) => {
                    const [label, color] = RESULT[x.status] || [x.status, 'default'];
                    const chip = <Chip size="small" color={color} variant={x.status === 'sent' ? 'filled' : 'outlined'} label={label} />;
                    return (
                      <TableRow key={`${x.channel}-${x.to}-${index}`} hover data-recipient={x.status}>
                        <TableCell sx={{ fontWeight: 600 }}>{x.name || <Typography component="span" variant="body2" color="text.secondary">Account removed</Typography>}</TableCell>
                        <TableCell sx={{ overflowWrap: 'anywhere' }}>{x.to}</TableCell>
                        <TableCell>{CHANNEL[x.channel] || x.channel}</TableCell>
                        <TableCell>{x.error ? <Tooltip title={x.error}>{chip}</Tooltip> : chip}{x.error && <Typography variant="caption" color="error" sx={{ display: 'block', mt: 0.5, maxWidth: 260 }}>{x.error}</Typography>}</TableCell>
                        <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(x.at)}</TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </Box>
            <Pager {...table.pager} />
          </>
        )}
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}><Button onClick={onClose}>Close</Button></DialogActions>
    </Dialog>
  );
}

function History({ offers }) {
  const [open, setOpen] = useState(null);
  if (!offers.length) return <Typography color="text.secondary">No offers sent from this shop yet.</Typography>;
  return (
    <TablePanel>
      {open && <Recipients offer={open} onClose={() => setOpen(null)} />}
      <Table size="small">
        <TableHead><TableRow><TableCell>Sent</TableCell><TableCell>Offer</TableCell><TableCell align="right">Customers</TableCell><TableCell>Email</TableCell><TableCell>WhatsApp</TableCell><TableCell>Status</TableCell><TableCell /></TableRow></TableHead>
        <TableBody>
          {offers.map((o) => {
            const [label, color] = STATUS[o.status] || [o.status, 'default'];
            return (
              <TableRow key={o.id} hover data-offer-row={o.id}>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{formatDate(o.created_at)}</TableCell>
                <TableCell>
                  <Typography sx={{ fontWeight: 600 }}>{o.title}</Typography>
                  <Typography variant="body2" color="text.secondary" data-offer-to={o.to || 'asked'}>{[o.to === 'all' ? 'All customers' : 'Who asked for offers', o.code && `Code ${o.code}`].filter(Boolean).join(' · ')}</Typography>
                </TableCell>
                <TableCell align="right">{o.audience}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{counts(o, 'email')}</TableCell>
                <TableCell sx={{ whiteSpace: 'nowrap' }}>{counts(o, 'whatsapp')}</TableCell>
                <TableCell><Chip size="small" color={color} variant={o.status === 'sent' ? 'filled' : 'outlined'} label={label} /></TableCell>
                <TableCell align="right">
                  <Button size="small" variant="outlined" startIcon={<PeopleAltOutlinedIcon />} onClick={() => setOpen(o)} sx={{ whiteSpace: 'nowrap' }} data-offer-who={o.id}>See who</Button>
                </TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </TablePanel>
  );
}

// Offers: the admin writes an offer and sends it to the shop's customers who asked for offers, or
// by email to all its customers but those who said no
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
    const all = form.to === 'all';
    const reach = [chosen.email && `${all ? data.audience.all_email : data.audience.email} by email`, chosen.whatsapp && `${data.audience.whatsapp} on WhatsApp${all ? ' (who asked for offers)' : ''}`].filter(Boolean).join(' and ');
    const who = all ? `all customers of ${storeLabel(SHOP)}` : `the customers of ${storeLabel(SHOP)} who asked for offers`;
    if (!await confirmAction({ title: 'Send this offer?', text: `“${form.title}” goes to ${who}: ${reach}. It cannot be called back.`, confirmText: 'Send now', danger: false, icon: 'question' })) return;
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
  const all = form.to === 'all';
  const emails = all ? audience.all_email : audience.email;
  const reachable = all ? audience.all_email + audience.whatsapp : audience.customers;

  return (
    <>
      <PageHeader title="Offers" subtitle={`Write an offer or sale and send it to the customers of ${storeLabel(SHOP)}: those who asked for offers, or all of them by email.`} />
      <Alert severity={audience.customers || audience.all_email ? 'info' : 'warning'} sx={{ mb: 3 }} data-audience>
        {audience.customers
          ? <><strong>{audience.customers}</strong> customer{audience.customers === 1 ? '' : 's'} of this shop asked for offers: {audience.email} by email, {audience.whatsapp} on WhatsApp.</>
          : 'No customer of this shop has asked for offers yet. They tick the box when they register, or switch it on in their account.'}
        {' '}<strong>{audience.all_email}</strong> customer{audience.all_email === 1 ? '' : 's'} in all can get an offer by email{audience.said_no ? ` (${audience.said_no} said no to offers and never get one)` : ''}.
        {' '}Each message has a way to stop.
      </Alert>

      <Box sx={{ display: 'grid', gap: 3, gridTemplateColumns: { xs: '1fr', lg: 'minmax(0, 1.25fr) minmax(0, 1fr)' }, alignItems: 'start' }}>
        <Panel component="form" noValidate onSubmit={(e) => { e.preventDefault(); send(); }} data-offer-form>
          <Stack spacing={2}>
            <TextField name="title" label="Title" required value={form.title} onChange={update} inputProps={{ maxLength: 80 }}
              error={!!errors.title} helperText={errors.title || 'The email’s subject, e.g. “Diwali sale: 20% off all spices”'} />
            <TextField name="message" label="Message" required multiline minRows={3} value={form.message} onChange={update} inputProps={{ maxLength: 600 }}
              error={!!errors.message} helperText={errors.message || `${form.message.length} / 600. The email keeps your lines and empty lines; WhatsApp puts it all on one line.`} />
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
              <TextField name="code" label="Discount code (optional)" fullWidth value={form.code} onChange={update} inputProps={{ maxLength: 20, style: { textTransform: 'uppercase' } }}
                error={!!errors.code} helperText={errors.code || <>One from <Link component={RouterLink} to="/coupons">Discount codes</Link></>} />
              <TextField name="link" label="Link (optional)" fullWidth value={form.link} onChange={update} placeholder={siteUrl(SHOP)}
                error={!!errors.link} helperText={errors.link || 'Where “Shop now” goes; the shop’s home page if empty'} />
            </Stack>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Send to</Typography>
              <RadioGroup name="to" value={form.to} onChange={update}>
                <FormControlLabel value="asked" control={<Radio />} data-to="asked"
                  label={<>Customers who asked for offers <Typography component="span" variant="body2" color="text.secondary">({audience.customers})</Typography></>} />
                <FormControlLabel value="all" control={<Radio />} data-to="all"
                  label={<>All customers <Typography component="span" variant="body2" color="text.secondary">({audience.all_email} by email)</Typography></>} />
              </RadioGroup>
              {all && (
                <FormHelperText data-to-note>
                  Everyone with an account and an email address, also those who never ticked “offers”. Those who said no{audience.said_no ? ` (${audience.said_no})` : ''} are left out.
                  {' '}WhatsApp still goes only to those who asked for offers, as WhatsApp’s rules require.
                </FormHelperText>
              )}
            </Box>
            <Box>
              <Typography variant="body2" sx={{ fontWeight: 600, mb: 0.5 }}>Send by</Typography>
              <Stack direction="row" spacing={2} sx={{ flexWrap: 'wrap' }}>
                {['email', 'whatsapp'].map((key) => (
                  <FormControlLabel key={key} control={<Checkbox name={key} checked={chosen[key]} onChange={tick} disabled={!channels[key].ready} />}
                    label={<>{key === 'email' ? 'Email' : 'WhatsApp'} <Typography component="span" variant="body2" color="text.secondary">({key === 'email' ? emails : audience.whatsapp}){off(key) ? ` · ${off(key)}` : ''}</Typography></>} />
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
              <Button type="submit" variant="contained" size="large" startIcon={<SendOutlinedIcon />} disabled={busy || !reachable || (!chosen.email && !chosen.whatsapp)}>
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
