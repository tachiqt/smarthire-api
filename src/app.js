const path = require('path');
const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const helmet = require('helmet');
const compression = require('compression');
const { isReady: isFirestoreReady } = require('./db/firestore');

function dbReady() {
  try {
    if (isFirestoreReady()) return true;
  } catch {
    // fall through to mongoose check (Jest / MongoMemoryServer)
  }
  try {
    // Unit tests connect via MongoMemoryServer without Firestore ADC.
    // Treat an open mongoose connection as ready so /api is not stuck on 503.
    const mongoose = require('mongoose');
    return mongoose.connection?.readyState === 1;
  } catch {
    return false;
  }
}

const authRoutes = require('./routes/auth.routes');
const userRoutes = require('./routes/user.routes');
const jobRoutes = require('./routes/job.routes');
const companyRoutes = require('./routes/company.routes');
const applicationRoutes = require('./routes/application.routes');
const documentRoutes = require('./routes/document.routes');
const analyticsRoutes = require('./routes/analytics.routes');
const jobMatchingRoutes = require('./routes/job-matching.routes');
const jobCategoryRoutes = require('./routes/job-category.routes');
const careerPathRoutes = require('./routes/career-path.routes');
const bannerRoutes = require('./routes/banner.routes');
const bannerTemplateRoutes = require('./routes/bannerTemplate.routes');
const bannerCategoryRoutes = require('./routes/bannerCategory.routes');
const bannerTagRoutes = require('./routes/bannerTag.routes');
const statsRoutes = require('./routes/stats.routes');
const applicantRankingRoutes = require('./routes/applicantRanking.routes');
const messageRoutes = require('./routes/message.routes');
const conversationRoutes = require('./routes/conversation.routes');
const emailCampaignRoutes = require('./routes/emailCampaign.routes');
const mediaRoutes = require('./routes/media.routes');
const { applyRateLimiting } = require('./middleware/rateLimit.middleware');

function normalizeOrigin(value) {
  if (!value) return value;
  return String(value).trim().replace(/\/$/, '');
}

function getAllowedOrigins() {
  const raw =
    process.env.CORS_ORIGINS ||
    process.env.CLIENT_URL ||
    process.env.FRONTEND_URL ||
    'http://localhost:3000';
  const origins = raw
    .split(',')
    .map(value => normalizeOrigin(value))
    .filter(Boolean);

  // Keep production web reachable even if env was deployed with a stale placeholder.
  [
    'https://smarthire-web-i3gelz4h6a-as.a.run.app',
    'http://localhost:3000',
    'http://127.0.0.1:3000'
  ].forEach(origin => {
    const normalized = normalizeOrigin(origin);
    if (normalized && !origins.includes(normalized)) origins.push(normalized);
  });

  return origins;
}

function getCorsOptions() {
  const origins = getAllowedOrigins();

  return {
    origin(origin, callback) {
      if (!origin) {
        return callback(null, true);
      }
      const normalized = normalizeOrigin(origin);
      if (origins.includes(normalized)) {
        return callback(null, true);
      }
      console.warn('[CORS] Blocked origin:', origin, 'Allowed:', origins);
      // Do not throw — throwing skips ACAO headers and browsers mis-report the failure.
      return callback(null, false);
    },
    credentials: true,
    methods: ['GET', 'HEAD', 'PUT', 'PATCH', 'POST', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Requested-With', 'Accept'],
    optionsSuccessStatus: 204
  };
}

function buildApp(options = {}) {
  const { applyRateLimits = true, enableRequestLogging = false } = options;
  const app = express();
  const corsOptions = getCorsOptions();

  app.set('trust proxy', 1);
  app.use(cors(corsOptions));
  app.options('*', cors(corsOptions));
  // Belt-and-suspenders: always stamp ACAO on allowed origins for every response,
  // including 4xx/5xx JSON from later middleware (browsers otherwise report "CORS").
  app.use((req, res, next) => {
    const origin = normalizeOrigin(req.headers.origin);
    if (origin && getAllowedOrigins().includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      const vary = res.getHeader('Vary');
      if (!vary) {
        res.setHeader('Vary', 'Origin');
      } else if (
        typeof vary === 'string' &&
        !vary
          .split(',')
          .map(part => part.trim().toLowerCase())
          .includes('origin')
      ) {
        res.setHeader('Vary', `${vary}, Origin`);
      }
    }
    next();
  });
  app.use(
    helmet({
      crossOriginResourcePolicy: { policy: 'cross-origin' },
      // Allow Google Sign-In (GSI) popups / postMessage across origins
      crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' }
    })
  );
  app.use(compression());
  if (enableRequestLogging) {
    app.use(morgan('dev'));
  }
  app.use(express.json({ limit: '50mb' }));
  app.use(express.urlencoded({ extended: true, limit: '50mb' }));

  app.get('/', (req, res) => {
    const ready = dbReady();
    res.status(200).json({
      status: ready ? 'ok' : 'degraded',
      message: ready ? 'Server is running' : 'Server is running but database is unavailable',
      database: ready ? 'connected' : 'disconnected'
    });
  });

  app.get('/health', (req, res) => {
    const ready = dbReady();
    res.status(ready ? 200 : 503).json({
      status: ready ? 'ok' : 'degraded',
      database: ready ? 'connected' : 'disconnected'
    });
  });

  app.use('/api', (req, res, next) => {
    if (dbReady()) return next();
    return res.status(503).json({
      message:
        'Database unavailable. Firestore is not connected on this instance yet.',
      database: 'disconnected'
    });
  });

  app.use('/uploads/banners', express.static(path.join('uploads', 'banners')));
  app.use(
    '/uploads/banner-templates',
    express.static(path.join('uploads', 'banner-templates'))
  );
  app.use(
    '/uploads/company-logos',
    express.static(path.join('uploads', 'company-logos'))
  );
  app.use('/uploads/profiles', express.static(path.join('uploads', 'profiles')));

  // Never expose applicant documents / PDS via public static routes
  app.use(['/uploads/documents', '/uploads/pds', '/uploads/sample-resumes'], (req, res) => {
    res.status(403).json({
      message: 'This path is not publicly accessible. Use authenticated document APIs.'
    });
  });

  if (applyRateLimits) {
    applyRateLimiting(app);
  }

  app.use('/api/auth', authRoutes);
  app.use('/api/users', userRoutes);
  app.use('/api/jobs', jobRoutes);
  app.use('/api/companies', companyRoutes);
  app.use('/api/applications', applicationRoutes);
  app.use('/api/documents', documentRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/matching', jobMatchingRoutes);
  app.use('/api/categories', jobCategoryRoutes);
  app.use('/api/career-paths', careerPathRoutes);
  app.use('/api/banners', bannerRoutes);
  app.use('/api/banner-templates', bannerTemplateRoutes);
  app.use('/api/banner-categories', bannerCategoryRoutes);
  app.use('/api/banner-tags', bannerTagRoutes);
  app.use('/api/stats', statsRoutes);
  app.use('/api/rankings', applicantRankingRoutes);
  app.use('/api/messages', messageRoutes);
  app.use('/api/conversations', conversationRoutes);
  app.use('/api/email-campaigns', emailCampaignRoutes);
  app.use('/api/media', mediaRoutes);

  app.use((err, req, res, next) => {
    if (err && err.message === 'Not allowed by CORS') {
      return res.status(403).json({ message: 'CORS origin not allowed' });
    }
    console.error(err.stack);
    res.status(500).json({
      message: 'Something went wrong!',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  return app;
}

module.exports = { buildApp, getCorsOptions, getAllowedOrigins };
