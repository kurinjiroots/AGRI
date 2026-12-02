// Kurinji Roots' home page (the 'boutique' style in brand.js). It reads like a small shop's
// window rather than a catalogue: the banner beside an arched picture, the shop's promises on one
// quiet line, round collection badges, hand-picked products, the story of where things come from,
// and a closing line. Agro's home page is pages/Home.jsx.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Container from '@mui/material/Container';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { useCategoryTree, useLoad, useMoney } from '../hooks.js';
import { fetchFeatured, fetchLatest } from '../slices/productSlice.js';
import { fallbackBanner } from '../components/HomeBanner.jsx';
import { ProductGrid, ProductGridSkeleton } from '../components/ProductCard.jsx';
import BrandIcon from '../components/BrandIcon.jsx';
import { Reveal } from '../components/motion.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import LovedBy from '../components/LovedBy.jsx';
import { listProducts } from '../services/productService.js';
import { Bloom, CollectionBadges, HillRanges, SectionHeading, Seal } from '../components/boutique/parts.jsx';
import { displayFont, ease } from '../theme.js';
import { shopCopy } from '../site.js';
import { brand } from '../brand.js';

const AUTOPLAY_MS = 7000;
const linkProps = (link) => (link.startsWith('/') ? { component: RouterLink, to: link } : { component: 'a', href: link, rel: 'noopener' });
const pointsOf = (banner) => String(banner.points || '').split('\n').map((line) => line.trim()).filter(Boolean);

// The banner slides (Admin › Home banners): the words on the left, the picture in an arch on the right
function Hero({ banners, settings, fallbackImage }) {
  const slides = banners.length ? banners : [fallbackBanner(settings)];
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (slides.length < 2 || paused) return undefined;
    const timer = setInterval(() => setIndex((i) => (i + 1) % slides.length), AUTOPLAY_MS);
    return () => clearInterval(timer);
  }, [slides.length, paused]);

  const slide = slides[index % slides.length];
  const points = pointsOf(slide);
  // The banner's own photo, or else one of the shop's product photos (never an empty arch)
  const image = slide.image ? `/uploads/${slide.image}` : fallbackImage ? `/uploads/${fallbackImage}` : null;

  return (
    <Box component="section" aria-roledescription="carousel" aria-label="Highlights" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      sx={{ position: 'relative', overflow: 'hidden', background: `radial-gradient(ellipse at 85% 30%, rgba(${brand.rgb.primaryLight},.16), transparent 55%), ${brand.bg}` }}>
      <Container maxWidth="lg" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1.05fr .95fr' }, gap: { xs: 5, md: 8 }, alignItems: 'center', py: { xs: 5, md: 9 } }}>
        <Box key={`text-${slide.id}`} sx={{ animation: `fadeUp .7s ${ease} both`, order: { xs: 2, md: 1 } }}>
          {slide.badge && (
            <Stack direction="row" spacing={1.5} sx={{ alignItems: 'center', mb: 2.5 }}>
              <Box sx={{ width: 32, height: '1px', bgcolor: 'secondary.main' }} />
              <Typography sx={{ color: 'secondary.dark', fontWeight: 600, fontSize: '.76rem', letterSpacing: '.24em', textTransform: 'uppercase' }}>{slide.badge}</Typography>
            </Stack>
          )}
          <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: 'clamp(2.5rem, 1.6rem + 3.4vw, 4.4rem)', lineHeight: 1.02, letterSpacing: '-.025em', color: brand.primary.dark, mb: 2.5, overflowWrap: 'anywhere' }}>
            {slide.title || settings.store_name}
          </Typography>
          {slide.text && <Typography sx={{ fontSize: { xs: '1.05rem', md: '1.22rem' }, lineHeight: 1.65, color: 'text.secondary', maxWidth: 480, mb: 3 }}>{slide.text}</Typography>}
          {points.length > 0 && (
            <Stack spacing={1.1} sx={{ mb: 4 }}>
              {points.map((point) => (
                <Stack key={point} direction="row" spacing={1.5} sx={{ alignItems: 'center' }}><Bloom size={15} /><Typography>{point}</Typography></Stack>
              ))}
            </Stack>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', alignItems: 'center', gap: 2.5 }}>
            {slide.button_text && (
              <Button {...linkProps(slide.button_link || '/shop')} variant="contained" size="large" endIcon={<ArrowForwardIcon />}
                sx={{ px: 3.5, py: 1.5, '& .MuiButton-endIcon': { transition: `transform .25s ${ease}` }, '&:hover .MuiButton-endIcon': { transform: 'translateX(4px)' } }}>
                {slide.button_text}
              </Button>
            )}
            {slide.button2_text && (
              <Link {...linkProps(slide.button2_link || '/shop')} underline="always" sx={{ color: 'text.primary', fontWeight: 600, textUnderlineOffset: 6, textDecorationColor: brand.secondary.main, '&:hover': { color: 'primary.main' } }}>
                {slide.button2_text}
              </Link>
            )}
          </Stack>
          {slides.length > 1 && (
            <Stack direction="row" spacing={1} sx={{ mt: 4.5 }} role="tablist" aria-label="Choose a highlight">
              {slides.map((s, i) => (
                <Box key={s.id} component="button" type="button" role="tab" aria-selected={i === index} aria-label={`Highlight ${i + 1}`} onClick={() => setIndex(i)}
                  sx={{ width: i === index ? 34 : 10, height: 10, p: 0, border: 0, borderRadius: 99, cursor: 'pointer', bgcolor: i === index ? 'primary.main' : brand.lineStrong, transition: `width .35s ${ease}, background-color .3s` }} />
              ))}
            </Stack>
          )}
        </Box>

        <Box sx={{ position: 'relative', isolation: 'isolate', justifySelf: 'center', width: '100%', maxWidth: { xs: 330, sm: 380, md: 450 }, order: { xs: 1, md: 2 } }}>
          {/* A thin arch drawn just behind the picture */}
          <Box aria-hidden sx={{ position: 'absolute', inset: 0, transform: 'translate(18px, -18px)', border: `1px solid ${brand.lineStrong}`, borderRadius: '999px 999px 30px 30px', zIndex: -1 }} />
          <Box key={`pic-${slide.id}`} sx={{ position: 'relative', aspectRatio: '4 / 5', borderRadius: '999px 999px 30px 30px', overflow: 'hidden', animation: `fadeIn .8s ${ease} both`,
            boxShadow: `0 34px 70px rgba(${brand.rgb.shadow},.2)`, ...(image ? { bgcolor: brand.photoBg } : { background: brand.banner, backgroundSize: '300% 300%', animation: 'gradientShift 16s ease infinite' }) }}>
            {image ? (
              <Box component="img" src={image} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            ) : (
              <>
                <Box aria-hidden sx={{ position: 'absolute', width: '70%', aspectRatio: '1', left: '15%', top: '14%', borderRadius: '50%', background: `radial-gradient(circle, rgba(${brand.rgb.glow},.55), transparent 65%)` }} />
                <HillRanges colour="#fff" strength={1.3} sx={{ height: '62%' }} />
                <BrandIcon aria-hidden sx={{ position: 'absolute', left: '50%', top: '30%', ml: '-34px', fontSize: 68, color: '#fff', opacity: 0.85, animation: 'float 8s ease-in-out infinite' }} />
              </>
            )}
          </Box>
          <Seal sx={{ position: 'absolute', left: { xs: -10, md: -52 }, bottom: { xs: 28, md: 56 } }} size={110} />
        </Box>
      </Container>
    </Box>
  );
}

