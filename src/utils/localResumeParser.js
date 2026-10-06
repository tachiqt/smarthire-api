/**
 * File text extraction only (PDF / DOCX) for feeding the LLM.
 * Supports local disk paths and Cloudflare R2 refs (`r2:…`).
 * Does not build ATS sections — that is AI-only.
 */
const fs = require('fs');
const path = require('path');
const pdf = require('pdf-parse');
const mammoth = require('mammoth');
const {
  isR2Enabled,
  isR2Key,
  toObjectKey,
  getObjectBuffer
} = require('./r2Storage');

async function extractTextFromBuffer(buffer, extHint = '') {
  const ext = String(extHint || '').toLowerCase();
  if (ext === '.pdf' || ext === 'pdf' || !ext) {
    try {
      const data = await pdf(buffer);
      const text = (data.text || '').replace(/\r/g, '');
      if (text.trim().length >= 20 || ext === '.pdf' || ext === 'pdf') {
        return text;
      }
    } catch (err) {
      if (ext === '.pdf' || ext === 'pdf') throw err;
    }
  }
  if (ext === '.docx' || ext === '.doc' || ext === 'docx' || ext === 'doc') {
    const result = await mammoth.extractRawText({ buffer });
    return (result.value || '').replace(/\r/g, '');
  }
  // Last resort: try PDF then DOCX
  try {
    const data = await pdf(buffer);
    return (data.text || '').replace(/\r/g, '');
  } catch {
    try {
      const result = await mammoth.extractRawText({ buffer });
      return (result.value || '').replace(/\r/g, '');
    } catch {
      throw new Error(`Unsupported resume file type: ${ext || 'unknown'}`);
    }
  }
}

async function extractTextFromLocalPath(filePath) {
  const absolute = path.isAbsolute(filePath)
    ? filePath
    : path.join(process.cwd(), filePath);
  if (!fs.existsSync(absolute)) {
    throw new Error(`Resume file not found: ${absolute}`);
  }
  const ext = path.extname(absolute).toLowerCase();
  const buffer = fs.readFileSync(absolute);
  return extractTextFromBuffer(buffer, ext);
}

/**
 * @param {string} filePath - Local path, uploads/…, or r2:documents/…
 * @param {{ localPath?: string }} [options] - Prefer a still-on-disk multer path
 */
async function extractTextFromFile(filePath, options = {}) {
  const localOverride = options.localPath;
  if (localOverride && fs.existsSync(localOverride)) {
    console.log(`📄 Extracting resume text from local upload: ${localOverride}`);
    return extractTextFromLocalPath(localOverride);
  }

  if (!filePath || typeof filePath !== 'string') {
    throw new Error('Resume file path is missing');
  }

  // GCS (or legacy r2:) storage ref
  if (isR2Key(filePath) || filePath.startsWith('r2:') || filePath.startsWith('gcs:')) {
    if (!isR2Enabled()) {
      throw new Error(
        'Resume is stored in object storage but GCS_BUCKET is not configured'
      );
    }
    const key =
      toObjectKey(filePath) || filePath.replace(/^(gcs:|r2:)/, '');
    console.log(`☁️  Fetching resume from GCS: ${key}`);
    const buffer = await getObjectBuffer(filePath);
    const ext = path.extname(key).toLowerCase();
    return extractTextFromBuffer(buffer, ext);
  }

  // Absolute http(s) — rare; not supported for binary parse here
  if (/^https?:\/\//i.test(filePath)) {
    throw new Error(
      'Cannot parse resume from public URL; use gcs: storage or a local path'
    );
  }

  return extractTextFromLocalPath(filePath);
}

module.exports = {
  extractTextFromFile,
  extractTextFromBuffer
};
