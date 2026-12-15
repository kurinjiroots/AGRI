const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const multer = require('multer');
const { UPLOAD_DIR } = require('../config/db');

const IMAGE_TYPES = { 'image/jpeg': '.jpg', 'image/png': '.png', 'image/webp': '.webp' };

const upload = multer({
  storage: multer.diskStorage({
    destination: UPLOAD_DIR,
    filename: (req, file, cb) => cb(null, crypto.randomBytes(12).toString('hex') + IMAGE_TYPES[file.mimetype]),
  }),
  limits: { fileSize: 4 * 1024 * 1024 },
  fileFilter: (req, file, cb) => (IMAGE_TYPES[file.mimetype] ? cb(null, true) : cb(new Error('type'))),
});

// Upload problems are reported as a normal validation error instead of a 500
const uploadImage = (req, res, next) => upload.single('image')(req, res, (err) => {
  if (err) {
    const message = err.code === 'LIMIT_FILE_SIZE' ? 'Image must be under 4 MB' : 'Image must be a JPG, PNG or WebP file';
    return res.status(422).json({ error: message, errors: { image: message } });
  }
  next();
});

// A product's photos: any number up to MAX_PHOTOS, in the field "images"
const MAX_PHOTOS = 8;
const uploadImages = (req, res, next) => upload.array('images', MAX_PHOTOS)(req, res, (err) => {
  if (err) {
    let message = 'Photos must be JPG, PNG or WebP files';
    if (err.code === 'LIMIT_FILE_SIZE') message = 'Each photo must be under 4 MB';
    if (err.code === 'LIMIT_UNEXPECTED_FILE') message = `A product can have up to ${MAX_PHOTOS} photos`;
    return res.status(422).json({ error: message, errors: { images: message } });
  }
  next();
});

// Deletes a photo, and the smaller copies made of it for pages
const removeImage = (name) => {
  if (!name) return;
  fs.unlink(path.join(UPLOAD_DIR, path.basename(name)), () => {});
  require('../services/photoSizes').removeCopies(name);
};

module.exports = { uploadImage, uploadImages, MAX_PHOTOS, removeImage };