// The shop's four promises on one quiet line
function Promises({ settings, money }) {
  const items = [
    [LocalShippingOutlinedIcon, 'Delivered to your door', settings.free_shipping_over > 0 ? `Free over ${money(settings.free_shipping_over)}` : 'Packed and sent with care'],
    [VerifiedOutlinedIcon, 'Quality you can trust', shopCopy.quality],
    [LockOutlinedIcon, 'Secure payment', 'Pay safely online at checkout'],
    [SupportAgentOutlinedIcon, 'Here to help', 'Ask us from your account'],
  ];
  return (
    <Box component="section" aria-label="Our promises" sx={{ bgcolor: brand.canvas, borderTop: 1, borderBottom: 1, borderColor: 'divider' }}>
      <Container maxWidth="lg" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {items.map(([Icon, title, text], i) => (
          <Stack key={title} direction="row" spacing={1.5} sx={{ alignItems: 'center', py: { xs: 2, md: 3 }, px: { xs: 1, md: 3 },
            borderLeft: { md: i ? `1px solid ${brand.line}` : 0 }, borderTop: { xs: i > 1 ? `1px solid ${brand.line}` : 0, md: 0 } }}>
            <Icon sx={{ color: 'primary.main', fontSize: 26, flexShrink: 0 }} />
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: { xs: '.92rem', md: '1.02rem' }, lineHeight: 1.25 }}>{title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: { xs: '.8rem', md: '.875rem' } }}>{text}</Typography>
            </Box>
          </Stack>
        ))}
      </Container>
    </Box>
  );
}

