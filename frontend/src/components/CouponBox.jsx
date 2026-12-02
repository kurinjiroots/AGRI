import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import { setCoupon } from '../slices/cartSlice.js';

// The discount code box of the cart and checkout. The code is kept with the cart; the server says
// whether it applies (`coupon` of the priced cart) and the totals show what it takes off.
export default function CouponBox({ result }) {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cart.coupon);
  const [typed, setTyped] = useState(saved);
  useEffect(() => { setTyped(saved); }, [saved]);

  const applied = saved && result && result.valid;
  if (applied) {
    return (
      <Stack direction="row" spacing={1} data-coupon="applied" sx={{ alignItems: 'center', p: 1.5, borderRadius: 3, bgcolor: '#eaf6ee', border: '1px dashed #2f8f4e' }}>
        <CheckCircleIcon sx={{ color: '#2f8f4e' }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, color: '#1d6b37' }}>{result.code} applied</Typography>
          <Typography variant="body2" color="text.secondary" noWrap>{result.message}</Typography>
        </Box>
        <Button size="small" color="inherit" onClick={() => dispatch(setCoupon(''))}>Remove</Button>
      </Stack>
    );
  }

  // Not a form of its own: it sits inside the checkout form, so Enter applies the code instead
  const apply = () => { if (typed.trim()) dispatch(setCoupon(typed)); };
  return (
    <Box data-coupon="entry">
      <Stack direction="row" spacing={1}>
        <TextField size="small" fullWidth placeholder="Discount code" value={typed} onChange={(e) => setTyped(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }}
          slotProps={{ input: { startAdornment: <LocalOfferOutlinedIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 20 }} /> }, htmlInput: { maxLength: 20, 'aria-label': 'Discount code' } }}
          sx={{ bgcolor: 'background.paper' }} />
        <Button type="button" variant="outlined" disabled={!typed.trim()} onClick={apply}>Apply</Button>
      </Stack>
      {saved && result && !result.valid && <Typography variant="body2" color="error" data-coupon-error sx={{ mt: 0.75 }}>{result.message}</Typography>}
    </Box>
  );
}
