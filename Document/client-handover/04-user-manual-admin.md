# 04 — User Manual: Admin (PESO)

**Audience:** PESO administrators / staff  
**Access:** Web application → Login as Admin

Admins have full operational control: jobs, companies, rankings, banners, analytics, and reports.

---

## 1. Getting started

### 1.1 Log in

1. Open the SmartHire Hub website.
2. Sign in with your **admin** credentials.
3. You should land on the **Admin dashboard** with statistics and navigation to admin modules.

> Admin accounts are not created through the public applicant Google Sign-In flow. Request new admin users through your IT / vendor process.

### 1.2 Dashboard overview

From the dashboard you can typically reach:

| Module | Purpose |
|--------|---------|
| Jobs / Create Job Posting | Publish and manage vacancies |
| Companies | Register employers / agencies |
| Applicant Ranking | AI scores and hiring pipeline actions |
| Banner Management | Homepage / promo banners |
| Reports & Analytics | Statistics and exports |
| Logout | End session |

---

## 2. Create and manage job postings

1. Click **Create Job Posting** (often top-right).
2. Complete all tabs/sections:
   - **Basic info**
   - **Job details**
   - **Requirements**
   - **Scoring** (matching weights / criteria)
   - **Settings** (status, dates, visibility)
3. Save. Confirm the job appears in the admin jobs list.
4. Use **Edit** to update; **Pause / Activate** to control visibility.

Tips for PESO:
- Mark government-related postings clearly via company/`isGovernment` linkage.
- Set realistic expiry dates.
- Align scoring criteria with Civil Service / agency requirements when applicable.

---

## 3. Applicant ranking

1. Open **Applicant Ranking**.
2. Select a job posting that has applicants.
3. Review the AI-enhanced ranked list (score per applicant).
4. Available actions typically include:
   - **View ranking details** — why a candidate scored as they did
   - **ATS-compliant resume** — view/download structured resume output
   - **Update application status** — Screening, Interview, Offered, Hired, Rejected, etc.
   - **Manually adjust ranking** — override when justified (document the reason operationally)

### Fair use guidance
- Treat AI ranking as decision **support**.
- Human review remains required for final hiring decisions.
- Status changes notify the applicant experience (they see updates under My Applications).

---

## 4. Companies

1. Open the companies module.
2. Click **Add Company**.
3. Fill in:
   - Name, description, logo
   - Address (street, city, province, zip)
   - Contact email, phone, website
   - **Government agency** flag when applicable
   - Verification documents if required
4. Save.
5. Verify the company when ready so it can participate in posting workflows as designed.

Link employer users to companies through your established admin/IT process so employers only see their own data.

---

## 5. Reports & analytics

1. Open **Reports & Analytics**.
2. Review applicant, job, and recruitment performance charts.
3. Click **Export All Reports** (or equivalent) to download exports.
4. Store exports according to PESO records policy (do not email unencrypted PII broadly).

---

## 6. Banner management

1. Open **Banner Management**.
2. Open the **Create** tab.
3. Fill required fields, for example:
   - Banner title
   - Link URL
   - Description
   - Banner image
   - Position, priority
   - Target audience
   - Category / tags
   - Start and end dates
4. Review carefully → **Create Banner**.
5. Confirm the banner appears on the public landing page while active.

Pause or delete expired campaigns to keep the homepage clean.

---

## 7. Day-to-day PESO workflow (recommended)

1. **Morning:** Check dashboard counts and new applications.
2. **Jobs:** Activate new postings; pause filled roles.
3. **Ranking:** Process Screening → Interview for priority jobs.
4. **Companies:** Verify new employer registrations.
5. **Comms:** Ensure email verification / notifications are working (escalate to IT if not).
6. **Reports:** Export weekly/monthly stats for management.

---

## 8. Security & privacy

- Do not share admin passwords.
- Use least privilege: create employer accounts for companies; keep admin for PESO staff only.
- Protect exported reports that contain personal data (Data Privacy Act compliance).
- Log out on shared computers.

---

## 9. Troubleshooting

| Problem | What to try |
|---------|-------------|
| Ranking empty | Confirm applicants applied; wait for processing; refresh |
| Banner not visible | Check start/end dates, status, priority, target audience |
| Export fails | Retry; check browser downloads; escalate to IT |
| Email issues for applicants | Escalate — SMTP / Gmail App Password (see Operations Runbook) |
| AI features failing | Escalate — OpenAI key / quota |

For infrastructure issues, see [Operations Runbook](./06-operations-runbook.md).
