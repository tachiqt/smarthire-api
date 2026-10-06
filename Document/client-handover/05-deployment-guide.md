# 05 — Deployment Guide (Client / IT)

**Audience:** IT staff and DevOps responsible for hosting  
**Primary target:** Google Cloud Run (`asia-southeast1`)  
**Detailed reference:** [`../GCP_DEPLOY.md`](../GCP_DEPLOY.md)

---

## 1. What gets deployed

| Service | Source | Cloud Run name (typical) |
|---------|--------|---------------------------|
| API | `SmartJob` repo (`Dockerfile`) | `smarthire-api` |
| Web | `IntelliHire-Client` repo | `smarthire-web` |

Supporting services:

- MongoDB Atlas (database)
- Secret Manager (secrets)
- Artifact Registry (`smarthire` Docker repo)
- GCS bucket (uploads)
- Gmail SMTP (transactional email)
- OpenAI API (AI features)

---

## 2. Prerequisites

- [ ] GCP project with billing enabled
- [ ] `gcloud` CLI authenticated (`gcloud auth login`)
- [ ] Docker available (local builds) **or** Cloud Build enabled
- [ ] MongoDB Atlas cluster (GCP region near Singapore) with Network Access allowing Cloud Run
- [ ] Gmail account with App Password (or approved SMTP)
- [ ] OpenAI API key
- [ ] Access to private GitHub repos: [tachiqt/smarthire-api](https://github.com/tachiqt/smarthire-api) and [tachiqt/smarthire-web](https://github.com/tachiqt/smarthire-web)

Local Docker walkthrough: [13-github-and-docker.md](./13-github-and-docker.md).

---

## 3. One-time setup

From `SmartJob` root:

```powershell
.\scripts\gcp\setup-gcp.ps1 -ProjectId YOUR_GCP_PROJECT_ID
.\scripts\gcp\create-secrets.ps1 -ProjectId YOUR_GCP_PROJECT_ID
.\scripts\gcp\grant-secret-access.ps1 -ProjectId YOUR_GCP_PROJECT_ID
```

Create / confirm GCS bucket and IAM as described in [`../GCP_DEPLOY.md`](../GCP_DEPLOY.md) § Google Cloud Storage.

---

## 4. Recommended deploy order

1. Create Atlas + secrets + GCS  
2. Deploy **API** (CORS may use placeholder frontend URL)  
3. Deploy **Web** with real API URL  
4. Redeploy **API** with real `CLIENT_URL` / `FRONTEND_URL` / `CORS_ORIGINS`  
5. Run smoke tests (§7)

### API deploy (script)

```powershell
.\scripts\gcp\deploy-api.ps1 `
  -ProjectId YOUR_GCP_PROJECT_ID `
  -FrontendUrl "https://smarthire-web-XXXX.run.app"
```

### Web deploy (script)

```powershell
.\scripts\gcp\deploy-web.ps1 `
  -ProjectId YOUR_GCP_PROJECT_ID `
  -ApiUrl "https://smarthire-api-XXXX.run.app" `
  -ClientRoot "PATH\to\IntelliHire-Client"
```

### API via Cloud Build

```powershell
gcloud builds submit --config=cloudbuild.api.yaml `
  --substitutions=_FRONTEND_URL=https://smarthire-web-XXXX.run.app,_GOOGLE_CLIENT_ID=YOUR_OAUTH_CLIENT_ID
```

---

## 5. Critical environment variables

### API (Cloud Run)

| Variable | Notes |
|----------|--------|
| `MONGODB_URI` | Secret — Atlas connection string |
| `JWT_SECRET` | Secret — long random string |
| `OPENAI_API_KEY` | Secret |
| `EMAIL_USER` / `EMAIL_PASS` / `EMAIL_FROM` | Secrets |
| `CLIENT_URL` / `FRONTEND_URL` / `CORS_ORIGINS` | Exact web URL, no trailing slash |
| `GOOGLE_CLIENT_ID` | Same OAuth web client as frontend |
| `GCS_BUCKET` | Media bucket name |
| `NODE_ENV` | `production` |
| `RATE_LIMIT_ENABLED` | `true` recommended |

### Web (build-time Next.js)

| Variable | Notes |
|----------|--------|
| `NEXT_PUBLIC_API_URL` | `https://<api>/api` — baked at **build** time |
| `NEXT_PUBLIC_API_BASE_URL` | `https://<api>` |
| `NEXT_PUBLIC_APP_URL` | Web URL |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | OAuth client ID |
| `BACKEND_URL` | API base for server rewrites |

Full inventory: [09-environment-and-secrets.md](./09-environment-and-secrets.md).

---

## 6. Updating MongoDB URI (common production fix)

If Atlas hostname changes or cluster is recreated:

```powershell
# PowerShell: write new URI into Secret Manager (no trailing newline issues)
$uri = "mongodb+srv://USER:PASS@NEWHOST.mongodb.net/intellihire?retryWrites=true&w=majority"
$bytes = [System.Text.Encoding]::UTF8.GetBytes($uri)
[System.IO.File]::WriteAllBytes("$env:TEMP\mongo-uri.txt", $bytes)
gcloud secrets versions add MONGODB_URI --data-file="$env:TEMP\mongo-uri.txt"
Remove-Item "$env:TEMP\mongo-uri.txt" -Force

# Redeploy or force new revision so Cloud Run picks up latest secret
gcloud run services update smarthire-api --region=asia-southeast1 --update-secrets=MONGODB_URI=MONGODB_URI:latest
```

Confirm Atlas **Network Access** allows `0.0.0.0/0` (or configured VPC).

---

## 7. Post-deploy smoke checklist

| # | Check | Pass? |
|---|--------|-------|
| 1 | `GET https://<api>/` returns JSON status (ok or degraded) | |
| 2 | Cloud Run logs show `MongoDB Connected` | |
| 3 | Web landing page loads | |
| 4 | Applicant / admin login works | |
| 5 | Browser console shows **no CORS errors** | |
| 6 | Register / forgot-password email arrives | |
| 7 | Applicant can upload a resume PDF | |
| 8 | Admin can open ranking for a job with applicants | |

---

## 8. Rollback

1. List revisions:  
   `gcloud run revisions list --service=smarthire-api --region=asia-southeast1`
2. Route traffic to previous revision:  
   `gcloud run services update-traffic smarthire-api --region=asia-southeast1 --to-revisions=REVISION=100`
3. Repeat for `smarthire-web` if needed.

---

## 9. Common failures

| Symptom | Likely cause | Fix |
|---------|--------------|-----|
| Browser “CORS blocked” | API down / 502 HTML without CORS headers, or wrong `CORS_ORIGINS` | Fix Mongo/startup; set exact web origin; redeploy API |
| API `ENOTFOUND` Mongo host | Atlas cluster deleted/renamed | Update `MONGODB_URI` secret |
| Frontend still calls localhost | Web image built with wrong `NEXT_PUBLIC_*` | Rebuild web with correct build args |
| Emails not sent | Bad App Password / `RESEND_API_KEY` set | Use Gmail secrets only; remove Resend if unused |
| Cold starts slow | `min-instances=0` | Set min instances = 1 if budget allows |

---

## 10. Alternate hosts

Historical Render / Docker Hub blueprints exist (`render.yaml`, client deploy docs). **Current supported production path for turnover is GCP Cloud Run** as documented here and in `GCP_DEPLOY.md`.
