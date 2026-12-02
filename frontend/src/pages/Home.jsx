import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { useCategoryTree, useLoad, useMoney } from '../hooks.js';
import { fetchFeatured, fetchLatest } from '../slices/productSlice.js';
import LovedBy from '../components/LovedBy.jsx';
import CategoryGrid from '../components/CategoryGrid.jsx';
import BannerCarousel, { fallbackBanner } from '../components/HomeBanner.jsx';
import { ProductGrid, ProductGridSkeleton } from '../components/ProductCard.jsx';
import { Reveal } from '../components/motion.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { displayFont, ease, shadows } from '../theme.js';
import { shopCopy } from '../site.js';
import { brand } from '../brand.js';

// One of the four promises under the banner, each in its own colour
function Benefit({ icon, title, text, tone }) {
  return (
    <Stack direction="row" spacing={1.75} data-benefit
      sx={{
        alignItems: 'center', height: '100%', p: { xs: 2, md: 2.25 }, borderRadius: 4, bgcolor: 'background.paper', border: `1px solid rgba(${brand.rgb.shadow},.07)`, boxShadow: shadows.soft,
        transition: `transform .3s ${ease}, box-shadow .3s`,
        '&:hover': { transform: 'translateY(-4px)', boxShadow: shadows.lifted },
        '&:hover .benefit-icon': { transform: 'scale(1.1) rotate(-6deg)' },
      }}>
      <Box className="benefit-icon" sx={{ display: 'grid', placeItems: 'center', width: 52, height: 52, borderRadius: 3, bgcolor: `${tone}1f`, color: tone, flexShrink: 0, transition: `transform .3s ${ease}`, '& svg': { fontSize: 28 } }}>
        {icon}
      </Box>
      <Box sx={{ minWidth: 0 }}>
        <Typography sx={{ fontFamily: displayFont, fontWeight: 700, lineHeight: 1.3 }}>{title}</Typography>
        <Typography variant="body2" color="text.secondary">{text}</Typography>
      </Box>
    </Stack>
  );
}

// A small coloured label, the section's title, and a line under it
const SectionTitle = ({ eyebrow, children, text, action }) => (
  <Stack direction="row" sx={{ alignItems: 'flex-end', justifyContent: 'space-between', flexWrap: 'wrap', mb: 3, columnGap: 2, rowGap: 1.5 }}>
    <Box>
      {eyebrow && <Typography sx={{ color: 'secondary.dark', fontWeight: 700, fontSize: '.78rem', letterSpacing: '.14em', textTransform: 'uppercase', mb: 0.5 }}>{eyebrow}</Typography>}
      <Typography variant="h2" sx={{ fontSize: { xs: '1.5rem', md: '1.9rem' }, fontWeight: 800, letterSpacing: '-.02em' }}>{children}</Typography>
      {text && <Typography color="text.secondary" sx={{ mt: 0.5 }}>{text}</Typography>}
    </Box>
    {action}
  </Stack>
);

const more = (to, label) => <Button component={RouterLink} to={to} variant="outlined" endIcon={<ArrowForwardIcon />} sx={{ flexShrink: 0, borderRadius: 99 }}>{label}</Button>;

export default function Home() {
  const { settings, banners } = useSelector((state) => state.store);
  const categories = useCategoryTree();
  const money = useMoney();
  const featured = useLoad(fetchFeatured, (state) => state.products.featured);
  const latest = useLoad(fetchLatest, (state) => state.products.latest);

  // Fall back to the newest products until some are marked as featured
  const hasFeatured = !!(featured.data && featured.data.length);
  const products = hasFeatured ? featured.data : latest.data;
  const failed = !products && (featured.error || latest.error);

  return (
    <Stack spacing={{ xs: 4, md: 7 }}>
      <BannerCarousel banners={banners.length ? banners : [fallbackBanner(settings)]} />

      <Box data-benefits sx={{ display: 'grid', gap: { xs: 1.5, md: 2 }, gridTemplateColumns: { xs: '1fr', sm: 'repeat(2, minmax(0, 1fr))', lg: 'repeat(4, minmax(0, 1fr))' } }}>
        <Reveal sx={{ height: '100%' }}><Benefit tone={brand.benefitTones[0]} icon={<LocalShippingOutlinedIcon />} title="Delivered to your door"
          text={settings.free_shipping_over > 0 ? `Free on orders over ${money(settings.free_shipping_over)}` : 'Fast delivery on every order'} /></Reveal>
        <Reveal delay={70} sx={{ height: '100%' }}><Benefit tone={brand.benefitTones[1]} icon={<VerifiedOutlinedIcon />} title="Quality you can trust" text={shopCopy.quality} /></Reveal>
        <Reveal delay={140} sx={{ height: '100%' }}><Benefit tone={brand.benefitTones[2]} icon={<LockOutlinedIcon />} title="Secure payment" text="Pay safely online at checkout" /></Reveal>
        <Reveal delay={210} sx={{ height: '100%' }}><Benefit tone={brand.benefitTones[3]} icon={<SupportAgentOutlinedIcon />} title="Support that answers" text="Ask us from your account" /></Reveal>
      </Box>

      {categories.length > 0 && (
        <Box component="section">
          <Reveal><SectionTitle eyebrow="Browse" text={shopCopy.browse} action={more('/categories', 'All categories')}>Shop by category</SectionTitle></Reveal>
          <CategoryGrid categories={categories} />
        </Box>
      )}

      <Box component="section">
        <Reveal>
          <SectionTitle eyebrow={hasFeatured ? 'Hand-picked' : 'Just in'} text={shopCopy.featured} action={more('/shop', 'View all')}>
            {hasFeatured ? 'Featured products' : 'New arrivals'}
          </SectionTitle>
        </Reveal>
        {failed && <ErrorAlert>Could not load products.</ErrorAlert>}
        {!products && !failed && <ProductGridSkeleton count={4} />}
        {products && products.length === 0 && <Typography color="text.secondary">No products yet. Check back soon.</Typography>}
        {products && <ProductGrid products={products.slice(0, 8)} />}
      </Box>

      <LovedBy />
    </Stack>
  );
}
