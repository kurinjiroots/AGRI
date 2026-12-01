// A support conversation, shown the same way to the customer and in the admin panel
import { useState } from 'react';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import SendIcon from '@mui/icons-material/Send';
import { formatDate } from '../utils/format.js';
import { brand } from '../brand.js';

export const SUPPORT_TOPICS = ['Order', 'Delivery', 'Payment', 'Product', 'Account', 'Other'];
export const MESSAGE_MAX = 2000;

// The same three states read differently on each side: "open" is the store's turn to answer
const STATUS = {
  customer: { open: ['Waiting for our reply', 'warning'], answered: ['We replied', 'success'], closed: ['Closed', 'default'] },
  admin: { open: ['Needs reply', 'warning'], answered: ['Answered', 'success'], closed: ['Closed', 'default'] },
};

export function SupportStatusChip({ status, viewer = 'customer' }) {
  const [label, color] = STATUS[viewer][status] || [status, 'default'];
  return <Chip size="small" color={color} label={label} data-support-status={status} />;
}

// The messages, oldest first. The viewer's own messages sit on the right.
export function Thread({ ticket, viewer, storeName }) {
  return (
    <Stack spacing={1.5} data-support-thread>
      {ticket.messages.map((m) => {
        const mine = m.author === viewer;
        const who = m.author === 'admin' ? (viewer === 'admin' ? 'You (store)' : `${storeName} support`) : (viewer === 'customer' ? 'You' : ticket.customer_name);
        return (
          <Box key={m.id} data-author={m.author} sx={{ alignSelf: mine ? 'flex-end' : 'flex-start', maxWidth: { xs: '94%', sm: '78%' } }}>
            <Box sx={{
              px: 2, py: 1.25, borderRadius: 3, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', lineHeight: 1.55,
              ...(mine
                ? { bgcolor: 'primary.main', color: '#fff', borderBottomRightRadius: 6 }
                : { bgcolor: brand.tintBubble, color: 'text.primary', borderBottomLeftRadius: 6 }),
            }}>
              {m.body}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 0.5, px: 0.5, textAlign: mine ? 'right' : 'left' }}>
              {who} · {formatDate(m.created_at)}
            </Typography>
          </Box>
        );
      })}
    </Stack>
  );
}

// Write and send the next message. `onSend(body)` returns a promise; a failure is shown here.
export function ReplyBox({ onSend, label = 'Your message', button = 'Send' }) {
  const [body, setBody] = useState('');
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await onSend(body);
      setBody('');
    } catch (err) {
      setError(err.message);
    }
    setBusy(false);
  }

  return (
    <Box component="form" onSubmit={submit} noValidate data-support-reply>
      <TextField name="body" label={label} multiline minRows={3} maxRows={10} fullWidth value={body} onChange={(event) => setBody(event.target.value)}
        error={!!error} helperText={error || `${body.length} / ${MESSAGE_MAX}`} slotProps={{ htmlInput: { maxLength: MESSAGE_MAX } }} />
      <Stack direction="row" sx={{ justifyContent: 'flex-end', mt: 1.5 }}>
        <Button type="submit" variant="contained" endIcon={<SendIcon />} disabled={busy || !body.trim()}>{button}</Button>
      </Stack>
    </Box>
  );
}
