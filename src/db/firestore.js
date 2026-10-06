/**
 * Firestore bootstrap for SmartHire (same GCP project as Cloud Run).
 */
const { initializeApp, getApps, applicationDefault } = require('firebase-admin/app');
const {
  getFirestore,
  FieldValue,
  Timestamp
} = require('firebase-admin/firestore');

const PROJECT_ID =
  process.env.GCLOUD_PROJECT ||
  process.env.GOOGLE_CLOUD_PROJECT ||
  process.env.FIREBASE_PROJECT_ID ||
  'project-0c52cd6b-9a55-42dd-a1c';

let db = null;
let ready = false;
let lastError = null;

function getDb() {
  if (!db) {
    throw new Error('Firestore not initialized. Call connectFirestore() first.');
  }
  return db;
}

function isReady() {
  return ready;
}

function getLastError() {
  return lastError;
}

async function connectFirestore() {
  try {
    if (!getApps().length) {
      const config = { projectId: PROJECT_ID };
      // On Cloud Run, ADC is automatic. Locally, prefer gcloud user credentials if ADC missing.
      try {
        config.credential = applicationDefault();
      } catch {
        // Cloud Run / metadata server will still work without explicit credential.
      }
      initializeApp(config);
    }

    db = getFirestore();
    try {
      db.settings({ ignoreUndefinedProperties: true });
    } catch {
      // settings may only be called once per app
    }

    await db.collection('_health').doc('ping').set(
      { at: FieldValue.serverTimestamp() },
      { merge: true }
    );

    ready = true;
    lastError = null;
    console.log(`Firestore connected (project=${PROJECT_ID})`);
    return db;
  } catch (err) {
    ready = false;
    lastError = err;
    throw err;
  }
}

module.exports = {
  connectFirestore,
  getDb,
  isReady,
  getLastError,
  PROJECT_ID,
  FieldValue,
  Timestamp
};
