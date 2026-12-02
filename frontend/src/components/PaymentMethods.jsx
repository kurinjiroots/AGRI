import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';

// "We accept: UPI · Cards · Net banking · Wallets" for the footers, in words (the card networks'
// logos come with rules of their own). `light` is for dark backgrounds.
const METHODS = ['UPI', 'Debit & credit cards', 'Net banking', 'Wallets'];
export default function PaymentMethods({ light = true }) {
  return (
    <Stack direction="row" useFlexGap data-payment-methods sx={{ alignItems: 'center', flexWrap: 'wrap', gap: 1 }}>
      <Stack direction="row" spacing={0.75} sx={{ alignItems: 'center', mr: 0.5 }}>
        <LockOutlinedIcon sx={{ fontSize: 16, opacity: 0.8 }} />
        <Typography variant="body2" sx={{ fontWeight: 600 }}>Secure payments</Typography>
      </Stack>
      {METHODS.map((m) => (
        <Box key={m} component="span" sx={{ px: 1.25, py: 0.4, borderRadius: 1.5, fontSize: '.75rem', fontWeight: 700, letterSpacing: '.02em',
          border: '1px solid', borderColor: light ? 'rgba(255,255,255,.25)' : 'divider', bgcolor: light ? 'rgba(255,255,255,.06)' : 'background.paper' }}>{m}</Box>
      ))}
    </Stack>
  );
}
