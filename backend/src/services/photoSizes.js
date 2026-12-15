// Smaller copies of the product and banner photos, so pages load fast on a slow connection.
// Photos are kept as uploaded (often a 2 MB PNG of 1100 × 1450 pixels), but a product card shows
// one about 300 pixels wide. GET /uploads/w/<width>/<file> sends a WebP copy at most <width>
// pixels wide (never wider than the photo), usually 20 to 80 KB. Each copy is made the first time
// it is asked for and kept in UPLOAD_DIR/.sized/<width>/, so photos uploaded before this work too.
// A photo never changes under its name (a new photo gets a new name), so browsers keep a copy a
// year. The widths are fixed (config/photo-sizes.json), so the copies cannot fill the disk.
//
// sharp is an optional package: where it could not be installed, the photo itself is sent.
const fs = require('fs');
const path = require('path');
const { UPLOAD_DIR } = require('../config/db');
const { widths: WIDTHS } = require('../config/photo-sizes.json');

let sharp = null;
try {
  sharp = require('sharp');
  // One photo at a time and no memory cache: the server is shared and small
  sharp.concurrency(1);
  sharp.cache(false);
} catch {
  sharp = null;
}

const SIZED_DIR = path.join(UPLOAD_DIR, '.sized');
const PHOTO = /^[A-Za-z0-9][\w-]*\.(jpe?g|png|webp|gif|avif)$/i;
const YEAR = 'public, max-age=31536000, immutable';
// Copies being made, so two requests for the same one make it once
const making = new Map();

const copyPath = (width, file) => path.join(SIZED_DIR, String(width), `${file}.webp`);

function make(original, out, width) {
  if (!making.has(out)) {
    making.set(out, (async () => {
      await fs.promises.mkdir(path.dirname(out), { recursive: true });
      const part = `${out}.${process.pid}.part`;
      try {
        // Turned upright as the camera meant it; its colours kept as they look
        await sharp(original, { failOn: 'none' }).rotate().resize({ width, withoutEnlargement: true })
          .webp({ quality: 74, effort: 4, smartSubsample: true }).toFile(part);
        await fs.promises.rename(part, out);
      } catch (err) {
        fs.promises.unlink(part).catch(() => {});
        throw err;
      }
    })().finally(() => making.delete(out)));
  }
  return making.get(out);
}

// GET /uploads/w/:width/:file
async function sized(req, res) {
  const width = Number(req.params.width);
  const file = req.params.file;
  if (!WIDTHS.includes(width) || !PHOTO.test(file)) return res.status(404).end();
  const original = path.join(UPLOAD_DIR, file);
  if (!fs.existsSync(original)) return res.status(404).end();
  if (!sharp) return res.set('Cache-Control', 'public, max-age=604800').sendFile(original, { dotfiles: 'allow' });
  const out = copyPath(width, file);
  try {
    if (!fs.existsSync(out)) await make(original, out, width);
    return res.set('Cache-Control', YEAR).sendFile(out, { dotfiles: 'allow' });
  } catch (err) {
    // A photo sharp cannot read is sent as it is, and asked for again next time
    console.error(`Could not make a ${width}px copy of ${file}: ${err.message}`);
    return res.set('Cache-Control', 'no-cache').sendFile(original, { dotfiles: 'allow' });
  }
}

// Deletes a photo's copies, when the photo itself is deleted
function removeCopies(file) {
  for (const width of WIDTHS) fs.unlink(copyPath(width, path.basename(file)), () => {});
}

module.exports = { sized, removeCopies, WIDTHS, available: () => !!sharp };
