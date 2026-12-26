// Both shops' home page, in the modern premium layout: a full-width photo banner, the shop's
// promises, its categories as photo tiles, bestsellers, an offer band, new arrivals, the story
// beside all its products' photos in one picture, and buyers' reviews. Each shop brings its own colours, words and photos.
import { useEffect, useState } from 'react';
import { useSelector } from 'react-redux';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleOutlineIcon from '@mui/icons-material/CheckCircleOutlined';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import LocalShippingOutlinedIcon from '@mui/icons-material/LocalShippingOutlined';
import LockOutlinedIcon from '@mui/icons-material/LockOutlined';
import SupportAgentOutlinedIcon from '@mui/icons-material/SupportAgentOutlined';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import ChatBubbleOutlineIcon from '@mui/icons-material/ChatBubbleOutlineOutlined';
import { useCategoryTree, useLoad, useMoney } from '../hooks.js';
import { fetchFeatured, fetchLatest } from '../slices/productSlice.js';
import { listProducts } from '../services/productService.js';
import { fallbackBanner } from '../components/HomeBanner.jsx';
import { ProductGrid, ProductGridSkeleton } from '../components/ProductCard.jsx';
import { categoryIcon } from '../components/CategoryGrid.jsx';
import { chatProps, whatsappNumber } from '../components/WhatsAppButton.jsx';
import LovedBy from '../components/LovedBy.jsx';
import { Reveal } from '../components/motion.jsx';
import { ErrorAlert } from '../components/ui.jsx';
import { displayFont, ease } from '../theme.js';
import { shopCopy } from '../site.js';
import { brand } from '../brand.js';
import { photoProps } from '../utils/photos.js';

