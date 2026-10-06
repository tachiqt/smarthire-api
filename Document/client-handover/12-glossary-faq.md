# 12 — Glossary & FAQ

---

## Glossary

| Term | Meaning |
|------|---------|
| **SmartHire Hub / IntelliHire** | Product names for this PESO job portal |
| **PESO** | Public Employment Service Office |
| **Applicant** | Job seeker role |
| **Employer** | Company recruiter role (scoped to one company) |
| **Admin** | PESO staff role with full management tools |
| **PDS** | Personal Data Sheet (government application document) |
| **ATS resume** | Applicant Tracking System–oriented resume view/output |
| **Ranking** | Ordered list of applicants scored against a job |
| **Matching / recommendations** | AI-assisted job suggestions for applicants |
| **Cloud Run** | Google Cloud service that hosts the API and web containers |
| **Atlas** | MongoDB Atlas — managed database |
| **GCS** | Google Cloud Storage — file uploads |
| **CORS** | Browser security rule controlling which websites may call the API |
| **JWT** | JSON Web Token — used for authenticated API sessions |
| **Secret Manager** | GCP store for passwords/API keys |
| **UAT** | User Acceptance Testing |

---

## FAQ

### General

**Q: Who should use which account type?**  
A: Citizens → Applicant. Private companies → Employer. PESO staff → Admin.

**Q: Can one person have multiple roles?**  
A: Accounts are role-based. Use separate accounts if someone needs more than one role.

### Applicants

**Q: Why can’t I log in after registering?**  
A: Verify your email first. Check Spam and use Resend if needed.

**Q: Why can’t I apply to a government job?**  
A: Upload a valid PDS PDF first.

**Q: Why are recommendations empty?**  
A: Upload resume/PDS and wait for processing; ensure jobs are active.

### Employers / Admin

**Q: Why don’t I see another company’s applicants?**  
A: By design. Employers only see their own company data.

**Q: Is AI ranking the final hiring decision?**  
A: No. It is decision support. Humans remain responsible for hiring.

### Technical

**Q: The browser says “blocked by CORS” — is the website misconfigured?**  
A: Often the API is down or returning an error page without CORS headers (for example MongoDB unavailable). Check API health and Cloud Run logs first, then verify `CORS_ORIGINS` matches the exact web URL.

**Q: We changed the web URL — what else must change?**  
A: Redeploy API with updated `CLIENT_URL`, `FRONTEND_URL`, and `CORS_ORIGINS`. Update Google OAuth authorized origins. Rebuild web if `NEXT_PUBLIC_APP_URL` changed.

**Q: Where are passwords and API keys stored?**  
A: In Google Secret Manager / environment variables — never in the public git repo. See [09-environment-and-secrets.md](./09-environment-and-secrets.md).

**Q: How do we update the live site after a code fix?**  
A: Follow [05-deployment-guide.md](./05-deployment-guide.md) (rebuild image → Cloud Run deploy → smoke test).

**Q: What if MongoDB Atlas was deleted?**  
A: Create a new cluster, restore from backup if available, update `MONGODB_URI`, redeploy/update the API revision. Without a database the app cannot serve jobs or applications.

---

## Where to go next

| Need | Document |
|------|----------|
| Train users | Role manuals 02–04 |
| Host / deploy | 05 + `GCP_DEPLOY.md` |
| Fix outages | 06 Operations Runbook |
| Accept the system | 08 UAT + 11 Turnover Checklist |
