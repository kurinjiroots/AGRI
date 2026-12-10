// Admin › Logins (main admin login only): each shop's own admin logins, which see and change only
// that shop, and its own seller-panel logins for the shop's own products. The main logins work on
// both shops. Outside sellers stay under Sellers.
import { useEffect, useState } from 'react';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Dialog from '@mui/material/Dialog';
import DialogActions from '@mui/material/DialogActions';
import DialogContent from '@mui/material/DialogContent';
import DialogTitle from '@mui/material/DialogTitle';
import MenuItem from '@mui/material/MenuItem';
import Stack from '@mui/material/Stack';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import AdminPanelSettingsOutlinedIcon from '@mui/icons-material/AdminPanelSettingsOutlined';
import StorefrontOutlinedIcon from '@mui/icons-material/StorefrontOutlined';
import * as adminService from '../services/adminService.js';
import { siteUrl, storeLabel, STORES } from '../site.js';
import { ErrorAlert, Loading, PageHeader, Panel, SectionHead, TablePanel } from '../components/ui.jsx';
import PasswordField from '../components/PasswordField.jsx';

const PANELS = {
  admin: {
    title: 'Admin panel logins',
    text: 'A shop’s own login sees and changes only that shop. The main login sees both shops and switches between them.',
    textOne: 'An added login sees and changes this shop, but not Sellers or Logins. The main login is the shop owner’s.',
    icon: <AdminPanelSettingsOutlinedIcon />,
    main: 'Main login · both shops',
  },
  seller: {
    title: 'Seller panel logins for the shops’ own products',
    text: 'A shop’s own login adds and edits only that shop’s own products and sends its orders. The main one works on both shops. Outside sellers are under Sellers.',
    textOne: 'These add and edit the shop’s own products and send its orders. Outside sellers are under Sellers.',
    icon: <StorefrontOutlinedIcon />,
    main: 'Main login · both shops',
  },
};

// `stores`: the shops this app runs: both, or one when each shop runs as an app of its own (the
// live server), where the main login is that shop's owner
const shopsOf = (login, stores) => {
  if (!login.main) return `${login.stores.map(storeLabel).join(' and ')} only`;
  return stores.length > 1 ? PANELS.admin.main : `Main login · ${storeLabel(stores[0])}`;
};

