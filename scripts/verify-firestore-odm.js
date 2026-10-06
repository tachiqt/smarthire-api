/**
 * Firestore ODM integration tests — CRUD, auth hooks, populate, aggregates, flows.
 * Usage: USE_FIRESTORE=1 node scripts/verify-firestore-odm.js
 */
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const User = require('../src/models/user.model');
const Company = require('../src/models/company.model');
const JobCategory = require('../src/models/jobCategory.model');
const Job = require('../src/models/job.model');
const Application = require('../src/models/application.model');
const Document = require('../src/models/document.model');
const Conversation = require('../src/models/conversation.model');
const Message = require('../src/models/message.model');
const Banner = require('../src/models/banner.model');
const Analytics = require('../src/models/analytics.model');

const TAG = `verify-${Date.now()}`;
const results = [];

function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, err) {
  const msg = err?.message || String(err);
  results.push({ name, ok: false, detail: msg });
  console.error(`  ✗ ${name} — ${msg}`);
}

async function cleanup(ids) {
  const tasks = [];
  if (ids.userId) tasks.push(User.deleteOne({ _id: ids.userId }));
  if (ids.employerId) tasks.push(User.deleteOne({ _id: ids.employerId }));
  if (ids.applicantId) tasks.push(User.deleteOne({ _id: ids.applicantId }));
  if (ids.applicationId) tasks.push(Application.deleteOne({ _id: ids.applicationId }));
  if (ids.jobId) tasks.push(Job.deleteOne({ _id: ids.jobId }));
  if (ids.companyId) tasks.push(Company.deleteOne({ _id: ids.companyId }));
  if (ids.categoryId) tasks.push(JobCategory.deleteOne({ _id: ids.categoryId }));
  if (ids.documentId) tasks.push(Document.deleteOne({ _id: ids.documentId }));
  if (ids.conversationId) tasks.push(Conversation.deleteOne({ _id: ids.conversationId }));
  if (ids.messageId) tasks.push(Message.deleteOne({ _id: ids.messageId }));
  if (ids.bannerId) tasks.push(Banner.deleteOne({ _id: ids.bannerId }));
  if (ids.analyticsId) tasks.push(Analytics.deleteOne({ _id: ids.analyticsId }));
  await Promise.all(tasks);
}

async function testPasswordHashing() {
  const email = `${TAG}.pwd@test.local`;
  try {
    const user = new User({
      email,
      password: 'TestPass123!',
      role: 'applicant',
      isVerified: true
    });
    await user.save();
    const stored = (await User.findById(user._id)).password;
    if (!stored || stored === 'TestPass123!') throw new Error('Password not hashed on save');
    const ok = await bcrypt.compare('TestPass123!', stored);
    if (!ok) throw new Error('bcrypt compare failed on stored hash');
    const viaMethod = await user.comparePassword('TestPass123!');
    if (!viaMethod) throw new Error('comparePassword method failed');
    pass('Password hashing on create');
    await User.deleteOne({ _id: user._id });
  } catch (err) {
    fail('Password hashing on create', err);
  }
}

async function testAdminExists() {
  try {
    const admin = await User.findOne({ email: 'smarthub_peso@gmail.com' });
    if (!admin) throw new Error('Production admin not found');
    if (admin.role !== 'admin') throw new Error(`Expected admin role, got ${admin.role}`);
    pass('Production admin account readable', admin._id);
  } catch (err) {
    fail('Production admin account readable', err);
  }
}

async function testHiringFlow() {
  const ids = {};
  try {
    const employer = new User({
      email: `${TAG}.employer@test.local`,
      password: 'EmployerPass1!',
      role: 'employer',
      firstName: 'Verify',
      lastName: 'Employer',
      isVerified: true
    });
    await employer.save();
    ids.employerId = employer._id;

    const applicant = new User({
      email: `${TAG}.applicant@test.local`,
      password: 'ApplicantPass1!',
      role: 'applicant',
      firstName: 'Verify',
      lastName: 'Applicant',
      isVerified: true
    });
    await applicant.save();
    ids.applicantId = applicant._id;

    const company = await Company.create({
      name: `${TAG} Test Co`,
      industry: 'Testing',
      adminId: employer._id,
      isVerified: true
    });
    ids.companyId = company._id;

    const category = await JobCategory.create({
      name: `${TAG} Category`,
      description: 'Verify category',
      isActive: true
    });
    ids.categoryId = category._id;

    const job = await Job.create({
      title: `${TAG} Software Tester`,
      companyId: company._id,
      categoryId: category._id,
      location: 'Remote',
      employmentType: 'Full-time',
      description: 'Firestore verification job',
      expiryDate: new Date(Date.now() + 86400000 * 30),
      status: 'active',
      createdBy: employer._id
    });
    ids.jobId = job._id;

    const application = await Application.create({
      jobId: job._id,
      applicantId: applicant._id,
      status: 'applied',
      coverLetter: 'Verify application flow'
    });
    ids.applicationId = application._id;

    const populated = await Application.findById(application._id)
      .populate('jobId')
      .populate('applicantId');
    if (!populated) throw new Error('Application not found after create');
    if (!populated.jobId || String(populated.jobId._id || populated.jobId) !== String(job._id)) {
      throw new Error('Populate jobId failed');
    }
    if (!populated.applicantId) throw new Error('Populate applicantId failed');

    const count = await Application.countDocuments({ jobId: job._id });
    if (count !== 1) throw new Error(`Expected 1 application, got ${count}`);

    application.status = 'screening';
    await application.save();
    const updated = await Application.findById(application._id);
    if (updated.status !== 'screening') throw new Error('Application save/update failed');

    pass('Hiring flow (user → company → job → application + populate)');
  } catch (err) {
    fail('Hiring flow (user → company → job → application + populate)', err);
  } finally {
    await cleanup(ids);
  }
}

