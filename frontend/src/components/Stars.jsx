import Box from '@mui/material/Box';
import Rating from '@mui/material/Rating';
import Typography from '@mui/material/Typography';

// A product's stars from its reviews: "★★★★½ 4.6 (23)". Nothing when it has no reviews yet.
// `size`: 'small' on cards, 'medium' on the product page.
export default function Stars({ rating, count, size = 'small', showNumber = true, sx }) {
  if (!count || !rating) return null;
  return (
    <Box data-stars={rating} sx={{ display: 'inline-flex', alignItems: 'center', gap: 0.6, ...sx }}>
      <Rating value={Number(rating)} precision={0.1} readOnly size={size} sx={{ color: '#e0a526' }} aria-label={`Rated ${rating} out of 5`} />
      {showNumber && (
        <Typography component="span" variant="body2" sx={{ fontWeight: 700, color: 'text.primary', fontSize: size === 'small' ? '.8rem' : '.95rem' }}>
          {Number(rating).toFixed(1)}
          <Typography component="span" variant="body2" color="text.secondary" sx={{ fontWeight: 400, fontSize: 'inherit' }}> ({count})</Typography>
        </Typography>
      )}
    </Box>
  );
}
