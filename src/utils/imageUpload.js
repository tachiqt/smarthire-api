const path = require('path');
const fs = require('fs');

const ALLOWED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/jpg',
  'image/pjpeg',
  'image/png',
  'image/x-png',
  'image/gif',
  'image/webp',
  'image/bmp',
  'image/x-ms-bmp',
  'image/tiff',
  'image/tif',
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence',
  'image/avif'
];

const ALLOWED_IMAGE_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.gif',
  '.webp',
  '.bmp',
  '.tif',
  '.tiff',
  '.heic',
  '.heif',
  '.avif'
]);

const HEIC_EXTENSIONS = new Set(['.heic', '.heif']);
const HEIC_MIME_TYPES = new Set([
  'image/heic',
  'image/heif',
  'image/heic-sequence',
  'image/heif-sequence'
]);

function getFileExtension(filename) {
  return path.extname(filename || '').toLowerCase();
}

function isHeicImage(file) {
  if (!file) return false;
  const ext = getFileExtension(file.originalname || file.filename || file.path);
  if (HEIC_EXTENSIONS.has(ext)) return true;
  return HEIC_MIME_TYPES.has(String(file.mimetype || '').toLowerCase());
}

function isAllowedImageFile(file) {
  if (!file) return false;
  const mime = String(file.mimetype || '').toLowerCase();
  if (ALLOWED_IMAGE_MIME_TYPES.includes(mime)) return true;

  const ext = getFileExtension(file.originalname || file.filename || file.path);
  if (ALLOWED_IMAGE_EXTENSIONS.has(ext)) return true;

  // iPhone uploads sometimes arrive as octet-stream
  if (mime === 'application/octet-stream' && HEIC_EXTENSIONS.has(ext)) {
    return true;
  }

  return false;
}

function createImageFileFilter() {
  return (req, file, cb) => {
    if (isAllowedImageFile(file)) {
      cb(null, true);
      return;
    }
    cb(
      new Error(
        'Invalid file type. Allowed images: JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC, HEIF, AVIF.'
      )
    );
  };
}

async function normalizeUploadedImage(file) {
  if (!file?.path || !isHeicImage(file)) return file;

  let heicConvert;
  try {
    heicConvert = require('heic-convert');
  } catch {
    // Allow HEIC storage even if converter is unavailable
    file.mimetype = file.mimetype || 'image/heic';
    return file;
  }

  const inputBuffer = await fs.promises.readFile(file.path);
  const outputBuffer = await heicConvert({
    buffer: inputBuffer,
    format: 'JPEG',
    quality: 0.92
  });

  const parsed = path.parse(file.path);
  const newPath = path.join(parsed.dir, `${parsed.name}.jpg`);
  await fs.promises.writeFile(newPath, Buffer.from(outputBuffer));
  if (newPath !== file.path) {
    await fs.promises.unlink(file.path).catch(() => {});
  }

  file.path = newPath;
  file.filename = path.basename(newPath);
  file.mimetype = 'image/jpeg';
  file.size = outputBuffer.byteLength || outputBuffer.length;
  if (file.originalname) {
    file.originalname = file.originalname.replace(/\.(heic|heif)$/i, '.jpg');
  }
  return file;
}

function normalizeImageUpload() {
  return async (req, res, next) => {
    try {
      if (req.file) {
        await normalizeUploadedImage(req.file);
      }
      next();
    } catch (err) {
      next(err);
    }
  };
}

module.exports = {
  ALLOWED_IMAGE_MIME_TYPES,
  ALLOWED_IMAGE_EXTENSIONS,
  isAllowedImageFile,
  isHeicImage,
  createImageFileFilter,
  normalizeUploadedImage,
  normalizeImageUpload
};
