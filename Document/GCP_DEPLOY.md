# SmartHire Hub — GCP Cloud Run Deploy Guide
#
# Stack: Cloud Run (API + Web) · MongoDB Atlas on GCP · Gmail SMTP
# Region default: asia-southeast1 (Singapore)
#
# Prerequisites
# - gcloud CLI authenticated (`gcloud auth login`)
# - Billing-enabled GCP project
# - Docker Desktop running (for local image builds)
# - MongoDB Atlas cluster with Provider = GCP (same/near asia-southeast1)
# - Gmail account with 2FA + App Password (do NOT set RESEND_API_KEY on Cloud Run)

---

## 1. One-time GCP setup

```powershell
# From SmartJob repo root
.\scripts\gcp\setup-gcp.ps1 -ProjectId YOUR_GCP_PROJECT_ID
```

This enables APIs, creates Artifact Registry repo `smarthire`, and prints next steps.

Manual equivalent:

```powershell
gcloud config set project YOUR_GCP_PROJECT_ID
gcloud services enable run.googleapis.com artifactregistry.googleapis.com secretmanager.googleapis.com cloudbuild.googleapis.com
gcloud artifacts repositories create smarthire `
  --repository-format=docker `
  --location=asia-southeast1 `
  --description="SmartHire Hub images"
```

---

## 2. MongoDB Atlas on GCP

1. Atlas → Create/migrate cluster → **Google Cloud** → region e.g. **Hong Kong / Singapore / Taiwan** (closest to `asia-southeast1`).
2. Database Access → database user + password.
3. Network Access → add `0.0.0.0/0` (Cloud Run egress IPs are dynamic; tighten later with VPC if needed).
4. Connect → Drivers → copy URI → use as `MONGODB_URI`  
   Example: `mongodb+srv://USER:PASS@cluster.xxxxx.mongodb.net/intellihire?retryWrites=true&w=majority`

No application code change — Mongoose uses `MONGODB_URI` as today.

---

## 3. Gmail SMTP

1. Google Account → Security → 2-Step Verification → App passwords → create one for “Mail”.
2. Set on Cloud Run API (Secret Manager or env):

| Variable | Value |
|----------|--------|
| `EMAIL_HOST` | `smtp.gmail.com` |
| `EMAIL_PORT` | `587` |
| `EMAIL_USER` | your full Gmail address |
| `EMAIL_PASS` | 16-char App Password (no spaces) |
| `EMAIL_FROM` | `"SmartHire Hub" <your@gmail.com>` |

**Do not** set `RESEND_API_KEY` on GCP, or the API will prefer Resend over Gmail.

---

## 4. Secret Manager — required secrets

Create secrets (values from your local `.env` / Atlas / Gmail):

| Secret name | Used by | Notes |
|-------------|---------|--------|
| `MONGODB_URI` | API | Atlas on GCP connection string |
| `JWT_SECRET` | API | Long random string |
| `OPENAI_API_KEY` | API | AI features |
| `EMAIL_USER` | API | Gmail address |
| `EMAIL_PASS` | API | Gmail App Password |
| `EMAIL_FROM` | API | From header |

Example create:

```powershell
echo -n "mongodb+srv://..." | gcloud secrets create MONGODB_URI --data-file=-
# update later:
# echo -n "new-value" | gcloud secrets versions add MONGODB_URI --data-file=-
```

Grant Cloud Run runtime SA access:

```powershell
$PROJECT_NUMBER = gcloud projects describe YOUR_GCP_PROJECT_ID --format="value(projectNumber)"
gcloud secrets add-iam-policy-binding MONGODB_URI `
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" `
  --role="roles/secretmanager.secretAccessor"
# Repeat for each secret above
```

Or use `.\scripts\gcp\grant-secret-access.ps1 -ProjectId YOUR_GCP_PROJECT_ID`.

### Non-secret env vars (plain on Cloud Run)

| Variable | Example |
|----------|---------|
| `NODE_ENV` | `production` |
| `EMAIL_HOST` | `smtp.gmail.com` |
| `EMAIL_PORT` | `587` |
| `OPENAI_MODEL` | `gpt-4o-mini` |
| `RATE_LIMIT_ENABLED` | `true` |
| `CLIENT_URL` | `https://smarthire-web-XXXX.asia-southeast1.run.app` |
| `FRONTEND_URL` | same as `CLIENT_URL` |
| `CORS_ORIGINS` | same as `CLIENT_URL` (comma-separated if multiple) |
| `GOOGLE_CLIENT_ID` | Google OAuth **Web** client ID (same value as frontend `NEXT_PUBLIC_GOOGLE_CLIENT_ID`) |
| `RATE_LIMIT_ENABLED` | `true` (recommended in production) |
| `GCS_BUCKET` | GCS bucket name for logos, banners, profiles, documents (private; served via `/api/media` and authenticated document routes). Cloud Run runtime SA needs `roles/storage.objectAdmin`. |
| `REDIS_URL` | Optional. When **unset**, rate limits use **in-memory store per Cloud Run instance** (residual risk under multi-instance scale). Set a Memorystore/Redis URL for shared limits across instances. |

Set `CLIENT_URL` / `FRONTEND_URL` / `CORS_ORIGINS` **after** the web service URL is known (redeploy API once).

### Google Cloud Storage (uploads)

Logos, banners, profile photos, and documents are stored in a **private** GCS bucket. Marketing files are streamed through `GET /api/media/...`; documents stay on authenticated APIs.

