// Small pieces of Kurinji Roots' boutique look, shared by its header, home page and footer
import Box from '@mui/material/Box';
import Stack from '@mui/material/Stack';
import Typography from '@mui/material/Typography';
import BrandIcon from '../BrandIcon.jsx';
import { brand } from '../../brand.js';
import { displayFont } from '../../theme.js';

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
export function SectionHeading({ eyebrow, title, text, light = false, sx }) {
  return (
    <Box sx={{ textAlign: 'center', mb: { xs: 3.5, md: 5 }, ...sx }}>
      {eyebrow && (
        <Typography sx={{ color: light ? brand.secondary.light : 'secondary.dark', fontWeight: 600, fontSize: '.74rem', letterSpacing: '.24em', textTransform: 'uppercase', mb: 1 }}>{eyebrow}</Typography>
      )}
      <Typography variant="h2" sx={{ fontSize: { xs: '1.75rem', md: '2.4rem' }, fontWeight: 600, letterSpacing: '-.01em', color: light ? '#fff' : 'text.primary' }}>{title}</Typography>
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
