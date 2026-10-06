/**
 * Connect scripts to Firestore (default) or Mongo (legacy: USE_MONGO=1).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '..', '.env') });

const useFirestore =
  process.env.USE_MONGO !== '1' && process.env.USE_MONGO !== 'true';

if (useFirestore) {
  process.env.USE_FIRESTORE = '1';
  require('../../src/db/installFirestoreMongoose');
}

async function connectDatabase() {
  if (useFirestore) {
    const mongoose = require('mongoose');
    const { connectFirestore } = require('../../src/db/firestore');
    await connectFirestore();
    await mongoose.connect('firestore://local');
    console.log('[db] Connected via Firestore');
    return { driver: 'firestore' };
  }

  const mongoose = require('mongoose');
  if (!process.env.MONGODB_URI) {
    throw new Error('USE_MONGO=1 requires MONGODB_URI');
  }
  await mongoose.connect(process.env.MONGODB_URI, {
    serverSelectionTimeoutMS: 20000
  });
  console.log('[db] Connected via MongoDB:', mongoose.connection.host);
  return { driver: 'mongo' };
}

async function disconnectDatabase() {
  try {
    const mongoose = require('mongoose');
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
    }
  } catch {
    // ignore
  }
}

module.exports = { connectDatabase, disconnectDatabase };
