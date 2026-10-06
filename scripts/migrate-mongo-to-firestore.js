/**
 * One-time MongoDB → Firestore migration.
 *
 * Usage:
 *   node scripts/migrate-mongo-to-firestore.js
 *   node scripts/migrate-mongo-to-firestore.js --uri="mongodb+srv://..."
 *   node scripts/migrate-mongo-to-firestore.js --dry-run
 *   node scripts/migrate-mongo-to-firestore.js --only=users,jobs,applications
 *
 * Requires a reachable MongoDB (Atlas restore, local mongod, or mongodump host).
 */
const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });

const { MongoClient, ObjectId } = require('mongodb');
const { connectFirestore, getDb, Timestamp } = require('../src/db/firestore');

const SKIP_COLLECTIONS = new Set(['system.profile', 'system.indexes', 'system.version']);

function parseArgs() {
  const args = process.argv.slice(2);
  const opts = {
    dryRun: false,
    only: null,
    uri: process.env.MONGODB_URI || process.env.MONGO_SOURCE_URI || null,
    batchSize: Number(process.env.MIGRATE_BATCH_SIZE || 400)
  };
  args.forEach(arg => {
    if (arg === '--dry-run') opts.dryRun = true;
    else if (arg.startsWith('--uri=')) opts.uri = arg.slice(6);
    else if (arg.startsWith('--only=')) {
      opts.only = new Set(
        arg
          .slice(7)
          .split(',')
          .map(s => s.trim())
          .filter(Boolean)
      );
    } else if (arg.startsWith('--batch=')) opts.batchSize = Number(arg.slice(8)) || 400;
  });
  return opts;
}

function serializeForFirestore(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (depth > 32) return String(value);
  if (value instanceof ObjectId) return value.toString();
  if (value instanceof Date) return Timestamp.fromDate(value);
  if (Buffer.isBuffer(value)) return { __type: 'Buffer', data: value.toString('base64') };
  if (Array.isArray(value)) return value.map(v => serializeForFirestore(v, depth + 1));
  if (value instanceof Map) {
    const out = {};
    for (const [k, v] of value.entries()) out[String(k)] = serializeForFirestore(v, depth + 1);
    return out;
  }
  if (typeof value === 'object') {
    const out = {};
    for (const [k, v] of Object.entries(value)) {
      if (k === '__v') continue;
      out[k] = serializeForFirestore(v, depth + 1);
    }
    return out;
  }
  return value;
}

function docIdFromMongo(doc) {
  if (!doc || doc._id == null) return null;
  return String(doc._id);
}

async function migrateCollection(mongoDb, firestore, collectionName, opts) {
  const source = mongoDb.collection(collectionName);
  const total = await source.countDocuments();
  if (!total) {
    console.log(`  ${collectionName}: 0 documents (skip)`);
    return { collectionName, total: 0, migrated: 0 };
  }

  console.log(`  ${collectionName}: ${total} documents…`);
  if (opts.dryRun) {
    return { collectionName, total, migrated: total, dryRun: true };
  }

  const cursor = source.find({});
  let migrated = 0;
  let batch = firestore.batch();
  let batchCount = 0;

  while (await cursor.hasNext()) {
    const doc = await cursor.next();
    const id = docIdFromMongo(doc);
    if (!id) continue;

    const payload = serializeForFirestore(doc);
    payload._id = id;
    batch.set(firestore.collection(collectionName).doc(id), payload, { merge: false });
    batchCount += 1;
    migrated += 1;

    if (batchCount >= opts.batchSize) {
      await batch.commit();
      batch = firestore.batch();
      batchCount = 0;
      process.stdout.write(`    … ${migrated}/${total}\r`);
    }
  }

  if (batchCount) await batch.commit();
  console.log(`    ✓ ${migrated}/${total} migrated`);
  return { collectionName, total, migrated };
}

async function main() {
  const opts = parseArgs();
  if (!opts.uri) {
    console.error('Missing MongoDB URI. Set MONGODB_URI or pass --uri=');
    process.exit(1);
  }

  console.log('Mongo → Firestore migration');
  console.log(`  dryRun: ${opts.dryRun}`);
  console.log(`  batch:  ${opts.batchSize}`);

  const client = new MongoClient(opts.uri, { serverSelectionTimeoutMS: 30000 });
  await client.connect();
  const mongoDb = client.db();
  console.log(`  mongo:  ${mongoDb.databaseName}`);

  await connectFirestore();
  const firestore = getDb();
  console.log(`  firestore: connected`);

  const collections = (await mongoDb.listCollections().toArray())
    .map(c => c.name)
    .filter(name => !name.startsWith('system.') && !SKIP_COLLECTIONS.has(name))
    .filter(name => !opts.only || opts.only.has(name))
    .sort();

  if (!collections.length) {
    console.log('No collections to migrate.');
    await client.close();
    process.exit(0);
  }

  console.log(`\nMigrating ${collections.length} collection(s):\n`);
  const summary = [];
  for (const name of collections) {
    summary.push(await migrateCollection(mongoDb, firestore, name, opts));
  }

  await client.close();

  console.log('\nSummary:');
  summary.forEach(row => {
    console.log(`  ${row.collectionName}: ${row.migrated ?? row.total}/${row.total}`);
  });
  console.log('\nDone.');
}

main().catch(err => {
  console.error('\nMigration failed:', err.message || err);
  if (/ENOTFOUND|ECONNREFUSED|Server selection timed out/i.test(String(err.message || err))) {
    console.error(`
The MongoDB host is not reachable. To migrate real production data:
  1. Log in to https://cloud.mongodb.com
  2. Restore your cluster from backup (or create a new cluster and import a mongodump)
  3. Update MONGODB_URI in .env with the new connection string
  4. Re-run: node scripts/migrate-mongo-to-firestore.js

To populate Firestore with seed/demo data instead:
  npm run seed:firestore
`);
  }
  process.exit(1);
});
