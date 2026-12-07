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

// What the cart does with the server's answer on its code:
// - A code the shopper typed or tapped that does not apply is taken out of the box (and off the
//   cart) at once; `onRefused` gets the code and why, to say under the box.
// - The best of the shopper's offers for this cart (what it takes off) is applied for them once
//   they are signed in (in the cart and at checkout), unless they took that offer off in this
//   visit. An offer applied for them that stops applying (the cart went under its minimum order,
//   say) comes off by itself, and the next best one fitting the cart goes on.
function useCouponAnswer(result, onRefused) {
  const dispatch = useDispatch();
  const { coupon: saved, couponAuto: auto, couponDeclined: declined, priced } = useSelector((state) => state.cart);
  const me = useSelector((state) => (state.account.customer ? state.account.customer.id : null));
  // Offers that went on but did not apply, for the cart total they were tried at: not tried again
  const tried = useRef(new Set());
  useEffect(() => {
    if (!priced || priced.pricedFor !== me) return; // priced for someone else (they just signed in or out)
    if (saved) {
      if (!result || result.code !== saved || result.valid) return; // applies, or not asked yet
      if (auto) {
        tried.current.add(`${saved}@${priced.subtotal}`);
        dispatch(dropAutoCoupon());
      } else {
        onRefused({ code: saved, message: result.message });
        dispatch(setCoupon(''));
      }
      return;
    }
    if (!me) return;
    const best = (priced.offers || [])
      .filter((offer) => offer.discount > 0 && !declined.includes(offer.code) && !tried.current.has(`${offer.code}@${priced.subtotal}`))
      .sort((a, b) => b.discount - a.discount)[0];
    if (best) dispatch(autoApplyCoupon(best.code));
  }, [dispatch, priced, me, saved, auto, declined, result, onRefused]);
  return auto;
}

// The discount code box of the cart and checkout. The code is kept with the cart; the server says
// whether it applies (`coupon` of the priced cart) and the totals show what it takes off.
export default function CouponBox({ result }) {
  const dispatch = useDispatch();
  const saved = useSelector((state) => state.cart.coupon);
  const offers = useSelector((state) => state.cart.priced?.offers) || [];
  const signedIn = useSelector((state) => !!state.account.customer);
  // The last code that did not apply, and why: { code, message }, until the shopper tries another
  const [refused, setRefused] = useState(null);
  const auto = useCouponAnswer(result, setRefused);
  const [typed, setTyped] = useState(saved);
  useEffect(() => { setTyped(saved); }, [saved]);
  const use = (code) => { setRefused(null); dispatch(setCoupon(code)); };
  const why = refused && (
    <Typography variant="body2" color="error" data-coupon-error sx={{ mt: 0.75 }}>
      <Box component="span" sx={{ fontWeight: 700, fontFamily: 'monospace' }}>{refused.code}</Box>: {refused.message}
    </Typography>
  );

  const applied = saved && result && result.valid;
  if (applied) {
    // (Under it, why the code they typed did not apply, when one of their offers went on instead)
    return (
      <Box>
        <Stack direction="row" spacing={1} data-coupon="applied" data-coupon-auto={auto ? 'yes' : 'no'} sx={{ alignItems: 'center', p: 1.5, borderRadius: 3, bgcolor: '#eaf6ee', border: '1px dashed #2f8f4e' }}>
          <CheckCircleIcon sx={{ color: '#2f8f4e' }} />
          <Box sx={{ flex: 1, minWidth: 0 }}>
            <Typography sx={{ fontWeight: 700, color: '#1d6b37' }}>{result.code} applied{auto ? ' for you' : ''}</Typography>
            {/* The message starts "CODE: …"; the line above already names the code */}
            <Typography variant="body2" color="text.secondary" data-coupon-message>{String(result.message || '').replace(`${result.code}: `, '')}</Typography>
          </Box>
          <Button size="small" color="inherit" onClick={() => use('')}>Remove</Button>
        </Stack>
        {why}
      </Box>
    );
  }

  // Not a form of its own: it sits inside the checkout form, so Enter applies the code instead
  const apply = () => { if (typed.trim()) use(typed); };
  return (
    <Box data-coupon="entry">
      <Stack direction="row" spacing={1}>
        <TextField size="small" fullWidth placeholder="Discount code" value={typed} onChange={(e) => { setTyped(e.target.value.toUpperCase()); setRefused(null); }}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); apply(); } }}
          slotProps={{ input: { startAdornment: <LocalOfferOutlinedIcon sx={{ mr: 1, color: 'text.secondary', fontSize: 20 }} /> }, htmlInput: { maxLength: 20, 'aria-label': 'Discount code' } }}
          sx={{ bgcolor: 'background.paper' }} />
        <Button type="button" variant="outlined" disabled={!typed.trim()} onClick={apply}>Apply</Button>
      </Stack>
      {why}
      <Offers offers={offers.filter((offer) => offer.code !== saved)} signedIn={signedIn} onApply={use} />
    </Box>
  );
}
