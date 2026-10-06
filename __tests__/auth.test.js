const request = require('supertest');
const jwt = require('jsonwebtoken');
const { buildApp } = require('../src/app');
const User = require('../src/models/user.model');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections,
  authHeader
} = require('./helpers/setup');

describe('Auth security (SEC-01–05)', () => {
  let app;

  beforeAll(async () => {
    await connectTestDb();
    app = buildApp({ applyRateLimits: false, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
  });

  it('SEC-03 rejects missing token on protected route', async () => {
    const res = await request(app).get('/api/users');
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/authentication required/i);
  });

  it('SEC-02 rejects invalid Bearer token', async () => {
    const res = await request(app)
      .get('/api/users')
      .set('Authorization', 'Bearer not-a-real-token');
    expect(res.status).toBe(401);
    expect(res.body.message).toMatch(/invalid token/i);
  });

  it('does not accept JWT via query on normal API routes', async () => {
    const user = await User.create({
      email: 'bearer-only@test.local',
      password: 'password123',
      role: 'applicant',
      isVerified: true
    });
    const { token } = authHeader(user);
    const res = await request(app).get(`/api/users/profile?access_token=${token}`);
    expect(res.status).toBe(401);
  });

  it('SEC-04 rejects expired JWT', async () => {
    const user = await User.create({
      email: 'expired@test.local',
      password: 'password123',
      role: 'applicant',
      isVerified: true
    });
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      process.env.JWT_SECRET,
      { expiresIn: -10 }
    );
    const res = await request(app)
      .get('/api/users/profile')
      .set('Authorization', `Bearer ${token}`);
    expect(res.status).toBe(401);
  });

  it('SEC-01 blocks password login for unverified users', async () => {
    await User.create({
      email: 'unverified@test.local',
      password: 'password123',
      role: 'applicant',
      isVerified: false
    });
    const res = await request(app).post('/api/auth/login').send({
      email: 'unverified@test.local',
      password: 'password123'
    });
    expect(res.status).toBe(403);
    expect(res.body.requiresVerification).toBe(true);
  });

  it('SEC-05 rejects admin self-registration', async () => {
    const res = await request(app).post('/api/auth/register').send({
      email: 'wannabe-admin@test.local',
      password: 'password123',
      role: 'admin',
      firstName: 'Nope'
    });
    expect(res.status).toBe(400);
  });

  it('SEC-06 forgot-password is anti-enumeration', async () => {
    const unknown = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'nobody@test.local' });
    await User.create({
      email: 'known@test.local',
      password: 'password123',
      role: 'applicant',
      isVerified: true
    });
    const known = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'known@test.local' });
    expect(unknown.status).toBe(200);
    expect(known.status).toBe(200);
    expect(unknown.body.message).toBe(known.body.message);
  });
});
