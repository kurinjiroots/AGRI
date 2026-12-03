import Box from '@mui/material/Box';
import { brand } from '../brand.js';
// This site's shop's logo only (see '@logo-art' in vite.config.mjs and brand/<shop>/)
import { LOGO_ART } from '@logo-art';

// One of the logo's drawings at a given height (px, or responsive values); its width follows
function Art({ art, height, label, sx }) {
  const [, , w, h] = art.viewBox.split(/\s+/).map(Number);
  return (
    <Box component="svg" viewBox={art.viewBox} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })} focusable="false"
      sx={{ height, width: 'auto', aspectRatio: `${w} / ${h}`, display: 'block', flexShrink: 0, maxWidth: '100%', ...sx }}
      dangerouslySetInnerHTML={{ __html: art.body }} />
  );
}

// The solid KR monogram, for small places. `size` is its height. The panels pass the mark of the
// shop being managed (`art`, from logoMarks.js) and its name.
export function LogoMark({ size = 40, art = LOGO_ART.mark, label = brand.logo.name, sx }) {
  return <Art art={art} height={size} label={label} sx={sx} />;
}

// The KR monogram drawn in one colour, the colour of the text around it (or `sx.color`): for
// watermarks on banners and for products that have no photo yet. `size` is its height.
export function LogoLine({ size = 40, sx }) {
  return <Art art={LOGO_ART.line} height={size} label="" sx={{ color: 'inherit', ...sx }} />;
}

// The logo: the KR monogram and the name in spaced capitals. On dark backgrounds (`light`, the
// footers) it also carries the line beneath ("From the hills", "Agro · Farm supplies").
export default function Logo({ light = false, size = 'md' }) {
  if (light) return <Art art={LOGO_ART.fullDark} height={size === 'lg' ? { xs: 64, md: 72 } : { xs: 52, md: 60 }} label={brand.logo.name} />;
  return <Art art={LOGO_ART.name} height={size === 'lg' ? 56 : { xs: 32, sm: 40, md: 52 }} label={brand.logo.name} />;
}
