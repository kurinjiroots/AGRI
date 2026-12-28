import { useState } from 'react';
import { useSelector } from 'react-redux';
import { useSearchParams } from 'react-router';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import MarkEmailReadOutlinedIcon from '@mui/icons-material/MarkEmailReadOutlined';
import UnsubscribeOutlinedIcon from '@mui/icons-material/UnsubscribeOutlined';
import { unsubscribe } from '../services/accountService.js';
import { EmptyState, ErrorAlert, Panel } from '../components/ui.jsx';

// The page the "Unsubscribe" link of an offer email opens (?c=<customer>&t=<signed token>), and the
// "Stop these reminders" link of a cart or wishlist reminder (&what=reminders). It asks first, so a
// mail scanner opening the link changes nothing.
export default function Unsubscribe() {
  const [params] = useSearchParams();
  const storeName = useSelector((state) => state.store.settings.store_name);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const c = params.get('c');
  const t = params.get('t');
  const reminders = params.get('what') === 'reminders';

  async function stop() {
    setBusy(true);
    setError(null);
    try {
      await unsubscribe(c, t, reminders ? 'reminders' : undefined);
      setDone(true);
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  if (!c || !t) {
    return <EmptyState icon={<UnsubscribeOutlinedIcon />} title="This link is not complete" text={`Open the link from the email again, or turn ${reminders ? 'reminders' : 'offers'} off in your account.`} to="/account" action="My account" />;
  }
  if (done) {
    return reminders
      ? <EmptyState icon={<MarkEmailReadOutlinedIcon />} title="No more reminders" text="We will not email you about your cart or wishlist, nor ask you for reviews, any more. Messages about your orders still come." to="/" action="Back to the shop" />
      : <EmptyState icon={<MarkEmailReadOutlinedIcon />} title="You are unsubscribed" text="You will not get offers and sale news from us any more. Messages about your orders still come." to="/" action="Back to the shop" />;
  }
  return (
    <Panel data-unsubscribe sx={{ maxWidth: 560, mx: 'auto', my: { xs: 4, md: 8 }, textAlign: 'center' }}>
      <Stack spacing={2} sx={{ alignItems: 'center', py: { xs: 1, sm: 2 } }}>
        <UnsubscribeOutlinedIcon color="primary" sx={{ fontSize: 48 }} />
        <Typography variant="h1" sx={{ fontSize: { xs: '1.6rem', md: '1.9rem' } }}>{reminders ? `Stop reminders from ${storeName}?` : `Stop offers from ${storeName}?`}</Typography>
        <Typography color="text.secondary">
          {reminders
            ? 'You will no longer get emails about what you left in your cart or wishlist, nor requests to review what you bought. Messages about your orders still come.'
            : 'You will no longer get offers and sale news by email or WhatsApp. Messages about your orders still come.'}
        </Typography>
        {error && <ErrorAlert sx={{ mb: 0, width: '100%' }}>{error}</ErrorAlert>}
        <Button variant="contained" size="large" onClick={stop} disabled={busy} data-stop={reminders ? 'reminders' : 'offers'}>{reminders ? 'Stop reminders' : 'Unsubscribe'}</Button>
      </Stack>
    </Panel>
  );
}
