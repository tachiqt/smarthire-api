/**
 * Verify E2E hiring pipeline seed against Firestore (or Mongo).
 * Usage: USE_FIRESTORE=1 node scripts/verify-e2e-seed.js
 */
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');

(async () => {
  process.env.USE_FIRESTORE = process.env.USE_FIRESTORE || '1';
  await connectDatabase();

  const Application = require('../src/models/application.model');
  const User = require('../src/models/user.model');
  const ApplicantRanking = require('../src/models/applicantRanking.model');
  const Job = require('../src/models/job.model');
  const Company = require('../src/models/company.model');

  const job = await Job.findOne({ title: /E2E Pipeline Demo/ });
  if (!job) {
    throw new Error('Demo job not found — run seed-e2e-hiring-pipeline.js first');
  }

  const applicants = await User.countDocuments({ email: /applicant\.e2e\./ });
  const apps = await Application.countDocuments({ jobId: job._id });
  const byStatus = await Application.aggregate([
    { $match: { jobId: job._id } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);
  const rankings = await ApplicantRanking.countDocuments({ jobId: job._id });
  const sample = await User.findOne({ email: 'applicant.e2e.01@intellihire.test' });
  const okPass = sample ? await sample.comparePassword('Applicant@123') : false;
  const employer = await User.findOne({ email: 'employer.e2e@intellihire.test' });
  const employerOk = employer
    ? await employer.comparePassword('Employer@123')
    : false;
  const company = await Company.findById(job.companyId);

  const report = {
    jobId: String(job._id),
    jobTitle: job.title,
    applicants,
    apps,
    rankings,
    byStatus,
    applicantLoginCheck: okPass,
    employerLoginCheck: employerOk,
    companyAdminId: company?.adminId ? String(company.adminId) : null,
    employerId: employer ? String(employer._id) : null
  };

  console.log(JSON.stringify(report, null, 2));

  const failures = [];
  if (applicants < 50) failures.push(`expected ≥50 applicants, got ${applicants}`);
  if (apps < 50) failures.push(`expected ≥50 applications, got ${apps}`);
  if (rankings < 1) failures.push('expected rankings');
  if (!okPass) failures.push('applicant password check failed');
  if (!employerOk) failures.push('employer password check failed');
  if (!company?.adminId) failures.push('company missing adminId');

  await disconnectDatabase();

  if (failures.length) {
    console.error('\nVERIFY FAILED:');
    failures.forEach(f => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log('\nE2E seed verification passed.');
})().catch(e => {
  console.error(e);
  process.exit(1);
});