const hills = brand.mark === 'hills';
const AUTOPLAY_MS = 6500;
// A section as wide as the screen, out of the page's centred column
const fullWidth = { width: '100vw', ml: 'calc(50% - 50vw)' };
const linkProps = (link) => (link.startsWith('/') ? { component: RouterLink, to: link } : { component: 'a', href: link, rel: 'noopener' });
const pointsOf = (banner) => String(banner.points || '').split('\n').map((line) => line.trim()).filter(Boolean);
const hasWords = (banner) => !!(banner.badge || banner.title || banner.text || banner.points || banner.button_text || banner.button2_text);
// A finished banner design is shown whole: a photo with no words, or with its words placed under it
const shownWhole = (banner) => !!banner.image && (banner.text_place === 'below' || !hasWords(banner));
// Read by screen readers and search engines, not shown
const offScreen = { position: 'absolute', width: 1, height: 1, p: 0, m: -1, overflow: 'hidden', clip: 'rect(0 0 0 0)', whiteSpace: 'nowrap', border: 0 };
// Fills its frame without ever stretching it
const fillImg = { position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' };

// The shop's products with photos, newest first: the pictures for the banner, the categories and
// the story come from them when the admin has not uploaded their own
function useProductPhotos() {
  const [products, setProducts] = useState([]);
  useEffect(() => {
    let live = true;
    listProducts({ sort: 'newest' }).then((list) => { if (live) setProducts(list.filter((p) => p.image)); }).catch(() => {});
    return () => { live = false; };
  }, []);
  return products;
}

function SectionTitle({ eyebrow, title, action }) {
  return (
    <Stack direction="row" sx={{ alignItems: 'flex-end', justifyContent: 'space-between', gap: 2, mb: { xs: 2.5, md: 3.5 } }}>
      <Box>
        {eyebrow && <Typography sx={{ color: 'secondary.dark', fontWeight: 700, fontSize: '.74rem', letterSpacing: '.2em', textTransform: 'uppercase', mb: 0.75 }}>{eyebrow}</Typography>}
        <Typography component="h2" sx={{ fontFamily: displayFont, fontWeight: hills ? 600 : 800, fontSize: { xs: '1.7rem', md: '2.3rem' }, lineHeight: 1.1, letterSpacing: '-.01em' }}>{title}</Typography>
      </Box>
      {action && (
        <Button component={RouterLink} to={action.to} endIcon={<ArrowForwardIcon />} sx={{ flexShrink: 0, fontWeight: 700, display: { xs: 'none', sm: 'inline-flex' } }}>{action.label}</Button>
      )}
    </Stack>
  );
}

// ---- The banner: the admin's slides (Admin › Home banners) across the full width ----
function Hero({ banners, settings, photos }) {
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
  const go = (step) => setIndex((i) => (i + step + slides.length) % slides.length);

  const words = (light) => (
    <Box key={`words-${slide.id}`} sx={{ animation: `fadeUp .7s ${ease} both`, maxWidth: 560 }}>
      {slide.badge && <Typography sx={{ color: light ? brand.secondary.light : 'secondary.dark', fontWeight: 700, fontSize: '.78rem', letterSpacing: '.22em', textTransform: 'uppercase', mb: 2 }}>{slide.badge}</Typography>}
      <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: hills ? 600 : 800, fontSize: 'clamp(2.3rem, 1.5rem + 3vw, 4rem)', lineHeight: 1.04, letterSpacing: '-.02em', color: light ? '#fff' : 'text.primary', mb: 2, overflowWrap: 'anywhere' }}>
        {slide.title || settings.store_name}
      </Typography>
      {slide.text && <Typography sx={{ fontSize: { xs: '1.02rem', md: '1.15rem' }, lineHeight: 1.65, color: light ? 'rgba(255,255,255,.88)' : 'text.secondary', mb: 2.5 }}>{slide.text}</Typography>}
      {points.length > 0 && pointList(light, { mb: 3.5 })}
      {buttons(light)}
    </Box>
  );

  function pointList(light, sx) {
    return (
      <Stack spacing={0.9} sx={sx}>
        {points.map((point) => (
          <Stack key={point} direction="row" spacing={1.25} sx={{ alignItems: 'center' }}>
            <CheckCircleOutlineIcon sx={{ fontSize: 20, color: light ? brand.secondary.light : 'primary.main' }} />
            <Typography sx={{ color: light ? 'rgba(255,255,255,.92)' : 'text.primary' }}>{point}</Typography>
          </Stack>
        ))}
      </Stack>
    );
  }

  // `compact`: the smaller buttons of the panel beside a banner design
  function buttons(light, compact = false) {
    const size = compact ? { px: 2.75, py: 1 } : { px: 3.5, py: 1.4 };
    return (
      <Stack direction="row" sx={{ flexWrap: 'wrap', gap: compact ? 1.25 : 1.5 }}>
        {slide.button_text && (
          <Button {...linkProps(slide.button_link || '/shop')} variant="contained" size="large" color={light ? 'secondary' : 'primary'} endIcon={<ArrowForwardIcon />} sx={size}>{slide.button_text}</Button>
        )}
        {slide.button2_text && (
          <Button {...linkProps(slide.button2_link || '/shop')} variant="outlined" size="large" sx={{ ...size, ...(light && { color: '#fff', borderColor: 'rgba(255,255,255,.6)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,.08)' } }) }}>{slide.button2_text}</Button>
        )}
      </Stack>
    );
  }

  const dots = slides.length > 1 && (
    <Stack direction="row" spacing={1} role="tablist" aria-label="Choose a slide" sx={{ position: 'absolute', bottom: 22, left: '50%', transform: 'translateX(-50%)', zIndex: 2 }}>
      {slides.map((s, i) => (
        <Box key={s.id} component="button" type="button" role="tab" aria-selected={i === index} aria-label={`Slide ${i + 1}`} onClick={() => setIndex(i)}
          sx={{ width: i === index ? 30 : 9, height: 9, p: 0, border: 0, borderRadius: 99, cursor: 'pointer', bgcolor: i === index ? '#fff' : 'rgba(255,255,255,.55)', transition: `width .35s ${ease}` }} />
      ))}
    </Stack>
  );
  const arrows = slides.length > 1 && [[-1, ChevronLeftIcon, 'Previous slide', { left: 16 }], [1, ChevronRightIcon, 'Next slide', { right: 16 }]].map(([step, Icon, label, place]) => (
    <Box key={label} component="button" type="button" aria-label={label} onClick={() => go(step)}
      sx={{ position: 'absolute', top: '50%', transform: 'translateY(-50%)', ...place, zIndex: 2, width: 44, height: 44, borderRadius: '50%', border: 0, cursor: 'pointer', display: { xs: 'none', md: 'grid' }, placeItems: 'center', bgcolor: 'rgba(255,255,255,.85)', color: 'text.primary', '&:hover': { bgcolor: '#fff' } }}>
      <Icon />
    </Box>
  ));

  // A finished banner design: a card in the page's column, the picture shown whole at its own shape,
  // never trimmed, and opening the slide's link. Its words, if it has any, sit in a panel of the
  // shop's colour: beside the picture on a wide screen, under it on a narrow one (where the bullet
  // lines are left out: the promises just below say the same). On a phone the card runs edge to edge.
  if (shownWhole(slide)) {
    const worded = hasWords(slide);
    // With words, the panel's button is the way in for the keyboard and screen readers; the picture is a shortcut for the mouse
    const link = slide.button_link || (worded && slide.button_text ? '/shop' : '');
    const picture = (
      <Box key={`img-${slide.id}`} component="img" {...photoProps(slide.image, 'hero', { priority: true })} alt={worded ? '' : settings.store_name}
        sx={{ display: 'block', width: '100%', height: 'auto', animation: `fadeIn .9s ${ease} both` }} />
    );
    return (
      <Box component="section" aria-roledescription="carousel" aria-label="Highlights" data-hero="whole" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        sx={{ mx: { xs: -2, sm: 0 }, mt: { sm: 3 }, mb: { sm: 3 }, display: 'grid', gridTemplateColumns: { xs: '1fr', md: worded ? 'minmax(0, 1fr) minmax(0, 2fr)' : '1fr' },
          borderRadius: { xs: 0, sm: 4 }, overflow: 'hidden', bgcolor: brand.deep, boxShadow: { sm: `0 18px 48px rgba(${brand.rgb.primaryDark},.22)` } }}>
        <Box sx={{ position: 'relative', order: { xs: 1, md: 2 }, alignSelf: 'center', minWidth: 0 }}>
          {link ? <Box {...linkProps(link)} data-hero-link {...(worded && { tabIndex: -1, 'aria-hidden': true })} sx={{ display: 'block' }}>{picture}</Box> : picture}
          {arrows}{dots}
        </Box>
        {worded ? (
          <Box key={`words-${slide.id}`} data-hero-words sx={{
            order: { xs: 2, md: 1 }, display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: { xs: 1.5, lg: 2 }, minWidth: 0,
            px: { xs: 2.5, sm: 3.5, lg: 4.5 }, py: { xs: 3, md: 4 }, animation: `fadeUp .7s ${ease} both`,
            background: `radial-gradient(circle at 0% 0%, rgba(${brand.rgb.glow},.28), transparent 60%), ${brand.deep}`,
          }}>
            <Box>
              {slide.badge && <Typography sx={{ color: brand.secondary.light, fontWeight: 700, fontSize: '.72rem', letterSpacing: '.22em', textTransform: 'uppercase', mb: 0.75 }}>{slide.badge}</Typography>}
              <Typography component="h1" sx={{ fontFamily: displayFont, fontWeight: hills ? 600 : 800, fontSize: { xs: '1.65rem', md: '2rem', lg: '2.35rem' }, lineHeight: 1.1, color: '#fff', overflowWrap: 'anywhere' }}>
                {slide.title || settings.store_name}
              </Typography>
              {slide.text && <Typography sx={{ mt: 0.75, fontSize: { xs: '.95rem', lg: '1rem' }, lineHeight: 1.6, color: 'rgba(255,255,255,.82)' }}>{slide.text}</Typography>}
            </Box>
            {points.length > 0 && (
              <Stack spacing={0.6} sx={{ display: { xs: 'none', lg: 'flex' } }}>
                {points.map((point) => (
                  <Stack key={point} direction="row" spacing={1} sx={{ alignItems: 'center' }}>
                    <CheckCircleOutlineIcon sx={{ fontSize: 18, color: brand.secondary.light }} />
                    <Typography sx={{ fontSize: '.92rem', color: 'rgba(255,255,255,.9)' }}>{point}</Typography>
                  </Stack>
                ))}
              </Stack>
            )}
            {buttons(true, true)}
          </Box>
        ) : <Typography component="h1" sx={offScreen}>{settings.store_name}</Typography>}
      </Box>
    );
  }

  // The admin's own photo: across the whole banner, the words over a soft shade on the left
  if (slide.image) {
    return (
      <Box component="section" aria-roledescription="carousel" aria-label="Highlights" data-hero="photo" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
        sx={{ ...fullWidth, position: 'relative', overflow: 'hidden', minHeight: { xs: 460, md: 560 }, display: 'flex', alignItems: 'center', bgcolor: brand.deep }}>
        <Box key={`img-${slide.id}`} component="img" {...photoProps(slide.image, 'hero', { priority: true })} alt="" sx={{ ...fillImg, animation: `fadeIn .9s ${ease} both` }} />
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, background: `linear-gradient(90deg, rgba(${brand.rgb.ink},.78) 0%, rgba(${brand.rgb.ink},.45) 45%, rgba(${brand.rgb.ink},.05) 100%)` }} />
        <Box sx={{ position: 'relative', zIndex: 1, width: '100%', maxWidth: 1200, mx: 'auto', px: { xs: 2.5, md: 3 }, py: 6 }}>{words(true)}</Box>
        {arrows}{dots}
      </Box>
    );
  }

  // No photo of its own: the words on the shop's colour, product photos filling the other half
  const pics = photos.slice(0, 3);
  return (
    <Box component="section" aria-label="Highlights" data-hero="split" onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)}
      sx={{ ...fullWidth, position: 'relative', display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, minHeight: { md: 560 }, bgcolor: brand.tintSoft }}>
      <Box sx={{ display: 'flex', alignItems: 'center', justifyContent: { md: 'flex-end' }, px: { xs: 2.5, md: 6 }, py: { xs: 5, md: 8 }, order: { xs: 2, md: 1 } }}>
        <Box sx={{ width: '100%', maxWidth: 540 }}>{words(false)}</Box>
      </Box>
      <Box sx={{ position: 'relative', minHeight: { xs: 320, sm: 420, md: 'auto' }, order: { xs: 1, md: 2 }, display: 'grid', gap: 1, gridTemplateColumns: pics.length >= 3 ? '1.3fr 1fr' : '1fr', gridTemplateRows: pics.length >= 3 ? '1fr 1fr' : '1fr' }}>
        {pics.length === 0 && <Box sx={{ position: 'absolute', inset: 0, background: brand.banner }} />}
        {pics.map((name, i) => (
          <Box key={name} sx={{ position: 'relative', overflow: 'hidden', gridRow: pics.length >= 3 && i === 0 ? 'span 2' : 'auto', bgcolor: brand.photoBg }}>
            <Box component="img" {...photoProps(name, 'tile', { priority: i === 0 })} alt="" sx={{ ...fillImg, transition: `transform 1.2s ${ease}`, '&:hover': { transform: 'scale(1.04)' } }} />
          </Box>
        ))}
      </Box>
    </Box>
  );
}

