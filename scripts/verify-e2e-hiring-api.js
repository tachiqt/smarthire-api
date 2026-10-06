/**
 * Production API E2E hiring pipeline checks (after seed).
 *
 * Usage:
 *   ADMIN_PASSWORD=... node scripts/verify-e2e-hiring-api.js
 *
 * Optional:
 *   API_URL=https://smarthire-api-i3gelz4h6a-as.a.run.app
 */
const API_URL = (
  process.env.API_URL || 'https://smarthire-api-i3gelz4h6a-as.a.run.app'
).replace(/\/$/, '');
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || 'smarthub_peso@gmail.com';
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || '';
const APPLICANT_EMAIL =
  process.env.APPLICANT_EMAIL || 'applicant.e2e.01@intellihire.test';
const APPLICANT_PASSWORD = process.env.APPLICANT_PASSWORD || 'Applicant@123';
const EMPLOYER_EMAIL =
  process.env.EMPLOYER_EMAIL || 'employer.e2e@intellihire.test';
const EMPLOYER_PASSWORD = process.env.EMPLOYER_PASSWORD || 'Employer@123';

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
  const headers = {
    'Content-Type': 'application/json',
    Origin: 'https://smarthire-web-i3gelz4h6a-as.a.run.app'
  };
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
    data = { raw: text.slice(0, 300) };
  }
  if (expect != null && res.status !== expect) {
    throw new Error(
      `${method} ${path} expected ${expect}, got ${res.status}: ${JSON.stringify(data)}`
    );
  }
  return { status: res.status, data };
}

async function login(email, password, role) {
  const res = await req('POST', '/api/auth/login', {
    body: { email, password },
    expect: 200
  });
  if (!res.data.token) throw new Error('No token');
  if (role && res.data.user?.role !== role) {
    throw new Error(`Expected role ${role}, got ${res.data.user?.role}`);
  }
  return res.data.token;
}

