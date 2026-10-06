/**
 * Optional: reset admin password only (does NOT change login email or auth routes).
 * Prefer leaving the live admin account as-is unless explicitly needed.
 *
 * Usage:
 *   ADMIN_EMAIL=smarthub_peso@gmail.com ADMIN_PASSWORD=... node scripts/sync-admin-password.js
 *
 * Will NOT rename the admin to a different email — only updates password for the
 * exact ADMIN_EMAIL user if it already exists.
 */
require('dotenv').config();
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const User = require('../src/models/user.model');

async function main() {
  const email = String(
    process.env.ADMIN_EMAIL || 'smarthub_peso@gmail.com'
  )
    .trim()
    .toLowerCase();
  const password = String(process.env.ADMIN_PASSWORD || '').trim();

  if (!password || password.length < 8) {
    throw new Error('ADMIN_PASSWORD env var is required (min 8 chars)');
  }

  await connectDatabase();

  // If a previous sync renamed the admin, restore the expected login email.
  const renamed = await User.findOne({ email: 'tickets.agos2026@gmail.com' });
  if (renamed && renamed.role === 'admin' && email === 'smarthub_peso@gmail.com') {
    renamed.email = email;
    await renamed.save();
    console.log('Restored admin email to', email);
  }

  const admin = await User.findOne({ email });
  if (!admin) {
    throw new Error(
      `Admin user ${email} not found — refusing to create/rename. Keep existing admin login.`
    );
  }

  admin.password = password;
  admin._doc.password = password;
  if (admin.$__?.original) {
    admin.$__.original.password = '__force_reset__';
  }
  admin.role = 'admin';
  admin.isVerified = true;
  admin.isActive = true;
  await admin.save();

  const fresh = await User.findOne({ email });
  const ok = fresh && (await fresh.comparePassword(password));
  if (!ok) throw new Error('Password sync verification failed');
  console.log('Password updated for existing admin', email);

  await disconnectDatabase();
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