// ---- The shop's promises, one line under the banner ----
function Promises({ settings, money }) {
  const items = [
    [LocalShippingOutlinedIcon, 'Free delivery', settings.free_delivery_all ? 'On every order' : settings.free_shipping_over > 0 ? `On orders over ${money(settings.free_shipping_over)}` : 'Packed and sent with care'],
    [VerifiedOutlinedIcon, hills ? 'Pure & natural' : 'Genuine products', shopCopy.quality],
    [LockOutlinedIcon, 'Secure payment', 'UPI, cards & net banking'],
    [SupportAgentOutlinedIcon, 'Real support', 'Talk to us any time'],
  ];
  return (
    <Box component="section" aria-label="Our promises" sx={{ ...fullWidth, bgcolor: 'background.paper', borderBottom: 1, borderColor: 'divider' }}>
      <Box sx={{ maxWidth: 1200, mx: 'auto', px: { xs: 1.5, md: 3 }, display: 'grid', gridTemplateColumns: { xs: '1fr 1fr', md: 'repeat(4, 1fr)' } }}>
        {items.map(([Icon, title, text], i) => (
          <Stack key={title} direction="row" spacing={1.5} sx={{ alignItems: 'center', py: { xs: 2, md: 2.75 }, px: { xs: 1, md: 2.5 }, borderLeft: { md: i ? 1 : 0 }, borderTop: { xs: i > 1 ? 1 : 0, md: 0 }, borderColor: 'divider' }}>
            <Box sx={{ width: 44, height: 44, borderRadius: '50%', display: 'grid', placeItems: 'center', bgcolor: brand.tint, color: 'primary.main', flexShrink: 0 }}><Icon sx={{ fontSize: 22 }} /></Box>
            <Box sx={{ minWidth: 0 }}>
              <Typography sx={{ fontWeight: 700, fontSize: { xs: '.88rem', md: '.95rem' }, lineHeight: 1.25 }}>{title}</Typography>
              <Typography variant="body2" color="text.secondary" sx={{ fontSize: { xs: '.76rem', md: '.84rem' } }}>{text}</Typography>
            </Box>
          </Stack>
        ))}
      </Box>
    </Box>
  );
}

