// The home page banner: a carousel of slides managed under Admin > Home banners
import { useEffect, useRef, useState } from 'react';
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import IconButton from '@mui/material/IconButton';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import ArrowForwardIcon from '@mui/icons-material/ArrowForward';
import CheckCircleIcon from '@mui/icons-material/CheckCircle';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import GrassOutlinedIcon from '@mui/icons-material/GrassOutlined';
import { LogoLine } from './Logo.jsx';
import VerifiedOutlinedIcon from '@mui/icons-material/VerifiedOutlined';
import { ease } from '../theme.js';
import { brand } from '../brand.js';
import { photoProps, photoUrl } from '../utils/photos.js';

const AUTOPLAY_MS = 6000;

// Each part of the text comes in slightly after the one before it
const rise = (order) => ({ animation: `fadeUp .7s ${ease} ${order * 110}ms both` });

// A page on this site is opened without reloading; anything else is an ordinary link
const linkProps = (link) => (link.startsWith('/') ? { component: RouterLink, to: link } : { component: 'a', href: link, rel: 'noopener' });

const pointsOf = (banner) => String(banner.points || '').split('\n').map((line) => line.trim()).filter(Boolean);
const hasText = (banner) => !!(banner.badge || banner.title || banner.text || banner.points || banner.button_text || banner.button2_text);

// What the home page shows when the store has no banners at all
export const fallbackBanner = (settings) => ({
  id: 'default', image: '', badge: '', title: settings.store_name, text: settings.tagline, points: '',
  button_text: 'Shop all products', button_link: '/shop', button2_text: '', button2_link: '',
});

// Kurinji Roots' banner art: ranges of hills fading into the mist, with a few Kurinji blooms
// (the violet flower the shop is named after) in the nearest one
function Hills() {
  const ranges = [
    // Far peaks, then nearer ridges, then the rolling slope in front
    ['M0 250 L90 190 L170 225 L280 130 L390 205 L470 165 L580 230 L700 120 L820 200 L930 150 L1050 215 L1200 140 L1200 400 L0 400 Z', 0.07],
    ['M0 290 C110 240 190 250 290 215 S470 250 560 225 S760 180 880 230 S1080 250 1200 205 L1200 400 L0 400 Z', 0.1],
    ['M0 340 C140 300 280 318 420 300 S700 270 860 305 S1080 320 1200 290 L1200 400 L0 400 Z', 0.15],
  ];
  const blooms = [[760, 300], [800, 292], [840, 304], [1010, 306], [1050, 298], [1090, 312], [1130, 300]];
  return (
    <>
      <Box component="svg" viewBox="0 0 1200 400" preserveAspectRatio="xMidYMax slice"
        sx={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: { xs: '55%', md: '72%' } }}>
        {ranges.map(([d, opacity]) => <path key={d} d={d} fill="#fff" opacity={opacity} />)}
        {blooms.map(([x, y], i) => (
          <g key={i} transform={`translate(${x} ${y})`} opacity={0.5}>
            <circle r="7" fill={brand.primary.light} />
            <circle r="3" fill={brand.secondary.light} />
          </g>
        ))}
      </Box>
      <LogoLine size={{ xs: 44, md: 66 }} sx={{ position: 'absolute', right: { xs: 24, md: 120 }, top: { xs: 20, md: 48 }, opacity: 0.3, animation: 'float 8s ease-in-out infinite' }} />
    </>
  );
}

