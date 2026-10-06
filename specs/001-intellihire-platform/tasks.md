# Tasks: IntelliHire Platform Baseline

**Input**: Design documents from `/specs/001-intellihire-platform/`

**Prerequisites**: [plan.md](./plan.md) (required), [spec.md](./spec.md) (required)

**Tests**: Not requested in the feature specification — omit TDD-first test tasks unless added later

**Organization**: Foundational P0/P1 gaps from the plan first, then user-story verification and hardening in priority order (existing codebase is largely present; tasks close gaps and prove acceptance)

**Repos**:
- Server: `src/` (this repo — SmartJob)
- Client: `../IntelliHire-Client/` (sibling clone)

## Format: `[ID] [P?] [Story] Description`

- **[P]**: Can run in parallel (different files, no incomplete dependencies)
- **[Story]**: `[US1]`…`[US7]` map to user stories in spec.md
- Include exact file paths in every task description

---

## Phase 1: Setup (Shared Infrastructure)

**Purpose**: Confirm Spec Kit + local stack alignment (already initialized; verify only)

- [ ] T001 Confirm `.specify/feature.json` points to `specs/001-intellihire-platform` and constitution exists at `.specify/memory/constitution.md`
- [ ] T002 [P] Verify server `.env` has `MONGODB_URI`, `JWT_SECRET`, `GEMINI_API_KEY`, `EMAIL_*`, `CLIENT_URL` documented in `.env.example` and `SETUP.md`
- [ ] T003 [P] Verify client `.env.local` has `NEXT_PUBLIC_API_URL=http://localhost:5000/api` in `../IntelliHire-Client/.env.local`
- [ ] T004 Confirm Docker Mongo (`intellihire-mongo`) or local Mongo answers `mongodb://localhost:27017/intellihire` via `npm run verify-db`

**Checkpoint**: Local stack + Spec Kit wiring confirmed

---

## Phase 2: Foundational (Blocking Prerequisites)

**Purpose**: P0/P1 gaps from plan.md — MUST complete before reliable PESO demos of AI/admin flows

**CRITICAL**: Role integrity + Gemini sustainability block demo confidence

- [ ] T005 Fix `authorize(...roles)` to enforce `roles.includes(req.user.role)` in `src/middleware/auth.middleware.js`
- [ ] T006 Audit and correct `authorize(...)` usages across `src/routes/*.js` so admin-only / applicant-only routes pass the intended role list
- [ ] T007 Create shared Gemini client module `src/services/ai/gemini.client.js` reading `GEMINI_API_KEY` and default model from `process.env.GEMINI_MODEL` (default `gemini-2.5-flash-lite`)
- [ ] T008 [P] Replace hardcoded `gemini-2.0-flash` in `src/routes/document.routes.js` with shared client
- [ ] T009 [P] Replace hardcoded `gemini-2.0-flash` in `src/services/resume-generator.service.js` with shared client
- [ ] T010 [P] Replace hardcoded `gemini-2.0-flash` in `src/routes/job.routes.js` with shared client
- [ ] T011 [P] Replace hardcoded `gemini-2.0-flash` in `src/models/applicantRanking.model.js` with shared client
- [ ] T012 [P] Replace hardcoded `gemini-2.0-flash` in `src/routes/career-path.routes.js` with shared client
- [ ] T013 Add `GEMINI_MODEL` to `.env.example` and document migration note in `SETUP.md`
- [ ] T014 Remove unused OpenAI instantiation from `src/index.js` and clean stale OpenAI Vision pipeline comments in `src/routes/document.routes.js`
- [ ] T015 Document the single matching/scoring model (algorithmic + Gemini blend + `pdsScoring.service.js`) in `specs/001-intellihire-platform/research.md` and note which endpoint uses which path (`/api/jobs/recommendations` vs `/api/matching/*`)

**Checkpoint**: Foundation ready — auth roles enforced; Gemini on supported model; AI entrypoint unified

---

## Phase 3: User Story 1 — Applicant account and access (Priority: P1) — MVP

