/**
 * Manually verify a user email (admin recovery when SMTP fails on deploy).
 *
 * Usage:
 *   node scripts/verify-user-email.js user@example.com
 */
require('dotenv').config();
const mongoose = require('mongoose');
const User = require('../src/models/user.model');

const email = process.argv[2];

if (!email) {
  console.error('Usage: node scripts/verify-user-email.js user@example.com');
  process.exit(1);
}

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const user = await User.findOne({ email: email.toLowerCase().trim() });
  if (!user) {
    console.error('User not found:', email);
    process.exit(1);
  }
  user.isVerified = true;
  user.emailVerificationToken = undefined;
  user.emailVerificationExpires = undefined;
  await user.save();
  console.log('Verified:', user.email, `(${user.role})`);
  await mongoose.disconnect();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
