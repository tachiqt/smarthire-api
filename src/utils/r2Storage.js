/**
 * Object storage for uploads — Google Cloud Storage.
 *
 * Enabled when GCS_BUCKET is set. Cloud Run uses Application Default
 * Credentials (runtime service account). Locally, use
 * `gcloud auth application-default login` or GOOGLE_APPLICATION_CREDENTIALS.
 *
 * Stored refs: gcs:<object-key>
 * Legacy r2: refs are still recognized for reads.
 * When GCS_BUCKET is unset, helpers no-op / fall back to local disk.
 */
const fs = require('fs');
const path = require('path');
const { Storage } = require('@google-cloud/storage');

const GCS_PREFIX = 'gcs:';
const R2_PREFIX = 'r2:';

const BARE_OBJECT_PREFIX =
  /^(profiles|banners|banner-templates|company-logos|documents|pds|verification-documents)\//i;

let storageClient = null;

function isR2Enabled() {
  return !!process.env.GCS_BUCKET;
}

function getStorage() {
  if (!isR2Enabled()) {
    throw new Error('GCS is not configured');
  }
  if (!storageClient) {
    storageClient = new Storage();
  }
  return storageClient;
}

function getBucket() {
  return getStorage().bucket(process.env.GCS_BUCKET);
}

function publicBase() {
  return (process.env.GCS_PUBLIC_URL || '').replace(/\/$/, '');
}

function isR2Key(value) {
  if (!value || typeof value !== 'string') return false;
  if (value.startsWith(GCS_PREFIX) || value.startsWith(R2_PREFIX)) return true;
  if (value.startsWith('gs://')) return true;
  const base = publicBase();
  if (base && value.startsWith(base + '/')) return true;
  if (BARE_OBJECT_PREFIX.test(value)) return true;
  return false;
}

function toObjectKey(value) {
  if (!value) return null;
  if (value.startsWith(GCS_PREFIX)) return value.slice(GCS_PREFIX.length);
  if (value.startsWith(R2_PREFIX)) return value.slice(R2_PREFIX.length);
  const gsMatch = String(value).match(/^gs:\/\/[^/]+\/(.+)$/);
  if (gsMatch) return gsMatch[1];
  const base = publicBase();
  if (base && value.startsWith(base + '/')) {
    return value.slice(base.length + 1);
  }
  if (
    !value.includes('\\') &&
    !value.startsWith('uploads/') &&
    !/^https?:\/\//i.test(value)
  ) {
    return value.replace(/^\/+/, '');
  }
  return null;
}

function publicUrlForKey(key) {
  const base = publicBase();
  if (!base) return null;
  return `${base}/${key.replace(/^\/+/, '')}`;
}

/** Value stored in MongoDB */
function storageRefForKey(key) {
  const pub = publicUrlForKey(key);
  return pub || `${GCS_PREFIX}${key}`;
}

function buildObjectKey(folder, filename) {
  const cleanFolder = String(folder || 'misc')
    .replace(/^\/+|\/+$/g, '')
    .replace(/\\/g, '/');
  const cleanName = String(filename || `file-${Date.now()}`).replace(/^\/+/, '');
  return `${cleanFolder}/${cleanName}`;
}

function fileFor(keyOrRef) {
  const key = toObjectKey(keyOrRef) || keyOrRef;
  return getBucket().file(key);
}

async function uploadLocalFile({ localPath, key, contentType, metadata }) {
  await getBucket().upload(localPath, {
    destination: key,
    resumable: false,
    metadata: {
      contentType: contentType || undefined,
      metadata: metadata || undefined
    }
  });
  return {
    key,
    storageRef: storageRefForKey(key),
    publicUrl: publicUrlForKey(key)
  };
}

async function uploadBuffer({ buffer, key, contentType, metadata }) {
  await fileFor(key).save(buffer, {
    resumable: false,
    contentType: contentType || undefined,
    metadata: metadata || undefined
  });
  return {
    key,
    storageRef: storageRefForKey(key),
    publicUrl: publicUrlForKey(key)
  };
}

async function getObject(keyOrRef) {
  const file = fileFor(keyOrRef);
  const [metadata] = await file.getMetadata();
  return { file, metadata, Key: toObjectKey(keyOrRef) || keyOrRef };
}

async function getObjectBuffer(keyOrRef) {
  const [buf] = await fileFor(keyOrRef).download();
  if (!buf || !buf.length) {
    throw new Error(`GCS object empty: ${keyOrRef}`);
  }
  return buf;
}

