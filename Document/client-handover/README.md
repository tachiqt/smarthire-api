# SmartHire Hub — Client Handover Documentation

**Product names:** SmartHire Hub / IntelliHire  
**Client:** Public Employment Service Office (PESO), City of Sto. Tomas  
**Stack:** Next.js (web) · Express API · MongoDB Atlas · Google Cloud Run · OpenAI · Gmail SMTP · GCS

This folder is the **official turnover package**. Start here, then follow the numbered guides in order for onboarding, operations, and acceptance testing.

---

## Document map

| # | Document | Audience | Purpose |
|---|----------|----------|---------|
| 01 | [System Overview](./01-system-overview.md) | All stakeholders | What the system is, roles, URLs, repositories |
| 02 | [User Manual — Applicant](./02-user-manual-applicant.md) | Job seekers / PESO trainers | Day-to-day applicant workflows |
| 03 | [User Manual — Employer](./03-user-manual-employer.md) | Private employers | Post jobs, review applicants, rankings |
| 04 | [User Manual — Admin (PESO)](./04-user-manual-admin.md) | PESO administrators | Jobs, companies, rankings, banners, reports |
| 05 | [Deployment Guide](./05-deployment-guide.md) | IT / DevOps | Deploy and update API + web on GCP |
| 06 | [Operations Runbook](./06-operations-runbook.md) | IT support | Monitoring, incidents, common fixes |
| 07 | [Testing Guide](./07-testing-guide.md) | QA / developers | Automated + manual test strategy |
| 08 | [UAT Checklist](./08-uat-checklist.md) | Client acceptance team | Sign-off test cases by role |
| 09 | [Environment & Secrets](./09-environment-and-secrets.md) | IT / DevOps | Env vars, Secret Manager, handover template |
| 10 | [Support & Maintenance](./10-support-maintenance.md) | Client + vendor | SLAs, backups, change process |
| 11 | [Turnover Checklist](./11-turnover-checklist.md) | Project managers | Formal delivery sign-off |
| 12 | [Glossary & FAQ](./12-glossary-faq.md) | All users | Terms and frequent questions |
| 13 | [GitHub & Docker](./13-github-and-docker.md) | IT / developers | Private repos, clone, Docker Compose |

---

## Source code (private GitHub)

| Component | Repository |
|-----------|------------|
| Backend API | https://github.com/tachiqt/smarthire-api |
| Frontend Web | https://github.com/tachiqt/smarthire-web |

Clone + Docker: [13-github-and-docker.md](./13-github-and-docker.md)

---

## Related technical docs (in this repo)

| Document | Location |
|----------|----------|
| GCP deploy (detailed) | [`../GCP_DEPLOY.md`](../GCP_DEPLOY.md) |
| System architecture & diagrams | [`../System-Architecture-and-Diagrams.md`](../System-Architecture-and-Diagrams.md) |
| Security risk summary | [`../Security-Risk-Summary.md`](../Security-Risk-Summary.md) |
| Email / SMTP setup | [`../../EMAIL_SETUP.md`](../../EMAIL_SETUP.md) |
| Security testing checklist | [`../../specs/001-intellihire-platform/checklists/security-testing.md`](../../specs/001-intellihire-platform/checklists/security-testing.md) |
| Original PDF user manual | [`../User Manual Smart Hire Hub (1).pdf`](../User%20Manual%20Smart%20Hire%20Hub%20(1).pdf) |
| Spec (product goals) | [`../../specs/001-intellihire-platform/spec.md`](../../specs/001-intellihire-platform/spec.md) |

---

## Production endpoints (current GCP)

| Service | URL |
|---------|-----|
| Web (frontend) | `https://smarthire-web-i3gelz4h6a-as.a.run.app` |
| API (backend) | `https://smarthire-api-i3gelz4h6a-as.a.run.app` |
| API health | `GET https://smarthire-api-i3gelz4h6a-as.a.run.app/` |

> If URLs change after re-deploy, update this table and `CORS_ORIGINS` / `CLIENT_URL` on the API.

---

## Roles at a glance

| Role | Who | Primary capabilities |
|------|-----|----------------------|
| **Applicant** | Job seekers / citizens | Register, verify email, profile, PDS/resume, apply, track status, AI recommendations, career path |
| **Employer** | Private company users | Manage company profile, post/edit jobs, review applications, view rankings for own jobs |
| **Admin** | PESO staff | Full dashboard: jobs, companies, rankings, banners, analytics/reports, system oversight |

---

## Suggested reading order

1. **Client leadership:** 01 → 11 → 12  
2. **PESO operators:** 01 → 02 → 03 → 04 → 08  
3. **IT / hosting:** 01 → 05 → 06 → 09 → 10  
4. **QA / acceptance:** 07 → 08 → 11  

---

## Document control

| Field | Value |
|-------|--------|
| Package version | 1.0 |
| Prepared for | Client turnover |
| Repositories | `SmartJob` (API), `IntelliHire-Client` (web) |
| Last updated | 2026-10-06 |

*Keep this package with the source repositories and update URLs/secrets inventory whenever production changes.*
