# 11 — Client Turnover Checklist

Use this as the formal delivery checklist. Check items when complete; attach evidence (screenshots, access confirmations, signed UAT).

---

## A. Documentation delivered

| # | Item | Done |
|---|------|------|
| A1 | Handover index (`Document/client-handover/README.md`) | ☐ |
| A2 | System overview | ☐ |
| A3 | User manuals: Applicant, Employer, Admin | ☐ |
| A4 | Deployment guide + `GCP_DEPLOY.md` | ☐ |
| A5 | Operations runbook | ☐ |
| A6 | Testing guide + UAT checklist (signed) | ☐ |
| A7 | Environment & secrets inventory (private vault) | ☐ |
| A8 | Support & maintenance plan | ☐ |
| A9 | Architecture / security reference docs | ☐ |

---

## B. Source code & access

| # | Item | Done |
|---|------|------|
| B1 | API repository access: https://github.com/tachiqt/smarthire-api (private) | ☐ |
| B2 | Web repository access: https://github.com/tachiqt/smarthire-web (private) | ☐ |
| B3 | Default branch builds successfully | ☐ |
| B4 | No production secrets committed in git history (spot-check) | ☐ |

---

## C. Cloud & infrastructure

| # | Item | Done |
|---|------|------|
| C1 | GCP project ownership / IAM for client IT | ☐ |
| C2 | Billing account ownership clarified | ☐ |
| C3 | Cloud Run services `smarthire-api` + `smarthire-web` documented | ☐ |
| C4 | Artifact Registry access | ☐ |
| C5 | Secret Manager access + inventory filled | ☐ |
| C6 | GCS bucket + IAM documented | ☐ |
| C7 | MongoDB Atlas project ownership transferred | ☐ |
| C8 | Atlas backups enabled | ☐ |
| C9 | Custom domain / DNS (if any) documented | ☐ |
| C10 | OAuth Google client ownership transferred | ☐ |

---

## D. Production verification

| # | Item | Done |
|---|------|------|
| D1 | Web URL loads | ☐ |
| D2 | API health shows database connected | ☐ |
| D3 | CORS clean from web origin | ☐ |
| D4 | Applicant register + verify email works | ☐ |
| D5 | Document upload works | ☐ |
| D6 | Admin login + ranking works | ☐ |
| D7 | Employer login + isolation verified | ☐ |
| D8 | Report export works | ☐ |
| D9 | Banner create/publish works | ☐ |

---

## E. Accounts

| # | Item | Done |
|---|------|------|
| E1 | At least one PESO admin account handed over (password changed by client) | ☐ |
| E2 | Employer test account or creation procedure documented | ☐ |
| E3 | Seed/demo passwords disabled or rotated for production | ☐ |
| E4 | Shared vendor admin access removed or time-boxed | ☐ |

---

## F. Acceptance

| # | Item | Done |
|---|------|------|
| F1 | UAT P0 cases passed ([08-uat-checklist.md](./08-uat-checklist.md)) | ☐ |
| F2 | Waivers documented with owners/dates | ☐ |
| F3 | PESO training session completed | ☐ |
| F4 | IT training (deploy/ops) completed | ☐ |
| F5 | Support contacts recorded | ☐ |

---

## G. Sign-off

| Party | Name | Date | Signature |
|-------|------|------|-----------|
| Client (PESO) | | | |
| Client (IT) | | | |
| Delivery team | | | |

**Turnover status:** ☐ Accepted ☐ Accepted with conditions ☐ Not accepted  

**Conditions:**

________________________________________________________________

________________________________________________________________