async function streamToResponse(
  keyOrRef,
  res,
  { contentType, filename, disposition = 'inline' } = {}
) {
  const key = toObjectKey(keyOrRef) || keyOrRef;
  const file = getBucket().file(key);
  const [exists] = await file.exists();
  if (!exists) {
    throw new Error('GCS object not found');
  }
  const [metadata] = await file.getMetadata();
  const type = contentType || metadata.contentType || 'application/octet-stream';
  res.setHeader('Content-Type', type);
  if (metadata.size != null) {
    res.setHeader('Content-Length', String(metadata.size));
  }
  if (filename) {
    res.setHeader(
      'Content-Disposition',
      `${disposition}; filename="${String(filename).replace(/"/g, '')}"`
    );
  }
  file
    .createReadStream()
    .on('error', err => {
      console.error('GCS stream error:', err.message);
      if (!res.headersSent) {
        res.status(404).json({ message: 'File not found' });
      } else {
        res.end();
      }
    })
    .pipe(res);
}

async function getSignedDownloadUrl(keyOrRef, expiresIn = 3600) {
  const file = fileFor(keyOrRef);
  const [url] = await file.getSignedUrl({
    version: 'v4',
    action: 'read',
    expires: Date.now() + expiresIn * 1000
  });
  return url;
}

async function deleteObject(keyOrRef) {
  const key = toObjectKey(keyOrRef);
  if (!key) return false;
  try {
    await getBucket().file(key).delete({ ignoreNotFound: true });
    return true;
  } catch (err) {
    console.warn('GCS delete failed:', err.message);
    return false;
  }
}

async function objectExists(keyOrRef) {
  const key = toObjectKey(keyOrRef);
  if (!key) return false;
  try {
    const [exists] = await getBucket().file(key).exists();
    return exists;
  } catch {
    return false;
  }
}

/**
 * After multer disk upload: push to GCS when enabled.
 * Sets req.file.storageRef (save this to DB).
 * Keeps local path for PDF parsing pipelines.
 */
function persistMulterFileToR2(folder) {
  return async (req, res, next) => {
    try {
      if (!req.file) return next();

      if (!isR2Enabled()) {
        // Local/dev fallback: keep disk path relative for /uploads serving
        const relative = String(req.file.path || '')
          .replace(/\\/g, '/')
          .replace(/^.*?uploads\//, 'uploads/');
        req.file.storedUrl = relative.startsWith('uploads/')
          ? `/${relative}`
          : req.file.path;
        return next();
      }

      const key = buildObjectKey(folder, req.file.filename);
      const uploaded = await uploadLocalFile({
        localPath: req.file.path,
        key,
        contentType: req.file.mimetype
      });

      req.file.r2Key = uploaded.key;
      req.file.storageRef = uploaded.storageRef;
      req.file.publicUrl = uploaded.publicUrl;
      req.file.storedUrl = uploaded.storageRef;

      // Keep local disk for document/PDS parsers; remove ephemeral copies for images.
      const keepLocal = /^(documents|pds|verification-documents)$/i.test(
        String(folder || '')
      );
      if (!keepLocal) {
        try {
          if (req.file.path && fs.existsSync(req.file.path)) {
            fs.unlinkSync(req.file.path);
          }
        } catch {
          // ignore cleanup errors
        }
      }

      console.log(`✅ Uploaded to GCS: ${uploaded.key}`);
      next();
    } catch (err) {
      console.error('GCS upload failed:', err.message);
      return res.status(500).json({
        message: 'Failed to store uploaded file',
        error: err.message
      });
    }
  };
}

function resolveStoredUrl(file) {
  if (!file) return null;
  return file.storedUrl || file.storageRef || file.path || file.filename;
}

async function deleteStoredFile(ref) {
  if (!ref || typeof ref !== 'string') return;

  if (isR2Enabled() && isR2Key(ref)) {
    await deleteObject(ref);
  }

  const relative = ref
    .replace(/^gcs:/, '')
    .replace(/^r2:/, '')
    .replace(/^\/+/, '')
    .replace(/\\/g, '/');
  const candidates = [
    path.resolve(process.cwd(), relative),
    path.resolve(process.cwd(), ref.replace(/^\/+/, '').replace(/\\/g, '/'))
  ];
  const uploadsRoot = path.resolve(process.cwd(), 'uploads');
  for (const abs of candidates) {
    if (abs.startsWith(uploadsRoot) && fs.existsSync(abs)) {
      try {
        fs.unlinkSync(abs);
      } catch (err) {
        console.warn('Local delete failed:', err.message);
      }
      break;
    }
  }
}

module.exports = {
  R2_PREFIX,
  GCS_PREFIX,
  isR2Enabled,
  isR2Key,
  toObjectKey,
  buildObjectKey,
  storageRefForKey,
  publicUrlForKey,
  uploadLocalFile,
  uploadBuffer,
  getObject,
  getObjectBuffer,
  streamToResponse,
  getSignedDownloadUrl,
  deleteObject,
  deleteStoredFile,
  objectExists,
  persistMulterFileToR2,
  resolveStoredUrl
};