// ---- Categories: a neat row of rounded photos with their names (icons where there is no photo).
// Six fit across a computer screen; on a phone the row slides sideways. ----
function CategoryTiles({ categories, photos }) {
  return (
    <Box component="section">
      <Reveal><SectionTitle eyebrow="Explore" title="Shop by category" action={{ to: '/categories', label: 'All categories' }} /></Reveal>
      <Box data-category-row sx={{
        display: 'flex', gap: { xs: 1.5, sm: 2.5, md: 3 }, overflowX: 'auto', scrollSnapType: 'x mandatory', pb: 1, mx: { xs: -2, sm: 0 }, px: { xs: 2, sm: 0 },
        justifyContent: { md: categories.length <= 6 ? 'center' : 'flex-start' }, scrollbarWidth: 'none', '&::-webkit-scrollbar': { display: 'none' },
      }}>
        {categories.map((c, i) => {
          const image = photos[c.slug];
          const Icon = categoryIcon(c.slug);
          const [bg, light, accent] = brand.categoryTones[i % brand.categoryTones.length];
          return (
            <Box key={c.id} component={RouterLink} to={`/shop?category=${c.slug}`} data-category-tile={c.name}
              sx={{ flex: '0 0 auto', width: { xs: 112, sm: 140, md: 168 }, scrollSnapAlign: 'start', textDecoration: 'none', color: 'text.primary', textAlign: 'center',
                '&:hover .tile-pic img': { transform: 'scale(1.07)' }, '&:hover .tile-pic': { boxShadow: `0 14px 30px rgba(${brand.rgb.shadow},.18)` }, '&:hover .tile-name': { color: 'primary.main' } }}>
              <Box className="tile-pic" sx={{ position: 'relative', aspectRatio: '1', borderRadius: 4, overflow: 'hidden', transition: 'box-shadow .3s',
                ...(image ? { bgcolor: brand.photoBg } : { background: `linear-gradient(145deg, ${light}, ${bg})` }), boxShadow: `0 4px 14px rgba(${brand.rgb.shadow},.08)` }}>
                {image
                  ? <Box component="img" {...photoProps(image, 'tile')} alt="" sx={{ ...fillImg, transition: `transform .7s ${ease}` }} />
                  : <Box sx={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: accent, '& svg': { fontSize: { xs: 38, md: 48 } } }}><Icon /></Box>}
              </Box>
              <Typography className="tile-name" sx={{ mt: 1.25, fontWeight: 700, fontSize: { xs: '.85rem', md: '.95rem' }, lineHeight: 1.3, transition: 'color .2s' }}>{c.name}</Typography>
            </Box>
          );
        })}
      </Box>
    </Box>
  );
}

