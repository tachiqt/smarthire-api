# Security Testing Matrix — SmartHire Hub

**Purpose:** Verify authentication, authorization, data isolation, upload safety, and information disclosure controls before release. This is a **defensive checklist** of expected secure behavior—not a penetration test, exploit guide, or attack playbook.

**Pass criteria:** All P0 cases pass. P1 failures require fix or documented risk acceptance.

**Last reviewed:** 2026-08-12  
**Evidence:** `npm test` (27 passed) on local Jest + mongodb-memory-server; code/ops review where noted.

---

## Environment

| Context | API | Web |
|---------|-----|-----|
| Local | `http://localhost:5000` | `http://localhost:3000` |
| Production (Cloud Run) | `https://smarthire-api-i3gelz4h6a-as.a.run.app` | `https://smarthire-web-i3gelz4h6a-as.a.run.app` |

**How to run cases:** Prefer **local** or a dedicated staging environment for P0 IDOR, upload, and cross-user isolation tests. Use Postman, Thunder Client, or `curl` for API cases. Automated suite: `npm test` from SmartJob root.

**Production constraints:** Production validation is limited to non-destructive “expected secure response” checks (401 / 403 / 429 / CORS block). Do **not** run destructive or cross-user data tests against production without written approval and dedicated test accounts. See also [Document/Security-Risk-Summary.md](../../../Document/Security-Risk-Summary.md).

---

## Severity legend

| Tier | Meaning |
|------|---------|
| **P0** | Release blocker — auth bypass, IDOR, data leak, privilege escalation |
| **P1** | Should fix before production |
| **P2** | Monitor / harden in next sprint |

---

## Authentication (P0)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-01 | P0 | Unverified user blocked | Register user; login before verify; call `GET /api/users` with token if any | 401/403 or login blocked | **Pass** | `__tests__/auth.test.js` — login returns 403 + `requiresVerification` |
| SEC-02 | P0 | Invalid JWT rejected | `GET /api/users` with `Authorization: Bearer invalid` | 401 Invalid token | **Pass** | `__tests__/auth.test.js` |
| SEC-03 | P0 | Missing token rejected | `GET /api/users` without Authorization | 401 Authentication required | **Pass** | `__tests__/auth.test.js` |
| SEC-04 | P0 | Expired JWT rejected | Use token with past `exp` | 401 | **Pass** | `__tests__/auth.test.js` |
| SEC-05 | P1 | Admin self-registration blocked | `POST /api/auth/register` with `role: admin` | 400 — only applicant/employer allowed | **Pass** | `__tests__/auth.test.js` |
| SEC-06 | P1 | Password reset anti-enumeration | Forgot password for unknown vs known email | Same generic response | **Pass** | `__tests__/auth.test.js` |
| SEC-03b | P0 | JWT query rejected on normal APIs | `GET /api/users/profile?access_token=…` | 401 (Bearer only) | **Pass** | `__tests__/auth.test.js`; document file route may still use query token |

---

## Google Sign-In (P0/P1)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-07 | P0 | New Google user is applicant | Complete Google Continuity as a brand-new Google account | Account created with role `applicant` (not admin/employer); session JWT issued | **Pass** | `__tests__/google-auth.test.js` (mocked ID token) |
| SEC-08 | P1 | Unverified Google email rejected | Attempt Google Sign-In with an unverified Google email | 403 / authentication failed; no session | **Pass** | `__tests__/google-auth.test.js` |
| SEC-09 | P1 | Missing Google client config | Call `POST /api/auth/google` when `GOOGLE_CLIENT_ID` is unset (local only) | 503 Google Sign-In is not configured | **Pass** | `__tests__/google-auth.test.js` |
| SEC-09b | P1 | Account-link requires password; admin blocked | Link existing password account / admin via Google | 409 `requiresLink` without password; 403 `GOOGLE_ADMIN_LINK_FORBIDDEN` for admin | **Pass** | Hardened; `__tests__/google-auth.test.js` |

---

## Role-based access control (P0)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-10 | P0 | Applicant → admin users API | Applicant token → `GET /api/users` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-11 | P0 | Applicant → admin analytics | Applicant token → `GET /api/analytics/dashboard` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-12 | P0 | Applicant → create banner | Applicant token → `POST /api/banners` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-13 | P0 | Employer → admin email campaigns | Employer token → `GET /api/email-campaigns` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-14 | P0 | Employer → schedule campaign | Employer token → `POST /api/email-campaigns/:id/schedule` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-15 | P0 | Applicant → employer jobs mine | Applicant token → `GET /api/jobs/employer/mine` | 403 | **Pass** | `__tests__/rbac.test.js` |
| SEC-16 | P0 | Employer → delete user | Employer token → `DELETE /api/users/:id` | 403 | **Pass** | `__tests__/rbac.test.js` |

---

## IDOR / data isolation (P0)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-20 | P0 | Cross-applicant documents | Applicant A token → `GET /api/documents/:id/file` for Applicant B doc | 403 | **Pass** | `__tests__/security/idor.test.js` (403/404) |
| SEC-21 | P0 | Cross-applicant applications | Applicant A → `GET /api/applications/:id` for B's application | 403 | | Manual — needs staged application fixtures |
| SEC-22 | P0 | Employer wrong job | Employer A → `PUT /api/jobs/:id` for Company B's job | 403 | | Manual — needs dual company fixtures |
| SEC-23 | P0 | Employer wrong applications | Employer → applications for job not owned by their company | 403 or empty scoped set | | Manual — needs dual company fixtures |

