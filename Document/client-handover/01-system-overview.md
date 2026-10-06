# 01 — System Overview

## 1. Purpose

**SmartHire Hub (IntelliHire)** is a web-based job portal for the **Public Employment Service Office (PESO) of the City of Sto. Tomas**. It connects job seekers with opportunities using AI-assisted matching, document processing (PDS and resume), applicant ranking, and PESO administration tools.

## 2. Who uses the system

| Role | Typical users | Access |
|------|---------------|--------|
| Applicant | Citizens / job seekers | Self-registration + email verification (or Google Sign-In where enabled) |
| Employer | Private company recruiters | Account provisioned / linked to a company |
| Admin | PESO staff | Admin account (not via public Google self-signup) |

## 3. High-level architecture

```
Browser → Next.js Web (Cloud Run)
              ↓ REST /api
         Express API (Cloud Run)
              ↓
    ┌─────────┼──────────┬────────────┐
 MongoDB   GCS media   OpenAI API   Gmail SMTP
  Atlas    (uploads)   (matching)   (verify/reset)
```

For full diagrams and schema, see [`../System-Architecture-and-Diagrams.md`](../System-Architecture-and-Diagrams.md).

## 4. Repositories (private — GitHub `tachiqt`)

| Component | GitHub | Local folder (typical) | Runtime |
|-----------|--------|------------------------|---------|
| Backend API | https://github.com/tachiqt/smarthire-api | `smarthire-api` | Node.js / Express, port 5000 |
| Frontend web | https://github.com/tachiqt/smarthire-web | `IntelliHire-Client` (clone name) | Next.js, port 3000 |

Docker Compose and clone instructions: [13-github-and-docker.md](./13-github-and-docker.md).

## 5. Production services (GCP)

| Resource | Name / notes |
|----------|----------------|
| Project | GCP project hosting `smarthire-api` and `smarthire-web` |
| Region | `asia-southeast1` (Singapore) |
| Artifact Registry | `smarthire` |
| Secrets | Secret Manager (`MONGODB_URI`, `JWT_SECRET`, `OPENAI_API_KEY`, email secrets) |
| File storage | Google Cloud Storage bucket (private; served via API media routes) |
| Database | MongoDB Atlas (must be reachable from Cloud Run) |

## 6. Core features by domain

### Applicants
- Registration, email verification, login, password reset
- Profile (summary, experience, education)
- Document upload (resume + Personal Data Sheet / PDS)
- Browse jobs, AI job recommendations, apply with cover letter
- Track application status (Applied → Screening → Interview → Offered → Hired / Rejected / Withdrawn)
- Career path suggestions (when documents are available)

### Employers
- Company profile
- Create / edit / pause job postings for their company
- Review applications and update status
- View AI rankings for their own jobs only

### Admins (PESO)
- Dashboard analytics
- Create and manage all jobs
- Manage companies (including government agencies)
- Applicant ranking (AI scores, ATS resume, status updates, manual rank adjust)
- Banner / promotion management
- Reports export

## 7. Security principles (summary)

- Passwords hashed; sessions via JWT
- Role-based authorization on every protected API route
- Employers cannot access admin UI or other companies’ jobs
- Secrets never committed to git; stored in Secret Manager / env
- Rate limiting enabled in production
- CORS restricted to the approved web origin(s)

See also [`../Security-Risk-Summary.md`](../Security-Risk-Summary.md).

## 8. Dependencies outside the app

| Dependency | Required for | Client action if unavailable |
|------------|--------------|------------------------------|
| MongoDB Atlas | All data | System cannot serve jobs/applications |
| OpenAI API key | Matching, ranking enrichment, parsing assists | Features fall back or show errors |
| Gmail App Password / SMTP | Verification & reset emails | Users cannot verify / reset |
| GCS bucket | Logos, banners, documents | Uploads fail |
| Google OAuth client (optional) | Google Sign-In | Password login still works |

## 9. Local demo (developers)

```powershell
# API (SmartJob)
npm install
# configure .env — see 09-environment-and-secrets.md
npm run dev   # http://localhost:5000

# Web (IntelliHire-Client)
npm install
# set NEXT_PUBLIC_API_URL=http://localhost:5000/api
npm run dev   # http://localhost:3000
```

Optional local Mongo:

```powershell
docker compose -f docker-compose.local-mongo.yml --profile local-db up -d
```

## 10. Next steps for the client

1. Complete the [Turnover Checklist](./11-turnover-checklist.md).
2. Train PESO staff using the [Admin Manual](./04-user-manual-admin.md).
3. Run acceptance using the [UAT Checklist](./08-uat-checklist.md).
4. Assign IT ownership for [Deployment](./05-deployment-guide.md) and [Operations](./06-operations-runbook.md).