function Products({ eyebrow, title, products, failed }) {
  return (
    <Box component="section">
      <Reveal><SectionTitle eyebrow={eyebrow} title={title} action={{ to: '/shop', label: 'Shop all' }} /></Reveal>
      {failed && <ErrorAlert>Could not load products.</ErrorAlert>}
      {!products && !failed && <ProductGridSkeleton count={4} />}
      {products && products.length === 0 && <Typography color="text.secondary">New products are on their way. Check back soon.</Typography>}
      {products && products.length > 0 && <ProductGrid products={products.slice(0, 8)} />}
      <Box sx={{ textAlign: 'center', mt: 3, display: { sm: 'none' } }}>
        <Button component={RouterLink} to="/shop" variant="outlined" endIcon={<ArrowForwardIcon />}>Shop all products</Button>
      </Box>
    </Box>
  );
}

// ---- A band across the screen: free delivery, and a chat on WhatsApp ----
function OfferBand({ settings, money }) {
  return (
    <Box component="section" data-offer-band sx={{ ...fullWidth, bgcolor: brand.deep, color: '#fff', position: 'relative', overflow: 'hidden' }}>
      <Box aria-hidden sx={{ position: 'absolute', right: -80, top: -120, width: 380, height: 380, borderRadius: '50%', background: `radial-gradient(circle, rgba(${brand.rgb.primaryLight},.35), transparent 65%)` }} />
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={3} sx={{ position: 'relative', maxWidth: 1200, mx: 'auto', px: { xs: 2.5, md: 3 }, py: { xs: 5, md: 6 }, alignItems: { md: 'center' }, justifyContent: 'space-between' }}>
        <Box>
          <Typography sx={{ color: brand.secondary.light, fontWeight: 700, fontSize: '.76rem', letterSpacing: '.22em', textTransform: 'uppercase', mb: 1 }}>{hills ? 'From our hills to your home' : 'For every season'}</Typography>
          <Typography sx={{ fontFamily: displayFont, fontWeight: hills ? 600 : 800, fontSize: { xs: '1.7rem', md: '2.3rem' }, lineHeight: 1.15 }}>
            {settings.free_delivery_all ? 'Free delivery on every order' : settings.free_shipping_over > 0 ? `Free delivery on orders over ${money(settings.free_shipping_over)}` : 'Delivered to your door, across India'}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0, flexWrap: 'wrap', rowGap: 1.5 }}>
          <Button component={RouterLink} to="/shop" variant="contained" color="secondary" size="large" endIcon={<ArrowForwardIcon />} sx={{ px: 3.5 }}>Shop now</Button>
          <Button {...chatProps(settings)} variant="outlined" size="large" startIcon={whatsappNumber(settings) ? <WhatsAppIcon /> : <ChatBubbleOutlineIcon />}
            sx={{ color: '#fff', borderColor: 'rgba(255,255,255,.5)', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,.08)' } }}>Chat with us</Button>
        </Stack>
      </Stack>
    </Box>
  );
}

