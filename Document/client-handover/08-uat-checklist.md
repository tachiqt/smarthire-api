# 08 — UAT Checklist (Client Acceptance)

**Purpose:** Formal user acceptance testing for SmartHire Hub before / during turnover.  
**Pass rule:** All **P0** cases pass. **P1** cases pass or have written waivers.  
**Related:** Full developer checklist also lives in `specs/001-intellihire-platform/checklists/uat-manual-testing.md`.

| Field | Value |
|-------|--------|
| Environment URL (web) | |
| Environment URL (api) | |
| Tester | |
| Date | |
| Build / revision | |

Mark **Pass/Fail** during the run. Attach screenshots for failures.

---

## A. Applicant

| ID | P | Steps | Expected | Pass/Fail | Notes |
|----|---|-------|----------|-----------|-------|
| APP-A01 | P0 | Register with required fields | Account created; verification prompted | | |
| APP-A02 | P0 | Login before verify | Blocked with clear message | | |
| APP-A03 | P0 | Verify email; login | Applicant area loads | | |
| APP-A04 | P0 | Wrong password | Error; no access | | |
| APP-A05 | P1 | Forgot password flow | Reset email/link works | | |
| APP-P01 | P0 | Edit profile (summary, experience, education); save | Persists after reload | | |
| APP-D01 | P0 | Upload text-based PDS PDF | Stored / processed | | |
| APP-D02 | P0 | Upload resume PDF | Stored / processed | | |
| APP-D03 | P0 | Upload image-only PDF | Clear rejection | | |
| APP-J01 | P0 | Open Find Jobs | List loads | | |
| APP-J02 | P0 | Open Recommendations (docs uploaded) | Ordered jobs or clear empty state | | |
| APP-AP01 | P0 | Apply to private job + cover letter | Confirmation; appears in My Applications | | |
| APP-AP02 | P0 | Apply to government job without PDS | Explicit PDS-required error | | |
| APP-AP03 | P0 | Apply to government job with PDS | Accepted | | |
| APP-T01 | P0 | Admin/employer updates status; applicant refreshes | New status visible | | |
| APP-T02 | P1 | Withdraw application | Status Withdrawn | | |
| APP-C01 | P1 | Open Career Path with docs | Suggestions or graceful message | | |

---

## B. Employer

| ID | P | Steps | Expected | Pass/Fail | Notes |
|----|---|-------|----------|-----------|-------|
| EMP-A01 | P0 | Login as employer | Employer dashboard | | |
| EMP-A02 | P0 | Open Company Profile | Linked company shown | | |
| EMP-J01 | P0 | Post a job | Listing created | | |
| EMP-J02 | P0 | Edit own job | Changes saved | | |
| EMP-J03 | P0 | Activate / pause job | Status updates | | |
| EMP-AP01 | P0 | Applications filtered by job | Only that job’s applicants | | |
| EMP-AP02 | P0 | Update application status | Saved; applicant can see it | | |
| EMP-R01 | P0 | Open ranking for own job | Rankings load | | |
| EMP-ISO01 | P0 | Open admin URL while logged in as employer | Redirected / denied | | |
| EMP-ISO02 | P0 | Attempt to modify another company’s job (API/UI) | Forbidden / no access | | |

---

## C. Admin (PESO)

| ID | P | Steps | Expected | Pass/Fail | Notes |
|----|---|-------|----------|-----------|-------|
| ADM-D01 | P0 | Login as admin | Dashboard + stats | | |
| ADM-J01 | P0 | Create job (all sections) | Saved; listed | | |
| ADM-J02 | P0 | Edit job | Changes persist | | |
| ADM-J03 | P1 | Pause / activate job | Status correct | | |
| ADM-R01 | P0 | Ranking for job with ≥3 applicants | Scores + order shown | | |
| ADM-R02 | P0 | View ATS resume for ranked applicant | Opens / downloads | | |
| ADM-R03 | P0 | Update applicant status from ranking | Applicant sees update | | |
| ADM-R04 | P1 | Manual rank adjust | New order persists | | |
| ADM-C01 | P0 | Add company | Appears in list | | |
| ADM-C02 | P1 | Mark government + docs | Flags/docs saved | | |
| ADM-REP01 | P0 | Export All Reports | File downloads | | |
| ADM-B01 | P0 | Create banner with schedule | Saved | | |
| ADM-B02 | P1 | View landing while banner active | Banner visible | | |

---

## D. Cross-cutting

| ID | P | Steps | Expected | Pass/Fail | Notes |
|----|---|-------|----------|-----------|-------|
| X-01 | P1 | Register with SMTP configured | Verification email received | | |
| X-02 | P1 | Upload larger PDF | Progress / no frozen UI | | |
| X-03 | P1 | Admin lists with many records | Pagination; responsive | | |
| X-04 | P0 | From web origin, call API | No CORS errors in console | | |
| X-05 | P2 | Invalid OpenAI key (staging only) | Graceful AI error/fallback | | |

---

## E. PESO demo walkthrough (final gate)

Run in order and mark complete:

**Applicant:** Register/verify → Profile → Documents → Recommendations → Apply → Track status  

**Admin:** Dashboard → Create job → Ranking → Add company → Export reports → Create banner  

**Employer:** Login → Post job → Applications → Ranking → Confirm isolation from admin  

| Path | Complete? | Notes |
|------|-----------|-------|
| Applicant | | |
| Admin | | |
| Employer | | |

---

## Sign-off

| Role | Name | Signature / Date | Result |
|------|------|------------------|--------|
| PESO representative | | | Accept / Conditional / Reject |
| IT representative | | | Accept / Conditional / Reject |
| Vendor / delivery lead | | | |

**Conditions / waivers:**

_List any P1 waivers with owner and target date._
