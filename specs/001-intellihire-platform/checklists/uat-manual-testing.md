# Manual UAT Checklist — SmartHire Hub

**Purpose:** Verify all role-based flows against the User Manual, spec success criteria (SC-001–SC-012), and employer portal features.

**Pass criteria:** All P0 cases pass; P1 cases pass or have documented waivers before PESO demo.

---

## Test environment setup

Run from **SmartJob** root before testing:

```bash
# MongoDB (local Docker or Atlas — see SETUP.md)
docker compose -f docker-compose.local-mongo.yml --profile local-db up -d   # optional local

# API
npm run dev                             # http://localhost:5000
```

From **IntelliHire-Client**:

```bash
npm run dev                             # http://localhost:3000
```

Use real accounts created through registration, or accounts provisioned for your environment. Do not commit credentials in this checklist.

### Test artifacts

- Sample PDS PDF (text-based, not scanned image-only)
- Sample resume PDF
- Optional: image-only PDF for rejection test

---

## How to use this checklist

| Column | Description |
|--------|-------------|
| **ID** | Unique test case ID |
| **Priority** | P0 = release blocker, P1 = should pass, P2 = nice to have |
| **Maps to** | Spec reference (US/SC/FR) or User Manual step |
| **Steps** | Actions to perform |
| **Expected** | Pass condition |
| **Pass/Fail** | Mark during test run |
| **Notes** | Bugs, screenshots, blockers |

---

## Applicant — Auth (User Manual Steps 1–2)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-A01 | P0 | US1, Step 1 | Register new applicant with all required fields | Account created; verification message shown |  |  |
| APP-A02 | P0 | US1 | Try login before email verification | Blocked with clear verification message |  |  |
| APP-A03 | P0 | US1, Step 2 | Verify email via link; login with correct credentials | Redirect to applicant dashboard |  |  |
| APP-A04 | P0 | US1 | Login with wrong password | Error message; no access |  |  |
| APP-A05 | P1 | SC-008 | On login page, type in email/password fields | Text clearly visible against background |  |  |
| APP-A06 | P1 | FR-019 | Forgot password → reset flow | Reset email or dev log; password can be changed |  |  |

---

## Applicant — Profile (Steps 3–4)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-P01 | P0 | US2, Step 4 | Edit Professional Summary, Experience, Education; save | Changes persist after reload |  |  |
| APP-P02 | P1 | Step 3 | Navigate sidebar: Dashboard, Find Jobs, Applications, Documents, Recommendations, Career Path | All pages load without error |  |  |

---

## Applicant — Documents (Step 5)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-D01 | P0 | US2, SC-005 | Upload valid text-based PDS PDF | File stored; structured sections available |  |  |
| APP-D02 | P0 | US2 | Upload valid resume PDF | Resume stored; parse/generate available |  |  |
| APP-D03 | P0 | US2 | Upload image-only/scanned PDF | Clear rejection error (not silent failure) |  |  |
| APP-D04 | P1 | SC-011 | During upload/parse | Progress or feedback within 3s |  |  |

---

## Applicant — Job discovery (Step 6)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-J01 | P0 | US3 | Open Find Jobs | Job list loads with filters |  |  |
| APP-J02 | P0 | US3, SC-001 | With documents uploaded, open Recommendations | Ordered jobs with fit signals or empty state message |  |  |
| APP-J03 | P1 | SC-009 | Load Find Jobs / Recommendations | Skeleton or content within 5s |  |  |

---

## Applicant — Apply (Step 7)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-AP01 | P0 | US4 | Apply to private job with resume + cover letter | Application submitted; confirmation shown |  |  |
| APP-AP02 | P0 | US4, SC-002 | Apply to government job without PDS | Rejected with explicit PDS-required message |  |  |
| APP-AP03 | P0 | US4 | Apply to government job with PDS uploaded | Application accepted |  |  |

---

## Applicant — Track applications (Step 8)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-T01 | P0 | US4, SC-004 | Admin updates status; applicant refreshes My Applications | New status visible (Screening, Interview, etc.) |  |  |
| APP-T02 | P1 | Step 8 | Expand application row | Status dropdown shows full lifecycle labels |  |  |
| APP-T03 | P1 | US4 | Withdraw application | Status becomes Withdrawn |  |  |

---

## Applicant — Career path (P3)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| APP-C01 | P1 | US7 | Open Career Path with documents uploaded | Paths suggested or graceful fallback message |  |  |

---

