# 02 — User Manual: Applicant

**Audience:** Job seekers and PESO staff who train applicants  
**Access:** Web application → Register / Login as Applicant

---

## 1. Getting started

### 1.1 Create an account

1. Open the SmartHire Hub website.
2. Choose **Sign up** / **Register**.
3. Fill in required fields (typically: first name, last name, email, phone, gender, date of birth, address, password, confirm password).
4. Submit. The system blocks incomplete forms and shows clear error messages for invalid input.

### 1.2 Verify your email

1. Open the inbox for the email you registered.
2. Find the message from SmartHire Hub.
3. Click **Verify** (or the verification link).
4. Return to the site and log in.

> You cannot use most features until the email is verified. Use **Resend verification** if the email did not arrive (check Spam).

### 1.3 Log in

1. Enter email and password.
2. On success you are taken to the applicant area (profile / dashboard).
3. Wrong password or unverified account → clear error message (no silent failure).

**Optional:** If Google Sign-In is enabled for your deployment, you may sign in with Google. New Google users are created as applicants.

### 1.4 Forgot password

1. On the login page, open **Forgot password**.
2. Enter your email and submit.
3. Use the reset link from email to set a new password.

---

## 2. Navigation (after login)

Typical applicant menu items:

| Section | What you do there |
|---------|-------------------|
| Dashboard | Overview of your activity |
| Profile | Personal and professional information |
| Find Jobs | Browse and filter open jobs |
| Job Recommendations | AI-ranked jobs based on your documents |
| My Applications | Track status of applications you submitted |
| Documents | Upload resume and PDS (PDF) |
| Career Path | Suggested growth paths (when data is available) |
| Logout | End your session |

---

## 3. Complete your profile

1. Open **Profile**.
2. Click **Edit Profile** (or equivalent).
3. Fill in:
   - Professional summary
   - Work experience
   - Education
4. Save. Reload the page to confirm changes persist.

A complete profile improves matching quality and employer review.

---

## 4. Upload documents

**Before applying (especially to government jobs), upload PDFs.**

1. Open **Documents**.
2. Upload:
   - **Resume** (PDF)
   - **Personal Data Sheet (PDS)** (PDF) — required for many government postings
3. Prefer **text-based** PDFs (not scanned image-only pages). Image-only PDFs may be rejected with an error.
4. Wait for processing feedback (progress or success/error message).

Tips:
- Keep file size reasonable.
- Use the latest version of your resume/PDS.
- Re-upload if you update your credentials.

---

## 5. Find jobs

1. Open **Find Jobs**.
2. Browse the list; use filters if available (keyword, category, location, etc.).
3. Open a job to read details (requirements, company, deadlines).
4. Use **Apply** when ready (see §7).

You can also **save** jobs (bookmark) if the feature is available in your build, then review them later under saved jobs.

---

## 6. Job recommendations (AI)

1. Ensure resume and/or PDS are uploaded.
2. Open **Job Recommendations**.
3. Review jobs ordered by fit / match signals.
4. Open a recommendation to read why it may fit, then apply if interested.

If documents are missing, the system prompts you to upload them instead of inventing skills.

---

## 7. Apply for a job

1. Open the job details page.
2. Click **Apply now**.
3. Review your application information and attached documents.
4. Add a **cover letter** if prompted.
5. Submit.

### Government jobs
- A valid **PDS** is typically required.
- Applying without PDS should show an explicit error (not a silent fail).

### After submit
- You should see a confirmation.
- The application appears under **My Applications**.

---

## 8. Track applications

1. Open **My Applications**.
2. Expand or select an application.
3. Check status. Common statuses:

| Status | Meaning |
|--------|---------|
| Applied | Submitted; awaiting review |
| Screening | Under initial review |
| Interview | Invited / in interview stage |
| Offered | Offer extended |
| Hired | Selected for the role |
| Rejected | Not selected |
| Withdrawn | You withdrew the application |

4. You may **withdraw** an application if that action is offered and the status still allows it.

Statuses are updated by PESO admins or the employer linked to the job.

---

## 9. Career path

1. Open **Career Path** with documents uploaded.
2. Review suggested paths or goals.
3. If data is insufficient, follow on-screen guidance to complete your profile/documents.

---

## 10. Best practices for applicants

- Verify email immediately after registration.
- Keep profile and documents up to date.
- Use clear, professional PDFs.
- Read job requirements carefully before applying.
- Monitor **My Applications** for interview or offer updates.
- Never share your password.

---

## 11. Troubleshooting

| Problem | What to try |
|---------|-------------|
| No verification email | Check Spam; use Resend; confirm email spelling |
| Cannot apply to government job | Upload PDS PDF first |
| Recommendations empty | Upload resume/PDS; wait for processing |
| Login fails | Confirm verification; reset password |
| Upload rejected | Use text-based PDF, not scanned images only |

For unresolved issues, contact PESO / system administrator (see [Support & Maintenance](./10-support-maintenance.md)).