```powershell
$PROJECT_ID = "project-0c52cd6b-9a55-42dd-a1c"
$BUCKET = "smarthire-hub-media-0c52cd6b"
gcloud services enable storage.googleapis.com --project=$PROJECT_ID
gcloud storage buckets create "gs://$BUCKET" --project=$PROJECT_ID --location=asia-southeast1 --uniform-bucket-level-access
$PROJECT_NUMBER = gcloud projects describe $PROJECT_ID --format="value(projectNumber)"
gcloud storage buckets add-iam-policy-binding "gs://$BUCKET" `
  --member="serviceAccount:${PROJECT_NUMBER}-compute@developer.gserviceaccount.com" `
  --role="roles/storage.objectAdmin"
```

Set `GCS_BUCKET` on Cloud Run (plain env, not a secret). Cloudflare R2 is no longer used.

### Rate limiting residual risk (accepted unless Redis is provisioned)

- Default Cloud Run deploy does **not** require Redis.
- Without `REDIS_URL`, each revision instance tracks its own counters. Attackers distributed across instances may get higher effective quotas.
- **Accepted residual risk** until `REDIS_URL` is configured; prefer enabling Redis before raising instance max above 1 if auth brute-force is a concern.

### Google Sign-In setup

1. Google Cloud Console → APIs & Services → Credentials → Create **OAuth client ID** (Web application).
2. Authorized JavaScript origins: your web URL(s), e.g. `http://localhost:3000` and `https://smarthire-web-….run.app`.
3. Authorized redirect URIs: same origins (GIS popup flow mainly needs origins).
4. Put the client ID in:
   - API: `GOOGLE_CLIENT_ID`
   - Web: `NEXT_PUBLIC_GOOGLE_CLIENT_ID` (must be present at **build** time for Next.js)
5. New Google users are created as **applicants** (verified).
6. Existing **password** accounts must confirm password to link Google (409 `requiresLink`).
7. **Admin** accounts cannot use Google Sign-In until `googleId` is linked out-of-band (not via the public Continuity button).

---

## 5. Deploy API (Cloud Run)

```powershell
.\scripts\gcp\deploy-api.ps1 `
  -ProjectId YOUR_GCP_PROJECT_ID `
  -FrontendUrl "https://PLACEHOLDER.run.app"
```

First deploy can use a placeholder frontend URL; after web is up, redeploy API with the real URL.

Script builds [`Dockerfile`](../Dockerfile), pushes to Artifact Registry, deploys `smarthire-api`.

Health check: `GET https://<api-url>/`

---

## 6. Deploy Web (Cloud Run)

After API URL is known:

```powershell
.\scripts\gcp\deploy-web.ps1 `
  -ProjectId YOUR_GCP_PROJECT_ID `
  -ApiUrl "https://smarthire-api-XXXX.asia-southeast1.run.app" `
  -ClientRoot "C:\Users\Mark Vincent Perez\OneDrive\Desktop\IntelliHire-Client"
```

This builds the Next.js image with:

- `NEXT_PUBLIC_API_URL=https://<api>/api`
- `NEXT_PUBLIC_API_BASE_URL=https://<api>`
- `NEXT_PUBLIC_APP_URL=https://<web>` (set after first web URL or pass `-AppUrl`)
- `BACKEND_URL=https://<api>` (server rewrites)

Then redeploy API with `-FrontendUrl` = web URL.

---

## 7. Deploy order (recommended)

1. `setup-gcp.ps1`
2. Create Atlas (GCP) + Gmail App Password + Secret Manager secrets
3. `deploy-api.ps1` (placeholder CORS OK)
4. `deploy-web.ps1` with real `-ApiUrl`
5. `deploy-api.ps1` again with real `-FrontendUrl`
6. Run smoke checklist below

---

## 8. Post-deploy smoke checklist

| # | Check | How | Pass? |
|---|--------|-----|-------|
| 1 | API health | Browser/curl `GET https://<api>/` returns OK / app banner | |
| 2 | MongoDB | Cloud Run logs show `MongoDB Connected` | |
| 3 | Frontend loads | Open `https://<web>/` — landing renders | |
| 4 | Login | Admin or applicant login against Cloud Run API | |
| 5 | CORS | Login/API calls from web origin succeed (no CORS errors in console) | |
| 6 | Email | Forgot-password or register verification arrives via Gmail | |
| 7 | Upload | Applicant uploads resume; file stored (R2) and ATS starts | |
| 8 | Ranking / matching | Open Success Prediction or admin ranking for a job | |

Quick curl examples:

```powershell
Invoke-WebRequest https://YOUR_API_URL/
# After login in browser DevTools → Network: confirm /api/auth/login hits YOUR_API_URL
```

---

## 9. Troubleshooting

| Symptom | Fix |
|---------|-----|
| API crash on start | Check `MONGODB_URI` secret; Atlas Network Access allows `0.0.0.0/0` |
| CORS errors | Redeploy API with `CORS_ORIGINS`/`CLIENT_URL` = exact web URL (no trailing slash mismatch) |
| Email not sending | Confirm no `RESEND_API_KEY`; App Password correct; `EMAIL_HOST=smtp.gmail.com` |
| Frontend still calls localhost | Rebuild web image with correct `--build-arg NEXT_PUBLIC_API_URL=...` (public vars are bake-time) |
| Cold start slow | Normal for Cloud Run min-instances=0; set min instances=1 if needed (costs more) |

---

## 10. Optional Cloud Build

See [`cloudbuild.api.yaml`](../cloudbuild.api.yaml) and client `cloudbuild.web.yaml` for CI from connected repos.

---

*SmartHire Hub · GCP Cloud Run + Atlas (GCP) + Gmail SMTP*