**Goal**: Register, verify email, login with readable inputs and role-correct redirects

**Independent Test**: Register → verify → login as applicant; admin login still works

- [ ] T016 [US1] Verify register + email verification flow end-to-end against `src/routes/auth.routes.js` and `src/services/email.service.js` (message delivers or clear console fallback)
- [ ] T017 [US1] Confirm unverified users cannot login (API message + client toast) using `../IntelliHire-Client/components/login-form.tsx`
- [ ] T018 [P] [US1] Ensure sign-in input text remains visible (`text-gray-900`) in `../IntelliHire-Client/components/login-form.tsx`
- [ ] T019 [US1] Confirm admin seed `admin@intellihire.com` login redirects to `/dashboard/admin` from `../IntelliHire-Client/components/login-form.tsx`
- [ ] T020 [US1] Add or update a short auth smoke note in `SETUP.md` (register / verify / admin credentials)

**Checkpoint**: US1 independently demoable

---

## Phase 4: User Story 2 — Profile and document upload (Priority: P1)

**Goal**: Profile edit + PDF PDS/resume upload with structured parse

**Independent Test**: Upload text PDS + resume; see documents and stored parse JSON

- [ ] T021 [US2] Smoke-test profile update endpoints used by `../IntelliHire-Client/app/dashboard/applicant/profile/page.tsx` against `src/routes/user.routes.js`
- [ ] T022 [US2] Validate PDS upload path in `src/routes/document.routes.js` (pdf-parse → Gemini → `PdsExtractedData`) and surface clear errors for image-only PDFs
- [ ] T023 [US2] Validate resume upload/extract/ATS path in `src/routes/document.routes.js` and client documents UI `../IntelliHire-Client/app/dashboard/applicant/documents/page.tsx`
- [ ] T024 [US2] Rename or document legacy `cleanOpenAIResponse` helper in `src/routes/document.routes.js` so docs match Gemini pipeline

**Checkpoint**: US2 independently demoable with real PDFs

---

## Phase 5: User Story 3 — Discover jobs and AI recommendations (Priority: P1)

**Goal**: Find Jobs + Recommendations driven by parsed documents

**Independent Test**: With PDS/resume present, recommendations return ordered jobs; Find Jobs lists actives

- [ ] T025 [US3] Align hybrid recommendations in `src/routes/job.routes.js` with the single scoring model documented in T015
- [ ] T026 [US3] Either deprecate or clearly label classic matcher routes in `src/routes/job-matching.routes.js` + `src/services/job-matcher.service.js` to avoid conflicting scores
- [ ] T027 [US3] Verify client recommendations page `../IntelliHire-Client/app/dashboard/applicant/recommendations/page.tsx` handles empty-doc and API error states without inventing skills
- [ ] T028 [P] [US3] Verify Find Jobs browsing on client pages under `../IntelliHire-Client/app/jobs/` against `GET /api/jobs`

**Checkpoint**: US3 independently demoable

---

## Phase 6: User Story 4 — Apply and track status (Priority: P1)

**Goal**: Apply with doc rules; track Applied through Withdrawn statuses

**Independent Test**: Apply to gov job without PDS fails; with docs succeeds; My Applications shows status

- [ ] T029 [US4] Enforce government PDS / private resume rules in `src/routes/application.routes.js` with explicit API error messages
- [ ] T030 [US4] Verify apply UI `../IntelliHire-Client/app/jobs/[jobId]/apply/page.tsx` surfaces missing-doc errors correctly
- [ ] T031 [US4] Verify My Applications status vocabulary in `../IntelliHire-Client/app/dashboard/applicant/applications/page.tsx` matches User Manual (Applied, Screening, Interview, Offered, Hired, Rejected, Withdrawn)
- [ ] T032 [US4] Confirm withdraw flow hits `POST /api/applications/:id/withdraw` and updates UI

**Checkpoint**: US4 independently demoable

---

## Phase 7: User Story 5 — Admin jobs, companies and ranking (Priority: P1)

