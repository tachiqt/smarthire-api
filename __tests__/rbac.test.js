const request = require('supertest');
const { buildApp } = require('../src/app');
const User = require('../src/models/user.model');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections,
  authHeader
} = require('./helpers/setup');

describe('RBAC security (SEC-10–16)', () => {
  let app;
  let applicant;
  let employer;
  let applicantAuth;
  let employerAuth;

  beforeAll(async () => {
    await connectTestDb();
    app = buildApp({ applyRateLimits: false, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
    applicant = await User.create({
      email: 'applicant-rbac@test.local',
      password: 'password123',
      role: 'applicant',
      isVerified: true
    });
    employer = await User.create({
      email: 'employer-rbac@test.local',
      password: 'password123',
      role: 'employer',
      isVerified: true
    });
    applicantAuth = authHeader(applicant);
    employerAuth = authHeader(employer);
  });

  it('SEC-10 applicant cannot list users', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', applicantAuth.Authorization);
    expect(res.status).toBe(403);
  });

  it('SEC-11 applicant cannot open admin analytics dashboard', async () => {
    const res = await request(app)
      .get('/api/analytics/dashboard')
      .set('Authorization', applicantAuth.Authorization);
    expect(res.status).toBe(403);
  });

  it('SEC-12 applicant cannot create banners', async () => {
    const res = await request(app)
      .post('/api/banners')
      .set('Authorization', applicantAuth.Authorization)
      .send({ title: 'x', imageUrl: '/uploads/banners/x.jpg' });
    expect(res.status).toBe(403);
  });

  it('SEC-13 employer cannot list email campaigns', async () => {
    const res = await request(app)
      .get('/api/email-campaigns')
      .set('Authorization', employerAuth.Authorization);
    expect(res.status).toBe(403);
  });

  it('SEC-14 employer cannot schedule email campaigns', async () => {
    const res = await request(app)
      .post('/api/email-campaigns/000000000000000000000001/schedule')
      .set('Authorization', employerAuth.Authorization)
      .send({ scheduledAt: new Date().toISOString() });
    expect(res.status).toBe(403);
  });

  it('SEC-15 applicant cannot access employer jobs mine', async () => {
    const res = await request(app)
      .get('/api/jobs/employer/mine')
      .set('Authorization', applicantAuth.Authorization);
    expect(res.status).toBe(403);
  });

  it('SEC-16 employer cannot delete users', async () => {
    const res = await request(app)
      .delete(`/api/users/${applicant._id}`)
      .set('Authorization', employerAuth.Authorization);
    expect(res.status).toBe(403);
  });

  it('SEC-50 scoring-config requires auth', async () => {
    const res = await request(app).get(
      '/api/companies/000000000000000000000001/scoring-config'
    );
    expect(res.status).toBe(401);
  });
});