// ---- The story beside the shop's products ----
// The products' photos as one picture: rows of near-equal size, fuller rows lower down, and as
// many rows as make the whole about as tall as it is wide. Every photo keeps its 4:5 shape, so
// no pack is cut off. New products join it by themselves, up to COLLAGE_MAX.
const COLLAGE_MAX = 20;
const PHOTO_SHAPE = 5 / 4; // height over width of a product photo
function collageRows(images) {
  const shown = images.slice(0, COLLAGE_MAX);
  const split = (count) => {
    const base = Math.floor(shown.length / count);
    const fuller = shown.length % count;
    const rows = [];
    let at = 0;
    for (let row = 0; row < count; row += 1) {
      const size = base + (row >= count - fuller ? 1 : 0);
      rows.push(shown.slice(at, at + size));
      at += size;
    }
    return rows;
  };
  // Height of the picture for a width of 1: each row is as tall as one of its photos
  const height = (rows) => rows.reduce((sum, row) => sum + PHOTO_SHAPE / row.length, 0);
  let best = split(1);
  for (let count = 2; count <= shown.length; count += 1) {
    const rows = split(count);
    if (Math.abs(height(rows) - 0.9) < Math.abs(height(best) - 0.9)) best = rows;
  }
  return best;
}

function ProductCollage({ images }) {
  const rows = collageRows(images);
  return (
    <Stack spacing={0.5} data-story-collage sx={{ maxWidth: { md: 520 }, borderRadius: 5, overflow: 'hidden' }}>
      {rows.map((row) => (
        <Box key={row.join('|')} sx={{ display: 'grid', gridTemplateColumns: `repeat(${row.length}, minmax(0, 1fr))`, gap: 0.5 }}>
          {row.map((image) => (
            <Box key={image} sx={{ position: 'relative', aspectRatio: '4 / 5', bgcolor: brand.photoBg }}>
              <Box component="img" {...photoProps(image, 'tile')} alt="" sx={fillImg} />
            </Box>
          ))}
        </Box>
      ))}
    </Stack>
  );
}

const PILLARS = hills
  ? [['Small growers', 'Bought straight from the families who grow it.'], ['Picked by hand', 'Gathered in season, a little at a time.'], ['Packed fresh', 'Sent in small batches, at its best.']]
  : [['Genuine brands', 'Bought from makers and authorised dealers.'], ['Right for the season', 'Seeds, inputs and tools growers need.'], ['To your door', 'Packed safely and delivered.']];