// The collections (main categories) as round badges
function Collections({ categories, photos }) {
  return (
    <Container component="section" maxWidth="lg">
      <Reveal><SectionHeading eyebrow="Collections" title="Shop by collection" text={shopCopy.browse} /></Reveal>
      <CollectionBadges categories={categories} photos={photos} />
    </Container>
  );
}

function ProductsSection({ eyebrow, title, text, products, failed }) {
  return (
    <Container component="section" maxWidth="lg">
      <Reveal><SectionHeading eyebrow={eyebrow} title={title} text={text} /></Reveal>
      {failed && <ErrorAlert>Could not load products.</ErrorAlert>}
      {!products && !failed && <ProductGridSkeleton count={4} />}
      {products && products.length === 0 && <Typography color="text.secondary" sx={{ textAlign: 'center' }}>New things are on their way from the hills. Check back soon.</Typography>}
      {products && products.length > 0 && <ProductGrid products={products.slice(0, 8)} />}
      <Box sx={{ textAlign: 'center', mt: { xs: 4, md: 5 } }}>
        <Button component={RouterLink} to="/shop" variant="outlined" size="large" endIcon={<ArrowForwardIcon />} sx={{ px: 3.5, borderColor: brand.lineStrong, color: 'text.primary', '&:hover': { borderColor: 'primary.main', color: 'primary.main', bgcolor: 'transparent' } }}>
          Shop all products
        </Button>
      </Box>
    </Container>
  );
}

// Where things come from
const PILLARS = [
  ['Small growers', 'Bought straight from the families who grow and make it.'],
  ['Picked by hand', 'Gathered in season, a little at a time.'],
  ['Packed fresh', 'Sent out in small batches, so it reaches you at its best.'],
];
function Story({ settings, photos = [] }) {
  return (
    <Box component="section" sx={{ bgcolor: brand.deep, color: '#fff', position: 'relative', overflow: 'hidden' }}>
      <Box aria-hidden sx={{ position: 'absolute', right: -120, top: -120, width: 420, height: 420, borderRadius: '50%', background: `radial-gradient(circle, rgba(${brand.rgb.primaryLight},.28), transparent 65%)` }} />
      <Container maxWidth="lg" sx={{ position: 'relative', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '.9fr 1.1fr' }, gap: { xs: 5, md: 9 }, alignItems: 'center', py: { xs: 7, md: 11 } }}>
        {photos.length >= 3 ? (
          <Reveal sx={{ justifySelf: 'center', width: '100%', maxWidth: { xs: 340, md: 460 } }}>
            <Box data-story-photos sx={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr', gridTemplateRows: '1fr 1fr', gap: 1.5, aspectRatio: '1' }}>
              {photos.slice(0, 3).map((photo, i) => (
                <Box key={photo} component="img" src={`/uploads/${photo}`} alt="" loading="lazy"
                  sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block', borderRadius: i === 0 ? '999px 999px 24px 24px' : 4, gridRow: i === 0 ? 'span 2' : 'auto', boxShadow: '0 20px 40px rgba(0,0,0,.25)' }} />
              ))}
            </Box>
          </Reveal>
        ) : (
        <Reveal sx={{ justifySelf: 'center', width: '100%', maxWidth: { xs: 300, md: 420 } }}>
          <Box sx={{ position: 'relative', aspectRatio: '1', borderRadius: '50%', overflow: 'hidden', background: `radial-gradient(circle at 50% 30%, ${brand.primary.light}, ${brand.primary.dark} 72%)`, boxShadow: `0 0 0 10px rgba(255,255,255,.04), 0 0 0 22px rgba(255,255,255,.03)` }}>
            <Box aria-hidden sx={{ position: 'absolute', width: '46%', aspectRatio: '1', left: '27%', top: '12%', borderRadius: '50%', background: `radial-gradient(circle, rgba(${brand.rgb.glow},.75), rgba(${brand.rgb.glow},0) 68%)` }} />
            <HillRanges colour="#fff" strength={1.5} sx={{ height: '60%' }} />
            {[[28, 74], [36, 80], [62, 77], [70, 83], [78, 76]].map(([x, y]) => (
              <Box key={`${x}-${y}`} sx={{ position: 'absolute', left: `${x}%`, top: `${y}%` }}><Bloom size={16} /></Box>
            ))}
          </Box>
        </Reveal>
        )}
        <Box>
          <Typography sx={{ color: brand.secondary.light, fontWeight: 600, fontSize: '.74rem', letterSpacing: '.24em', textTransform: 'uppercase', mb: 1.5 }}>Our roots</Typography>
          <Typography component="h2" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: { xs: '2rem', md: '2.9rem' }, lineHeight: 1.1, letterSpacing: '-.015em', mb: 2.5 }}>Grown slowly, on the hills</Typography>
          <Typography sx={{ color: 'rgba(255,255,255,.8)', fontSize: '1.06rem', lineHeight: 1.8, mb: 4, maxWidth: 540 }}>{settings.store_name} {shopCopy.about}</Typography>
          <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: 'repeat(3, 1fr)' }, gap: { xs: 2.5, sm: 3 }, mb: 4.5 }}>
            {PILLARS.map(([title, text]) => (
              <Box key={title} sx={{ borderTop: `1px solid rgba(255,255,255,.18)`, pt: 2 }}>
                <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75 }}><Bloom size={14} colour={brand.secondary.light} /><Typography sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.08rem' }}>{title}</Typography></Stack>
                <Typography sx={{ color: 'rgba(255,255,255,.7)', fontSize: '.9rem', lineHeight: 1.6 }}>{text}</Typography>
              </Box>
            ))}
          </Box>
          <Button component={RouterLink} to="/about" variant="contained" color="secondary" size="large" endIcon={<ArrowForwardIcon />} sx={{ px: 3.5 }}>Read our story</Button>
        </Box>
      </Container>
    </Box>
  );
}

