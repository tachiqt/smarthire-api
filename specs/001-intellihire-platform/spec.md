# Feature Specification: IntelliHire Platform Baseline

**Feature Branch**: `001-intellihire-platform`

**Created**: 2026-07-14

**Status**: Active

**Input**: Connect Spec Kit to IntelliHire with a complete goal and expected
outcomes for the PESO Sto. Tomas job portal (applicants + admins), grounded in
the User Manual, setup docs, server/client capabilities, and Gemini cost plan.

## Project Goal

Deliver a working **IntelliHire / Smart Hire Hub** web platform that lets
citizens apply for jobs with PDS/resume-based AI matching, and lets PESO
administrators post jobs, rank applicants fairly (including Civil Service
eligibility criteria), manage companies/banners, and export reports—efficiently
and transparently for the City of Sto. Tomas PESO.

## Expected Outcomes (Product)

1. Applicants can register, verify email, complete profiles, upload PDS/resume
   PDFs, browse jobs, receive AI recommendations, apply, and track statuses.
2. Admins can create jobs and companies, view AI rankings, update application
   status, adjust ranks when needed, manage banners, and export analytics.
3. Parsing and recommendations remain sustainable on **Gemini Flash-class**
   pricing (see Cost Breakdown PDF), with secrets only on the server.
4. Local full-stack demo works: MongoDB + API `:5000` + Client `:3000` +
   admin login seeded per SETUP guide.

## User Scenarios & Testing *(mandatory)*

### User Story 1 - Applicant account & access (Priority: P1)

New or returning applicants create an account with required personal fields,
verify via email, and sign in with readable form inputs and clear errors.

**Why this priority**: No other journey works without authenticated applicants.

**Independent Test**: Register → verification → login → land on applicant
dashboard/profile area.

**Acceptance Scenarios**:

1. **Given** a new user, **When** they complete signup with all required fields,
   **Then** the account is created and a verification email/link is issued.
2. **Given** an unverified account, **When** they try to login, **Then** access
   is blocked with a clear verification message (and resend option if offered).
3. **Given** a verified account, **When** they enter correct credentials,
   **Then** they are redirected to the applicant dashboard.
4. **Given** the sign-in page, **When** they type email/password, **Then** input
   text remains clearly visible against the field background.

---

### User Story 2 - Profile & document upload (Priority: P1)

Applicants complete profile (summary, experience, education) and upload
**PDF** Personal Data Sheet and resume before applying.

**Why this priority**: Matching, recommendations, and government applications
depend on documents.

**Independent Test**: Upload PDS and resume PDFs; confirm they appear in
Documents and drive parsed structured data.

**Acceptance Scenarios**:

1. **Given** a logged-in applicant, **When** they edit profile fields, **Then**
   changes persist and display on reload.
2. **Given** a valid text-based PDS PDF, **When** uploaded as type PDS, **Then**
   the system stores the file and structured extracted sections.
3. **Given** a valid resume PDF, **When** uploaded, **Then** structured resume
   data (and ATS-oriented resume where implemented) is available.
4. **Given** an image-only PDF, **When** uploaded, **Then** the user receives a
   clear rejection/error (or OCR path if later specified)—not a silent failure.

---

### User Story 3 - Discover jobs & AI recommendations (Priority: P1)

Applicants browse Find Jobs and Job Recommendations filtered/scored using
uploaded document data.

**Why this priority**: Primary citizen value of IntelliHire vs a static bulletin.

**Independent Test**: With PDS/resume present, open Recommendations and see
ordered jobs with fit context; browse Find Jobs independently.

**Acceptance Scenarios**:

1. **Given** parsed applicant documents, **When** opening Job Recommendations,
   **Then** jobs are listed with match-oriented ordering and understandable fit
   signals.
2. **Given** active job postings, **When** browsing Find Jobs, **Then** the
   applicant can open job details and choose Apply.
3. **Given** missing documents, **When** requesting recommendations, **Then**
   the system prompts the user to upload/complete documents rather than inventing
   skills.

---

### User Story 4 - Apply & track status (Priority: P1)