function Story({ settings, images }) {
  const { story } = shopCopy;
  const named = (text) => text.replaceAll('{name}', settings.store_name);
  return (
    <Box component="section" sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '1fr 1fr' }, gap: { xs: 3, md: 7 }, alignItems: 'center' }}>
      <Reveal>
        {images.length
          ? <ProductCollage images={images} />
          : <Box sx={{ position: 'relative', aspectRatio: { xs: '4 / 3', md: '1 / 1' }, maxWidth: { md: 520 }, borderRadius: 5, overflow: 'hidden', background: brand.banner }} />}
      </Reveal>
      <Box>
        <Typography sx={{ color: 'secondary.dark', fontWeight: 700, fontSize: '.74rem', letterSpacing: '.2em', textTransform: 'uppercase', mb: 1 }}>{hills ? 'Our roots' : 'Why us'}</Typography>
        <Typography component="h2" sx={{ fontFamily: displayFont, fontWeight: hills ? 600 : 800, fontSize: { xs: '1.8rem', md: '2.4rem' }, lineHeight: 1.12, mb: 2 }}>
          {story ? named(story.intro).replace(/\.$/, '') : 'Everything your farm needs, in one place'}
        </Typography>
        {/* The shop's story in its own words (site.js), as on the About page */}
        {story ? (
          <Box data-home-story sx={{ mb: 3 }}>
            {story.body.map((line) => <Typography key={line} color="text.secondary" sx={{ fontSize: '1.02rem', lineHeight: 1.8, mb: 1.5 }}>{line}</Typography>)}
            <Typography sx={{ fontWeight: 700, color: 'primary.main' }}>{named(story.closing)}</Typography>
          </Box>
        ) : <Typography color="text.secondary" sx={{ fontSize: '1.02rem', lineHeight: 1.8, mb: 3 }}>{settings.store_name} {shopCopy.about}</Typography>}
        <Stack spacing={1.75} sx={{ mb: 3.5 }}>
          {PILLARS.map(([title, text]) => (
            <Stack key={title} direction="row" spacing={1.5}>
              <CheckCircleOutlineIcon sx={{ color: 'primary.main', mt: 0.2 }} />
              <Box><Typography sx={{ fontWeight: 700 }}>{title}</Typography><Typography variant="body2" color="text.secondary">{text}</Typography></Box>
            </Stack>
          ))}
        </Stack>
        <Button component={RouterLink} to="/about" variant="outlined" size="large" endIcon={<ArrowForwardIcon />}>Read our story</Button>
      </Box>
    </Box>
  );
}

export default function Home() {
  const { settings, banners } = useSelector((state) => state.store);
  const categories = useCategoryTree();
  const money = useMoney();
  const featured = useLoad(fetchFeatured, (state) => state.products.featured);
  const latest = useLoad(fetchLatest, (state) => state.products.latest);
  const withPhotos = useProductPhotos();

  const hasFeatured = !!(featured.data && featured.data.length);
  const picked = hasFeatured ? featured.data : latest.data;
  const failed = !picked && !!(featured.error || latest.error);
  const newest = hasFeatured && latest.data ? latest.data.filter((p) => !featured.data.some((f) => f.id === p.id)) : [];

  // A category's picture is a photo of one of its products (featured ones first)
  const ordered = [...withPhotos].sort((a, b) => (b.featured || 0) - (a.featured || 0));
  const categoryPhotos = Object.fromEntries(categories.map((c) => {
    const p = ordered.find((x) => [x.top_category_slug, x.parent_category_slug, x.category_slug].includes(c.slug));
    return [c.slug, p ? p.image : null];
  }).filter(([, image]) => image));
  const allPhotos = [...new Set(ordered.map((p) => p.image))];
  const heroPhotos = allPhotos.slice(0, 3);

  return (
    // The banner and promises sit right under the menu; the rest is spaced evenly
    <Stack spacing={{ xs: 6, md: 9 }} useFlexGap sx={{ mt: { xs: -2.5, md: -4 }, pb: { xs: 2, md: 4 } }}>
      <Box>
        <Hero banners={banners} settings={settings} photos={heroPhotos} />
        <Promises settings={settings} money={money} />
      </Box>
      {categories.length > 0 && <CategoryTiles categories={categories} photos={categoryPhotos} />}
      <Products eyebrow={hasFeatured ? 'Bestsellers' : 'Just in'} title={hasFeatured ? 'Our bestsellers' : 'New arrivals'} products={picked} failed={failed} />
      <OfferBand settings={settings} money={money} />
      {newest.length > 0 && <Products eyebrow="Just in" title="New arrivals" products={newest} />}
      <Story settings={settings} images={allPhotos} />
      <LovedBy />
    </Stack>
  );
}
