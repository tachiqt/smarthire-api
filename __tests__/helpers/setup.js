/**
 * Jest DB harness.
 *
 * Default: MongoMemoryServer + real mongoose (fast, no GCP credentials).
 * Optional: USE_FIRESTORE=1 connects the Firestore ODM (needs ADC / gcloud auth).
 *
 * App /api routes gate on dbReady(); that accepts either Firestore ready or
 * mongoose.connection.readyState === 1 so both modes work.
 */
const jwt = require('jsonwebtoken');

let mongo;
let driver = 'mongo-memory';

function useFirestore() {
  return (
    process.env.USE_FIRESTORE === '1' ||
    process.env.USE_FIRESTORE === 'true' ||
    process.env.JEST_USE_FIRESTORE === '1'
  );
}

async function connectTestDb() {
  process.env.JWT_SECRET =
    process.env.JWT_SECRET || 'test-jwt-secret-for-defensive-suite';
  process.env.NODE_ENV = 'test';
  process.env.RATE_LIMIT_ENABLED =
    process.env.RATE_LIMIT_ENABLED != null
      ? process.env.RATE_LIMIT_ENABLED
      : 'true';
  process.env.RATE_LIMIT_AUTH_WINDOW_MS =
    process.env.RATE_LIMIT_AUTH_WINDOW_MS || '60000';
  process.env.RATE_LIMIT_AUTH_MAX = process.env.RATE_LIMIT_AUTH_MAX || '5';

  if (useFirestore()) {
    process.env.USE_FIRESTORE = '1';
    // Must patch mongoose before any model import in the suite.
    require('../../src/db/installFirestoreMongoose');
    const mongoose = require('mongoose');
    const { connectFirestore } = require('../../src/db/firestore');
    await connectFirestore();
    await mongoose.connect('firestore://local');
    driver = 'firestore';
    return { driver };
  }

  const mongoose = require('mongoose');
  const { MongoMemoryServer } = require('mongodb-memory-server');
  mongo = await MongoMemoryServer.create();
  const uri = mongo.getUri();
  process.env.MONGODB_URI = uri;
  await mongoose.connect(uri);
  driver = 'mongo-memory';
  return { driver };
}

async function disconnectTestDb() {
  const mongoose = require('mongoose');
  if (mongoose.connection.readyState !== 0) {
    await mongoose.disconnect();
  }
  if (mongo) {
    await mongo.stop();
    mongo = null;
  }
}

async function clearCollections() {
  const mongoose = require('mongoose');
  if (driver === 'firestore') {
    // Avoid wiping shared Firestore in CI/local by default.
    // Role/flow tests that need isolation should use unique emails / TAG prefixes.
    const collections = mongoose.connection.collections || {};
    for (const key of Object.keys(collections)) {
      try {
        await collections[key].deleteMany({});
      } catch {
        // ignore missing native collection helpers
      }
    }
    return;
  }

  const collections = mongoose.connection.collections;
  for (const key of Object.keys(collections)) {
    await collections[key].deleteMany({});
  }
}

function authHeader(user) {
  const token = jwt.sign(
    { userId: user._id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: '1h' }
  );
  return { Authorization: `Bearer ${token}`, token };
}

module.exports = {
  connectTestDb,
  disconnectTestDb,
  clearCollections,
  authHeader,
  useFirestore
};