async function testMessaging() {
  const ids = {};
  try {
    const a = await User.create({
      email: `${TAG}.msg-a@test.local`,
      password: 'MsgPass123!',
      role: 'applicant',
      isVerified: true
    });
    const b = await User.create({
      email: `${TAG}.msg-b@test.local`,
      password: 'MsgPass123!',
      role: 'employer',
      isVerified: true
    });
    ids.applicantId = a._id;
    ids.employerId = b._id;

    const conv = await Conversation.create({
      participants: [a._id, b._id],
      type: 'direct'
    });
    ids.conversationId = conv._id;

    const msg = await Message.create({
      conversationId: conv._id,
      senderId: a._id,
      recipientId: b._id,
      content: 'Firestore verify message',
      status: 'sent'
    });
    ids.messageId = msg._id;

    const found = await Message.findOne({ conversationId: conv._id });
    if (!found) throw new Error('Message findOne failed');
    pass('Messaging (conversation + message CRUD)');
  } catch (err) {
    fail('Messaging (conversation + message CRUD)', err);
  } finally {
    await cleanup(ids);
  }
}

async function testQueriesAndAggregate() {
  const ids = {};
  try {
    const users = await Promise.all([
      User.create({
        email: `${TAG}.q1@test.local`,
        password: 'QueryPass1!',
        role: 'applicant',
        isVerified: true
      }),
      User.create({
        email: `${TAG}.q2@test.local`,
        password: 'QueryPass2!',
        role: 'applicant',
        isVerified: true
      })
    ]);
    ids.applicantId = users[0]._id;
    ids.employerId = users[1]._id;

    const regex = await User.find({ email: { $regex: TAG, $options: 'i' } });
    if (regex.length < 2) throw new Error(`Regex find expected ≥2, got ${regex.length}`);

    const agg = await User.aggregate([
      { $match: { email: { $regex: TAG } } },
      { $group: { _id: '$role', count: { $sum: 1 } } }
    ]);
    if (!agg.length) throw new Error('Aggregate returned empty');

    await User.updateMany({ email: { $regex: TAG } }, { $set: { summary: 'updated-by-verify' } });
    const one = await User.findById(users[0]._id);
    if (one.summary !== 'updated-by-verify') throw new Error('updateMany did not apply');

    pass('Queries (regex, aggregate, updateMany)');
  } catch (err) {
    fail('Queries (regex, aggregate, updateMany)', err);
  } finally {
    if (ids.applicantId) await User.deleteOne({ _id: ids.applicantId });
    if (ids.employerId) await User.deleteOne({ _id: ids.employerId });
    const extra = await User.find({ email: { $regex: TAG } });
    for (const u of extra) await User.deleteOne({ _id: u._id });
  }
}

async function testBannerAndAnalytics() {
  const ids = {};
  try {
    const admin = await User.findOne({ role: 'admin' });
    if (!admin) throw new Error('No admin for banner test');

    const banner = await Banner.create({
      title: `${TAG} Banner`,
      imageUrl: 'https://example.com/banner.jpg',
      status: 'active',
      createdBy: admin._id
    });
    ids.bannerId = banner._id;

    const analytics = await Analytics.create({
      type: 'daily',
      date: new Date(),
      data: { views: 1, clicks: 0 }
    });
    ids.analyticsId = analytics._id;

    const b = await Banner.findById(banner._id);
    if (!b) throw new Error('Banner findById failed');
    pass('Banner + Analytics CRUD');
  } catch (err) {
    fail('Banner + Analytics CRUD', err);
  } finally {
    await cleanup(ids);
  }
}

async function main() {
  process.env.USE_FIRESTORE = '1';
  console.log('\n=== Firestore ODM verification ===\n');
  await connectDatabase();

  await testPasswordHashing();
  await testAdminExists();
  await testHiringFlow();
  await testMessaging();
  await testQueriesAndAggregate();
  await testBannerAndAnalytics();

  await disconnectDatabase();

  const failed = results.filter(r => !r.ok);
  console.log('\n=== Summary ===');
  console.log(`Passed: ${results.length - failed.length}/${results.length}`);
  if (failed.length) {
    console.log('\nFailures:');
    failed.forEach(f => console.log(`  - ${f.name}: ${f.detail}`));
    process.exit(1);
  }
  console.log('All Firestore ODM checks passed.\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
