# Ngrok static tunnel (SmartHire Hub)

Public URL (reserved domain, does not change on restart):

**https://darn-rerun-scooter.ngrok-free.dev**

The tunnel points at the **Next.js frontend** on port `3000` (production mode). API and upload requests are proxied to the local backend on port `5000` via Next.js rewrites, so everything uses one stable domain.

## Quick start (production)

Open **3 terminals**:

### 1. Backend (production)
```powershell
cd SmartJob
npm start
```

### 2. Frontend (production + ngrok URLs)
```powershell
cd IntelliHire-Client
npm run build:ngrok
npm run start:ngrok
```

### 3. Ngrok tunnel
```powershell
cd SmartJob
.\scripts\start-ngrok-tunnel.ps1
```

Then open: **https://darn-rerun-scooter.ngrok-free.dev**

### One-shot helper (opens new windows for API + frontend, then ngrok)
```powershell
cd SmartJob
.\scripts\start-prod-ngrok.ps1
```

## Email links

`SmartJob/.env` is set to use the ngrok URL for `CLIENT_URL` and `FRONTEND_URL` so verification/notification emails link to the public site.

Switch back to `http://localhost:3000` when you are done demoing through ngrok.

## Files

| File | Purpose |
|------|---------|
| `SmartJob/ngrok.yml` | Reserved domain config |
| `SmartJob/scripts/start-ngrok-tunnel.ps1` | Starts the tunnel |
| `SmartJob/scripts/start-prod-ngrok.ps1` | Production backend + frontend + ngrok |
| `IntelliHire-Client/.env.ngrok.local` | Production frontend public URLs for ngrok |
| `IntelliHire-Client/next.config.mjs` | Proxies `/api` and `/uploads` → `localhost:5000` |

## Troubleshooting

### Rebuild frontend after URL changes

`NEXT_PUBLIC_*` values are baked in at build time. After changing `.env.ngrok.local`, run `npm run build:ngrok` again.

### `ERR_NGROK_320` — domain reserved for another account

The domain must belong to the same ngrok account as your authtoken.

1. Open [ngrok Domains](https://dashboard.ngrok.com/domains)
2. Confirm `darn-rerun-scooter.ngrok-free.dev` is listed under **your** account
3. If not, either use the correct authtoken or reserve a new domain and update `ngrok.yml` + `.env.ngrok.local`

### Auth failed (`ERR_NGROK_4018`)

```powershell
ngrok config add-authtoken YOUR_TOKEN
```

The start script merges `%LOCALAPPDATA%\ngrok\ngrok.yml` with `SmartJob/ngrok.yml`.
