import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import Divider from '@mui/material/Divider';
import IconButton from '@mui/material/IconButton';
import InputAdornment from '@mui/material/InputAdornment';
import Link from '@mui/material/Link';
import Paper from '@mui/material/Paper';
import Stack from '@mui/material/Stack';
import Tab from '@mui/material/Tab';
import Tabs from '@mui/material/Tabs';
import TextField from '@mui/material/TextField';
import Tooltip from '@mui/material/Tooltip';
import Typography from '@mui/material/Typography';
import useMediaQuery from '@mui/material/useMediaQuery';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import AttachFileIcon from '@mui/icons-material/AttachFile';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import CloseIcon from '@mui/icons-material/Close';
import DownloadOutlinedIcon from '@mui/icons-material/DownloadOutlined';
import EditOutlinedIcon from '@mui/icons-material/EditOutlined';
import MailOutlineIcon from '@mui/icons-material/MailOutlined';
import MarkEmailUnreadOutlinedIcon from '@mui/icons-material/MarkEmailUnreadOutlined';
import RefreshIcon from '@mui/icons-material/Refresh';
import ReplyAllOutlinedIcon from '@mui/icons-material/ReplyAllOutlined';
import ReplyOutlinedIcon from '@mui/icons-material/ReplyOutlined';
import SearchIcon from '@mui/icons-material/Search';
import SendOutlinedIcon from '@mui/icons-material/SendOutlined';
import * as adminService from '../services/adminService.js';
import { ErrorAlert, Loading, PageHeader, Panel, SectionHead } from '../components/ui.jsx';
import { notifySuccess } from '../utils/alerts.js';
import { admin as look } from '../theme.js';

// The admin menu's unread count listens for this (AdminApp.jsx)
const changed = () => window.dispatchEvent(new Event('inbox-changed'));

const nameOf = (person) => (person ? person.name || person.address : '');
const listOf = (people = []) => people.map((person) => (person.name ? `${person.name} <${person.address}>` : person.address)).join(', ');

