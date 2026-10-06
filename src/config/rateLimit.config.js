function readBool(value, defaultValue) {
  if (value === undefined || value === null || value === '') {
    return defaultValue;
  }
  const normalized = String(value).trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(normalized)) return true;
  if (['0', 'false', 'no', 'off'].includes(normalized)) return false;
  return defaultValue;
}

function readInt(value, defaultValue) {
  const parsed = parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

const config = {
  enabled: readBool(process.env.RATE_LIMIT_ENABLED, true),
  global: {
    max: readInt(process.env.RATE_LIMIT_GLOBAL_MAX, 200),
    windowMs: readInt(process.env.RATE_LIMIT_GLOBAL_WINDOW_MS, 15 * 60 * 1000)
  },
  auth: {
    max: readInt(process.env.RATE_LIMIT_AUTH_MAX, 10),
    windowMs: readInt(process.env.RATE_LIMIT_AUTH_WINDOW_MS, 15 * 60 * 1000)
  },
  ai: {
    max: readInt(process.env.RATE_LIMIT_AI_MAX, 20),
    windowMs: readInt(process.env.RATE_LIMIT_AI_WINDOW_MS, 60 * 60 * 1000)
  },
  upload: {
    max: readInt(process.env.RATE_LIMIT_UPLOAD_MAX, 30),
    windowMs: readInt(process.env.RATE_LIMIT_UPLOAD_WINDOW_MS, 60 * 60 * 1000)
  },
  email: {
    max: readInt(process.env.RATE_LIMIT_EMAIL_MAX, 5),
    windowMs: readInt(process.env.RATE_LIMIT_EMAIL_WINDOW_MS, 60 * 60 * 1000)
  }
};

module.exports = config;