**Goal**: Create jobs/companies; AI ranking with status actions and adjustments

**Independent Test**: Create company + job → apply as applicant → see ranking list

- [ ] T033 [US5] Smoke-test job CRUD used by `../IntelliHire-Client/app/dashboard/admin/jobs/` against `src/routes/job.routes.js` with `authorize('admin')` after T005/T006
- [ ] T034 [US5] Smoke-test company create (including `isGovernment`) via `src/routes/company.routes.js` and admin companies UI if present under `../IntelliHire-Client/app/dashboard/admin/`
- [ ] T035 [US5] Verify ranking computation path `src/models/applicantRanking.model.js` + `src/services/pdsScoring.service.js` + `src/routes/applicantRanking.routes.js`
- [ ] T036 [US5] Verify admin ranking UI `../IntelliHire-Client/app/dashboard/admin/ranking/page.tsx` for status update, ATS resume view, and manual adjust

**Checkpoint**: US5 independently demoable

---

## Phase 8: User Story 6 — Admin analytics, reports and banners (Priority: P2)

**Goal**: Analytics/export + banner management

**Independent Test**: Open analytics export; create one banner

- [ ] T037 [P] [US6] Verify analytics/dashboard/export behaviors in `src/routes/analytics.routes.js` and admin analytics UI `../IntelliHire-Client/app/dashboard/admin/analytics/page.tsx`
- [ ] T038 [P] [US6] Verify banner create/list flow in `src/routes/banner.routes.js` and client banner admin pages under `../IntelliHire-Client/app/dashboard/admin/`
- [ ] T039 [US6] Confirm export-all reports control downloads successfully from admin UI (or document limitation if backend gap)

**Checkpoint**: US6 independently demoable

---

## Phase 9: User Story 7 — Career guidance (Priority: P3)

**Goal**: Career paths from PDS/resume without crashes

**Independent Test**: Open career path page with documents; see paths or graceful empty state

- [ ] T040 [US7] Stabilize career path generation error handling in `src/routes/career-path.routes.js` (fallback when Gemini fails)
- [ ] T041 [US7] Verify client career path page `../IntelliHire-Client/app/dashboard/applicant/career-path/page.tsx` handles empty/error states

**Checkpoint**: US7 independently demoable

---

## Phase 10: User Story 8 — Performance & system optimization (Priority: P2)

**Goal**: Responsive loading, efficient data fetching, and clear feedback on long-running operations

**Independent Test**: Admin dashboard analytics + applicant job list load with skeletons; no unbounded client fetches; upload/parse shows progress

- [x] T046 [US8] Add loading/skeleton states to admin dashboard home and analytics in `../IntelliHire-Client/app/dashboard/admin/page.tsx` and `../IntelliHire-Client/components/admin-dashboard-charts.tsx`
- [x] T047 [US8] Replace client-side `limit: 1000` aggregation in `../IntelliHire-Client/components/admin-dashboard-charts.tsx` with paginated or server-aggregated analytics endpoints (add or extend `src/routes/` analytics if needed)
- [x] T048 [P] [US8] Ensure chart containers use comfortable min-height without inner scroll at normal volumes in `../IntelliHire-Client/components/admin-dashboard-charts.tsx` (SC-010)
- [x] T049 [P] [US8] Add progress/status feedback for PDF upload and parse flows in `../IntelliHire-Client/app/dashboard/applicant/documents/` and related API handlers in `src/routes/document.routes.js`
- [x] T050 [P] [US8] Audit redundant API calls on login, job browse, and dashboard entry pages in `../IntelliHire-Client/`; dedupe or parallelize where safe (FR-024)
- [x] T051 [US8] Review Mongo indexes and lean queries for jobs, applications, and users in `src/models/` and hot list routes (FR-025)

**Checkpoint**: US8 independently verifiable — loading feedback, no bulk client aggregation, async/progress on long ops

---

## Phase 11: Polish and Cross-Cutting Concerns

