// Small pieces of Kurinji Roots' boutique look, shared by its pages, header and footer
import { Link as RouterLink } from 'react-router';
import Box from '@mui/material/Box';
import Link from '@mui/material/Link';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BrandIcon from '../BrandIcon.jsx';
import { categoryIcon } from '../CategoryGrid.jsx';
import { Reveal } from '../motion.jsx';
import { brand } from '../../brand.js';
import { displayFont, ease } from '../../theme.js';

// The small spaced-out capitals above a heading
export const eyebrowSx = { color: 'secondary.dark', fontWeight: 600, fontSize: '.74rem', letterSpacing: '.24em', textTransform: 'uppercase' };

// The arched picture: a violet sky with a honey sun over the hills, or a photo when `image` is
// given, with a thin arch drawn just behind it. `children` are laid over the picture.
export function ArchArt({ image, children, sx }) {
  const arch = '999px 999px 28px 28px';
  return (
    <Box sx={{ position: 'relative', isolation: 'isolate', width: '100%', ...sx }}>
      <Box aria-hidden sx={{ position: 'absolute', inset: 0, transform: 'translate(16px, -16px)', border: `1px solid ${brand.lineStrong}`, borderRadius: arch, zIndex: -1 }} />
      <Box sx={{ position: 'relative', aspectRatio: '4 / 5', borderRadius: arch, overflow: 'hidden', boxShadow: `0 30px 60px rgba(${brand.rgb.shadow},.18)`,
        ...(image ? { bgcolor: brand.photoBg } : { background: brand.banner, backgroundSize: '300% 300%', animation: 'gradientShift 16s ease infinite' }) }}>
        {image ? <Box component="img" src={image} alt="" sx={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : (
          <>
            <Box aria-hidden sx={{ position: 'absolute', width: '70%', aspectRatio: '1', left: '15%', top: '12%', borderRadius: '50%', background: `radial-gradient(circle, rgba(${brand.rgb.glow},.55), transparent 65%)` }} />
            <HillRanges colour="#fff" strength={1.3} sx={{ height: '62%' }} />
            <BrandIcon aria-hidden sx={{ position: 'absolute', left: '50%', top: '27%', ml: '-30px', fontSize: 60, color: '#fff', opacity: 0.85, animation: 'float 8s ease-in-out infinite' }} />
          </>
        )}
        {children}
      </Box>
    </Box>
  );
}

// The collections (main categories) as round badges, each opening its products
export function CollectionBadges({ categories }) {
  const tones = brand.categoryTones;
  return (
    <Stack direction="row" useFlexGap sx={{ flexWrap: 'wrap', justifyContent: 'center', gap: { xs: 2.5, md: 5 } }}>
      {categories.map((c, i) => {
        const [bg, , accent] = tones[i % tones.length];
        const Icon = categoryIcon(c.slug);
        return (
          <Reveal key={c.id} delay={i * 60}>
            <Link component={RouterLink} to={`/shop?category=${c.slug}`} underline="none" data-collection={c.name}
              sx={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 1.75, width: { xs: 132, md: 160 }, color: 'text.primary',
                '&:hover .collection-ring': { transform: 'rotate(90deg)', borderColor: accent }, '&:hover .collection-disc': { transform: 'scale(1.05)' }, '&:hover .collection-name': { color: 'primary.main' } }}>
              <Box sx={{ position: 'relative', width: { xs: 108, md: 136 }, aspectRatio: '1' }}>
                <Box className="collection-ring" aria-hidden sx={{ position: 'absolute', inset: -7, borderRadius: '50%', border: `1.5px dashed ${accent}66`, transition: `transform .8s ${ease}, border-color .3s` }} />
                <Box className="collection-disc" sx={{ width: '100%', height: '100%', borderRadius: '50%', display: 'grid', placeItems: 'center', color: accent,
                  background: `radial-gradient(circle at 35% 30%, #fff, ${bg} 70%)`, transition: `transform .4s ${ease}`, '& svg': { fontSize: { xs: 40, md: 50 } } }}>
                  <Icon />
                </Box>
              </Box>
              <Typography className="collection-name" sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: '1.08rem', textAlign: 'center', lineHeight: 1.25, transition: 'color .2s' }}>{c.name}</Typography>
            </Link>
          </Reveal>
        );
      })}
    </Stack>
  );
}

// A Kurinji bloom: five round petals around a honey centre
export function Bloom({ size = 14, colour = brand.primary.light }) {
  return (
    <Box component="svg" viewBox="-10 -10 20 20" sx={{ width: size, height: size, flexShrink: 0 }} aria-hidden>
      {[0, 72, 144, 216, 288].map((turn) => <circle key={turn} cx="0" cy="-4.6" r="3.6" fill={colour} transform={`rotate(${turn})`} />)}
      <circle r="2.6" fill={brand.secondary.main} />
    </Box>
  );
}

// ── ✿ ── under a heading
export function Ornament({ sx }) {
  const line = { width: 42, height: '1px', bgcolor: brand.lineStrong };
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', justifyContent: 'center', ...sx }} aria-hidden>
      <Box sx={line} /><Bloom /><Box sx={line} />
    </Stack>
  );
}