function shortDate(iso) {
  if (!iso) return '';
  const date = new Date(iso);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) return date.toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit' });
  if (date.getFullYear() === now.getFullYear()) return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' });
}
const fullDate = (iso) => (iso ? new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '');
const sizeOf = (bytes) => (bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// ---- Showing an email ----

// Pictures an email loads from the web (they tell the sender it was opened, so they wait to be asked)
const REMOTE_PICTURES = /(<img\b[^>]*\bsrc\s*=\s*["']?\s*https?:|url\(\s*["']?\s*https?:|\bbackground\s*=\s*["']?\s*https?:)/i;

// The email's HTML as a page of its own: no scripts, no forms, links open in a new tab, and
// pictures from the web only when asked for
function frameDocument(html, pictures) {
  const policy = `default-src 'none'; img-src data:${pictures ? ' https:' : ''}; style-src 'unsafe-inline' https:; font-src https: data:`;
  return `<!doctype html><html><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${policy}">`
    + '<meta name="referrer" content="no-referrer"><base target="_blank">'
    + '<style>body{margin:0;padding:2px;font:14px/1.55 Arial,Helvetica,sans-serif;color:#1e293b;overflow-wrap:anywhere}img{max-width:100%;height:auto}pre{white-space:pre-wrap}blockquote{margin-left:.5em}</style>'
    + `</head><body>${html}</body></html>`;
}

// The page sits in a sandboxed frame as tall as the email, so the admin page scrolls as one
function EmailFrame({ html, pictures }) {
  const frame = useRef(null);
  const [height, setHeight] = useState(160);
  const doc = useMemo(() => frameDocument(html, pictures), [html, pictures]);
  useEffect(() => {
    const element = frame.current;
    if (!element) return undefined;
    let observer = null;
    // The email's own height (its body), not the frame's: that never shrinks, so a moment of a
    // taller frame (zooming, printing) would otherwise stay
    const measure = () => {
      const page = element.contentDocument;
      const body = page && page.body;
      if (!body) return;
      const style = page.defaultView.getComputedStyle(body);
      const margins = (parseFloat(style.marginTop) || 0) + (parseFloat(style.marginBottom) || 0);
      setHeight(Math.max(60, Math.ceil(Math.max(body.scrollHeight, body.getBoundingClientRect().height) + margins)));
    };
    const loaded = () => {
      measure();
      const page = element.contentDocument;
      if (!page) return;
      page.addEventListener('load', measure, true);
      if (window.ResizeObserver) {
        observer = new ResizeObserver(measure);
        observer.observe(page.body || page.documentElement);
      }
    };
    element.addEventListener('load', loaded);
    return () => {
      element.removeEventListener('load', loaded);
      if (observer) observer.disconnect();
    };
  }, [doc]);
  return (
    <Box component="iframe" ref={frame} title="Email" data-email-frame srcDoc={doc}
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      sx={{ display: 'block', width: '100%', height, border: 0 }} />
  );
}

// A plain text email, with its web addresses as links
function EmailText({ text }) {
  const parts = String(text || '').split(/(https?:\/\/[^\s<>"')]+)/g);
  return (
    <Typography component="div" data-email-text sx={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', fontSize: '.95rem', lineHeight: 1.6 }}>
      {parts.map((part, n) => (n % 2 ? <Link key={n} href={part} target="_blank" rel="noreferrer noopener">{part}</Link> : part))}
    </Typography>
  );
}

// ---- Writing ----

// A reply's addresses: to whoever it came from (or, for an email of our own, whoever it went to);
// "reply all" adds everyone else it went to, except this mailbox
function replyDraft(email, all) {
  const own = email.address;
  const ours = email.from && email.from.address === own;
  const to = ours ? email.to : (email.replyTo && email.replyTo.length ? email.replyTo : [email.from].filter(Boolean));
  const cc = all ? [...email.to, ...email.cc].filter((person) => person.address !== own && !to.some((one) => one.address === person.address)) : [];
  const subject = /^re:/i.test(email.subject) ? email.subject : `Re: ${email.subject || ''}`.trim();
  return { mode: all ? 'all' : 'reply', to: to.map((person) => person.address).join(', '), cc: cc.map((person) => person.address).join(', '), subject, text: '', reply: { folder: email.folder, uid: email.uid } };
}
const BLANK = { mode: 'new', to: '', cc: '', subject: '', text: '', reply: null };

function Composer({ draft, address, onClose, onSent }) {
  const phone = useMediaQuery((theme) => theme.breakpoints.down('sm'));
  const [form, setForm] = useState(draft);
  const [errors, setErrors] = useState({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const field = (name) => ({
    value: form[name],
    onChange: (event) => setForm((now) => ({ ...now, [name]: event.target.value })),
    error: !!errors[name],
    helperText: errors[name] || undefined,
    name,
  });

  async function send() {
    setBusy(true);
    setError('');
    setErrors({});
    try {
      const result = await adminService.sendInboxEmail({ to: form.to, cc: form.cc, subject: form.subject, text: form.text, reply: form.reply });
      onSent(form, result);
    } catch (err) {
      setErrors(err.data?.errors || {});
      setError(err.data?.errors ? '' : err.message);
      setBusy(false);
    }
  }

  const title = { new: 'New email', reply: 'Reply', all: 'Reply all' }[form.mode];
  return (
    <Dialog open fullWidth maxWidth="md" fullScreen={phone} onClose={busy ? undefined : onClose} aria-labelledby="composer-title" data-composer>
      <DialogTitle id="composer-title" sx={{ pr: 6 }}>
        {title}
        <IconButton aria-label="Close" onClick={onClose} disabled={busy} sx={{ position: 'absolute', right: 12, top: 12 }}><CloseIcon /></IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Stack spacing={2}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          <Typography variant="body2" color="text.secondary">From <b>{address}</b></Typography>
          <TextField label="To" size="small" autoFocus={form.mode === 'new'} placeholder="name@example.com, another@example.com" {...field('to')} />
          <TextField label="Cc" size="small" {...field('cc')} />
          <TextField label="Subject" size="small" {...field('subject')} />
          <TextField label="Message" multiline minRows={phone ? 10 : 8} autoFocus={form.mode !== 'new'} {...field('text')} />
          {form.reply && <Typography variant="caption" color="text.secondary">The email you are answering is quoted under your message.</Typography>}
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, py: 1.5 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant="contained" startIcon={<SendOutlinedIcon />} onClick={send} disabled={busy}>{busy ? 'Sending…' : 'Send'}</Button>
      </DialogActions>
    </Dialog>
  );
}

// ---- The page ----

// `ownNames`: what this shop's own mailbox settings are called (AGRO_SALES_MAIL_USER…)
function Setup({ error, ownNames = [] }) {
  return (
    <Panel data-inbox-setup>
      <SectionHead icon={<MailOutlineIcon />} title="Connect the sales mailbox" text="Read and answer the sales mailbox’s emails here, without opening Titan." />
      <Stack component="ol" spacing={1.25} sx={{ pl: 2.5, m: 0, '& li': { pl: 0.5 } }}>
        <li><Typography>In Titan, turn on <b>Enable Titan on other apps</b> for the sales mailbox (e.g. sales@kurinjiroots.com).</Typography></li>
        <li><Typography>In GitHub, under Settings › Secrets and variables › Actions, add <b>SALES_MAIL_USER</b> (the mailbox’s address) and <b>SALES_MAIL_PASSWORD</b> (its password){ownNames.length === 2 && <>, or for a mailbox of this shop’s own <b>{ownNames[0]}</b> and <b>{ownNames[1]}</b></>}.</Typography></li>
        <li><Typography>Deploy: push any change, or re-run the latest run under GitHub › Actions. This page then shows the mailbox.</Typography></li>
      </Stack>
      {error && <Alert severity="info" sx={{ mt: 2.5 }}>Now: {error}</Alert>}
    </Panel>
  );
}

function Row({ item, folder, active, onOpen }) {
  const unread = !item.seen;
  const who = folder === 'sent' || folder === 'drafts' ? `To: ${item.to.map(nameOf).join(', ') || '—'}` : nameOf(item.from) || '(no sender)';
  return (
    <Box component="button" type="button" onClick={() => onOpen(item.uid)} data-inbox-row={item.uid} data-unread={unread ? 'yes' : 'no'} aria-current={active ? 'true' : undefined}
      sx={{
        all: 'unset', boxSizing: 'border-box', display: 'block', width: '100%', cursor: 'pointer', px: 2, py: 1.25, position: 'relative',
        borderBottom: `1px solid ${look.line}`, bgcolor: active ? 'action.selected' : unread ? '#fff' : look.soft,
        '&:hover': { bgcolor: active ? 'action.selected' : 'action.hover' },
        '&:focus-visible': { outline: '2px solid', outlineColor: 'primary.main', outlineOffset: -2 },
        ...(unread && { '&::before': { content: '""', position: 'absolute', left: 6, top: 18, width: 6, height: 6, borderRadius: '50%', bgcolor: 'primary.main' } }),
      }}>
      <Stack direction="row" spacing={1} sx={{ alignItems: 'baseline' }}>
        <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: '.9rem', fontWeight: unread ? 700 : 500, color: 'text.primary' }}>{who}</Typography>
        <Typography sx={{ flexShrink: 0, fontSize: '.75rem', color: unread ? 'primary.main' : 'text.secondary', fontWeight: unread ? 700 : 400 }}>{shortDate(item.date)}</Typography>
      </Stack>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mt: 0.25 }}>
        {item.answered && <ReplyOutlinedIcon titleAccess="Answered" sx={{ fontSize: 15, color: 'text.secondary' }} />}
        <Typography noWrap sx={{ flex: 1, minWidth: 0, fontSize: '.85rem', fontWeight: unread ? 600 : 400, color: unread ? 'text.primary' : 'text.secondary' }}>{item.subject || '(no subject)'}</Typography>
        {item.attachment && <AttachFileIcon titleAccess="Has attachments" sx={{ fontSize: 15, color: 'text.secondary', transform: 'rotate(45deg)' }} />}
      </Stack>
    </Box>
  );
}

function MessageView({ email, error, loading, onBack, onReply, onUnread }) {
  const [pictures, setPictures] = useState(false);
  useEffect(() => { setPictures(false); }, [email?.uid, email?.folder]);
  if (error) return <Box sx={{ p: 2 }}><ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert></Box>;
  if (loading || !email) return <Loading />;
  const hidden = email.html && !pictures && REMOTE_PICTURES.test(email.html);
  const everyone = replyDraft(email, true).cc;
  const back = (
    <IconButton aria-label="Back to the list" onClick={onBack} sx={{ display: { md: 'none' }, ml: -1 }}><ArrowBackIcon /></IconButton>
  );
  return (
    <Box data-inbox-message={email.uid}>
      <Box sx={{ px: { xs: 2, sm: 3 }, pt: 2, pb: 1.5 }}>
        <Stack direction="row" spacing={1} useFlexGap sx={{ alignItems: 'flex-start' }}>
          {back}
          <Typography variant="h2" sx={{ flex: 1, minWidth: 0, overflowWrap: 'anywhere', pt: { xs: 0.75, md: 0 } }}>{email.subject || '(no subject)'}</Typography>
        </Stack>
        <Stack direction={{ xs: 'column', sm: 'row' }} spacing={1} sx={{ justifyContent: 'space-between', alignItems: { sm: 'flex-start' }, mt: 1.5 }}>
          <Box sx={{ minWidth: 0 }}>
            <Typography sx={{ fontWeight: 600, overflowWrap: 'anywhere' }}>
              {nameOf(email.from)} {email.from?.name && <Typography component="span" variant="body2" color="text.secondary">&lt;{email.from.address}&gt;</Typography>}
            </Typography>
            <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>To: {listOf(email.to) || '—'}</Typography>
            {email.cc.length > 0 && <Typography variant="body2" color="text.secondary" sx={{ overflowWrap: 'anywhere' }}>Cc: {listOf(email.cc)}</Typography>}
          </Box>
          <Typography variant="body2" color="text.secondary" sx={{ flexShrink: 0 }}>{fullDate(email.date)}{email.answered ? ' · answered' : ''}</Typography>
        </Stack>
        <Stack direction="row" spacing={1} sx={{ mt: 2, flexWrap: 'wrap', rowGap: 1 }}>
          <Button size="small" variant="contained" startIcon={<ReplyOutlinedIcon />} onClick={() => onReply(replyDraft(email, false))}>Reply</Button>
          {everyone && <Button size="small" variant="outlined" startIcon={<ReplyAllOutlinedIcon />} onClick={() => onReply(replyDraft(email, true))}>Reply all</Button>}
          <Button size="small" color="inherit" startIcon={<MarkEmailUnreadOutlinedIcon />} onClick={onUnread} sx={{ color: 'text.secondary' }}>Mark unread</Button>
        </Stack>
      </Box>
      {email.attachments.length > 0 && (
        <Stack direction="row" spacing={1} sx={{ px: { xs: 2, sm: 3 }, pb: 1.5, flexWrap: 'wrap', rowGap: 1 }} data-attachments>
          {email.attachments.map((file) => (
            <Chip key={file.index} component="a" clickable variant="outlined" href={adminService.inboxAttachmentUrl(email.folder, email.uid, file.index)} download={file.name}
              icon={<DownloadOutlinedIcon />} label={`${file.name} · ${sizeOf(file.size)}`} sx={{ maxWidth: '100%' }} />
          ))}
        </Stack>
      )}
      <Divider />
      {hidden && (
        <Alert severity="info" icon={false} sx={{ borderRadius: 0, py: 0.25 }}
          action={<Button size="small" onClick={() => setPictures(true)}>Show pictures</Button>}>
          Pictures from the web are hidden, so the sender can’t tell you opened this.
        </Alert>
      )}
      <Box sx={{ px: { xs: 2, sm: 3 }, py: 2 }}>
        {email.html ? <EmailFrame html={email.html} pictures={pictures} /> : <EmailText text={email.text} />}
      </Box>
    </Box>
  );
}

export default function Inbox() {
  const [params, setParams] = useSearchParams();
  const folder = params.get('folder') || 'inbox';
  const q = params.get('q') || '';
  const page = Number(params.get('page')) || 1;
  const open = Number(params.get('open')) || null;

  const [data, setData] = useState(null);
  const [listError, setListError] = useState('');
  const [listBusy, setListBusy] = useState(false);
  const [search, setSearch] = useState(q);
  const [email, setEmail] = useState(null);
  const [emailError, setEmailError] = useState('');
  const [draft, setDraft] = useState(null);

  const go = useCallback((changes) => {
    setParams((now) => {
      const next = new URLSearchParams(now);
      for (const [key, value] of Object.entries(changes)) {
        if (value === null || value === undefined || value === '' || (key === 'folder' && value === 'inbox') || (key === 'page' && value === 1)) next.delete(key);
        else next.set(key, String(value));
      }
      return next;
    });
  }, [setParams]);

  const load = useCallback(() => {
    setListBusy(true);
    return adminService.listInbox({ folder, q, page })
      .then((answer) => { setData(answer); setListError(''); })
      .catch((err) => setListError(err.message))
      .finally(() => setListBusy(false));
  }, [folder, q, page]);
  useEffect(() => { load(); }, [load]);
  // The box follows the address (another folder clears it), unless only spaces differ
  useEffect(() => { setSearch((now) => (now.trim() === q ? now : q)); }, [q]);
  // The mailbox is searched as the admin types, once the typing pauses
  useEffect(() => {
    const typed = search.trim();
    if (typed === q) return undefined;
    const wait = setTimeout(() => go({ q: typed, page: null, open: null }), 500);
    return () => clearTimeout(wait);
  }, [search, q, go]);

  useEffect(() => {
    if (!open) {
      setEmail(null);
      setEmailError('');
      return undefined;
    }
    let live = true;
    setEmail(null);
    setEmailError('');
    adminService.getInboxMessage(folder, open)
      .then((answer) => {
        if (!live) return;
        setEmail(answer);
        setData((now) => now && { ...now, items: now.items.map((item) => (item.uid === open ? { ...item, seen: true } : item)) });
        changed();
      })
      .catch((err) => { if (live) setEmailError(err.message); });
    return () => { live = false; };
  }, [folder, open]);

  async function markUnread() {
    try {
      await adminService.setInboxSeen(folder, open, false);
      setData((now) => now && { ...now, items: now.items.map((item) => (item.uid === open ? { ...item, seen: false } : item)) });
      go({ open: null });
      changed();
    } catch (err) {
      setEmailError(err.message);
    }
  }

  function sent(form, result) {
    setDraft(null);
    notifySuccess(result.saved ? 'Email sent' : 'Email sent (no copy could be put in Sent)');
    if (form.reply && email && email.uid === form.reply.uid) setEmail({ ...email, answered: true });
    load();
  }

  const ready = data?.ready;
  const items = data?.items || [];
  const first = data && data.total ? (data.page - 1) * 25 + 1 : 0;
  const last = data ? Math.min(data.total, first + items.length - 1) : 0;

  return (
    <Box data-inbox>
      <PageHeader title="Sales inbox"
        subtitle={data?.address ? data.address : 'The sales mailbox, read and answered here'}
        action={ready && <Button variant="contained" startIcon={<EditOutlinedIcon />} onClick={() => setDraft(BLANK)}>Write email</Button>} />

      {!data && !listError && <Loading />}
      {data && !ready && <Setup error={data.error} ownNames={data.ownNames} />}
      {listError && !ready && (
        <ErrorAlert sx={{ alignItems: 'center' }}>
          {listError}
          <Button size="small" onClick={load} sx={{ ml: 1 }}>Try again</Button>
        </ErrorAlert>
      )}

      {ready && (
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: '340px minmax(0, 1fr)', lg: '390px minmax(0, 1fr)' }, gap: 2, alignItems: 'start' }}>
          <Paper variant="outlined" sx={{ overflow: 'hidden', display: { xs: open ? 'none' : 'block', md: 'block' } }} data-inbox-list>
            <Tabs value={folder} onChange={(event, id) => go({ folder: id, page: null, open: null, q: null })} variant="scrollable" scrollButtons={false}
              sx={{ minHeight: 44, borderBottom: 1, borderColor: 'divider', '& .MuiTab-root': { minHeight: 44, minWidth: 0, px: 2, textTransform: 'none', fontWeight: 600 } }}>
              {data.folders.map((one) => <Tab key={one.id} value={one.id} label={one.label} />)}
            </Tabs>
            <Stack direction="row" spacing={1} component="form" sx={{ p: 1.5, borderBottom: 1, borderColor: 'divider' }}
              onSubmit={(event) => { event.preventDefault(); go({ q: search.trim(), page: null, open: null }); }}>
              <TextField size="small" fullWidth placeholder="Search emails" value={search} onChange={(event) => setSearch(event.target.value)} inputProps={{ 'aria-label': 'Search emails', name: 'q' }}
                InputProps={{
                  startAdornment: <InputAdornment position="start"><SearchIcon fontSize="small" /></InputAdornment>,
                  endAdornment: q || search ? <InputAdornment position="end"><IconButton size="small" aria-label="Clear the search" onClick={() => { setSearch(''); go({ q: null, page: null, open: null }); }}><CloseIcon fontSize="small" /></IconButton></InputAdornment> : null,
                }} />
              <Tooltip title="Check for new emails">
                <span><IconButton aria-label="Check for new emails" onClick={load} disabled={listBusy}><RefreshIcon /></IconButton></span>
              </Tooltip>
            </Stack>
            {listError && <Alert severity="error" sx={{ borderRadius: 0 }}>{listError}</Alert>}
            {items.length === 0 && !listError && (
              <Typography color="text.secondary" sx={{ p: 3, textAlign: 'center' }}>{q ? `Nothing found for “${q}”` : 'No emails here'}</Typography>
            )}
            <Box sx={{ opacity: listBusy ? 0.6 : 1, transition: 'opacity .2s' }}>
              {items.map((item) => <Row key={item.uid} item={item} folder={folder} active={item.uid === open} onOpen={(uid) => go({ open: uid })} />)}
            </Box>
            {data.total > 0 && (
              <Stack direction="row" sx={{ alignItems: 'center', justifyContent: 'space-between', px: 2, py: 0.75 }}>
                <Typography variant="body2" color="text.secondary">{first}–{last} of {data.total}</Typography>
                <Box>
                  <IconButton size="small" aria-label="Newer emails" disabled={data.page <= 1} onClick={() => go({ page: data.page - 1, open: null })}><ChevronLeftIcon /></IconButton>
                  <IconButton size="small" aria-label="Older emails" disabled={data.page >= data.pages} onClick={() => go({ page: data.page + 1, open: null })}><ChevronRightIcon /></IconButton>
                </Box>
              </Stack>
            )}
          </Paper>

          <Paper variant="outlined" sx={{ minHeight: { md: 420 }, overflow: 'hidden', display: { xs: open ? 'block' : 'none', md: 'block' } }} data-inbox-reader>
            {open
              ? <MessageView email={email} error={emailError} loading={!email && !emailError} onBack={() => go({ open: null })} onReply={setDraft} onUnread={markUnread} />
              : (
                <Stack spacing={1.5} sx={{ alignItems: 'center', justifyContent: 'center', textAlign: 'center', minHeight: 420, color: 'text.secondary', px: 3 }}>
                  <MailOutlineIcon sx={{ fontSize: 48, color: 'primary.light' }} />
                  <Typography>Choose an email to read it.</Typography>
                </Stack>
              )}
          </Paper>
        </Box>
      )}

      {draft && <Composer draft={draft} address={data?.address} onClose={() => setDraft(null)} onSent={sent} />}
    </Box>
  );
}
