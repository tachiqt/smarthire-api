const request = require('supertest');
const {
  connectTestDb,
  disconnectTestDb,
  clearCollections
} = require('../helpers/setup');

describe('Rate limiting (SEC-40)', () => {
  let app;

  beforeAll(async () => {
    process.env.RATE_LIMIT_ENABLED = 'true';
    process.env.RATE_LIMIT_AUTH_MAX = '5';
    process.env.RATE_LIMIT_AUTH_WINDOW_MS = '60000';
    await connectTestDb();
    // Do not jest.resetModules() — that drops the connected mongoose singleton
    // and makes subsequent deleteMany/calls buffer forever.
    const { buildApp } = require('../../src/app');
    app = buildApp({ applyRateLimits: true, enableRequestLogging: false });
  });

  afterAll(async () => {
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await clearCollections();
  });

  it('returns 429 after exceeding auth login attempts', async () => {
    let saw429 = false;
    for (let i = 0; i < 10; i += 1) {
      const res = await request(app).post('/api/auth/login').send({
        email: 'ratelimit@test.local',
        password: 'wrong-password'
      });
      if (res.status === 429) {
        saw429 = true;
        break;
      }
    }
    expect(saw429).toBe(true);
  });
});