// One slide. `image` is a full address, so the admin preview can pass a photo not uploaded yet;
// `photo`, an uploaded photo's name, loads the copy that fits the screen instead.
// With a photo, it fills the whole slide and the text sits on top of it.
export function BannerSlide({ banner, image, photo, animate = true }) {
  const picture = photo ? photoProps(photo, 'hero', { priority: true }) : { src: image };
  const points = pointsOf(banner);
  const text = hasText(banner);
  const enter = animate ? rise : () => ({});

  // A photo with no words, or with its words placed under it, is a finished banner design: the shop
  // shows it whole, never trimmed, the words in a band under it (Home.jsx)
  const whole = <Box component="img" {...picture} alt="" sx={{ display: 'block', width: '100%', height: 'auto' }} />;
  if (image && !text) return <Box data-picture-only>{whole}</Box>;
  if (image && banner.text_place === 'below') {
    return (
      <Box data-words-below sx={{ bgcolor: brand.deep, color: '#fff' }}>
        {whole}
        <Box sx={{ px: { xs: 2.5, sm: 3.5 }, py: 2.5, display: 'flex', flexWrap: 'wrap', gap: 2.5, alignItems: 'center', justifyContent: 'space-between' }}>
          <Box sx={{ minWidth: 0 }}>
            {banner.badge && <Typography sx={{ color: brand.secondary.light, fontWeight: 700, fontSize: '.72rem', letterSpacing: '.2em', textTransform: 'uppercase', mb: 0.5 }}>{banner.badge}</Typography>}
            {banner.title && <Typography sx={{ fontWeight: 700, fontSize: '1.6rem', lineHeight: 1.15, overflowWrap: 'anywhere' }}>{banner.title}</Typography>}
            {banner.text && <Typography sx={{ mt: 0.5, opacity: 0.85 }}>{banner.text}</Typography>}
          </Box>
          {points.length > 0 && (
            <Stack spacing={0.5}>
              {points.map((point) => (
                <Stack key={point} direction="row" spacing={1} sx={{ alignItems: 'center', fontSize: '.95rem' }}>
                  <CheckCircleIcon sx={{ fontSize: 18, color: 'secondary.light' }} /> <span>{point}</span>
                </Stack>
              ))}
            </Stack>
          )}
          <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1 }}>
            {banner.button_text && <Button variant="contained" color="secondary" endIcon={<ArrowForwardIcon />}>{banner.button_text}</Button>}
            {banner.button2_text && <Button variant="outlined" sx={{ color: '#fff', borderColor: 'rgba(255,255,255,.6)' }}>{banner.button2_text}</Button>}
          </Stack>
        </Box>
      </Box>
    );
  }

  return (
    <Box sx={{
      position: 'relative', overflow: 'hidden', height: '100%', minHeight: { xs: 380, sm: 400, md: 470 }, display: 'flex', alignItems: 'center',
      color: '#fff', px: { xs: 3, sm: 6, md: 9 }, py: { xs: 5, md: 7 },
      ...(image
        ? { bgcolor: brand.deep }
        : { background: brand.banner, backgroundSize: '300% 300%', animation: 'gradientShift 16s ease infinite' }),
    }}>
      {image ? (
        <>
          <Box component="img" {...picture} alt="" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
          {/* Darkens the side the text is on so it stays readable over any photo */}
          {text && <Box aria-hidden sx={{ position: 'absolute', inset: 0, background: { xs: `linear-gradient(180deg, rgba(${brand.rgb.overlay},.72), rgba(${brand.rgb.overlay},.6))`, md: `linear-gradient(90deg, rgba(${brand.rgb.overlay},.86) 0%, rgba(${brand.rgb.overlay},.62) 42%, rgba(${brand.rgb.overlay},.12) 78%, rgba(${brand.rgb.overlay},0) 100%)` } }} />}
        </>
      ) : (
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
          <Box sx={{ position: 'absolute', width: 340, height: 340, borderRadius: '50%', right: -90, top: -120, background: `radial-gradient(circle, rgba(${brand.rgb.glow},.35), transparent 65%)` }} />
          <Box sx={{ position: 'absolute', width: 260, height: 260, borderRadius: '50%', left: '38%', bottom: -160, background: 'radial-gradient(circle, rgba(255,255,255,.16), transparent 65%)' }} />
          {brand.mark === 'hills' ? <Hills /> : (
            <>
              <GrassOutlinedIcon sx={{ position: 'absolute', right: { xs: -50, md: 60 }, bottom: -34, fontSize: { xs: 230, md: 360 }, opacity: 0.13 }} />
              <LogoLine size={{ xs: 44, md: 70 }} sx={{ position: 'absolute', right: { xs: 24, md: 330 }, top: { xs: 20, md: 56 }, opacity: 0.28, animation: 'float 7s ease-in-out infinite' }} />
            </>
          )}
        </Box>
      )}

      {text && (
        <Box sx={{ position: 'relative', minWidth: 0, maxWidth: 620, textShadow: image ? '0 1px 12px rgba(0,0,0,.35)' : 'none' }}>
          {banner.badge && (
            <Box sx={{ ...enter(0), display: 'inline-flex', alignItems: 'center', gap: 0.75, px: 1.5, py: 0.5, mb: 2, borderRadius: 99, bgcolor: 'rgba(255,255,255,.16)', border: '1px solid rgba(255,255,255,.26)', fontSize: '.85rem', fontWeight: 500, backdropFilter: 'blur(6px)' }}>
              <VerifiedOutlinedIcon sx={{ fontSize: 18 }} /> {banner.badge}
            </Box>
          )}
          {banner.title && (
            <Typography component="h2" variant="h1" sx={{ ...enter(1), fontSize: 'clamp(2rem, 1.3rem + 3.4vw, 3.5rem)', lineHeight: 1.08, mb: 2, overflowWrap: 'anywhere' }}>{banner.title}</Typography>
          )}
          {banner.text && <Typography sx={{ ...enter(2), fontSize: { xs: '1.05rem', md: '1.25rem' }, opacity: 0.95, mb: 2.5, maxWidth: 520 }}>{banner.text}</Typography>}
          {points.length > 0 && (
            <Stack spacing={1} sx={{ ...enter(3), mb: 3.5 }}>
              {points.map((point) => (
                <Stack key={point} direction="row" spacing={1} sx={{ alignItems: 'flex-start', fontSize: { xs: '.95rem', md: '1rem' } }}>
                  <CheckCircleIcon sx={{ fontSize: 20, mt: '2px', color: 'secondary.light', flexShrink: 0 }} /> <span>{point}</span>
                </Stack>
              ))}
            </Stack>
          )}
          <Stack direction="row" sx={{ ...enter(4), flexWrap: 'wrap', gap: 1.5, textShadow: 'none' }}>
            {banner.button_text && (
              <Button {...linkProps(banner.button_link || '/shop')} variant="contained" color="secondary" size="large" endIcon={<ArrowForwardIcon />}
                sx={{ '& .MuiButton-endIcon': { transition: `transform .25s ${ease}` }, '&:hover .MuiButton-endIcon': { transform: 'translateX(4px)' } }}>
                {banner.button_text}
              </Button>
            )}
            {banner.button2_text && (
              <Button {...linkProps(banner.button2_link || '/shop')} variant="outlined" size="large"
                sx={{ color: '#fff', borderColor: 'rgba(255,255,255,.6)', bgcolor: image ? 'rgba(0,0,0,.18)' : 'transparent', '&:hover': { borderColor: '#fff', bgcolor: 'rgba(255,255,255,.14)' } }}>
                {banner.button2_text}
              </Button>
            )}
          </Stack>
        </Box>
      )}
    </Box>
  );
}

