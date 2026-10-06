/**
 * Production API smoke tests (auth, RBAC, core endpoints).
 * Usage:
 *   API_URL=https://smarthire-api-i3gelz4h6a-as.a.run.app \
 *   ADMIN_EMAIL=smarthub_peso@gmail.com \
 *   ADMIN_PASSWORD=... \
 *   node scripts/verify-api-smoke.js
 */
const API_URL = (process.env.API_URL || 'https://smarthire-api-i3gelz4h6a-as.a.run.app').replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'smarthub_peso@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';

const results = [];

function pass(name, detail = '') {
  results.push({ name, ok: true, detail });
  console.log(`  ✓ ${name}${detail ? ` — ${detail}` : ''}`);
}

function fail(name, detail) {
  results.push({ name, ok: false, detail });
  console.error(`  ✗ ${name} — ${detail}`);
}

async function req(method, path, { token, body, expect } = {}) {
  const headers = { 'Content-Type': 'application/json', Origin: 'https://smarthire-web-i3gelz4h6a-as.a.run.app' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });
  let data = null;
  const text = await res.text();
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = { raw: text.slice(0, 200) };
  }
  if (expect != null && res.status !== expect) {
    throw new Error(`${method} ${path} expected ${expect}, got ${res.status}: ${JSON.stringify(data)}`);
  }
  return { status: res.status, data, headers: res.headers };
}

async function main() {
  console.log(`\n=== API smoke tests — ${API_URL} ===\n`);

  try {
    const health = await req('GET', '/health', { expect: 200 });
    if (health.data.database !== 'connected') throw new Error(`DB not connected: ${health.data.database}`);
    pass('Health + Firestore connected');
  } catch (err) {
    fail('Health + Firestore connected', err.message);
  }

  let adminToken = null;

  if (!ADMIN_PASSWORD) {
    fail('Admin login', 'Set ADMIN_PASSWORD env var');
  } else {
    try {
      const login = await req('POST', '/api/auth/login', {
        body: { email: ADMIN_EMAIL, password: ADMIN_PASSWORD },
        expect: 200
      });
      adminToken = login.data.token;
      if (!adminToken) throw new Error('No token returned');
      if (login.data.user?.role !== 'admin') throw new Error('Not admin role');
      pass('Admin login', login.data.user.email);
    } catch (err) {
      fail('Admin login', err.message);
    }
  }

  if (adminToken) {
    const adminEndpoints = [
      ['GET', '/api/users', 200],
      ['GET', '/api/jobs', 200],
      ['GET', '/api/jobs/government/list', 200],
      ['GET', '/api/companies', 200],
      ['GET', '/api/categories', 200],
      ['GET', '/api/applications', 200],
      ['GET', '/api/analytics/dashboard', 200],
      ['GET', '/api/stats/hero', 200],
      ['GET', '/api/stats/sidebar', 200],
      ['GET', '/api/banners', 200],
      ['GET', '/api/banners/bootstrap', 200],
      ['GET', '/api/banner-templates', 200],
      ['GET', '/api/email-campaigns', 200],
      ['GET', '/api/rankings/overall', 200]
    ];

    for (const [method, path, expect] of adminEndpoints) {
      try {
        await req(method, path, { token: adminToken, expect });
        pass(`${method} ${path}`);
      } catch (err) {
        fail(`${method} ${path}`, err.message);
      }
    }

    // Public endpoints
    const publicEndpoints = [
      ['GET', '/api/jobs/government/list', 200],
      ['GET', '/api/banners/active', 200],
      ['GET', '/api/stats/hero', 200]
    ];
    for (const [method, path, expect] of publicEndpoints) {
      try {
        await req(method, path, { expect });
        pass(`Public ${method} ${path}`);
      } catch (err) {
        fail(`Public ${method} ${path}`, err.message);
      }
    }

    // RBAC: unauthenticated
    try {
      await req('GET', '/api/users', { expect: 401 });
      pass('RBAC blocks unauthenticated /api/users');
    } catch (err) {
      fail('RBAC blocks unauthenticated /api/users', err.message);
    }

    // Transaction-like flow via API
    const tag = `api-verify-${Date.now()}`;
    let companyId;
    let categoryId;
    let jobId;
    try {
      const catRes = await req('POST', '/api/categories', {
        token: adminToken,
        body: { name: `${tag}-cat`, description: 'API verify', isActive: true },
        expect: 201
      });
      categoryId = catRes.data._id || catRes.data.id;

      const coRes = await req('POST', '/api/companies', {
        token: adminToken,
        body: {
          name: `${tag}-company`,
          industry: 'Testing',
          isGovernment: false
        },
        expect: 201
      });
      companyId = coRes.data._id || coRes.data.id;

      const jobRes = await req('POST', '/api/jobs', {
        token: adminToken,
        body: {
          title: `${tag} Job`,
          companyId,
          categoryId,
          location: 'Manila',
          employmentType: 'Full-time',
          description: 'API verify job',
          expiryDate: new Date(Date.now() + 86400000 * 30).toISOString(),
          status: 'active'
        },
        expect: 201
      });
      jobId = jobRes.data._id || jobRes.data.id;

      const getJob = await req('GET', `/api/jobs/${jobId}`, { token: adminToken, expect: 200 });
      if (!getJob.data.title?.includes(tag)) throw new Error('Job read-back mismatch');

      await req('DELETE', `/api/jobs/${jobId}`, { token: adminToken, expect: 200 });
      await req('DELETE', `/api/companies/${companyId}`, { token: adminToken, expect: 200 });
      if (categoryId) {
        await req('DELETE', `/api/categories/${categoryId}`, {
          token: adminToken,
          expect: 200
        });
      }

      pass('API transaction flow (category → company → job → delete)');
    } catch (err) {
      fail('API transaction flow (category → company → job → delete)', err.message);
      if (jobId) await req('DELETE', `/api/jobs/${jobId}`, { token: adminToken }).catch(() => {});
      if (companyId) await req('DELETE', `/api/companies/${companyId}`, { token: adminToken }).catch(() => {});
      if (categoryId) {
        await req('DELETE', `/api/categories/${categoryId}`, {
          token: adminToken
        }).catch(() => {});
      }
    }
  }

  const failed = results.filter(r => !r.ok);
  console.log('\n=== Summary ===');
  console.log(`Passed: ${results.length - failed.length}/${results.length}`);
  if (failed.length) {
    console.log('\nFailures:');
    failed.forEach(f => console.log(`  - ${f.name}: ${f.detail}`));
    process.exit(1);
  }
  console.log('All API smoke checks passed.\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
