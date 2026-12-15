// The page where a customer reviews one product they bought (/review/<product>). Only buyers can
// review, only from here (the product page only shows reviews), and every new or changed review
// waits for the store to approve it before it shows on the website.
import { useEffect, useState } from 'react';
import { useDispatch, useSelector } from 'react-redux';
import { Link as RouterLink, Navigate, useParams } from 'react-router';
import Alert from '@mui/material/Alert';
import AlertTitle from '@mui/material/AlertTitle';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Link from '@mui/material/Link';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import TextField from '@mui/material/TextField';
import Typography from '@mui/material/Typography';
import ArrowBackIcon from '@mui/icons-material/ArrowBack';
import RateReviewOutlinedIcon from '@mui/icons-material/RateReviewOutlined';
import { getMyReview, saveMyReview } from '../services/accountService.js';
import { sessionExpired } from '../slices/accountSlice.js';
import { ProductImage } from '../components/ProductCard.jsx';
import { GOLD } from '../components/Reviews.jsx';
import { EmptyState, ErrorAlert, Loading, Panel } from '../components/ui.jsx';
import { formatDate, signInPath } from '../utils/format.js';

export const MY_REVIEWS = '/account?tab=reviews';
export const reviewPath = (slug) => `/review/${encodeURIComponent(slug)}`;

// Where the customer's review is: waiting for the store, on the website, or not shown
export const REVIEW_STATUS = {
  pending: { label: 'Waiting for approval', color: 'warning', text: 'The store checks every review before it shows on the website.' },
  published: { label: 'On the website', color: 'success', text: 'Thank you! Your review is on the product page.' },
  hidden: { label: 'Not shown', color: 'default', text: 'The store did not show this review on the website. You can change it and send it again.' },
};
export const ReviewStatusChip = ({ status }) => {
  const shown = REVIEW_STATUS[status] || REVIEW_STATUS.pending;
  return <Chip size="small" label={shown.label} color={shown.color} variant={status === 'published' ? 'filled' : 'outlined'} data-review-status={status} />;
};

const STARS = { 1: 'Poor', 2: 'Fair', 3: 'Good', 4: 'Very good', 5: 'Excellent' };

function ReviewForm({ slug, review, onSaved }) {
  const [rating, setRating] = useState(review ? review.rating : 0);
  const [hover, setHover] = useState(-1);
  const [title, setTitle] = useState(review ? review.title : '');
  const [body, setBody] = useState(review ? review.body : '');
  const [state, setState] = useState({ busy: false, error: '', errors: {} });

  async function submit(event) {
    event.preventDefault();
    setState({ busy: true, error: '', errors: {} });
    try {
      onSaved(await saveMyReview(slug, { rating, title, body }));
      setState({ busy: false, error: '', errors: {} });
    } catch (err) {
      setState({ busy: false, error: err.message, errors: (err.data && err.data.errors) || {} });
    }
  }

  return (
    <Box component="form" onSubmit={submit} data-review-form noValidate>
      <Typography sx={{ fontWeight: 700 }}>Your rating</Typography>
      <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mt: 0.5 }}>
        <Rating name="rating" value={rating} onChange={(e, value) => setRating(value || 0)} onChangeActive={(e, value) => setHover(value)}
          size="large" sx={{ color: GOLD, fontSize: '2.4rem' }} aria-label="Your rating" />
        <Typography color="text.secondary" sx={{ fontWeight: 600 }}>{STARS[hover !== -1 ? hover : rating] || 'Choose the stars'}</Typography>
      </Stack>
      {state.errors.rating && <Typography variant="body2" color="error">{state.errors.rating}</Typography>}
      <TextField label="Title (optional)" name="title" value={title} onChange={(e) => setTitle(e.target.value)} fullWidth sx={{ mt: 2.5 }}
        placeholder="Sum it up in a few words" slotProps={{ htmlInput: { maxLength: 100 } }} />
      <TextField label="Your review (optional)" name="body" value={body} onChange={(e) => setBody(e.target.value)} fullWidth multiline minRows={5} sx={{ mt: 2 }}
        placeholder="What did you like or not like? How did you use it?"
        error={!!state.errors.body} helperText={state.errors.body || `${body.length} / 2000`} slotProps={{ htmlInput: { maxLength: 2000 } }} />
      {state.error && !Object.keys(state.errors).length && <Alert severity="error" sx={{ mt: 2 }}>{state.error}</Alert>}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} sx={{ mt: 2.5, alignItems: { sm: 'center' } }}>
        <Button type="submit" variant="contained" size="large" disabled={state.busy || !rating}>{review ? 'Send changes' : 'Send review'}</Button>
        <Typography variant="body2" color="text.secondary">It shows on the website once the store has approved it.</Typography>
      </Stack>
    </Box>
  );
}