const arrowSx = {
  position: 'absolute', top: '50%', transform: 'translateY(-50%)', color: '#fff', bgcolor: 'rgba(0,0,0,.28)', backdropFilter: 'blur(4px)',
  display: { xs: 'none', sm: 'inline-flex' }, '&:hover': { bgcolor: 'rgba(0,0,0,.5)', transform: 'translateY(-50%) scale(1.08)' }, '&:active': { transform: 'translateY(-50%) scale(.95)' },
};

// Shows one slide at a time: moves on by itself, and with the arrows, the dots or a swipe.
// It waits while the pointer is over it or something inside it has the keyboard focus.
export default function BannerCarousel({ banners }) {
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const touchX = useRef(null);
  const count = banners.length;
  const current = count ? index % count : 0;

  const go = (step) => setIndex((i) => (((i % count) + step) % count + count) % count);

  useEffect(() => {
    if (count < 2 || paused) return undefined;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setTimeout(() => setIndex((i) => (i + 1) % count), AUTOPLAY_MS);
    return () => clearTimeout(timer);
  }, [current, count, paused]);

  if (!count) return null;

  function touchEnd(event) {
    if (touchX.current === null) return;
    const moved = event.changedTouches[0].clientX - touchX.current;
    touchX.current = null;
    if (Math.abs(moved) > 45) go(moved < 0 ? 1 : -1);
  }

  return (
    <Box component="section" aria-roledescription="carousel" aria-label="Featured banners" data-banner-carousel
      onMouseEnter={() => setPaused(true)} onMouseLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}
      onTouchStart={(event) => { touchX.current = event.touches[0].clientX; }} onTouchEnd={touchEnd}
      sx={{ position: 'relative', borderRadius: { xs: 3, md: 4 }, overflow: 'hidden', boxShadow: `0 24px 60px rgba(${brand.rgb.primaryDark},.28)`, bgcolor: brand.deep }}>
      {/* Every slide sits in the same grid cell, so the carousel is as tall as its tallest slide and never jumps */}
      <Box sx={{ display: 'grid' }}>
        {banners.map((banner, i) => {
          const active = i === current;
          return (
            <Box key={banner.id} data-slide={banner.id} data-active={active} aria-hidden={!active} role="group" aria-roledescription="slide" aria-label={`${i + 1} of ${count}`}
              sx={{ gridArea: '1 / 1', minWidth: 0, opacity: active ? 1 : 0, visibility: active ? 'visible' : 'hidden', pointerEvents: active ? 'auto' : 'none',
                transition: `opacity .8s ease, visibility 0s linear ${active ? '0s' : '.8s'}` }}>
              {/* The key restarts the text entrance each time the slide comes round */}
              <BannerSlide key={active ? 'on' : 'off'} banner={banner} image={banner.image ? photoUrl(banner.image) : null} photo={banner.image || null} animate={active} />
            </Box>
          );
        })}
      </Box>

      {count > 1 && (
        <>
          <IconButton aria-label="Previous banner" onClick={() => go(-1)} sx={{ ...arrowSx, left: 12 }}><ChevronLeftIcon /></IconButton>
          <IconButton aria-label="Next banner" onClick={() => go(1)} sx={{ ...arrowSx, right: 12 }}><ChevronRightIcon /></IconButton>
          <Stack direction="row" spacing={1} sx={{ position: 'absolute', left: 0, right: 0, bottom: 14, justifyContent: 'center' }}>
            {banners.map((banner, i) => (
              <Box key={banner.id} component="button" type="button" aria-label={`Show banner ${i + 1}`} aria-current={i === current} onClick={() => setIndex(i)}
                sx={{ width: i === current ? 28 : 10, height: 10, p: 0, border: 0, borderRadius: 99, cursor: 'pointer', bgcolor: i === current ? '#fff' : 'rgba(255,255,255,.5)',
                  boxShadow: '0 1px 4px rgba(0,0,0,.3)', transition: `width .35s ${ease}, background-color .3s`, '&:hover': { bgcolor: '#fff' } }} />
            ))}
          </Stack>
        </>
      )}
    </Box>
  );
}
