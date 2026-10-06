# 10 — Support & Maintenance

**Audience:** Client PESO leadership, IT, and (if retained) vendor support

---

## 1. Support model (fill at turnover)

| Tier | Handles | Response target (suggested) |
|------|---------|-----------------------------|
| L1 — PESO admin | User how-to, password resets coordination, content (jobs/banners) | Same business day |
| L2 — Client IT | Hosting, DNS, secrets, Cloud Run, Atlas, email deliverability | 4 business hours (P1 faster) |
| L3 — Vendor / developers (optional retainer) | Code defects, feature changes, complex incidents | Per contract |

Record contacts in the client’s internal directory.

---

## 2. What PESO admins can do without IT

- Create / pause jobs  
- Manage companies and banners  
- Update application statuses and rankings  
- Export reports  
- Guide applicants through registration (using Applicant Manual)

Escalate to IT when: site down, emails not sending, uploads failing, login broken for all users, CORS/API errors, AI permanently failing.

---

## 3. Change management

| Change type | Approval | Environment path |
|-------------|----------|------------------|
| Content (jobs, banners) | PESO admin | Production UI |
| Config / secrets | IT lead | Staging → Production |
| Application code | Product owner + IT | Dev → Staging → Production |
| Emergency hotfix | IT lead | Direct to prod with post-facto review |

Always keep a previous Cloud Run revision for rollback ([05-deployment-guide.md](./05-deployment-guide.md) §8).

---

## 4. Maintenance windows

Suggested: off-peak evenings / weekends for deploys that restart services.

Communicate to PESO before:
- MongoDB maintenance  
- Secret rotations that force logout  
- Web rebuilds that change public URLs  

---

## 5. Data privacy & retention

- Treat applicant PDS/resumes as personal data (Philippine Data Privacy Act).  
- Limit export distribution.  
- Define retention: how long applications, documents, and inactive accounts are kept.  
- Offboard staff: disable admin/employer accounts promptly.

---

## 6. Cost drivers (awareness)

| Driver | Notes |
|--------|-------|
| Cloud Run | CPU/memory/time; min-instances increase cost |
| MongoDB Atlas | Tier / storage |
| OpenAI | Matching, ranking enrichment, parsing assists |
| GCS | Storage + egress |
| Email | Gmail free tier limits; watch daily sends |

Optional guards: `OPENAI_DAILY_CALL_LIMIT` (see root `README.md`).

---

## 7. Training assets

| Role | Manual |
|------|--------|
| Applicant | [02-user-manual-applicant.md](./02-user-manual-applicant.md) |
| Employer | [03-user-manual-employer.md](./03-user-manual-employer.md) |
| Admin | [04-user-manual-admin.md](./04-user-manual-admin.md) |
| PDF original | [`../User Manual Smart Hire Hub (1).pdf`](../User%20Manual%20Smart%20Hire%20Hub%20(1).pdf) |

Recommended: one hands-on workshop per role using the UAT demo walkthrough.

---

## 8. Known operational dependencies

Documented earlier in the CORS/outage incident pattern: if MongoDB Atlas hostname is deleted or DNS fails, the API cannot serve job data. Monitor Atlas and keep `MONGODB_URI` current ([06-operations-runbook.md](./06-operations-runbook.md)).
