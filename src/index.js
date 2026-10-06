const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

// Use Firestore instead of MongoDB (must load before models/routes).
require('./db/installFirestoreMongoose');

const mongoose = require('mongoose');
const schedulerService = require('./services/scheduler.service');
const { initRedis } = require('./utils/redisClient');
const { buildApp } = require('./app');
const { ensureDefaultJobCategories } = require('./services/jobCategory.bootstrap');
const { connectFirestore, isReady, getLastError } = require('./db/firestore');

let bootstrapStarted = false;

async function bootstrapAfterDb() {
  if (bootstrapStarted) return;
  bootstrapStarted = true;
  try {
    await ensureDefaultJobCategories();
    schedulerService.initialize();
    await initRedis();
    console.log('Post-DB bootstrap complete');
  } catch (err) {
    bootstrapStarted = false;
    console.error('Post-DB bootstrap failed:', err);
  }
}

async function connectDB(retries = Number(process.env.FIRESTORE_CONNECT_RETRIES || 5)) {
  let attempt = 0;
  let delayMs = 1500;
  while (attempt < retries) {
    attempt += 1;
    try {
      await connectFirestore();
      await mongoose.connect('firestore://local');
      return true;
    } catch (error) {
      console.error(
        `Firestore connection error (attempt ${attempt}/${retries}):`,
        error.message || error
      );
      if (attempt >= retries) throw error;
      await new Promise(resolve => setTimeout(resolve, delayMs));
      delayMs = Math.min(delayMs * 1.5, 10000);
    }
  }
  return false;
}

function startBackgroundDbRetry() {
  const retryMs = Number(process.env.FIRESTORE_RETRY_INTERVAL_MS || 15000);
  setInterval(() => {
    if (isReady()) return;
    connectDB(2)
      .then(() => bootstrapAfterDb())
      .catch(retryErr => {
        console.error('Firestore retry failed:', retryErr.message || retryErr);
        if (getLastError()) console.error(getLastError());
      });
  }, retryMs);
}

async function start() {
  const app = buildApp({
    applyRateLimits: true,
    enableRequestLogging: true
  });

  const PORT = process.env.PORT || 5000;

  // Connect Firestore BEFORE accepting traffic so Cloud Run cold starts
  // don't serve /api 503s while the DB handshake is still in flight.
  try {
    await connectDB();
    await bootstrapAfterDb();
  } catch (err) {
    console.error(
      'Firestore unavailable at startup — listening anyway; /api returns 503 until retry succeeds.',
      err.message || err
    );
    startBackgroundDbRetry();
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(
      `Server is running on port ${PORT} (database=${isReady() ? 'connected' : 'disconnected'})`
    );
  });
}

process.on('SIGINT', async () => {
  try {
    await mongoose.connection.close();
    console.log('Firestore client closed through app termination');
    process.exit(0);
  } catch (err) {
    console.error('Error during shutdown:', err);
    process.exit(1);
  }
});

process.on('unhandledRejection', err => {
  console.error('Unhandled Promise Rejection:', err);
});

start().catch(err => {
  console.error('Failed to start application:', err);
  process.exit(1);
});