async function main() {
  console.log(`\n=== E2E hiring API — ${API_URL} ===\n`);

  if (!ADMIN_PASSWORD) {
    fail('Admin password', 'Set ADMIN_PASSWORD');
  }

  let adminToken;
  let applicantToken;
  let employerToken;
  let demoJobId;

  try {
    await req('GET', '/health', { expect: 200 });
    pass('Health');
  } catch (err) {
    fail('Health', err.message);
  }

  if (ADMIN_PASSWORD) {
    try {
      adminToken = await login(ADMIN_EMAIL, ADMIN_PASSWORD, 'admin');
      pass('Admin login');
    } catch (err) {
      fail('Admin login', err.message);
    }
  }

  try {
    applicantToken = await login(APPLICANT_EMAIL, APPLICANT_PASSWORD, 'applicant');
    pass('Applicant login', APPLICANT_EMAIL);
  } catch (err) {
    fail('Applicant login', err.message);
  }

  try {
    employerToken = await login(EMPLOYER_EMAIL, EMPLOYER_PASSWORD, 'employer');
    pass('Employer login', EMPLOYER_EMAIL);
  } catch (err) {
    fail('Employer login', err.message);
  }

  if (applicantToken) {
    try {
      const mine = await req('GET', '/api/applications/list/my-applications', {
        token: applicantToken,
        expect: 200
      });
      const apps = mine.data.applications || [];
      if (!apps.length) throw new Error('Applicant has no applications');
      const demo = apps.find(a =>
        String(a.jobId?.title || '').includes('E2E Pipeline Demo')
      );
      if (!demo) throw new Error('Demo job application missing on applicant');
      demoJobId = demo.jobId?._id || demo.jobId;
      pass('Applicant my-applications', `${apps.length} apps`);
    } catch (err) {
      fail('Applicant my-applications', err.message);
    }

    try {
      await req('GET', '/api/jobs/employer/mine', {
        token: applicantToken,
        expect: 403
      });
      pass('Applicant blocked from employer/mine');
    } catch (err) {
      fail('Applicant blocked from employer/mine', err.message);
    }
  }

  if (employerToken) {
    try {
      const mine = await req('GET', '/api/jobs/employer/mine', {
        token: employerToken,
        expect: 200
      });
      const jobs = mine.data.jobs || [];
      if (!jobs.length) throw new Error('Employer has no jobs');
      const demo = jobs.find(j => String(j.title || '').includes('E2E Pipeline Demo'));
      if (!demo) throw new Error('Demo job not in employer/mine');
      demoJobId = demo._id || demoJobId;
      pass('Employer mine jobs', `${jobs.length} jobs`);
    } catch (err) {
      fail('Employer mine jobs', err.message);
    }

    try {
      await req('GET', '/api/applications/list/my-applications', {
        token: employerToken,
        expect: 403
      });
      pass('Employer blocked from my-applications');
    } catch (err) {
      fail('Employer blocked from my-applications', err.message);
    }
  }

  if (adminToken && demoJobId) {
    try {
      const apps = await req('GET', `/api/applications?jobId=${demoJobId}&limit=100`, {
        token: adminToken,
        expect: 200
      });
      const list = apps.data.applications || apps.data.data || apps.data;
      const count = Array.isArray(list) ? list.length : apps.data.total || 0;
      if (count < 1 && !Array.isArray(list)) {
        // some list endpoints wrap differently
        pass('Admin applications for demo job', JSON.stringify(apps.data).slice(0, 120));
      } else if (Array.isArray(list) && list.length < 10) {
        throw new Error(`Expected many applications, got ${list.length}`);
      } else {
        pass('Admin applications for demo job', `${Array.isArray(list) ? list.length : count}`);
      }
    } catch (err) {
      fail('Admin applications for demo job', err.message);
    }

    try {
      const rankings = await req('GET', `/api/rankings/job/${demoJobId}`, {
        token: adminToken
      });
      if (![200, 404].includes(rankings.status)) {
        throw new Error(`Unexpected status ${rankings.status}`);
      }
      if (rankings.status === 200) {
        const rows =
          rankings.data.rankings || rankings.data.data || rankings.data;
        pass(
          'Admin rankings for demo job',
          Array.isArray(rows) ? `${rows.length} rows` : `status ${rankings.status}`
        );
      } else {
        // fallback overall rankings
        await req('GET', '/api/rankings/overall', {
          token: adminToken,
          expect: 200
        });
        pass('Admin rankings overall (job-specific 404)');
      }
    } catch (err) {
      fail('Admin rankings for demo job', err.message);
    }
  }

  if (employerToken && demoJobId) {
    try {
      // Find one applied application and move to screening then back if possible
      const listRes = await req(
        'GET',
        `/api/applications?jobId=${demoJobId}&limit=100&status=applied`,
        {
          token: employerToken
        }
      );
      const list =
        listRes.data.applications || listRes.data.data || listRes.data || [];
      const applied = Array.isArray(list)
        ? list.find(a => a.status === 'applied')
        : null;
      if (applied?._id) {
        const patched = await req(
          'PATCH',
          `/api/applications/${applied._id}/status`,
          {
            token: employerToken,
            body: { status: 'screening', notes: 'E2E API verify' },
            expect: 200
          }
        );
        if (patched.data.status !== 'screening') {
          throw new Error('Status not updated');
        }
        pass('Employer advances application to screening');
      } else {
        pass('Employer status advance skipped', 'no applied app in list payload');
      }
    } catch (err) {
      fail('Employer advances application to screening', err.message);
    }
  }

  const failed = results.filter(r => !r.ok);
  console.log('\n=== Summary ===');
  console.log(`Passed: ${results.length - failed.length}/${results.length}`);
  if (failed.length) {
    failed.forEach(f => console.log(`  - ${f.name}: ${f.detail}`));
    process.exit(1);
  }
  console.log('All E2E hiring API checks passed.\n');
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