// A new login for one shop, or a new password for one (`login` given)
function LoginDialog({ panel, login, stores, onClose, onDone }) {
  const [values, setValues] = useState({ store: stores[0], email: '', password: '' });
  const [errors, setErrors] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const set = (key) => (event) => setValues((now) => ({ ...now, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setErrors({});
    try {
      const answer = login
        ? await adminService.setLoginPassword(panel, login.id, values.password)
        : await adminService.createLogin({ panel, ...values });
      onDone(answer, login ? `New password set for ${login.email}. Tell its user.` : `${values.email} can now sign in to the ${panel} panel for ${storeLabel(values.store)}.`);
    } catch (err) {
      setError(err.message);
      setErrors((err.data && err.data.errors) || {});
      setBusy(false);
    }
  }

  return (
    <Dialog open onClose={busy ? undefined : onClose} fullWidth maxWidth="xs" component="form" onSubmit={submit}>
      <DialogTitle>{login ? `New password for ${login.email}` : `Add a ${panel === 'admin' ? 'shop admin' : 'shop seller-panel'} login`}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          {error && <ErrorAlert sx={{ mb: 0 }}>{error}</ErrorAlert>}
          {!login && (
            <>
              {stores.length > 1 && (
                <TextField select label="Shop" value={values.store} onChange={set('store')} error={!!errors.store} helperText={errors.store || 'It sees this shop only'}>
                  {STORES.filter((store) => stores.includes(store.id)).map((store) => <MenuItem key={store.id} value={store.id}>{store.name}</MenuItem>)}
                </TextField>
              )}
              <TextField label="Email" type="email" required autoComplete="off" value={values.email} onChange={set('email')} error={!!errors.email} helperText={errors.email} />
            </>
          )}
          <PasswordField label={login ? 'New password' : 'Password'} required autoComplete="new-password" value={values.password} onChange={set('password')}
            error={!!errors.password} helperText={errors.password || 'At least 8 characters. Give it to the person who will use it.'} slotProps={{ htmlInput: { minLength: 8 } }} />
        </Stack>
      </DialogContent>
      <DialogActions sx={{ px: 3, pb: 2 }}>
        <Button onClick={onClose} disabled={busy}>Cancel</Button>
        <Button type="submit" variant="contained" disabled={busy}>{login ? 'Set password' : 'Add login'}</Button>
      </DialogActions>
    </Dialog>
  );
}

function LoginTable({ panel, logins, stores, onPassword, onRemove }) {
  return (
    <TablePanel>
      <Table size="small">
        <TableHead>
          <TableRow>
            <TableCell>Email</TableCell>
            <TableCell>Works on</TableCell>
            <TableCell align="right">Actions</TableCell>
          </TableRow>
        </TableHead>
        <TableBody>
          {logins.map((login) => (
            <TableRow key={login.id} hover>
              <TableCell>
                <Typography sx={{ fontWeight: 600, fontSize: '.9rem' }}>{login.email}</Typography>
                {login.you && <Typography variant="caption" color="text.secondary">You</Typography>}
                {panel === 'seller' && login.active === false && <Typography variant="caption" color="error">Switched off</Typography>}
              </TableCell>
              <TableCell>
                <Chip size="small" variant="outlined" color={login.main ? 'default' : 'primary'} label={shopsOf(login, stores)} />
              </TableCell>
              <TableCell align="right" sx={{ whiteSpace: 'nowrap' }}>
                {!(panel === 'admin' && login.main) && <Button size="small" onClick={() => onPassword(login)}>New password</Button>}
                {!login.main && <Button size="small" color="error" onClick={() => onRemove(login)}>Remove</Button>}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </TablePanel>
  );
}

export default function Logins() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [dialog, setDialog] = useState(null);

  useEffect(() => {
    adminService.listLogins().then(setData).catch((err) => setError(err.message));
  }, []);

  async function remove(panel, login) {
    if (!window.confirm(`Remove the login ${login.email}? Whoever uses it can no longer sign in. The shop’s products and orders stay.`)) return;
    setError(null);
    try {
      setData(await adminService.removeLogin(panel, login.id));
      setNotice(`${login.email} was removed.`);
    } catch (err) {
      setError(err.message);
    }
  }

  function done(answer, message) {
    if (answer && answer.admins) setData(answer);
    setDialog(null);
    setNotice(message);
  }

  if (!data) return error ? <ErrorAlert>{error}</ErrorAlert> : <Loading />;
  const stores = data.stores || STORES.map((store) => store.id);
  const single = stores.length === 1;

  return (
    <>
      <PageHeader title="Logins" subtitle={single
        ? `Who can sign in to ${storeLabel(stores[0])}. It is run on its own, with its own logins, sellers and data.`
        : 'Who can sign in to each shop. Agro and Kurinji Roots are run separately, so each can have logins that see only that shop.'} />
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {notice && <Alert severity="success" sx={{ mb: 2 }} onClose={() => setNotice(null)}>{notice}</Alert>}
      {['admin', 'seller'].map((panel) => (
        <Panel key={panel} sx={{ mb: 3 }}>
          <SectionHead icon={PANELS[panel].icon} title={PANELS[panel].title} text={single ? PANELS[panel].textOne : PANELS[panel].text}
            action={<Button variant="contained" onClick={() => setDialog({ panel })}>Add a shop login</Button>} />
          <LoginTable panel={panel} stores={stores} logins={panel === 'admin' ? data.admins : data.sellers}
            onPassword={(login) => setDialog({ panel, login })} onRemove={(login) => remove(panel, login)} />
          <Typography variant="body2" color="text.secondary" sx={{ mt: 1.5 }}>
            Signs in at {panel === 'admin' ? siteUrl('admin') : siteUrl('seller')}
          </Typography>
        </Panel>
      ))}
      <Box>
        <Typography variant="body2" color="text.secondary">
          {single
            ? 'An added admin login does not see Sellers or this page: those stay with the main login.'
            : 'A shop’s own admin login does not see Sellers or this page: outside sellers can sell in either shop, so they stay with the main login.'}
        </Typography>
      </Box>
      {dialog && <LoginDialog panel={dialog.panel} login={dialog.login} stores={stores} onClose={() => setDialog(null)} onDone={done} />}
    </>
  );
}
