// The photos of a product as a carousel: arrows, swipe, arrow keys, and a strip of thumbnails.
// With one photo (or none) it is just the picture.
import { useEffect, useRef, useState } from 'react';
import Box from '@mui/material/Box';
import IconButton from '@mui/material/IconButton';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { ease } from '../theme.js';
import { ProductImage } from './ProductCard.jsx';
import { brand } from '../brand.js';
import { photoProps } from '../utils/photos.js';

const arrow = {
  position: 'absolute', top: '50%', transform: 'translateY(-50%)', zIndex: 1, bgcolor: 'rgba(255,255,255,.92)', color: 'text.primary',
  boxShadow: `0 4px 14px rgba(${brand.rgb.shadow},.18)`, '&:hover': { bgcolor: '#fff', color: 'primary.main' },
  '&:active': { transform: 'translateY(-50%) scale(.92)' },
};

export default function ProductGallery({ product }) {
  const photos = product.images && product.images.length ? product.images : [product.image];
  const count = photos.length;
  const [index, setIndex] = useState(0);
  const touch = useRef(null);

  // Another product starts again at its first photo
  useEffect(() => { setIndex(0); }, [product.id]);

  const current = Math.min(index, count - 1);
  const go = (to) => setIndex((to + count) % count);

  function onKeyDown(event) {
    if (event.key === 'ArrowLeft') go(current - 1);
    if (event.key === 'ArrowRight') go(current + 1);
  }
  // A sideways swipe of a finger moves one photo
  const onTouchStart = (event) => { touch.current = event.touches[0].clientX; };
  function onTouchEnd(event) {
    if (touch.current === null) return;
    const moved = event.changedTouches[0].clientX - touch.current;
    touch.current = null;
    if (count > 1 && Math.abs(moved) > 40) go(current + (moved < 0 ? 1 : -1));
  }

  return (
    <Box data-gallery={count} sx={{ position: { md: 'sticky' }, top: { md: 150 }, minWidth: 0 }}>
      <Box role={count > 1 ? 'group' : undefined} aria-roledescription={count > 1 ? 'carousel' : undefined} aria-label={`Photos of ${product.name}`}
        tabIndex={count > 1 ? 0 : undefined} onKeyDown={count > 1 ? onKeyDown : undefined} onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}
        sx={{
          position: 'relative', aspectRatio: '4 / 3', borderRadius: 4, overflow: 'hidden', border: 1, borderColor: 'divider', boxShadow: `0 18px 40px rgba(${brand.rgb.shadow},.10)`, outline: 'none',
          '&:focus-visible': { boxShadow: `0 0 0 4px rgba(${brand.rgb.primary},.25)` },
          '& .gallery-arrow': { opacity: { md: 0 }, transition: 'opacity .25s, background-color .2s' }, '&:hover .gallery-arrow, &:focus-within .gallery-arrow': { opacity: 1 },
        }}>
        {/* All the photos side by side; the strip slides to show one */}
        <Box sx={{ display: 'flex', height: '100%', transform: `translateX(-${current * 100}%)`, transition: `transform .5s ${ease}` }}>
          {photos.map((name, i) => (
            <Box key={name || i} data-slide={i} aria-hidden={i !== current} sx={{ flex: '0 0 100%', height: '100%' }}>
              <ProductImage product={{ ...product, image: name }} sizes="gallery" priority={i === 0} />
            </Box>
          ))}
        </Box>

        {count > 1 && (
          <>
            <IconButton className="gallery-arrow" aria-label="Previous photo" onClick={() => go(current - 1)} sx={{ ...arrow, left: 12 }}><ChevronLeftIcon /></IconButton>
            <IconButton className="gallery-arrow" aria-label="Next photo" onClick={() => go(current + 1)} sx={{ ...arrow, right: 12 }}><ChevronRightIcon /></IconButton>
            <Box data-gallery-count sx={{ position: 'absolute', right: 12, bottom: 12, px: 1.25, py: 0.25, borderRadius: 99, bgcolor: `rgba(${brand.rgb.ink},.62)`, color: '#fff', fontSize: '.8rem', fontWeight: 600 }}>
              {current + 1} / {count}
            </Box>
          </>
        )}
      </Box>

      {count > 1 && (
        <Box role="tablist" aria-label="Choose a photo" sx={{ display: 'flex', gap: 1.25, mt: 1.5, overflowX: 'auto', pb: 0.5, px: 0.25, scrollbarWidth: 'thin' }}>
          {photos.map((name, i) => (
            <Box key={name} component="button" type="button" role="tab" aria-selected={i === current} aria-label={`Photo ${i + 1}`} data-thumb={i} onClick={() => setIndex(i)}
              sx={{
                position: 'relative', flex: '0 0 auto', width: { xs: 64, sm: 78 }, height: { xs: 50, sm: 60 }, p: 0, borderRadius: 2.5, overflow: 'hidden', cursor: 'pointer', bgcolor: brand.photoBg,
                border: '2px solid', borderColor: i === current ? 'primary.main' : 'transparent', outline: '1px solid', outlineColor: i === current ? 'transparent' : `rgba(${brand.rgb.shadow},.12)`,
                opacity: i === current ? 1 : 0.7, transition: `opacity .2s, border-color .2s, transform .2s ${ease}`,
                '&:hover': { opacity: 1, transform: 'translateY(-2px)' },
              }}>
              <Box component="img" {...photoProps(name, 'thumb')} alt="" sx={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
            </Box>
          ))}
        </Box>
      )}
    </Box>
  );
}
