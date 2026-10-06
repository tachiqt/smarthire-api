# SmartHire Hub — Security Risk Summary

**Date:** 2026-08-12 (updated with hardening)  
**Audience:** Stakeholders and developers  
**Related checklist:** [specs/001-intellihire-platform/checklists/security-testing.md](../specs/001-intellihire-platform/checklists/security-testing.md)

## What this document is

This is a **high-level risk summary** from defensive code review and checklist alignment.

It is **not** a penetration test. It does not include attack procedures, exploit instructions, or tooling to probe the public site for break-ins.

---

## Strengths

- **JWT authentication** with inactive-user checks (`src/middleware/auth.middleware.js`). Normal API sessions use **Bearer header only**.
- **Email verification gate** on password login; registration limited to `applicant` / `employer` roles (`src/routes/auth.routes.js`).
- **Helmet** and an **origin allowlist CORS** configuration (`src/app.js`).
- **Rate limiting** for auth, uploads, AI, and email campaigns enabled by default (`src/middleware/rateLimit.middleware.js`, `src/config/rateLimit.config.js`).
- **Document upload** type/size filters and download access control (owner / admin / employer via application) (`src/routes/document.routes.js`). Document file downloads may use query `access_token` only on `GET /api/documents/:id/file` (`authDocumentFile`).
- **Media path** allowlisting and rejection of `..` traversal patterns (`src/routes/media.routes.js`).
- **Public static** mounts limited to banners, banner-templates, company-logos, profiles. `/uploads/documents`, `/uploads/pds`, and `/uploads/sample-resumes` return **403**.
- **Secrets** for Cloud Run intended via GCP Secret Manager; local `.env` files are gitignored.
- **Google Sign-In** verifies ID tokens server-side; new Google users are `applicant` only. Existing password accounts require **password confirmation** to link. **Admin** Google login is refused until linked out-of-band.

---

## Elevated risks (priority order)

1. **Mitigated (was High) — Google account linking**  
   Password confirmation required for existing accounts; admin auto-link blocked. Residual: admins with `googleId` set out-of-band can still use Google; keep admin `googleId` under change control.

2. **Mitigated (was P1) — JWT in query for normal APIs**  
   Bearer-only for standard `auth` middleware. Residual: document file URLs still use `access_token` query (needed for `<a>` / download). Prefer short-lived signed URLs later if needed.

3. **P1 — Rate limits without Redis (formally accepted)**  
   Without `REDIS_URL`, limits are **per Cloud Run instance**. Documented as accepted residual risk in [GCP_DEPLOY.md](./GCP_DEPLOY.md) until Redis/Memorystore is provisioned.

4. **Mitigated (was P1) — Static upload paths**  
   Sensitive document/PDS paths are explicitly denied via public static. Residual: profile photos and logos remain public by design.

5. **P2 — Password and body-size policy**  
   Password minimum length is 6 characters. JSON / urlencoded body limit is 50mb.

6. **P2 — Email enumeration inconsistency**  
   Forgot-password responses are generic; register / resend-verification paths can still reveal whether an email is already registered.

---

## Recommended next steps (remaining)

1. Provision Redis and set `REDIS_URL` on Cloud Run when running multiple instances.
2. Consider short-lived signed URLs for document downloads instead of JWT in query.
3. Strengthen password policy (length / complexity) if product requirements allow.
4. Finish remaining manual matrix rows (SEC-21–23 IDOR fixtures, upload SEC-30/31, frontend SEC-60–63, ops SEC-80–82).
5. Keep `npm test` defensive suite green in CI (auth, Google link, RBAC, IDOR/static, rate limit).
6. Redeploy API (+ web if login UI for Google link is not live) so Cloud Run picks up Bearer-only auth, Google link hardening, and static denials.

---

## Production URLs (reference)

| Service | URL |
|---------|-----|
| Web | https://smarthire-web-i3gelz4h6a-as.a.run.app |
| API | https://smarthire-api-i3gelz4h6a-as.a.run.app |

Use production only for non-destructive expected-response checks after local/staging validation.
