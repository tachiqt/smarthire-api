const rateLimit = require('express-rate-limit');
const { RedisStore } = require('rate-limit-redis');
const jwt = require('jsonwebtoken');
const config = require('../config/rateLimit.config');
const { getRedisClient, isRedisReady } = require('../utils/redisClient');

const AUTH_SENSITIVE_PATHS = new Set([
  '/login',
  '/register',
  '/google',
  '/forgot-password',
  '/reset-password',
  '/resend-verification'
]);

function decodeUserIdFromRequest(req) {
  if (req.user?._id) {
    return String(req.user._id);
  }

  const header = req.header('Authorization');
  // Prefer Bearer for rate-limit identity; query token only on document file paths
  let token = header?.replace(/^Bearer\s+/i, '') || '';
  if (
    !token &&
    typeof req.query.access_token === 'string' &&
    /\/documents\/[^/]+\/file/.test(req.originalUrl || req.url || '')
  ) {
    token = req.query.access_token;
  }

  if (!token || !process.env.JWT_SECRET) {
    return null;
  }

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    return decoded.userId ? String(decoded.userId) : null;
  } catch {
    return null;
  }
}

function ipKey(req) {
  return `ip:${req.ip}`;
}

function userOrIpKey(req) {
  const userId = decodeUserIdFromRequest(req);
  return userId ? `user:${userId}` : ipKey(req);
}

function buildStore(name) {
  const client = getRedisClient();
  if (!client || !isRedisReady()) {
    return undefined;
  }

  return new RedisStore({
    sendCommand: (...args) => client.sendCommand(args),
    prefix: `rl:${name}:`
  });
}

function rateLimitHandler(req, res, _next, options) {
  const resetTime = req.rateLimit?.resetTime;
  const retryAfterSeconds = resetTime
    ? Math.max(Math.ceil((resetTime.getTime() - Date.now()) / 1000), 1)
    : Math.ceil(options.windowMs / 1000);

  res.status(429).json({
    message: 'Too many requests. Please try again later.',
    retryAfterSeconds
  });
}

function createLimiter({ name, max, windowMs, keyGenerator = userOrIpKey, skip }) {
  return rateLimit({
    windowMs,
    max,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator,
    validate: { keyGeneratorIpFallback: false },
    skip: req => {
      if (!config.enabled) return true;
      if (typeof skip === 'function' && skip(req)) return true;
      return false;
    },
    handler: rateLimitHandler,
    store: buildStore(name)
  });
}

function getRelativePath(req) {
  if (req.baseUrl && req.originalUrl.startsWith(req.baseUrl)) {
    const relative = req.originalUrl.slice(req.baseUrl.length).split('?')[0];
    return relative || '/';
  }
  return req.path;
}

function limitMethods(limiter, methods = ['POST']) {
  const allowed = new Set(methods.map(m => m.toUpperCase()));
  return (req, res, next) => {
    if (!config.enabled) return next();
    if (!allowed.has(req.method)) return next();
    return limiter(req, res, next);
  };
}

function isDocumentAiRoute(req) {
  const path = getRelativePath(req);
  if (req.method !== 'POST') return false;
  if (path === '/') return true;
  return /^\/(parse-pds\/|generate-resume|generate-resume-variants|optimize-resume-for-job|resume\/[^/]+\/reprocess)/.test(
    path
  );
}

function isUploadRoute(req) {
  if (req.method !== 'POST') return false;
  const path = getRelativePath(req);

  if (req.baseUrl === '/api/documents' && path === '/') return true;
  if (req.baseUrl === '/api/banners' && /^\/upload(-image)?$/.test(path)) {
    return true;
  }
  if (req.baseUrl === '/api/banner-templates' && path === '/upload-preview') {
    return true;
  }
  if (
    req.baseUrl === '/api/users' &&
    (path === '/profile/picture' || path === '/profile/pds')
  ) {
    return true;
  }
  if (
    req.baseUrl === '/api/companies' &&
    (/\/logo$/.test(path) || path === '/upload-verification-document')
  ) {
    return true;
  }

  return false;
}

function applyRateLimiting(app) {
  const globalApiLimiter = createLimiter({
    name: 'global',
    max: config.global.max,
    windowMs: config.global.windowMs,
    keyGenerator: userOrIpKey
  });

  const authSensitiveLimiter = createLimiter({
    name: 'auth',
    max: config.auth.max,
    windowMs: config.auth.windowMs,
    keyGenerator: ipKey
  });

  const aiLimiter = createLimiter({
    name: 'ai',
    max: config.ai.max,
    windowMs: config.ai.windowMs,
    keyGenerator: userOrIpKey
  });

  const uploadLimiter = createLimiter({
    name: 'upload',
    max: config.upload.max,
    windowMs: config.upload.windowMs,
    keyGenerator: userOrIpKey
  });

  const emailSendLimiter = createLimiter({
    name: 'email',
    max: config.email.max,
    windowMs: config.email.windowMs,
    keyGenerator: userOrIpKey
  });

  const authSensitiveGate = (req, res, next) => {
    if (!config.enabled) return next();
    if (req.method !== 'POST') return next();
    const path = getRelativePath(req);
    if (!AUTH_SENSITIVE_PATHS.has(path)) return next();
    return authSensitiveLimiter(req, res, next);
  };

  const emailSendGate = (req, res, next) => {
    if (!config.enabled) return next();
    if (req.method !== 'POST') return next();
    const path = getRelativePath(req);
    if (path === '/test' || /\/send$/.test(path)) {
      return emailSendLimiter(req, res, next);
    }
    return next();
  };

  const documentAiGate = (req, res, next) => {
    if (!config.enabled) return next();
    if (!isDocumentAiRoute(req)) return next();
    return aiLimiter(req, res, next);
  };

  const uploadGate = (req, res, next) => {
    if (!config.enabled) return next();
    if (!isUploadRoute(req)) return next();
    return uploadLimiter(req, res, next);
  };

  app.use('/api', globalApiLimiter);

  app.use('/api/auth', authSensitiveGate);

  // Success prediction reads are GET-only; use global limiter (not the AI upload budget).
  app.use('/api/career-paths', aiLimiter);
  app.use('/api/documents', documentAiGate);

  app.use('/api/jobs/recommendations', limitMethods(aiLimiter, ['POST']));
  app.use('/api/rankings', limitMethods(aiLimiter, ['POST']));

  app.use('/api/documents', uploadGate);
  app.use('/api/banners', uploadGate);
  app.use('/api/banner-templates', uploadGate);
  app.use('/api/users', uploadGate);
  app.use('/api/companies', uploadGate);

  app.use('/api/email-campaigns', emailSendGate);

  if (config.enabled) {
    const store = isRedisReady() ? 'redis' : 'memory';
    console.log(`[rate-limit] Enabled (${store} store): global, auth, ai, upload, email`);
  } else {
    console.log('[rate-limit] Disabled via RATE_LIMIT_ENABLED');
  }
}

module.exports = {
  applyRateLimiting,
  limitMethods
};
