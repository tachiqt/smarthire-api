# 03 — User Manual: Employer

**Audience:** Private company users linked to an employer account  
**Access:** Web application → Login as Employer

> Employers manage **only their own company’s** jobs and applications. Admin (PESO) screens are not available to this role.

---

## 1. Getting started

### 1.1 Account access

1. Open the SmartHire Hub website.
2. Log in with the employer credentials provided by PESO / system admin.
3. On success, you land on the **Employer dashboard**.

If login fails, verify email/password with the administrator. Employer accounts are typically **not** self-registered like applicants.

### 1.2 First login checklist

- [ ] Confirm your **Company Profile** shows the correct organization.
- [ ] Confirm you can open **My Jobs** / **Post Job**.
- [ ] Confirm you cannot open `/dashboard/admin` (you should be redirected away).

---

## 2. Navigation

| Section | Purpose |
|---------|---------|
| Dashboard | Snapshot of your postings and applications |
| Company Profile | View / update company details linked to your account |
| Post Job / My Jobs | Create and manage job listings |
| Applications | Review candidates who applied to your jobs |
| Ranking | AI-assisted ranking for your jobs |
| Logout | End session |

Exact labels may vary slightly by UI version; the capabilities above are the employer scope.

---

## 3. Company profile

1. Open **Company Profile**.
2. Review name, description, logo, address, and contact information.
3. Update fields your account is allowed to edit, then save.
4. If verification documents are required by PESO, follow admin instructions (some company verification steps are admin-controlled).

A complete, accurate company profile builds trust with applicants.

---

## 4. Post a job

1. Open **Post Job** (or **Create Job**).
2. Complete the form sections, typically:
   - **Basic info** — title, category, employment type
   - **Details** — description, location, salary (if shown), dates
   - **Requirements** — skills, education, experience
   - **Scoring / matching settings** (if available) — criteria used in ranking
   - **Settings** — draft vs active, expiry
3. Save.
4. Confirm the job appears under **My Jobs**.

### Activate / pause

- **Active** — visible to applicants (subject to expiry and status rules).
- **Paused / inactive** — not open for new applications.

Use pause when the role is filled or temporarily closed.

### Edit a job

1. Open **My Jobs**.
2. Select **Edit** on your listing.
3. Update fields → Save.
4. Reload to confirm changes.

### Delete

- Draft or unused jobs may be deletable from **My Jobs**. Prefer **pause** for jobs that already have applications, so history is preserved.

---

## 5. Review applications

1. Open **Applications**.
2. Filter by job if multiple listings exist.
3. Open an applicant to review profile, documents, and cover letter (as available).
4. Update **status** as the hiring process advances:

| Status | When to use |
|--------|-------------|
| Screening | Initial review |
| Interview | Candidate invited / interviewed |
| Offered | Offer made |
| Hired | Candidate accepted / onboarded |
| Rejected | Not selected |

Applicants see status updates in **My Applications**.

---

## 6. Applicant ranking (your jobs only)

1. Open **Ranking** (or ranking from a job).
2. Select one of **your** jobs.
3. Review AI-enhanced scores and order.
4. Actions commonly available:
   - View ranking details / score breakdown
   - Open ATS-oriented resume view
   - Update application status
   - Manually adjust rank when PESO/company policy allows human override

> You must not see rankings for other companies’ jobs. If you do, report it as a security issue immediately.

---

## 7. Isolation & security rules

| Rule | Expected behavior |
|------|-------------------|
| Admin URLs | Opening admin dashboard routes redirects you away |
| Other company jobs | API returns 403 Forbidden |
| Credentials | Never share employer passwords |
| Data | Use applicant data only for hiring decisions |

---

## 8. Best practices

- Write clear job titles and requirements.
- Keep expiry dates accurate.
- Update application statuses promptly so applicants are informed.
- Use ranking as **decision support**, not the sole hiring criterion.
- Coordinate with PESO admin for government-linked or special postings.

---

## 9. Troubleshooting

| Problem | What to try |
|---------|-------------|
| No company shown | Ask admin to link your user to the company |
| Cannot see applicants | Confirm job is yours and applications exist |
| Ranking empty | Wait for applicants + processing; refresh |
| Accidental admin URL | Expected redirect — use employer menu only |

Contact PESO / system administrator for account or company linkage issues.
