import { useEffect, useRef, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import Box from '@mui/material/Box';
import ButtonBase from '@mui/material/ButtonBase';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import LocalOfferOutlinedIcon from '@mui/icons-material/LocalOfferOutlined';
import { alpha } from '@mui/material/styles';
import { autoApplyCoupon, dropAutoCoupon, setCoupon } from '../slices/cartSlice.js';

// The codes meant for this shopper (`offers` of the priced cart: for new customers, and those the
// shop chose them for), each applied with a tap
function Offers({ offers, signedIn, onApply }) {
  if (!offers.length) return null;
  return (
    <Box data-offers sx={{ mt: 1.5 }}>
      <Typography variant="caption" sx={{ display: 'block', mb: 0.75, fontWeight: 700, letterSpacing: '.06em', textTransform: 'uppercase', color: 'text.secondary' }}>
        {signedIn ? 'Offers for you' : 'New here?'}
      </Typography>
      <Stack spacing={1}>
        {offers.map((offer) => (
          <ButtonBase key={offer.code} onClick={() => onApply(offer.code)} data-offer={offer.code}
            sx={{ justifyContent: 'flex-start', textAlign: 'left', gap: 1.25, px: 1.5, py: 1.1, borderRadius: 2.5, border: '1px dashed', borderColor: 'primary.main', bgcolor: (t) => alpha(t.palette.primary.main, 0.05), '&:hover': { bgcolor: (t) => alpha(t.palette.primary.main, 0.1) } }}>
            <LocalOfferOutlinedIcon sx={{ color: 'primary.main', fontSize: 20 }} />
            <Box sx={{ flex: 1, minWidth: 0 }}>
              <Typography sx={{ fontWeight: 800, fontFamily: 'monospace', letterSpacing: '.04em' }}>{offer.code}</Typography>
              <Typography variant="body2" color="text.secondary">
                {offer.message[0].toUpperCase()}{offer.message.slice(1)}{!signedIn && offer.audience === 'new' ? ': create your account at checkout' : ''}
              </Typography>
            </Box>
            <Typography component="span" sx={{ fontWeight: 700, color: 'primary.main', fontSize: '0.875rem' }}>Apply</Typography>
          </ButtonBase>
        ))}
      </Stack>
    </Box>
  );
}

// The best of the shopper's offers for this cart (what it takes off), applied for them once they
// are signed in (in the cart and at checkout), unless they typed a code of their own or took that
// offer off in this visit. An offer applied for them that stops applying (the cart went under its
// minimum order, say) comes off by itself, and the next best one fitting the cart goes on.
function useAutoApply(result) {
  const dispatch = useDispatch();
  const { coupon: saved, couponAuto: auto, couponDeclined: declined, priced } = useSelector((state) => state.cart);
  const me = useSelector((state) => (state.account.customer ? state.account.customer.id : null));
  // Offers that went on but did not apply, for the cart total they were tried at: not tried again
  const tried = useRef(new Set());
  useEffect(() => {
    if (!priced || priced.pricedFor !== me) return; // priced for someone else (they just signed in or out)
    if (saved) {
      if (auto && result && result.code === saved && !result.valid) {
        tried.current.add(`${saved}@${priced.subtotal}`);
        dispatch(dropAutoCoupon());
      }
      return;
    }
    if (!me) return;
    const best = (priced.offers || [])
      .filter((offer) => offer.discount > 0 && !declined.includes(offer.code) && !tried.current.has(`${offer.code}@${priced.subtotal}`))
      .sort((a, b) => b.discount - a.discount)[0];
    if (best) dispatch(autoApplyCoupon(best.code));
  }, [dispatch, priced, me, saved, auto, declined, result]);
  return auto;
}

// The discount code box of the cart and checkout. The code is kept with the cart; the server says
// whether it applies (`coupon` of the priced cart) and the totals show what it takes off.
export default function CouponBox({ result }) {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cart.coupon);
  const offers = useSelector((state) => state.cart.priced?.offers) || [];
  const signedIn = useSelector((state) => !!state.account.customer);
  const auto = useAutoApply(result);
  const [typed, setTyped] = useState(saved);
  useEffect(() => { setTyped(saved); }, [saved]);

  const applied = saved && result && result.valid;
  if (applied) {
    return (
      <Stack direction="row" spacing={1} data-coupon="applied" data-coupon-auto={auto ? 'yes' : 'no'} sx={{ alignItems: 'center', p: 1.5, borderRadius: 3, bgcolor: '#eaf6ee', border: '1px dashed #2f8f4e' }}>
        <CheckCircleIcon sx={{ color: '#2f8f4e' }} />
        <Box sx={{ flex: 1, minWidth: 0 }}>
          <Typography sx={{ fontWeight: 700, color: '#1d6b37' }}>{result.code} applied{auto ? ' for you' : ''}</Typography>
          {/* The message starts "CODE: …"; the line above already names the code */}
          <Typography variant="body2" color="text.secondary" data-coupon-message>{String(result.message || '').replace(`${result.code}: `, '')}</Typography>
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
      <Offers offers={offers.filter((offer) => offer.code !== saved)} signedIn={signedIn} onApply={(code) => dispatch(setCoupon(code))} />
    </Box>
  );
}
