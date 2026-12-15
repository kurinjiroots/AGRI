// Product and banner photos at the size they are drawn. The server makes WebP copies of each photo
// at fixed widths (backend/src/services/photoSizes.js); an <img> lists them all (srcSet) with how
// wide it is drawn (sizes), and the browser loads the smallest copy that is sharp on that screen:
// a phone on a slow connection loads a 30 KB copy, not the 2 MB photo.
//
// The widths and sizes are shared with the server (backend/src/config/photo-sizes.json), which
// starts the page's first picture early with exactly the same list, so it is loaded only once.
import PHOTO from '../../../backend/src/config/photo-sizes.json';

// The photo itself, or its copy at most `width` pixels wide
export const photoUrl = (name, width) => (width ? `/uploads/w/${width}/${encodeURIComponent(name)}` : `/uploads/${encodeURIComponent(name)}`);

// <img> attributes for a photo drawn as `kind` (hero, gallery, card, tile, thumb). The first
// picture of a page is `priority`: loaded at once, before the others.
export function photoProps(name, kind = 'card', { priority = false } = {}) {
  return {
    src: photoUrl(name, 640),
    srcSet: PHOTO.widths.map((width) => `${photoUrl(name, width)} ${width}w`).join(', '),
    sizes: PHOTO.sizes[kind] || PHOTO.sizes.card,
    ...(priority ? { fetchPriority: 'high' } : { loading: 'lazy' }),
    decoding: 'async',
  };
}

// A tiny copy, for a picture that is blurred or only a few pixels big
export const tinyPhoto = (name) => photoUrl(name, PHOTO.widths[0]);
