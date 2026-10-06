const JobCategory = require('../models/jobCategory.model');
const { DEFAULT_JOB_CATEGORIES } = require('../utils/defaultJobCategories');

const VERIFY_CATEGORY_NAME = /^api-verify-/i;

/**
 * Remove leftover smoke-test categories (e.g. api-verify-*-cat).
 */
async function cleanupVerifyCategories() {
  const existing = await JobCategory.find({});
  const existingList = Array.isArray(existing) ? existing : [];
  let removed = 0;

  for (const doc of existingList) {
    const name = String(doc.name || '');
    if (!VERIFY_CATEGORY_NAME.test(name)) continue;
    const id = doc._id || doc.id;
    if (!id) continue;
    await JobCategory.findByIdAndDelete(id);
    removed += 1;
    console.log(`[categories] Removed smoke-test category: ${name}`);
  }

  return removed;
}

/**
 * Ensure default job categories exist.
 * Upserts by name so missing defaults are added without wiping custom ones.
 */
async function ensureDefaultJobCategories() {
  await cleanupVerifyCategories();

  const existing = await JobCategory.find({});
  const existingList = Array.isArray(existing) ? existing : [];
  const byName = new Map(
    existingList.map(doc => [
      String(doc.name || '')
        .trim()
        .toLowerCase(),
      doc
    ])
  );

  let created = 0;
  for (const category of DEFAULT_JOB_CATEGORIES) {
    const key = String(category.name || '')
      .trim()
      .toLowerCase();
    if (!key) continue;
    if (byName.has(key)) continue;

    await JobCategory.create({
      ...category,
      isActive: true
    });
    created += 1;
  }

  if (created > 0) {
    console.log(`[categories] Seeded ${created} missing default job categories`);
  }

  return existingList.length + created;
}

module.exports = { ensureDefaultJobCategories, cleanupVerifyCategories };
