import { useEffect, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import Rating from '@mui/material/Rating';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import FormatQuoteIcon from '@mui/icons-material/FormatQuote';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { getLatestReviews } from '../services/productService.js';
import { ProductImage } from './ProductCard.jsx';
import { SectionHeading } from './boutique/parts.jsx';
import { Reveal } from './motion.jsx';
import { brand } from '../brand.js';

// "Loved by our customers": the shop's latest reviews, every one from a buyer. Shown only when
// there are some, so the home page never shows made-up praise.
export default function LovedBy() {
  const [reviews, setReviews] = useState([]);
  useEffect(() => {
    let live = true;
    getLatestReviews().then((list) => { if (live) setReviews(list); }).catch(() => {});
    return () => { live = false; };
  }, []);
  if (!reviews.length) return null;
  return (
    <Container component="section" maxWidth="lg" data-loved-by>
      <Reveal><SectionHeading eyebrow="Reviews" title="Loved by our customers" text="From customers who bought from us" /></Reveal>
      <Box sx={{ display: 'grid', gap: 2.5, gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', md: `repeat(${Math.min(3, reviews.length)}, 1fr)` } }}>
        {reviews.slice(0, 6).map((r, i) => (
          <Reveal key={r.id} delay={(i % 3) * 80}>
            <Box sx={{ height: '100%', p: 3, borderRadius: 4, bgcolor: 'background.paper', border: 1, borderColor: 'divider', display: 'flex', flexDirection: 'column', gap: 1.5 }}>
              <Stack direction="row" sx={{ justifyContent: 'space-between', alignItems: 'center' }}>
                <Rating value={r.rating} readOnly size="small" sx={{ color: '#e0a526' }} />
                <FormatQuoteIcon sx={{ color: brand.primary.light, opacity: 0.5 }} />
              </Stack>
              {r.title && <Typography sx={{ fontWeight: 700 }}>{r.title}</Typography>}
              <Typography color="text.secondary" sx={{ lineHeight: 1.7, flex: 1, display: '-webkit-box', WebkitLineClamp: 5, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{r.body}</Typography>
              <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', pt: 1.5, borderTop: 1, borderColor: 'divider' }}>
                <Box component={RouterLink} to={`/product/${r.product.slug}`} sx={{ width: 44, height: 44, borderRadius: 2, overflow: 'hidden', flexShrink: 0 }}><ProductImage sizes="thumb" product={r.product} /></Box>
                <Box sx={{ minWidth: 0 }}>
                  <Stack direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                    <Typography variant="body2" sx={{ fontWeight: 700 }}>{r.name}</Typography>
                    <VerifiedOutlinedIcon sx={{ fontSize: 15, color: 'success.main' }} aria-label="Verified buyer" />
                  </Stack>
                  <Link component={RouterLink} to={`/product/${r.product.slug}`} variant="body2" color="text.secondary" underline="hover" noWrap sx={{ display: 'block' }}>{r.product.name}</Link>
                </Box>
              </Stack>
            </Box>
          </Reveal>
        ))}
      </Box>
    </Container>
  );
}