**Purpose**: Docs, security cleanup, demo readiness

- [ ] T042 [P] Sync `README.md` Spec Kit links with final task status and known model env `GEMINI_MODEL`
- [ ] T043 [P] Scrub secrets from comments in `src/index.js` and hardcoded defaults in `src/config/email.config.js` (env-only)
- [ ] T044 Mark completed acceptance criteria in `specs/001-intellihire-platform/checklists/requirements.md` after manual PESO demo walkthrough (Applicant Steps 1–8 + Admin Steps 1–7)
- [ ] T045 Run full local smoke: Mongo up → `npm run dev` (server) → client `:3000` → admin + applicant journeys; record result in `specs/001-intellihire-platform/quickstart.md`

---

## Dependencies and Execution Order

### Phase Dependencies

- **Phase 1 (Setup)**: Immediate
- **Phase 2 (Foundational)**: After Phase 1 — BLOCKS reliable US3–US7 AI/admin demos
- **Phases 3–9 (User Stories)**: After Phase 2 for AI/auth-sensitive work; US1 UI contrast (T018) can proceed earlier if needed
- **Phase 10 (US8 Optimization)**: After Phase 2; can parallel with US6/US7
- **Phase 11 (Polish)**: After desired story phases

### User Story Dependencies

| Story | Depends on | Notes |
|-------|------------|--------|
| US1 | Phase 2 recommended for authorize | Auth smoke partially independent |
| US2 | T007–T009, T014 | Parsing uses Gemini client |
| US3 | T015, T010, T025–T026 | Matching convergence |
| US4 | US2 docs present | Doc rules |
| US5 | T005–T006, T011 | Ranking + admin auth |
| US6 | T005–T006 | Admin-only |
| US7 | T012 | Career Gemini |
| US8 | T046–T051 | Loading, pagination, progress, indexes |

### Parallel Opportunities

- T002/T003/T004 after T001
- T008–T012 after T007
- T037/T038 in Phase 8
- T048/T049 in Phase 10 (US8)
- T042/T043 in Polish

---

## Parallel Example: Foundational Gemini Migration

```text
# After T007 shared client exists:
Task: T008 document.routes.js
Task: T009 resume-generator.service.js
Task: T010 job.routes.js
Task: T011 applicantRanking.model.js
Task: T012 career-path.routes.js
```

---

## Implementation Strategy

### MVP First (PESO Demo Minimum)

1. Phase 1 → Phase 2 (T005–T015)
2. Phase 3 US1 + Phase 4 US2 + Phase 5 US3 + Phase 6 US4 + Phase 7 US5
3. STOP and VALIDATE User Manual Applicant 1–8 + Admin ranking
4. Then US6 / US7 / Polish

### Incremental Delivery

1. Foundational security + Gemini → demo-safe AI
2. US1–US2 → accounts and documents
3. US3–US4 → apply loop
4. US5 → admin ranking
5. US6–US7 → ops extras
6. US8 → loading, process, and system optimization

### Suggested MVP Scope

**T001–T036** (Setup + Foundational + US1–US5) for a complete hire-loop demo.

---

## Notes

- Client lives outside this git root; still list as `../IntelliHire-Client/...`
- Prefer fixing existing routes over rewrites (Constitution VIII)
- Do not invent skills in recommendation prompts (Constitution VII)
- Next command: `/speckit-implement` starting at **T005** (authorize) then **T007** (Gemini client)

---

## Phase Convergence

Post-implementation convergence notes (client + server):

- **T005 / T006:** `authorize` middleware fixed and applied on privileged routes.
- Secrets scrubbed from tracked config / example env guidance; use `.env` locally only.
- Uploads ACL hardened so document files are not anonymously world-readable.
- Route unshadow issues addressed (specific paths before `/:id` where required).
- **OpenAI** (`OPENAI_API_KEY` / `src/utils/llmClient.js`) supersedes Gemini migration tasks **T007–T014** — runtime AI is OpenAI-only; treat those Gemini tasks as historical / superseded.