function Closing({ settings }) {
  return (
    <Container component="section" maxWidth="md" sx={{ textAlign: 'center', py: { xs: 2, md: 4 } }}>
      <Reveal>
        <Bloom size={30} />
        <Typography sx={{ fontFamily: displayFont, fontStyle: 'italic', fontWeight: 500, fontSize: 'clamp(1.55rem, 1.1rem + 1.7vw, 2.4rem)', lineHeight: 1.35, color: brand.primary.dark, my: 2.5 }}>
          “From the slopes where the Kurinji blooms, to your kitchen.”
        </Typography>
        <Typography sx={{ color: 'secondary.dark', fontWeight: 600, fontSize: '.74rem', letterSpacing: '.24em', textTransform: 'uppercase' }}>{settings.store_name}</Typography>
      </Reveal>
    </Container>
  );
}

// The shop's products with photos, newest first: the pictures for the hero, the collections and
// the story come from them
function useProductPhotos() {
  const [products, setProducts] = useState([]);
  useEffect(() => {
    let live = true;
    listProducts({ sort: 'newest' }).then((list) => { if (live) setProducts(list.filter((p) => p.image)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return products;
}

export default function BoutiqueHome() {
  const { settings, banners } = useSelector((state) => state.store);
  const withPhotos = useProductPhotos();
  const categories = useCategoryTree();
  const money = useMoney();
  const featured = useLoad(fetchFeatured, (state) => state.products.featured);
  const latest = useLoad(fetchLatest, (state) => state.products.latest);

  const hasFeatured = !!(featured.data && featured.data.length);
  const picked = hasFeatured ? featured.data : latest.data;
  const failed = !picked && !!(featured.error || latest.error);
  // New arrivals get their own row only when they are not already the row above
  const newest = hasFeatured && latest.data ? latest.data.filter((p) => !featured.data.some((f) => f.id === p.id)) : [];
  // A collection's picture: a photo of one of its products (featured ones first)
  const ordered = [...withPhotos].sort((a, b) => (b.featured || 0) - (a.featured || 0));
  const photos = Object.fromEntries(categories.map((c) => {
    const p = ordered.find((x) => [x.top_category_slug, x.parent_category_slug, x.category_slug].includes(c.slug));
    return [c.slug, p ? p.image : null];
  }).filter(([, image]) => image));
  const heroPhoto = (ordered[0] || {}).image || null;
  const storyPhotos = [...new Set(Object.values(photos).concat(ordered.map((p) => p.image)))].slice(0, 3);

  return (
    // useFlexGap: plain spacing would reset the side margins that centre each Container
    <Stack spacing={{ xs: 7, md: 11 }} useFlexGap>
      <Box>
        <Hero banners={banners} settings={settings} fallbackImage={heroPhoto} />
        <Promises settings={settings} money={money} />
      </Box>
      {categories.length > 0 && <Collections categories={categories} photos={photos} />}
      <ProductsSection eyebrow={hasFeatured ? 'Hand-picked' : 'Just in'} title={hasFeatured ? 'From the hills' : 'New from the hills'} text={shopCopy.featured} products={picked} failed={failed} />
      <LovedBy />
      <Story settings={settings} photos={storyPhotos} />
      {newest.length > 0 && <ProductsSection eyebrow="Just in" title="New arrivals" text="The latest from our growers and makers" products={newest} />}
      <Closing settings={settings} />
    </Stack>
  );
}