---

## Upload & file access (P0)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-30 | P0 | Non-document upload rejected | Upload `.exe` or unsupported image as document | 400 rejected | | Manual — prefer local multer |
| SEC-31 | P0 | Oversized upload | Upload file > configured limit | 400 / 413 | | Manual — prefer local |
| SEC-32 | P0 | Document file without auth | `GET /api/documents/:id/file` no token | 401 | **Pass** | `__tests__/security/idor.test.js` |
| SEC-33 | P1 | Media proxy path traversal | `GET /api/media/../../../etc/passwd` | 400/404 blocked | **Pass** | `__tests__/security/idor.test.js` |
| SEC-34 | P1 | Media proxy blocks documents | `GET /api/media/documents/secret.pdf` | 403/404 | **Pass** | `__tests__/security/idor.test.js` |
| SEC-35 | P0 | Static documents/PDS denied | `GET /uploads/documents/…`, `/uploads/pds/…` | 403 | **Pass** | `__tests__/security/idor.test.js`; `src/app.js` |

---

## Rate limiting (P1)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-40 | P1 | Auth rate limit | Excess failed `POST /api/auth/login` from same IP within window (`RATE_LIMIT_ENABLED=true`) | 429 on excess | **Pass** | `__tests__/security/rateLimit.test.js` |
| SEC-41 | P2 | AI route limit | Exceed AI rate limit threshold | 429 | | Manual / prefer local |

---

## Information disclosure (P0/P1)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-50 | P0 | Scoring config protected | Unauthenticated `GET /api/companies/:id/scoring-config` | 401 | **Pass** | `__tests__/rbac.test.js` |
| SEC-51 | P1 | Error responses | Force a handled error with `NODE_ENV=production` | No stack trace in JSON body | | Manual — prefer local with production env |
| SEC-52 | P0 | Secrets not in API | Inspect login/register/Google auth responses | No JWT_SECRET, API keys, SMTP password | **Pass** | Covered indirectly by auth/Google tests (token + user shape only) |
| SEC-53 | P2 | Debug endpoints gated | `GET /api/documents/pds-data-debug` in production | 404 | | Manual / env-gated |

---

## Frontend security (P0/P1)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-60 | P0 | Applicant admin URL guard | Login as applicant; navigate to `/dashboard/admin` | Redirect to applicant dashboard | | Manual — IntelliHire-Client |
| SEC-61 | P0 | Employer admin URL guard | Login as employer; navigate to `/dashboard/admin` | Redirect away | | Manual — IntelliHire-Client |
| SEC-62 | P1 | XSS in job title | Create job with script-like title text; view listing | Content escaped / not executed as script | | Prefer local/staging |
| SEC-63 | P1 | Open redirect | Login `?redirect=http://evil.com` if supported | Blocked or same-origin only | | Manual |

---

## CORS & transport (P1)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-70 | P1 | CORS allowlist | Browser request from an origin not in allowlist | Blocked unless in `CORS_ORIGINS` / `CLIENT_URL` | | Manual browser / ops |

---

## Cloud Run / operations (P1/P2)

| ID | Priority | Test | Steps | Expected | Pass/Fail | Notes |
|----|----------|------|-------|----------|-----------|-------|
| SEC-80 | P1 | Secrets in Secret Manager | Review Cloud Run API service: Mongo/JWT/email/R2 sourced from Secret Manager | Sensitive values not stored as plain commit-able files; SM bindings present | | Ops review — `scripts/gcp/grant-secret-access.ps1` |
| SEC-81 | P1 | Production CORS origin | Confirm `CORS_ORIGINS` / `CLIENT_URL` / `FRONTEND_URL` equal Cloud Run web URL | Only `https://smarthire-web-i3gelz4h6a-as.a.run.app` (or approved list) | | Ops |
| SEC-82 | P1 | Rate limit enabled | Confirm `RATE_LIMIT_ENABLED=true` on Cloud Run API | Auth and global limiters active | | Without Redis, limits are per instance (residual risk) |
| SEC-83 | P2 | Redis for shared limits | Document whether `REDIS_URL` is set | If unset: accept residual risk or add Redis | **Pass** | Accepted residual risk documented in `Document/GCP_DEPLOY.md` |

---

## Automated coverage map

As of **2026-08-12**, defensive Jest suite restored. Run: `npm test` from SmartJob root (27 tests, `--runInBand`).

| Manual ID | Automated test file | Status |
|-----------|---------------------|--------|
| SEC-01–06, SEC-03b | `__tests__/auth.test.js` | Present — Pass |
| SEC-07–09b | `__tests__/google-auth.test.js` | Present — Pass |
| SEC-10–16, SEC-50 | `__tests__/rbac.test.js` | Present — Pass |
| SEC-20, SEC-32–35 | `__tests__/security/idor.test.js` | Present — Pass |
| SEC-40 | `__tests__/security/rateLimit.test.js` | Present — Pass |
| SEC-21–23, SEC-30–31 | — | Manual (fixtures / upload) |
| SEC-60–63, SEC-70 | — | Manual (frontend / browser) |
| SEC-80–82 | — | Ops / manual |
| SEC-83 | Docs | Pass (accepted residual risk) |