// A section's title, centred: a small label above, the title, the ornament and a line of text
// `as` makes the title another heading level, e.g. h1 when it is the page's title
export function SectionHeading({ eyebrow, title, text, light = false, as = 'h2', sx }) {
  return (
    <Box sx={{ textAlign: 'center', mb: { xs: 3.5, md: 5 }, ...sx }}>
      {eyebrow && (
        <Typography sx={{ color: light ? brand.secondary.light : 'secondary.dark', fontWeight: 600, fontSize: '.74rem', letterSpacing: '.24em', textTransform: 'uppercase', mb: 1 }}>{eyebrow}</Typography>
      )}
      <Typography variant="h2" component={as} sx={{ fontSize: { xs: '1.75rem', md: '2.4rem' }, fontWeight: 600, letterSpacing: '-.01em', color: light ? '#fff' : 'text.primary' }}>{title}</Typography>
      <Ornament sx={{ my: 1.75 }} />
      {text && <Typography sx={{ color: light ? 'rgba(255,255,255,.78)' : 'text.secondary', maxWidth: 560, mx: 'auto' }}>{text}</Typography>}
    </Box>
  );
}

// Ranges of hills fading into the mist, drawn in `colour` along the bottom of the parent.
// `stretch` squeezes them to fit a short band instead of cropping them.
export function HillRanges({ colour = "#fff", strength = 1, stretch = false, sx }) {
  const ranges = [
    ['M0 250 L90 190 L170 225 L280 130 L390 205 L470 165 L580 230 L700 120 L820 200 L930 150 L1050 215 L1200 140 L1200 400 L0 400 Z', 0.08],
    ['M0 290 C110 240 190 250 290 215 S470 250 560 225 S760 180 880 230 S1080 250 1200 205 L1200 400 L0 400 Z', 0.12],
    ['M0 340 C140 300 280 318 420 300 S700 270 860 305 S1080 320 1200 290 L1200 400 L0 400 Z', 0.18],
  ];
  return (
    <Box component="svg" viewBox="0 0 1200 400" preserveAspectRatio={stretch ? "none" : "xMidYMax slice"} aria-hidden
      sx={{ position: 'absolute', left: 0, bottom: 0, width: '100%', height: '70%', pointerEvents: 'none', ...sx }}>
      {ranges.map(([d, opacity]) => <path key={d} d={d} fill={colour} opacity={Math.min(opacity * strength, 1)} />)}
    </Box>
  );
}

// A round seal with words running round it and the hills in the middle, turning slowly
export function Seal({ text = 'Grown in the hills • Picked by hand • ', size = 116, sx }) {
  return (
    <Box sx={{ position: 'relative', width: size, height: size, borderRadius: '50%', bgcolor: brand.secondary.main, color: brand.secondary.contrastText,
      boxShadow: `0 12px 28px rgba(${brand.rgb.secondary},.35)`, display: 'grid', placeItems: 'center', ...sx }} aria-hidden>
      <Box component="svg" viewBox="0 0 100 100" sx={{ position: 'absolute', inset: 0, animation: 'spin 24s linear infinite' }}>
        <defs><path id="seal-path" d="M50 50 m-38 0 a38 38 0 1 1 76 0 a38 38 0 1 1 -76 0" /></defs>
        <text style={{ fontFamily: 'inherit', fontSize: 9.2, fontWeight: 700, letterSpacing: '.18em', textTransform: 'uppercase' }} fill="currentColor">
          <textPath href="#seal-path">{text.toUpperCase()}</textPath>
        </text>
      </Box>
      <BrandIcon sx={{ fontSize: size * 0.3 }} />
    </Box>
  );
}

// The shop's name as a wordmark: the mark, the name in the display face, and a line beneath
export function Wordmark({ name, light = false, size = 'md' }) {
  const big = size === 'lg';
  return (
    <Stack direction="row" spacing={1.25} sx={{ alignItems: 'center', minWidth: 0 }}>
      <Box sx={{ display: 'grid', placeItems: 'center', width: big ? 52 : { xs: 36, md: 44 }, height: big ? 52 : { xs: 36, md: 44 }, borderRadius: '50%', flexShrink: 0, color: '#fff',
        background: `linear-gradient(140deg, ${brand.primary.main}, ${brand.primary.light})`, boxShadow: light ? 'none' : `0 6px 16px rgba(${brand.rgb.primary},.3)`,
        '& svg': { fontSize: big ? 28 : { xs: 20, md: 24 } } }}>
        <BrandIcon />
      </Box>
      <Box sx={{ minWidth: 0, textAlign: 'left' }}>
        <Typography noWrap sx={{ fontFamily: displayFont, fontWeight: 600, fontSize: big ? '1.9rem' : { xs: '1.3rem', md: '1.65rem' }, lineHeight: 1.05, letterSpacing: '-.01em', color: light ? '#fff' : brand.primary.dark }}>{name}</Typography>
        <Typography noWrap sx={{ fontSize: { xs: '.56rem', md: '.62rem' }, fontWeight: 600, letterSpacing: '.3em', textTransform: 'uppercase', color: light ? brand.secondary.light : brand.secondary.dark, mt: 0.35 }}>From the hills</Typography>
      </Box>
    </Stack>
  );
}