Applicants apply with required documents/cover letter and track statuses through
the hiring funnel.

**Why this priority**: Completes the core recruitment loop for PESO.

**Independent Test**: Apply to one active job; see status progress in My
Applications.

**Acceptance Scenarios**:

1. **Given** a government job, **When** applying without PDS, **Then** the
   application is blocked with a requirement message.
2. **Given** required docs present, **When** the applicant submits an application
   with cover letter (if required by UI), **Then** status starts at **Applied**.
3. **Given** an existing application, **When** viewing My Applications, **Then**
   status shows one of: Applied, Screening, Interview, Offered, Hired, Rejected,
   Withdrawn.
4. **Given** applicant withdrawal action, **When** confirmed, **Then** status
   becomes Withdrawn.

---

### User Story 5 - Admin jobs, companies & ranking (Priority: P1)

Admins create job posts and companies, then view AI-enhanced applicant rankings
per job with status and adjustment actions.

**Why this priority**: PESO operational heart of the platform.

**Independent Test**: Create a company + job → ensure at least one application →
open Applicant Ranking for that job.

**Acceptance Scenarios**:

1. **Given** an admin, **When** creating a job with basic info, details,
   requirements, scoring, and settings, **Then** the job is saved and visible.
2. **Given** admin company form, **When** submitting with address/contact and
   government flag/docs, **Then** the company is stored and usable on jobs.
3. **Given** applications for a job, **When** opening Applicant Ranking, **Then**
   applicants appear ordered by score with criteria-aware ranking.
4. **Given** a ranking row, **When** admin updates application status or adjusts
   rank/score, **Then** applicant-visible status (and ranking display) update.

---

### User Story 6 - Admin analytics, reports & banners (Priority: P2)

Admins review analytics/reports (export all) and publish banners for the portal.

**Why this priority**: Operational oversight and PESO communications; secondary
to hire loop.

**Independent Test**: Open Reports & Analytics and export; create one banner.

**Acceptance Scenarios**:

1. **Given** admin access, **When** opening Reports & Analytics, **Then**
   applicant/job statistics overview is shown.
2. **Given** the export control, **When** clicking Export All Reports, **Then**
   a download is produced.
3. **Given** Banner Management Create tab, **When** required banner fields are
   filled and submitted, **Then** the banner can appear for the target audience
   within start/end dates.

---

### User Story 7 - Career guidance (Priority: P3)

Applicants may receive AI career path suggestions based on PDS/resume profile.

**Why this priority**: Differentiator, not required for core PESO hire loop.

**Independent Test**: Open Career Path with documents present; receive paths or
a graceful fallback.

**Acceptance Scenarios**:

1. **Given** profile documents, **When** requesting career paths, **Then** the
   applicant sees one or more paths or a clear empty/fallback state—not a crash.

---

### User Story 8 - Performance & system optimization (Priority: P2)

Applicants and admins experience responsive pages, predictable loading feedback,
and efficient backend processing—especially on dashboards, document upload/parse,
AI matching, and exports.

**Why this priority**: Core hire-loop features must feel usable during PESO
demos and daily ops; slow or opaque loading erodes trust even when logic is
correct.

**Independent Test**: Open admin dashboard analytics and applicant job list;
observe loading states, no unnecessary full-dataset fetches, and responsive
UI during upload/parse.

**Acceptance Scenarios**:

1. **Given** a data-heavy admin view (analytics, ranking, reports), **When** the
   page loads, **Then** the user sees a loading/skeleton state immediately and
   chart/table content without nested scroll at normal metric volumes.
2. **Given** a list view (jobs, applications, applicants), **When** data is
   fetched, **Then** the client uses pagination or server aggregation—not
   unbounded `limit: 1000` pulls for routine dashboard display.
3. **Given** a PDF upload or AI scoring action, **When** processing takes more
   than a few seconds, **Then** the user sees progress or status feedback and
   can still navigate or cancel where safe—not a frozen blank screen.
4. **Given** a healthy local stack with seed data, **When** opening login, job
   browse, or admin dashboard home, **Then** primary content appears within
   acceptable time without blocking the main thread on redundant API calls.

