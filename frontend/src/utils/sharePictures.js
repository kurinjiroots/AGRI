// JPEG copies of the products' main photos, for link previews (WhatsApp, Facebook, X…): those apps
// do not all show WebP photos, or large ones, and the server has no way to convert photos itself.
// The admin and seller panels make the missing ones here, in the browser, a little after they open
// and after a product is saved, and send them to the server (backend productModel: sharePicture).
// Nothing is shown: a copy that fails is tried again the next time.

const LONGEST = 1200; // pixels, on the longer side
const QUALITY = 0.85;

// The photo at `src` as a JPEG Blob, at most LONGEST pixels across, on white (for transparent PNGs)
async function jpegOf(src) {
  const image = new Image();
  image.src = src;
  await image.decode();
  const scale = Math.min(1, LONGEST / Math.max(image.naturalWidth, image.naturalHeight));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(image.naturalWidth * scale));
  canvas.height = Math.max(1, Math.round(image.naturalHeight * scale));
  const context = canvas.getContext('2d');
  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.drawImage(image, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the picture'))), 'image/jpeg', QUALITY);
  });
}

let running = null;

// Asks which products need a copy (`needed()`: [{ id, image }]) and sends each one made
// (`save(id, formData)`), one at a time. Answers how many were made. Runs once at a time.
export function makeSharePictures(needed, save) {
  if (running) return running;
  running = (async () => {
    let made = 0;
    try {
      for (const { id, image } of await needed()) {
        try {
          const form = new FormData();
          form.append('of', image);
          form.append('image', await jpegOf(`/uploads/${encodeURIComponent(image)}`), `product-${id}.jpg`);
          await save(id, form);
          made += 1;
        } catch {
          // tried again next time
        }
      }
    } catch {
      // the list could not be had: next time
    }
    return made;
  })().finally(() => { running = null; });
  return running;
}

// The same, a few seconds from now, so it never slows the panel down as it opens
export function makeSharePicturesSoon(needed, save, wait = 3000) {
  const timer = setTimeout(() => makeSharePictures(needed, save), wait);
  return () => clearTimeout(timer);
}
