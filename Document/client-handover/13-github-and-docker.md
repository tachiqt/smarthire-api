# 13 — GitHub Repositories & Docker Setup

**GitHub owner:** [tachiqt](https://github.com/tachiqt)  
**Visibility:** Private

| Component | Repository | Clone URL |
|-----------|------------|-----------|
| Backend API | [tachiqt/smarthire-api](https://github.com/tachiqt/smarthire-api) | `https://github.com/tachiqt/smarthire-api.git` |
| Frontend Web | [tachiqt/smarthire-web](https://github.com/tachiqt/smarthire-web) | `https://github.com/tachiqt/smarthire-web.git` |

Clone them as **sibling folders** (required by `docker-compose.yml`):

```text
your-work/
  smarthire-api/     ← backend
  smarthire-web/     ← frontend (path ../IntelliHire-Client or rename — see below)
```

> The compose file builds the web image from `../IntelliHire-Client` by default. Either rename the web clone to `IntelliHire-Client`, or set `WEB_CONTEXT` (see §3).

---

## 1. Clone (private access)

You need permission on the private repos (SSH key or `gh auth login`).

```powershell
cd C:\path\to\your-work

git clone https://github.com/tachiqt/smarthire-api.git
git clone https://github.com/tachiqt/smarthire-web.git IntelliHire-Client
```

Using GitHub CLI:

```powershell
gh repo clone tachiqt/smarthire-api
gh repo clone tachiqt/smarthire-web IntelliHire-Client
```

---

## 2. Local development (without Docker)

### API (`smarthire-api`)

```powershell
cd smarthire-api
copy .env.example .env
# Edit .env — set MONGODB_URI, JWT_SECRET, EMAIL_*, OPENAI_API_KEY
npm install
npm run dev
# http://localhost:5000
```

### Web (`IntelliHire-Client` / smarthire-web)

```powershell
cd IntelliHire-Client
copy .env.example .env.local
# NEXT_PUBLIC_API_URL=http://localhost:5000/api
npm install
npm run dev
# http://localhost:3000
```

---

## 3. Docker Compose (API + Web + Redis)

Prerequisites: [Docker Desktop](https://www.docker.com/products/docker-desktop/) running.

From **`smarthire-api`** (with web repo as sibling `../IntelliHire-Client`):

```powershell
cd smarthire-api
copy .env.example .env
# Set at least:
#   MONGODB_URI=...
#   JWT_SECRET=...
#   CLIENT_URL=http://localhost:3000
#   FRONTEND_URL=http://localhost:3000
#   CORS_ORIGINS=http://localhost:3000
#   NEXT_PUBLIC_API_URL=http://localhost:5000/api
#   NEXT_PUBLIC_API_BASE_URL=http://localhost:5000

docker compose up --build -d
```

| Service | URL |
|---------|-----|
| Web | http://localhost:3000 |
| API | http://localhost:5000 |
| Redis | localhost:6379 (internal for rate limits) |

Stop:

```powershell
docker compose down
```

### Optional local MongoDB (instead of Atlas)

```powershell
docker compose -f docker-compose.yml -f docker-compose.local-mongo.yml --profile local-db up --build -d
```

Then in `.env`:

```env
MONGODB_URI=mongodb://host.docker.internal:27017/intellihire
```

(On Linux you may need `mongodb://mongo:27017/intellihire` and attach the api service to the mongo network — prefer Atlas for simplicity.)

### Build web only (standalone)

```powershell
cd IntelliHire-Client
docker build `
  --build-arg NEXT_PUBLIC_API_URL=http://localhost:5000/api `
  --build-arg NEXT_PUBLIC_API_BASE_URL=http://localhost:5000 `
  --build-arg NEXT_PUBLIC_APP_URL=http://localhost:3000 `
  --build-arg BACKEND_URL=http://localhost:5000 `
  -t smarthire-web:local .
```

### Build API only

```powershell
cd smarthire-api
docker build -t smarthire-api:local .
```

---

## 4. Docker files reference

| File | Repo | Purpose |
|------|------|---------|
| `Dockerfile` | API | Production Node 20 image (port 5000) |
| `Dockerfile` | Web | Next.js standalone image (port 3000) |
| `docker-compose.yml` | API | Orchestrates redis + api + web |
| `docker-compose.local-mongo.yml` | API | Optional local Mongo profile |
| `.dockerignore` | both | Keeps images small / excludes secrets |

**Important:** Next.js `NEXT_PUBLIC_*` values are baked at **image build** time. Changing the API URL requires rebuild of the web image.

---

## 5. Push updates to GitHub

```powershell
# API
cd smarthire-api
git checkout main
git add -A
git status   # confirm .env is NOT listed
git commit -m "Describe your change"
git push origin main

# Web
cd ..\IntelliHire-Client
git checkout main
git add -A
git status
git commit -m "Describe your change"
git push origin main
```

---

## 6. Production (GCP Cloud Run)

Docker images above are the same ones used for Cloud Run. Full steps:

- [05-deployment-guide.md](./05-deployment-guide.md)
- [`../GCP_DEPLOY.md`](../GCP_DEPLOY.md)

```powershell
# From smarthire-api
.\scripts\gcp\deploy-api.ps1 -ProjectId YOUR_PROJECT -FrontendUrl https://YOUR_WEB.run.app

# Web (point -ClientRoot at the smarthire-web / IntelliHire-Client folder)
.\scripts\gcp\deploy-web.ps1 -ProjectId YOUR_PROJECT -ApiUrl https://YOUR_API.run.app -ClientRoot ..\IntelliHire-Client
```

---

## 7. Collaborator access

1. GitHub → repo → **Settings** → **Collaborators**  
2. Invite client IT with **Write** or **Admin** as agreed  
3. Prefer deploy keys / CI for servers; do not put personal PATs in the app  

---

## 8. Security reminders

- `.env` / `.env.local` are gitignored — never commit them  
- `/uploads` is gitignored (PII / demo credentials)  
- Rotate `JWT_SECRET`, Atlas password, OpenAI key, and Gmail App Password after turnover  
