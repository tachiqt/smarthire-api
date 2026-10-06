# 09 — Environment Variables & Secrets Handover

**Audience:** IT / DevOps  
**Rule:** Never commit real secrets to git. Transfer live values through a sealed channel (password manager / encrypted vault).

---

## 1. Secret Manager (API — GCP)

| Secret name | Purpose | Rotated when |
|-------------|---------|--------------|
| `MONGODB_URI` | Atlas connection string | Cluster/user password change |
| `JWT_SECRET` | Signs auth tokens | Suspected compromise (forces re-login) |
| `OPENAI_API_KEY` | AI matching / parsing assists | Key leak or provider rotation |
| `EMAIL_USER` | SMTP username (Gmail) | Mailbox change |
| `EMAIL_PASS` | Gmail App Password | Password reset |
| `EMAIL_FROM` | From header | Branding / mailbox change |

Grant Cloud Run runtime SA `roles/secretmanager.secretAccessor` on each secret.

---

## 2. Plain environment variables (API)

| Variable | Example / guidance |
|----------|--------------------|
| `NODE_ENV` | `production` |
| `PORT` | Cloud Run sets this; local default `5000` |
| `EMAIL_HOST` | `smtp.gmail.com` |
| `EMAIL_PORT` | `587` |
| `OPENAI_MODEL` | `gpt-4o-mini` |
| `RATE_LIMIT_ENABLED` | `true` |
| `CLIENT_URL` | Exact web URL (no trailing slash) |
| `FRONTEND_URL` | Same as `CLIENT_URL` |
| `CORS_ORIGINS` | Same as web URL; comma-separated if multiple |
| `GOOGLE_CLIENT_ID` | OAuth Web client ID |
| `GCS_BUCKET` | GCS bucket name |
| `REDIS_URL` | Optional shared rate-limit store |
| `OPENAI_DAILY_CALL_LIMIT` | Optional cost guard (`0` = off) |

---

## 3. Frontend build arguments (Web)

These are baked into the Next.js build — changing them requires **rebuild/redeploy** of the web image.

| Variable | Example |
|----------|---------|
| `NEXT_PUBLIC_API_URL` | `https://smarthire-api-….run.app/api` |
| `NEXT_PUBLIC_API_BASE_URL` | `https://smarthire-api-….run.app` |
| `NEXT_PUBLIC_APP_URL` | `https://smarthire-web-….run.app` |
| `NEXT_PUBLIC_GOOGLE_CLIENT_ID` | Same OAuth client as API |
| `BACKEND_URL` | API base for server-side rewrites |

---

## 4. Local developer `.env` (API)

Create from team template (do not commit):

```env
NODE_ENV=development
PORT=5000
MONGODB_URI=mongodb+srv://...
JWT_SECRET=use-a-long-random-string
CLIENT_URL=http://localhost:3000
FRONTEND_URL=http://localhost:3000
CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
OPENAI_API_KEY=
OPENAI_MODEL=gpt-4o-mini
EMAIL_HOST=smtp.gmail.com
EMAIL_PORT=587
EMAIL_USER=
EMAIL_PASS=
EMAIL_FROM=SmartHire Hub <you@gmail.com>
GCS_BUCKET=
GOOGLE_CLIENT_ID=
```

---

## 5. Client handover inventory (fill at turnover)

Copy this table into the client’s private vault (not into git with real values).

| Item | Location | Value received? | Custodian |
|------|----------|-----------------|-----------|
| GCP project ID | | ☐ | |
| GCP owner / billing account | | ☐ | |
| `gcloud` access for IT | | ☐ | |
| Atlas project + cluster | | ☐ | |
| Atlas DB user password | | ☐ | |
| Secret Manager access | | ☐ | |
| OpenAI org / API key | | ☐ | |
| Gmail / SMTP mailbox | | ☐ | |
| OAuth client ID + secrets console access | | ☐ | |
| GCS bucket name | | ☐ | |
| Production web URL | | ☐ | |
| Production API URL | | ☐ | |
| Admin bootstrap account | | ☐ | |
| Domain / DNS (if custom) | | ☐ | |
| Git repository access (API + web) | | ☐ | |

---

## 6. Rotation checklist

1. Generate new secret value.  
2. Add new Secret Manager version **or** update env.  
3. Deploy / update Cloud Run revision.  
4. Verify smoke tests.  
5. Revoke old key at provider (Atlas user, OpenAI, Gmail app password).  
6. Record rotation date in the client vault.

---

## 7. Related docs

- [`../GCP_DEPLOY.md`](../GCP_DEPLOY.md)  
- [`../../EMAIL_SETUP.md`](../../EMAIL_SETUP.md)  
- [05-deployment-guide.md](./05-deployment-guide.md)
