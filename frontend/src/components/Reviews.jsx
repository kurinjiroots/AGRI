import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import LinearProgress from '@mui/material/LinearProgress';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { getReviews, saveReview } from '../services/productService.js';

import { displayFont } from '../theme.js';
import { formatDate, signInPath } from '../utils/format.js';

const GOLD = '#e0a526';

// "4.6 out of 5", the stars, and a bar for each number of stars
function Summary({ summary }) {
  return (
    <Box data-review-summary sx={{ display: 'flex', gap: { xs: 3, md: 4 }, alignItems: 'center', flexWrap: 'wrap' }}>
      <Box sx={{ textAlign: 'center', minWidth: 120 }}>
        <Typography sx={{ fontFamily: displayFont, fontSize: '3rem', fontWeight: 700, lineHeight: 1 }}>{summary.rating ? summary.rating.toFixed(1) : '–'}</Typography>
        <Rating value={summary.rating || 0} precision={0.1} readOnly sx={{ color: GOLD, mt: 0.5 }} />
        <Typography variant="body2" color="text.secondary">{summary.count} {summary.count === 1 ? 'review' : 'reviews'}</Typography>
      </Box>
      <Stack spacing={0.6} sx={{ flex: 1, minWidth: 220, maxWidth: 380 }}>
        {[5, 4, 3, 2, 1].map((n) => (
          <Stack key={n} direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" sx={{ width: 22, fontWeight: 600 }}>{n}★</Typography>
            <LinearProgress variant="determinate" value={summary.count ? (summary.stars[n] / summary.count) * 100 : 0}
              sx={{ flex: 1, height: 8, borderRadius: 99, bgcolor: 'action.hover', '& .MuiLinearProgress-bar': { bgcolor: GOLD, borderRadius: 99 } }} />
            <Typography variant="body2" color="text.secondary" sx={{ width: 28, textAlign: 'right' }}>{summary.stars[n]}</Typography>
          </Stack>
        ))}
      </Stack>
    </Box>
  );
}

function ReviewItem({ review }) {
  return (
    <Box data-review={review.id} sx={{ py: 2.5, borderTop: 1, borderColor: 'divider' }}>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
        <Rating value={review.rating} readOnly size="small" sx={{ color: GOLD }} />
        {review.title && <Typography sx={{ fontWeight: 700 }}>{review.title}</Typography>}
      </Stack>
      {review.body && <Typography color="text.secondary" sx={{ mt: 0.75, whiteSpace: 'pre-line', lineHeight: 1.7 }}>{review.body}</Typography>}
      <Stack direction="row" spacing={1} sx={{ mt: 1, alignItems: 'center', color: 'text.secondary', flexWrap: 'wrap' }}>
        <Typography variant="body2" sx={{ fontWeight: 600, color: 'text.primary' }}>{review.name}</Typography>
        <Stack direction="row" spacing={0.4} sx={{ alignItems: 'center', color: 'success.main' }}>
          <VerifiedOutlinedIcon sx={{ fontSize: 16 }} /><Typography variant="body2" sx={{ fontWeight: 600 }}>Verified buyer</Typography>
        </Stack>
        <Typography variant="body2">· {formatDate(review.updated_at || review.created_at)}</Typography>
      </Stack>
    </Box>
  );
}

// Writing (or changing) the shopper's own review
function ReviewForm({ slug, mine, onSaved }) {
  const [rating, setRating] = useState(mine ? mine.rating : 0);
  const [title, setTitle] = useState(mine ? mine.title : '');
  const [body, setBody] = useState(mine ? mine.body : '');
  const [state, setState] = useState({ busy: false, error: '', errors: {}, saved: false });

  async function submit(event) {
    event.preventDefault();
    setState({ busy: true, error: '', errors: {}, saved: false });
    try {
      await saveReview(slug, { rating, title, body });
      setState({ busy: false, error: '', errors: {}, saved: true });
      onSaved();
    } catch (err) {
      setState({ busy: false, error: err.message, errors: (err.data && err.data.errors) || {}, saved: false });
    }
  }

  return (
    <Box component="form" onSubmit={submit} data-review-form sx={{ p: { xs: 2, md: 3 }, borderRadius: 4, bgcolor: 'action.hover' }}>
      <Typography sx={{ fontWeight: 700, mb: 1 }}>{mine ? 'Your review' : 'Write a review'}</Typography>
      <Rating value={rating} onChange={(e, value) => setRating(value || 0)} size="large" sx={{ color: GOLD }} aria-label="Your rating" />
      {state.errors.rating && <Typography variant="body2" color="error">{state.errors.rating}</Typography>}
      <TextField label="Title (optional)" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth size="small" sx={{ mt: 1.5, bgcolor: 'background.paper' }} slotProps={{ htmlInput: { maxLength: 100 } }} />
      <TextField label="What did you think? (optional)" value={body} onChange={(e) => setBody(e.target.value)} fullWidth multiline minRows={3} sx={{ mt: 1.5, bgcolor: 'background.paper' }}
        error={!!state.errors.body} helperText={state.errors.body} slotProps={{ htmlInput: { maxLength: 2000 } }} />
      {state.error && !Object.keys(state.errors).length && <Alert severity="error" sx={{ mt: 1.5 }}>{state.error}</Alert>}
      {state.saved && <Alert severity="success" sx={{ mt: 1.5 }}>Thank you, your review is published.</Alert>}
      <Button type="submit" variant="contained" disabled={state.busy || !rating} sx={{ mt: 1.5 }}>{mine ? 'Update review' : 'Publish review'}</Button>
    </Box>
  );
}

// The reviews section of a product's page. Only buyers can write one, so every review is from
// someone who really bought the product.
export default function Reviews({ product }) {
  const [data, setData] = useState(null);
  const [version, setVersion] = useState(0);

  useEffect(() => {
    let live = true;
    getReviews(product.slug).then((d) => { if (live) setData(d); }).catch(() => { if (live) setData(false); });
    return () => { live = false; };
  }, [product.slug, version]);

  if (data === false) return null;
  return (
    <Box component="section" id="reviews" data-reviews sx={{ mt: { xs: 6, md: 9 }, scrollMarginTop: 120 }}>
      <Typography variant="h2" sx={{ mb: 3, fontSize: { xs: '1.6rem', md: '2rem' } }}>Customer reviews</Typography>
      {!data ? <LinearProgress sx={{ maxWidth: 300 }} /> : (
        <Box sx={{ display: 'grid', gap: { xs: 4, md: 6 }, gridTemplateColumns: { xs: '1fr', md: '5fr 7fr' }, alignItems: 'start' }}>
          <Stack spacing={3}>
            <Summary summary={data.summary} />
            {data.can_review && <ReviewForm slug={product.slug} mine={data.mine} onSaved={() => setVersion((v) => v + 1)} />}
            {!data.can_review && data.signed_in && <Typography variant="body2" color="text.secondary">You can review this product once you have bought it.</Typography>}
            {!data.signed_in && (
              <Typography variant="body2" color="text.secondary">
                Bought this? <Button component={RouterLink} to={signInPath(`/product/${product.slug}#reviews`)} size="small">Sign in to review it</Button>
              </Typography>
            )}
          </Stack>
          <Box>
            {data.reviews.length === 0
              ? <Typography color="text.secondary" sx={{ py: 2 }}>No reviews yet. Reviews come from customers who bought this product.</Typography>
              : data.reviews.map((review) => <ReviewItem key={review.id} review={review} />)}
          </Box>
        </Box>
      )}
    </Box>
  );
}
