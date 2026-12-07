import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';

const TAG = { px: 1, py: 0.25, borderRadius: 1.5, fontSize: '.74rem', fontWeight: 800, color: '#fff', whiteSpace: 'nowrap', letterSpacing: '.02em' };

// How each kind of change is shown: its label, the label's colour, and what happened to the item
const SHOWN = {
  out_of_stock: (c) => ['Out of stock', 'error.main', 'Taken out of your cart.'],
  not_sold: (c) => ['No longer available', '#6d6875', 'Taken out of your cart.'],
  fewer: (c) => [`Only ${c.kept} left`, '#c77700', `Your quantity is now ${c.kept} (you had ${c.wanted}).`],
};

// What the shop had to change in the cart, item by item: taken out (out of stock, or no longer for
// sale) or lowered to the stock left (orderService.priceCart). Shown in the cart and at checkout
// until the cart is changed again.
export default function CartChanges({ changed, changes }) {
  if (!changed) return null;
  if (!changes || !changes.length) {
    return <Alert severity="warning" sx={{ mb: 2 }}>Your cart was updated because some items are no longer available in the quantity you chose.</Alert>;
  }
  return (
    <Alert severity="warning" data-cart-changes sx={{ mb: 2, '& .MuiAlert-message': { width: '100%' } }}>
      <AlertTitle sx={{ fontWeight: 700 }}>Your cart was updated</AlertTitle>
      <Stack spacing={0.9}>
        {changes.map((c) => {
          const [label, colour, note] = (SHOWN[c.why] || SHOWN.not_sold)(c);
          const name = `${c.name}${c.unit ? ` · ${c.unit}` : ''}`;
          return (
            <Stack key={`${c.id}:${c.variant_id ?? ''}`} direction="row" spacing={1.25} data-cart-change={c.why} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
              <Box component="span" sx={{ ...TAG, bgcolor: colour }}>{label}</Box>
              <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.primary' }}>
                {c.slug ? <Link component={RouterLink} to={`/product/${c.slug}`} color="inherit" underline="hover">{name}</Link> : name}
              </Typography>
              <Typography variant="body2" sx={{ color: 'text.secondary' }}>{note}</Typography>
            </Stack>
          );
        })}
      </Stack>
    </Alert>
  );
}
