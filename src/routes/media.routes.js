const express = require('express');
const router = express.Router();
const {
  isR2Enabled,
  streamToResponse,
  toObjectKey
} = require('../utils/r2Storage');

/** Public marketing folders only — never documents / PDS / verification. */
const ALLOWED_PREFIXES = [
  'profiles/',
  'banners/',
  'banner-templates/',
  'company-logos/'
];

/**
 * GET /api/media/*
 * Streams a GCS object for public marketing prefixes.
 * Example: /api/media/profiles/profile-123.jpg
 */
router.get('*', async (req, res) => {
  try {
    if (!isR2Enabled()) {
      return res.status(404).json({ message: 'Media not available' });
    }

    const key = String(req.path || '')
      .replace(/^\/+/, '')
      .replace(/\\/g, '/');

    if (!key || key.includes('..')) {
      return res.status(400).json({ message: 'Invalid media path' });
    }

    const allowed = ALLOWED_PREFIXES.some(p => key.startsWith(p));
    if (!allowed) {
      return res.status(403).json({ message: 'Not authorized to access this media' });
    }

    const objectKey = toObjectKey(key) || key;
    await streamToResponse(objectKey, res, { disposition: 'inline' });
  } catch (err) {
    console.error('Media stream error:', err.message);
    if (!res.headersSent) {
      res.status(404).json({ message: 'File not found' });
    }
  }
});

module.exports = router;