---

### Edge Cases

- Invalid login / missing signup fields → helpful validation errors
- Unverified email login attempt → blocked with resend path
- Duplicate email registration → rejected
- Image-only or corrupt PDF upload → clear failure
- Apply without required document for job type → blocked
- Gemini API/model outage or deprecated model ID → logged error; no invented
  credentials; prefer human-readable failure to user
- MongoDB down → API health fails; clients show connection/server errors
- Slow or failed analytics fetch → show error/retry state, not infinite spinner
- Large client-side dataset fetch (e.g. thousands of records) → paginate or
  aggregate server-side; avoid UI freeze and inner chart scroll at normal volumes
- Long PDF parse / AI ranking with no feedback → show progress or status message

## Requirements *(mandatory)*

### Functional Requirements

- **FR-001**: System MUST allow applicant registration with required fields
  (first name, last name, email, phone, gender, DOB, address, password + confirm).
- **FR-002**: System MUST require email verification before applicant login for
  newly registered accounts.
- **FR-003**: System MUST authenticate users with hashed passwords and JWT and
  route by role (applicant / admin / employer).
- **FR-004**: Applicants MUST edit and persist profile information including
  professional summary, work experience, and education.
- **FR-005**: Applicants MUST upload PDF PDS and resume documents.
- **FR-006**: Server MUST parse PDS into structured CSC-aligned sections and
  persist extracted data for matching/scoring.
- **FR-007**: Server MUST parse resumes into structured data and MAY produce
  ATS-oriented resume content via Gemini.
- **FR-008**: Applicants MUST browse jobs and open job detail/apply flows.
- **FR-009**: System MUST provide AI job recommendations driven by parsed
  PDS/resume data—not fabricated skills.
- **FR-010**: Applicants MUST submit applications and track statuses through
  Applied, Screening, Interview, Offered, Hired, Rejected, Withdrawn.
- **FR-011**: Government jobs MUST require PDS; private jobs MUST require resume
  (per current product rules).
- **FR-012**: Admins MUST create and manage job postings (info, details,
  requirements, scoring, settings).
- **FR-013**: Admins MUST add companies including government flag and
  verification documents.
- **FR-014**: Admins MUST view AI-enhanced applicant rankings for a job and take
  status / resume view / manual adjustment actions.
- **FR-015**: Ranking/scoring MUST incorporate configurable criteria including
  Civil Service eligibility where configured.
- **FR-016**: Admins MUST access analytics/reports and export reports.
- **FR-017**: Admins MUST create and manage marketing banners with audience,
  schedule, and media.
- **FR-018**: System MUST send transactional emails (verification, reset,
  application status) when SMTP is configured.
- **FR-019**: Core AI features MUST run via server-side Gemini API keys;
  clients MUST NOT embed provider secrets.
- **FR-020**: Local setup MUST support MongoDB + server + client and a seeded
  admin account per SETUP documentation.
- **FR-021**: Client MUST show loading, skeleton, or progress states on
  data-heavy views (dashboards, job lists, analytics, ranking) instead of blank
  screens while fetching.
- **FR-022**: List and analytics endpoints MUST support pagination, limits, or
  server-side aggregation; clients MUST NOT pull unbounded full datasets for
  routine dashboard/chart display.
- **FR-023**: Long-running operations (PDF parse, AI scoring, report export)
  MUST provide async handling or visible progress/status feedback so the UI
  remains responsive or clearly indicates work in progress.
- **FR-024**: System SHOULD optimize critical paths (auth, job browse, apply
  submit, admin dashboard home) to avoid redundant sequential API calls and
  duplicate fetches on the same page load.
- **FR-025**: System SHOULD use indexes, lean queries, or caching where
  appropriate for frequently accessed collections (jobs, applications, users)
  to keep response times acceptable on a healthy local/staging stack.

### Key Entities

