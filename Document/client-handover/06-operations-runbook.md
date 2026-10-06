# 06 — Operations Runbook

**Audience:** IT support / system administrators  
**Goal:** Keep SmartHire Hub available, diagnose incidents, and perform routine maintenance.

---

## 1. Service inventory

| Service | How to check |
|---------|----------------|
| Web | Open production web URL; expect landing page |
| API | `GET /` and `GET /health` on API URL |
| MongoDB Atlas | Atlas console → cluster status; API logs `MongoDB Connected` |
| GCS | Upload a test logo/banner/document |
| Email | Trigger forgot-password or registration |
| OpenAI | Trigger ranking / recommendations; check logs for API errors |

---

## 2. Health signals

### Healthy
- API `/` → `"status":"ok"`, `"database":"connected"`
- Web loads; login succeeds
- Cloud Run revisions Ready = True

### Degraded
- API `/` → `"status":"degraded"`, `"database":"disconnected"`
- Data routes return **503** with JSON message
- CORS headers should still be present (API process up)

### Down
- Cloud Run returns HTML 503/500 without app JSON
- Check revision startup failures in Cloud Logging

---

## 3. Where to look (GCP)

```powershell
# Recent API logs
gcloud logging read "resource.type=cloud_run_revision AND resource.labels.service_name=smarthire-api" --limit=50 --freshness=1h

# Service status
gcloud run services describe smarthire-api --region=asia-southeast1
gcloud run services describe smarthire-web --region=asia-southeast1
```

Cloud Console → Cloud Run → select service → **Logs** / **Revisions**.

---

## 4. Incident playbooks

### 4.1 Users report CORS errors

1. Call API health from a browser or curl **with** `Origin: <web-url>`.
2. If response is Google Frontend HTML 503 → **API not starting** (not a CORS config bug).
3. Check logs for `MongoDB connection error` / `ENOTFOUND`.
4. Fix Atlas URI / network access; redeploy or update secret.
5. If API is up but origin blocked → set `CORS_ORIGINS` to the exact web URL (no trailing slash) and redeploy API.

### 4.2 Database unavailable

1. Verify Atlas cluster is not paused/deleted.
2. DNS: hostname in `MONGODB_URI` must resolve.
3. Atlas Network Access includes Cloud Run egress (`0.0.0.0/0` or VPC).
4. Update Secret Manager `MONGODB_URI` and force new Cloud Run revision.
5. Confirm logs show `MongoDB Connected`.

### 4.3 Email not delivering

1. Confirm secrets `EMAIL_USER`, `EMAIL_PASS`, `EMAIL_FROM`.
2. Gmail App Password (not regular password).
3. Ensure `RESEND_API_KEY` is **not** set if using Gmail-only.
4. Check Spam folders; review API logs for SMTP errors.
5. See [`../../EMAIL_SETUP.md`](../../EMAIL_SETUP.md).

### 4.4 Uploads failing

1. Confirm `GCS_BUCKET` env on API.
2. Runtime service account has `roles/storage.objectAdmin` on the bucket.
3. Check file type/size limits and applicant error messages.

### 4.5 AI features failing

1. Validate `OPENAI_API_KEY` secret and billing/quota on OpenAI.
2. Confirm `OPENAI_MODEL` (e.g. `gpt-4o-mini`).
3. Check API logs for 401/429 from OpenAI.
4. Communicate fallback behavior to PESO staff (manual ranking still possible).

### 4.6 Login / auth issues

1. Distinguish unverified email vs wrong password.
2. JWT secret rotation invalidates existing sessions — users must re-login.
3. Google Sign-In: client IDs must match on web (build-time) and API.

---

## 5. Routine maintenance

| Cadence | Task |
|---------|------|
| Daily | Spot-check web + login; glance at Cloud Run error logs |
| Weekly | Review failed jobs / email errors; Atlas storage growth |
| Monthly | Rotate review of IAM access; export backup confirmation from Atlas |
| Quarterly | Dependency updates (Node packages) in a staging revision first |
| As needed | Banner cleanup; deactivate stale jobs; user offboarding |

---

## 6. Backups

| Data | Backup method | Owner |
|------|---------------|-------|
| MongoDB | Atlas continuous backup / snapshots (enable in Atlas) | IT |
| GCS objects | GCS versioning / backup policy (enable if required) | IT |
| Secrets | Documented in sealed client vault (not git) | IT |
| Source code | Git remotes (GitHub/GitLab) | Development owner |

**Restore drill:** At least once before go-live, restore Atlas snapshot to a test DB and point a non-prod API at it.

---

## 7. Scaling notes

- Cloud Run scales to zero by default → cold starts.
- Set `min-instances=1` for snappier UX (higher cost).
- Without `REDIS_URL`, rate limits are per-instance (accepted residual risk).
- Prefer Redis/Memorystore before raising max instances if brute-force risk is high.

---

## 8. Escalation matrix (fill at turnover)

| Severity | Example | First responder | Escalate to |
|----------|---------|-----------------|-------------|
| P1 | Site down / data loss | IT on-call | Vendor / original developers |
| P2 | Email/AI degraded | IT | Vendor if >4h |
| P3 | UI cosmetic / training | PESO admin | Product owner |

Record names/phones in the client’s internal directory; do not commit personal numbers to git if policy forbids it.
