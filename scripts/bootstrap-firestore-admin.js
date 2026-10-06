/**
 * Wipe all Firestore app data, then create a single admin account.
 *
 * Usage:
 *   USE_FIRESTORE=1 node scripts/bootstrap-firestore-admin.js
 *
 * Env overrides:
 *   BOOTSTRAP_ADMIN_EMAIL
 *   BOOTSTRAP_ADMIN_PASSWORD  (optional — generated if omitted)
 */
const crypto = require('crypto');
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const { getDb } = require('../src/db/firestore');
const User = require('../src/models/user.model');

const ADMIN_EMAIL = (
  process.env.BOOTSTRAP_ADMIN_EMAIL || 'smarthub_peso@gmail.com'
)
  .trim()
  .toLowerCase();

const KEEP_COLLECTIONS = new Set(['_health']);

function generatePassword() {
  if (process.env.BOOTSTRAP_ADMIN_PASSWORD) {
    return process.env.BOOTSTRAP_ADMIN_PASSWORD;
  }
  // 16 chars: letters + digits + symbols (avoid ambiguous chars)
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';
  const bytes = crypto.randomBytes(16);
  let password = '';
  for (let i = 0; i < 16; i += 1) {
    password += alphabet[bytes[i] % alphabet.length];
  }
  // Ensure at least one letter and one number for validation rules
  if (!/[A-Za-z]/.test(password)) password = `A${password.slice(1)}`;
  if (!/\d/.test(password)) password = `${password.slice(0, -1)}7`;
  return password;
}

async function wipeAllCollections() {
  const db = getDb();
  const collections = await db.listCollections();
  let deleted = 0;

  for (const col of collections) {
    if (KEEP_COLLECTIONS.has(col.id)) continue;
    console.log(`Wiping collection: ${col.id}`);
    const snap = await col.get();
    if (snap.empty) continue;

    let batch = db.batch();
    let n = 0;
    for (const doc of snap.docs) {
      batch.delete(doc.ref);
      n += 1;
      deleted += 1;
      if (n >= 400) {
        await batch.commit();
        batch = db.batch();
        n = 0;
      }
    }
    if (n) await batch.commit();
  }

  console.log(`Deleted ${deleted} document(s).`);
}

async function main() {
  process.env.USE_FIRESTORE = '1';
  await connectDatabase();

  await wipeAllCollections();

  const password = generatePassword();
  const admin = new User({
    email: ADMIN_EMAIL,
    password,
    role: 'admin',
    firstName: 'PESO',
    lastName: 'Admin',
    isVerified: true,
    isActive: true,
    authProvider: 'local'
  });
  await admin.save();

  console.log('');
  console.log('=== Admin account ready ===');
  console.log(`Email:    ${ADMIN_EMAIL}`);
  console.log(`Password: ${password}`);
  console.log(`User id:  ${admin._id}`);
  console.log('===========================');
  console.log('Save this password — it will not be shown again.');

  await disconnectDatabase();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
