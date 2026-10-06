const request = require('supertest');
const { buildApp } = require('../../src/app');
const User = require('../../src/models/user.model');
const Company = require('../../src/models/company.model');
const JobCategory = require('../../src/models/jobCategory.model');
const Job = require('../../src/models/job.model');
const Application = require('../../src/models/application.model');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections,
  authHeader
} = require('../helpers/setup');

describe('Rankings available jobs + applications total', () => {
  let app;
  let admin;
  let employer;
  let applicant;
  let company;
  let category;
  let jobWithApps;
  let jobWithoutApps;

  beforeAll(async () => {
    await connectTestDb();
    app = buildApp({ applyRateLimits: false, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();

    admin = await User.create({
      email: 'admin-rank@test.local',
      password: 'password123',
      role: 'admin',
      firstName: 'Admin',
      lastName: 'One',
      isVerified: true
    });
    employer = await User.create({
      email: 'employer-rank@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Employer',
      lastName: 'One',
      isVerified: true
    });
    applicant = await User.create({
      email: 'applicant-rank@test.local',
      password: 'password123',
      role: 'applicant',
      firstName: 'Applicant',
      lastName: 'One',
      isVerified: true
    });

    company = await Company.create({
      name: 'Rank Test Co',
      industry: 'Testing',
      adminId: employer._id,
      isVerified: true
    });
    category = await JobCategory.create({
      name: `Rank Cat ${Date.now()}`,
      description: 'Ranking tests',
      isActive: true
    });

    const expiry = new Date();
    expiry.setDate(expiry.getDate() + 60);

    jobWithApps = await Job.create({
      title: 'Ranked Role',
      description: 'Has applicants',
      companyId: company._id,
      categoryId: category._id,
      location: 'Manila',
      employmentType: 'Full-time',
      status: 'active',
      postedDate: new Date(),
      expiryDate: expiry,
      createdBy: employer._id
    });

    jobWithoutApps = await Job.create({
      title: 'Empty Role',
      description: 'No applicants yet',
      companyId: company._id,
      categoryId: category._id,
      location: 'Cebu',
      employmentType: 'Full-time',
      status: 'active',
      postedDate: new Date(),
      expiryDate: expiry,
      createdBy: employer._id
    });

    // 15 applications so pagination default (10) would undercount if length used
    for (let i = 0; i < 15; i += 1) {
      const user = await User.create({
        email: `app-rank-${i}@test.local`,
        password: 'password123',
        role: 'applicant',
        firstName: `A${i}`,
        lastName: 'Test',
        isVerified: true
      });
      await Application.create({
        jobId: jobWithApps._id,
        applicantId: user._id,
        status: i % 2 === 0 ? 'applied' : 'screening'
      });
    }
  });

  it('GET /api/rankings/jobs/available includes zero-applicant jobs for admin', async () => {
    const res = await request(app)
      .get('/api/rankings/jobs/available')
      .set(authHeader(admin))
      .expect(200);

    expect(res.body.success).toBe(true);
    const jobs = res.body.jobs || [];
    expect(jobs.length).toBeGreaterThanOrEqual(2);

    const withApps = jobs.find(j => String(j._id) === String(jobWithApps._id));
    const empty = jobs.find(j => String(j._id) === String(jobWithoutApps._id));
    expect(withApps).toBeTruthy();
    expect(empty).toBeTruthy();
    expect(withApps.applicationCount).toBe(15);
    expect(empty.applicationCount).toBe(0);

    // Sorted: applicants first
    expect(jobs[0].applicationCount).toBeGreaterThanOrEqual(
      jobs[jobs.length - 1].applicationCount
    );
  });

  it('GET /api/applications?jobId returns accurate total beyond page size', async () => {
    const res = await request(app)
      .get('/api/applications')
      .query({ jobId: String(jobWithApps._id), page: 1, limit: 1 })
      .set(authHeader(admin))
      .expect(200);

    expect(res.body.applications).toHaveLength(1);
    expect(res.body.total).toBe(15);
    expect(res.body.totalPages).toBe(15);
  });

  it('employer available jobs are scoped to their company', async () => {
    const otherEmployer = await User.create({
      email: 'employer-other-rank@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Other',
      lastName: 'Emp',
      isVerified: true
    });
    const otherCompany = await Company.create({
      name: 'Other Rank Co',
      industry: 'Testing',
      adminId: otherEmployer._id,
      isVerified: true
    });
    await Job.create({
      title: 'Other Co Job',
      description: 'Should not appear for first employer',
      companyId: otherCompany._id,
      categoryId: category._id,
      location: 'Davao',
      employmentType: 'Full-time',
      status: 'active',
      postedDate: new Date(),
      expiryDate: new Date(Date.now() + 86400000 * 30),
      createdBy: otherEmployer._id
    });

    const res = await request(app)
      .get('/api/rankings/jobs/available')
      .set(authHeader(employer))
      .expect(200);

    const jobs = res.body.jobs || [];
    expect(jobs.every(j => String(j.companyId?._id || j.companyId) === String(company._id))).toBe(
      true
    );
    expect(jobs.some(j => j.title === 'Other Co Job')).toBe(false);
  });

  it('employer can update status on own-company application only', async () => {
    const ownApp = await Application.create({
      jobId: jobWithApps._id,
      applicantId: applicant._id,
      status: 'applied'
    });

    const otherEmployer = await User.create({
      email: 'employer-stranger@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Stranger',
      lastName: 'Emp',
      isVerified: true
    });
    await Company.create({
      name: 'Stranger Co',
      industry: 'Testing',
      adminId: otherEmployer._id,
      isVerified: true
    });

    await request(app)
      .patch(`/api/applications/${ownApp._id}/status`)
      .set(authHeader(otherEmployer))
      .send({ status: 'screening' })
      .expect(403);

    const ok = await request(app)
      .patch(`/api/applications/${ownApp._id}/status`)
      .set(authHeader(employer))
      .send({ status: 'screening', notes: 'Own job' })
      .expect(200);

    expect(ok.body.status).toBe('screening');
  });

  it('employer jobId filter returns empty for jobs they do not own', async () => {
    const otherEmployer = await User.create({
      email: 'employer-filter@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Filter',
      lastName: 'Emp',
      isVerified: true
    });
    const otherCompany = await Company.create({
      name: 'Filter Co',
      industry: 'Testing',
      adminId: otherEmployer._id,
      isVerified: true
    });
    const foreignJob = await Job.create({
      title: 'Foreign Job',
      description: 'Not owned',
      companyId: otherCompany._id,
      categoryId: category._id,
      location: 'Manila',
      employmentType: 'Full-time',
      status: 'active',
      postedDate: new Date(),
      expiryDate: new Date(Date.now() + 86400000 * 30),
      createdBy: otherEmployer._id
    });

    const res = await request(app)
      .get('/api/applications')
      .query({ jobId: String(foreignJob._id), limit: 10 })
      .set(authHeader(employer))
      .expect(200);

    expect(res.body.applications).toEqual([]);
    expect(res.body.total).toBe(0);
  });
});
