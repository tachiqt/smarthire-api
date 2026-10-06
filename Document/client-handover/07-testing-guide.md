# 07 — Testing Guide

**Audience:** QA, developers, and client acceptance leads  
**Goal:** Explain how SmartHire Hub is tested before and after deployment.

---

## 1. Test layers

| Layer | What it covers | Where |
|-------|----------------|-------|
| Automated unit/integration | Auth, RBAC, rate limits, IDOR guards | `SmartJob` → `npm test` (Jest) |
| Manual UAT | End-to-end role journeys | [08-uat-checklist.md](./08-uat-checklist.md) |
| Security checklist | CORS, authz, secrets, abuse cases | `specs/001-intellihire-platform/checklists/security-testing.md` |
| Post-deploy smoke | Production health | [05-deployment-guide.md](./05-deployment-guide.md) §7 |

---

## 2. Automated tests (API)

From `SmartJob` root:

```powershell
npm install
npm test
```

Typical suites under `__tests__/`:

- Authentication flows
- Google auth edge cases (if configured)
- Role-based access control (RBAC)
- Security: IDOR / unauthorized access
- Rate limiting behavior

**Requirements:**
- Dev dependencies installed
- Tests use in-memory Mongo where configured (`mongodb-memory-server`)
- Do not point Jest at production Atlas

---

## 3. Manual / UAT testing

Use [08-uat-checklist.md](./08-uat-checklist.md) for formal acceptance.

### Environments

| Environment | API | Web | Data |
|-------------|-----|-----|------|
| Local | `http://localhost:5000` | `http://localhost:3000` | Local Mongo or Atlas **dev** cluster |
| Staging (recommended) | Separate Cloud Run services | Separate web URL | Non-production DB |
| Production | Live API | Live web | Production Atlas only |

> Never run destructive seed scripts against production without an explicit written approval.

### Test accounts

Create dedicated accounts per role (applicant, employer, admin). Do **not** commit real passwords into git. Sample E2E seed credentials (if used in lab only) live under `uploads/sample-resumes/CREDENTIALS.md` and must not be used as production passwords.

### Test artifacts

- Text-based PDS PDF
- Text-based resume PDF
- Image-only PDF (negative test)
- Company logo / banner image

---

## 4. Suggested test cycles

### 4.1 Developer smoke (every PR / deploy)

1. `npm test` (API)
2. Login as applicant + admin against target env
3. Upload resume
4. Open one ranking page

### 4.2 Full UAT (before client sign-off)

1. Complete all **P0** cases in the UAT checklist
2. Record results in an execution log (date, tester, pass/fail, notes)
3. File defects with steps + screenshots
4. Re-test failed P0s after fixes

### 4.3 Security pass

Walk through `security-testing.md` (CORS, role isolation, IDOR, rate limit, secrets not exposed).

---

## 5. Pass / fail criteria

| Gate | Criteria |
|------|----------|
| Release to production | All P0 UAT cases pass; no open P1 security defects |
| Client acceptance | UAT checklist signed (see Turnover Checklist) |
| Hotfix | Smoke + affected UAT cases re-passed |

---

## 6. Defect severity guide

| Severity | Definition | Example |
|----------|------------|---------|
| Blocker | Core journey unusable | Cannot login; API down |
| Critical | Major feature broken | Cannot apply; ranking empty for all jobs |
| Major | Workaround exists | Banner schedule wrong |
| Minor | Cosmetic / copy | Typo, alignment |

---

## 7. Regression focus areas

After any change touching matching, documents, or auth, re-test:

1. Applicant register → verify → upload → apply  
2. Government job requires PDS  
3. Employer isolation (cannot see other company jobs)  
4. Admin ranking status update visible to applicant  
5. CORS from the real web origin  

---

## 8. Reporting template

```
Test cycle: <name>
Environment: <local|staging|prod>
Build / revision: <git sha or Cloud Run revision>
Tester: <name>
Date: <YYYY-MM-DD>

Summary: <pass/fail counts>
Blockers: <list>
Evidence: <links to screenshots / logs>
Sign-off: <name / role>
```
