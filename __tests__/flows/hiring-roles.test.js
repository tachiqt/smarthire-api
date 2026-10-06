const request = require('supertest');
const { buildApp } = require('../../src/app');
const User = require('../../src/models/user.model');
const Company = require('../../src/models/company.model');
const JobCategory = require('../../src/models/jobCategory.model');
const Job = require('../../src/models/job.model');
const Document = require('../../src/models/document.model');
const Application = require('../../src/models/application.model');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections,
  authHeader
} = require('../helpers/setup');

describe('Role-based hiring flows (applicant + employer)', () => {
  let app;
  let employer;
  let applicant;
  let otherEmployer;
  let company;
  let otherCompany;
  let category;
  let job;
  let resume;

  beforeAll(async () => {
    await connectTestDb();
    app = buildApp({ applyRateLimits: false, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();

    employer = await User.create({
      email: 'employer-flow@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Employer',
      lastName: 'One',
      isVerified: true
    });
    otherEmployer = await User.create({
      email: 'employer-other@test.local',
      password: 'password123',
      role: 'employer',
      firstName: 'Employer',
      lastName: 'Two',
      isVerified: true
    });
    applicant = await User.create({
      email: 'applicant-flow@test.local',
      password: 'password123',
      role: 'applicant',
      firstName: 'Applicant',
      lastName: 'One',
      isVerified: true
    });

    company = await Company.create({
      name: 'Flow Test Co',
      industry: 'Testing',
      adminId: employer._id,
      isVerified: true,
      isGovernment: false
    });
    otherCompany = await Company.create({
      name: 'Other Co',
      industry: 'Testing',
      adminId: otherEmployer._id,
      isVerified: true,
      isGovernment: false
    });
    category = await JobCategory.create({
      name: `Flow Category ${Date.now()}`,
      description: 'Role flow tests',
      isActive: true
    });

    const expiry = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000);
    job = await Job.create({
      title: 'Flow Test Associate',
      companyId: company._id,
      categoryId: category._id,
      location: 'Manila',
      employmentType: 'Full-time',
      description: 'Role flow job',
      expiryDate: expiry,
      status: 'active',
      createdBy: employer._id
    });

    resume = await Document.create({
      userId: applicant._id,
      type: 'resume',
      title: 'Applicant Resume',
      fileUrl: '/uploads/documents/flow-resume.pdf',
      fileType: 'application/pdf',
      fileSize: 1024,
      isDefault: true
    });
  });

  it('employer can list own jobs via /jobs/employer/mine', async () => {
    const res = await request(app)
      .get('/api/jobs/employer/mine')
      .set('Authorization', authHeader(employer).Authorization);
    expect(res.status).toBe(200);
    const jobs = res.body.jobs || res.body.data || res.body;
    const list = Array.isArray(jobs) ? jobs : [];
    expect(list.some(j => String(j._id) === String(job._id))).toBe(true);
  });

  it('employer can create a job for their own company', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', authHeader(employer).Authorization)
      .send({
        title: 'New Employer Job',
        companyId: company._id,
        categoryId: category._id,
        location: 'Cebu',
        employmentType: 'Full-time',
        description: 'Created by employer',
        expiryDate: new Date(Date.now() + 86400000 * 14).toISOString(),
        status: 'active'
      });
    expect(res.status).toBe(201);
    expect(res.body.title).toBe('New Employer Job');
  });

  it('employer cannot create a job for another company', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', authHeader(employer).Authorization)
      .send({
        title: 'Hijack Job',
        companyId: otherCompany._id,
        categoryId: category._id,
        location: 'Manila',
        employmentType: 'Full-time',
        description: 'Should fail',
        expiryDate: new Date(Date.now() + 86400000 * 14).toISOString(),
        status: 'active'
      });
    expect(res.status).toBe(403);
  });

  it('applicant cannot create jobs', async () => {
    const res = await request(app)
      .post('/api/jobs')
      .set('Authorization', authHeader(applicant).Authorization)
      .send({
        title: 'Applicant Job',
        companyId: company._id,
        categoryId: category._id,
        location: 'Manila',
        employmentType: 'Full-time',
        description: 'Should fail',
        expiryDate: new Date(Date.now() + 86400000 * 14).toISOString(),
        status: 'active'
      });
    expect(res.status).toBe(403);
  });

  it('applicant can apply with resume; employer can advance status', async () => {
    const apply = await request(app)
      .post('/api/applications')
      .set('Authorization', authHeader(applicant).Authorization)
      .send({
        jobId: job._id,
        resumeId: resume._id,
        coverLetter: 'I am a strong fit'
      });
    expect(apply.status).toBe(201);
    expect(apply.body.status).toBe('applied');
    const applicationId = apply.body._id;

    const mine = await request(app)
      .get('/api/applications/list/my-applications')
      .set('Authorization', authHeader(applicant).Authorization);
    expect(mine.status).toBe(200);
    const myApps = mine.body.applications || mine.body.data || mine.body;
    const list = Array.isArray(myApps) ? myApps : [];
    expect(list.some(a => String(a._id) === String(applicationId))).toBe(true);

    const status = await request(app)
      .patch(`/api/applications/${applicationId}/status`)
      .set('Authorization', authHeader(employer).Authorization)
      .send({ status: 'screening', notes: 'Moving to screening' });
    expect(status.status).toBe(200);
    expect(status.body.status).toBe('screening');
  });

  it('employer cannot apply to jobs as applicant', async () => {
    const res = await request(app)
      .post('/api/applications')
      .set('Authorization', authHeader(employer).Authorization)
      .send({
        jobId: job._id,
        resumeId: resume._id
      });
    expect(res.status).toBe(403);
  });

  it('applicant cannot update application status', async () => {
    const application = await Application.create({
      jobId: job._id,
      applicantId: applicant._id,
      resumeId: resume._id,
      status: 'applied'
    });

    const res = await request(app)
      .patch(`/api/applications/${application._id}/status`)
      .set('Authorization', authHeader(applicant).Authorization)
      .send({ status: 'hired' });
    expect(res.status).toBe(403);
  });

  it('other employer cannot update application for another company job', async () => {
    const application = await Application.create({
      jobId: job._id,
      applicantId: applicant._id,
      resumeId: resume._id,
      status: 'applied'
    });

    const res = await request(app)
      .patch(`/api/applications/${application._id}/status`)
      .set('Authorization', authHeader(otherEmployer).Authorization)
      .send({ status: 'interview' });
    expect(res.status).toBe(403);
  });

  it('applicant login works for verified users', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'applicant-flow@test.local',
      password: 'password123'
    });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('applicant');
  });

  it('employer login works for verified users', async () => {
    const res = await request(app).post('/api/auth/login').send({
      email: 'employer-flow@test.local',
      password: 'password123'
    });
    expect(res.status).toBe(200);
    expect(res.body.token).toBeTruthy();
    expect(res.body.user.role).toBe('employer');
  });
});
