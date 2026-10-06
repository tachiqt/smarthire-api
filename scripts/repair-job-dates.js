/**
 * Backfill null/missing postedDate, createdAt, expiryDate on jobs.
 * Usage: node scripts/repair-job-dates.js
 */
require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const Job = require('../src/models/job.model');

async function main() {
  await connectDatabase();
  const jobs = await Job.find({}).lean();
  const now = new Date();
  let fixed = 0;

  for (const job of jobs) {
    const patch = {};
    const base =
      job.createdAt instanceof Date
        ? job.createdAt
        : job.updatedAt instanceof Date
          ? job.updatedAt
          : now;

    if (!(job.createdAt instanceof Date)) patch.createdAt = base;
    if (!(job.postedDate instanceof Date)) patch.postedDate = base;
    if (!(job.updatedAt instanceof Date)) patch.updatedAt = now;
    if (!(job.expiryDate instanceof Date)) {
      const expiry = new Date(base);
      expiry.setDate(expiry.getDate() + 90);
      patch.expiryDate = expiry;
    }

    if (Object.keys(patch).length === 0) continue;
    await Job.updateOne({ _id: job._id }, { $set: patch });
    fixed += 1;
    console.log(
      `Repaired ${job._id} (${job.title || 'untitled'}):`,
      Object.keys(patch)
    );
  }

  console.log(`Done. Repaired ${fixed} / ${jobs.length} jobs.`);
  await disconnectDatabase();
  process.exit(0);
}

main().catch(async err => {
  console.error(err);
  try {
    await disconnectDatabase();
  } catch {
    /* ignore */
  }
  process.exit(1);
});