- **User**: Role, profile fields, verification state, saved jobs, career progress
- **Company**: Profile, government flag, verification, scoring config
- **Job**: Posting content, requirements, status, category, company link
- **Document / PDS / Resume**: Files and structured parsed content
- **Application**: Link applicant↔job, documents, status, scores
- **ApplicantRanking**: Scores, rank order, AI rationale, adjustments
- **Banner / Campaign / Message**: Ops and communication overlays
- **Analytics**: Aggregated recruitment metrics

## Success Criteria *(mandatory)*

### Measurable Outcomes

- **SC-001**: A new applicant can go from register → verify → login → upload
  documents → view at least one recommendation or job list in one continuous
  demo under 15 minutes on a healthy local/staging stack.
- **SC-002**: 100% of government applications attempted without PDS are rejected
  by the API/UI with an explicit message.
- **SC-003**: For a job with ≥3 scored applications, Applicant Ranking shows a
  deterministic visible order and a numeric score per applicant.
- **SC-004**: Application status updates by admin become visible to the applicant
  in My Applications after refresh (same status vocabulary as the User Manual).
- **SC-005**: With Gemini configured, a text-based PDS PDF yields stored
  structured fields covering at least personal info, education, work experience,
  and eligibility sections when present in the source.
- **SC-006**: SMTP-configured deployments successfully send a verification or
  test email (prove via messageId / inbox).
- **SC-007**: Estimated AI cost for PDS parse + resume parse + recommendation
  for a typical user remains in the Flash-class order of magnitude described in
  the Cost Breakdown (~$0.02/user Flash-only ballpark), not Pro-only rates by
  default.
- **SC-008**: Sign-in field text contrast allows reading typed characters under
  normal browser themes (manual visual check).
- **SC-009**: On a healthy local stack with seed data, primary pages (login,
  job browse, admin dashboard home) show visible loading feedback within 1s and
  usable content within 5s under normal network conditions.
- **SC-010**: Admin analytics charts (e.g. Applicant Trends) render at a
  comfortable height without inner scroll when metric counts are at typical
  demo/staging volumes.
- **SC-011**: Document upload and AI parse flows show progress or status within
  3s of starting; users are not left on a frozen screen for 30s+ without
  feedback.
- **SC-012**: Routine admin list views (jobs, applications, applicants) use
  paginated or aggregated API responses—not client-side aggregation of 1000+
  records—for default dashboard display.

## Assumptions

- Primary deployment context is PESO City of Sto. Tomas (capstone IntelliHire).
- Client repo is `IntelliHire-Client`; this Spec Kit root is the **server** repo
  (`SmartJob`), with client paths referenced for full-stack acceptance.
- Employer role exists in the data model; depth of employer UI may lag applicant
  and admin manuals—treat missing employer UX as deferred unless specified.
- Gemini model IDs may need migration when Google deprecates versions; keep AI
  capability, swap model string.
- OCR for scanned PDS is out of baseline unless a later spec adds it.
- English UI copy in the User Manual is authoritative for status labels and
  navigation names.

## Traceability

| Source | Maps to |
|--------|---------|
| User Manual – Applicant Steps 1–8 | Stories 1–4 |
| User Manual – Admin Steps 1–7 | Stories 5–6 |
| Cost Breakdown PDF | FR-019, SC-007, Constitution IV |
| SETUP.md / SETUP_GUIDE.pdf | FR-020, local demo readiness |
| defaultScoring.config (CS eligibility) | FR-015, Constitution III |
| Performance / UX polish (loading, charts) | Story 8, FR-021–FR-025, SC-009–SC-012 |

## Gaps / Known Tech Debt (baseline truth)

- Stale OpenAI Vision comments vs Gemini+pdf-parse pipeline
- `authorize(...roles)` may not enforce role args correctly—MUST be fixed when
  touching auth
- Deprecated `gemini-2.0-flash` risk—MUST migrate to supported Flash/Flash-Lite
- Dual matching systems should converge under a later plan spec
- Admin analytics currently fetches large client-side datasets (`limit: 1000`)
  and chart areas were height-constrained—optimize per FR-022/SC-010
- Missing or inconsistent loading/skeleton states on heavy dashboard pages
- Long-running parse/score/export flows may block UI without progress feedback