## Admin — Dashboard (Step 2)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-D01 | P0 | US6 | Login as admin | Dashboard loads with stats/charts |  |  |
| ADM-D02 | P1 | SC-009 | Open admin dashboard | Usable content within 5s |  |  |
| ADM-D03 | P1 | SC-010 | View analytics charts | No inner scroll trap at typical data volume |  |  |

---

## Admin — Jobs (Step 3)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-J01 | P0 | US5 | Create job — all tabs (basic, details, requirements, scoring, settings) | Job saved; appears in job list |  |  |
| ADM-J02 | P0 | US5 | Edit existing job | Changes persist |  |  |
| ADM-J03 | P1 | US5 | Pause / activate job | Status updates correctly |  |  |
| ADM-J04 | P1 | SC-012 | Admin jobs list with many records | Paginated API; page remains responsive |  |  |

---

## Admin — Applicant ranking (Step 4)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-R01 | P0 | US5, SC-003 | Open ranking for job with ≥3 applicants | Deterministic order; numeric score per applicant |  |  |
| ADM-R02 | P0 | US5 | View ATS-compliant resume | Resume renders or downloads |  |  |
| ADM-R03 | P0 | US5, SC-004 | Update applicant status from ranking | Applicant sees updated status |  |  |
| ADM-R04 | P1 | US5 | Manually adjust rank/score | New order persists |  |  |

---

## Admin — Companies (Step 5)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-C01 | P0 | US5 | Add company with required fields | Company appears in list |  |  |
| ADM-C02 | P1 | Step 5 | Mark as government agency; upload verification doc | Flags and docs saved |  |  |
| ADM-C03 | P1 | US5 | Verify company | `isVerified` enables job posting |  |  |

---

## Admin — Reports (Step 6)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-REP01 | P0 | US6 | Click Export All Reports | File downloads successfully |  |  |

---

## Admin — Banners (Step 7)

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| ADM-B01 | P0 | US6 | Create banner (title, image, position, schedule) | Banner saved |  |  |
| ADM-B02 | P1 | US6 | View landing page | Active banner appears in promotion carousel |  |  |

---

## Employer — Auth & company

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| EMP-A01 | P0 | — | Login as employer | Employer dashboard loads |  |  |
| EMP-A02 | P0 | — | Open Company Profile | Linked company data shown |  |  |

---

## Employer — Jobs

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| EMP-J01 | P0 | — | Post Job with category, location, requirements | Job created as draft/active |  |  |
| EMP-J02 | P0 | — | My Jobs → Edit job | Edit form loads; save updates listing |  |  |
| EMP-J03 | P0 | — | Activate / Pause listing | Status badge updates |  |  |
| EMP-J04 | P1 | — | Delete draft job | Job removed from list |  |  |

---

## Employer — Applications & ranking

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| EMP-AP01 | P0 | — | Applications → filter by job | Only that job's applicants shown |  |  |
| EMP-AP02 | P0 | — | Update application status | Status saved |  |  |
| EMP-R01 | P0 | — | Ranking for own job | Rankings load for employer's job only |  |  |

---

## Employer — Isolation

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| EMP-ISO01 | P0 | SEC-04 | As employer, open `/dashboard/admin` URL | Redirected away from admin UI |  |  |
| EMP-ISO02 | P0 | SEC-04 | API: PUT job belonging to another company | 403 Forbidden |  |  |

---

## Cross-cutting / performance

| ID | Priority | Maps to | Steps | Expected | Pass/Fail | Notes |
|----|----------|---------|-------|----------|-----------|-------|
| X-01 | P1 | SC-006 | Register new user (SMTP configured) | Verification email sent | | |
| X-02 | P1 | SC-011 | Upload large PDF | Progress shown; no 30s+ frozen UI | | |
| X-03 | P1 | SC-012 | Admin applicants/jobs lists | Server-side pagination; no browser freeze | | |
| X-04 | P2 | Edge case | Stop MongoDB; reload page | Graceful error, not white screen | | |
| X-05 | P2 | Edge case | Invalid OpenAI key | AI features show fallback/error message | | |

---

## PESO demo walkthrough (final gate)

Complete in order and mark in [test-execution-log.md](./test-execution-log.md):

**Applicant path:** Register/verify → Profile → Documents → Recommendations → Apply → Track status

**Admin path:** Dashboard → Create job → Ranking → Add company → Export reports → Create banner

**Employer path:** Login → Post job → Edit → Applications → Ranking

