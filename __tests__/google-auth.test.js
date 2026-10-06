const request = require('supertest');
const { OAuth2Client } = require('google-auth-library');
const { buildApp } = require('../src/app');
const User = require('../src/models/user.model');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections
} = require('./helpers/setup');

describe('Google Sign-In linking (SEC-07, SEC-09, SEC-09b)', () => {
  let app;
  let verifySpy;

  beforeAll(async () => {
    process.env.GOOGLE_CLIENT_ID =
      process.env.GOOGLE_CLIENT_ID || 'test-google-client-id.apps.googleusercontent.com';
    await connectTestDb();
    app = buildApp({ applyRateLimits: false, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
    verifySpy = jest
      .spyOn(OAuth2Client.prototype, 'verifyIdToken')
      .mockResolvedValue({
        getPayload: () => ({
          sub: 'google-sub-123',
          email: 'linkme@test.local',
          email_verified: true,
          given_name: 'Link',
          family_name: 'Me'
        })
      });
  });

  afterEach(() => {
    verifySpy.mockRestore();
  });

  it('SEC-09 returns 503 when Google client is not configured', async () => {
    const previous = process.env.GOOGLE_CLIENT_ID;
    delete process.env.GOOGLE_CLIENT_ID;
    // Auth route reads GOOGLE_CLIENT_ID per request — no module reload needed.
    const res = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake' });
    process.env.GOOGLE_CLIENT_ID = previous;
    expect(res.status).toBe(503);
  });

  it('SEC-07 new Google user is created as applicant', async () => {
    const res = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token' });
    expect(res.status).toBe(200);
    expect(res.body.user.role).toBe('applicant');
    expect(res.body.token).toBeTruthy();
    const user = await User.findOne({ email: 'linkme@test.local' });
    expect(user.role).toBe('applicant');
    expect(user.googleId).toBe('google-sub-123');
  });

  it('SEC-09b requires password to link existing password account', async () => {
    await User.create({
      email: 'linkme@test.local',
      password: 'password123',
      role: 'employer',
      isVerified: true
    });
    const missing = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token' });
    expect(missing.status).toBe(409);
    expect(missing.body.requiresLink).toBe(true);

    const wrong = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token', password: 'nope' });
    expect(wrong.status).toBe(401);
    expect(wrong.body.requiresLink).toBe(true);

    const ok = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token', password: 'password123' });
    expect(ok.status).toBe(200);
    expect(ok.body.user.role).toBe('employer');
    const linked = await User.findOne({ email: 'linkme@test.local' });
    expect(linked.googleId).toBe('google-sub-123');
  });

  it('refuses Google auto-link for admin accounts', async () => {
    await User.create({
      email: 'linkme@test.local',
      password: 'password123',
      role: 'admin',
      isVerified: true
    });
    const res = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token', password: 'password123' });
    expect(res.status).toBe(403);
    expect(res.body.code).toBe('GOOGLE_ADMIN_LINK_FORBIDDEN');
  });

  it('SEC-08 rejects unverified Google email', async () => {
    verifySpy.mockResolvedValue({
      getPayload: () => ({
        sub: 'google-unverified',
        email: 'unverified-g@test.local',
        email_verified: false
      })
    });
    const res = await request(app)
      .post('/api/auth/google')
      .send({ credential: 'fake-id-token' });
    expect(res.status).toBe(403);
  });
});