export default function Review() {
  const { slug } = useParams();
  const dispatch = useDispatch();
  const { customer, checked } = useSelector((state) => state.account);
  const [result, setResult] = useState({ data: null, error: null });
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    if (!customer) return undefined;
    let live = true;
    setResult({ data: null, error: null });
    setSaved(false);
    getMyReview(slug)
      .then((data) => { if (live) setResult({ data, error: null }); })
      .catch((error) => {
        if (!live) return;
        if (error.status === 401) dispatch(sessionExpired());
        setResult({ data: null, error });
      });
    return () => { live = false; };
  }, [slug, customer, dispatch]);

  if (!checked) return <Loading />;
  if (!customer) return <Navigate to={signInPath(reviewPath(slug))} replace />;

  const { data, error } = result;
  const back = <Button component={RouterLink} to={MY_REVIEWS} startIcon={<ArrowBackIcon />} size="small" sx={{ mb: 1.5, ml: -0.5 }}>My reviews</Button>;
  if (error) {
    return (
      <Box sx={{ maxWidth: 760, mx: 'auto' }}>
        {back}
        {error.status === 404
          ? <EmptyState icon={<RateReviewOutlinedIcon />} title="Product not found" text="This product is no longer on sale." to={MY_REVIEWS} action="My reviews" />
          : <ErrorAlert>{error.message}</ErrorAlert>}
      </Box>
    );
  }
  if (!data) return <Loading />;

  const { product, review } = data;
  const status = review && REVIEW_STATUS[review.status];
  return (
    <Box data-review-page sx={{ maxWidth: 760, mx: 'auto' }}>
      {back}
      <Panel sx={{ borderRadius: 4 }}>
        <Stack direction="row" spacing={2} sx={{ alignItems: 'center', pb: 2.5, mb: 3, borderBottom: 1, borderColor: 'divider' }}>
          <Box sx={{ width: 84, height: 84, borderRadius: 3, overflow: 'hidden', flexShrink: 0, border: 1, borderColor: 'divider' }}>
            <ProductImage product={product} cover sizes="thumb" />
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="body2" color="text.secondary" sx={{ fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', fontSize: '.75rem' }}>
              {review ? 'Your review of' : 'Review'}
            </Typography>
            <Typography variant="h1" sx={{ fontSize: { xs: '1.35rem', md: '1.6rem' }, overflowWrap: 'anywhere' }}>{product.name}</Typography>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5, mt: 0.5 }}>
              {product.unit && <Typography variant="body2" color="text.secondary">{product.unit}</Typography>}
              <Link component={RouterLink} to={`/product/${product.slug}`} variant="body2" sx={{ fontWeight: 600 }}>View product</Link>
            </Stack>
          </Box>
        </Stack>

        {!data.can_review && !review ? (
          <Alert severity="info" data-review-not-bought>
            <AlertTitle>Only customers who bought this product can review it</AlertTitle>
            Once you have bought it, you can review it here or from My reviews in your account.
            <Box sx={{ mt: 1.5 }}><Button component={RouterLink} to={`/product/${product.slug}`} variant="outlined" size="small">See the product</Button></Box>
          </Alert>
        ) : (
          <>
            {saved && (
              <Alert severity="success" sx={{ mb: 3 }} data-review-saved>
                <AlertTitle>Thank you for your review!</AlertTitle>
                It will show on the website once the store has checked it.
              </Alert>
            )}
            {review && !saved && (
              <Alert severity={review.status === 'published' ? 'success' : review.status === 'pending' ? 'warning' : 'info'} icon={false} sx={{ mb: 3 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', flexWrap: 'wrap', rowGap: 0.5 }}>
                  <ReviewStatusChip status={review.status} />
                  <Typography variant="body2">Sent {formatDate(review.updated_at || review.created_at)}. {status.text}</Typography>
                </Stack>
                {review.status === 'published' && <Typography variant="body2" sx={{ mt: 1 }}>If you change it, it is checked again before it shows.</Typography>}
              </Alert>
            )}
            {data.can_review
              ? <ReviewForm key={review ? review.updated_at : 'new'} slug={product.slug} review={review}
                  onSaved={(next) => { setResult({ data: { ...data, review: next }, error: null }); setSaved(true); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
              : <Typography color="text.secondary">This order was cancelled, so the review can no longer be changed.</Typography>}
          </>
        )}
      </Panel>
    </Box>
  );
}
