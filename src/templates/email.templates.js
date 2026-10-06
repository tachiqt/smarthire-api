const handlebars = require('handlebars');

const BRAND_NAME = 'SmartHire Hub';
const BRAND_TAGLINE = 'PESO Sto. Tomas · AI-Powered Job Matching';
const DEFAULT_BASE_URL =
  process.env.CLIENT_URL || 'https://intellihire-client.vercel.app';

// Base email template with modern styling matching your UI
const baseTemplate = `
<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>{{title}}</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            line-height: 1.6;
            color: #374151;
            background: linear-gradient(135deg, #f3f4f6 0%, #ffffff 50%, #dbeafe 100%);
            min-height: 100vh;
            padding: 20px;
        }
        
         .email-container {
             max-width: 600px;
             margin: 0 auto;
             background: rgba(255, 255, 255, 0.9);
             backdrop-filter: blur(20px);
             border-radius: 24px;
             box-shadow: 0 25px 50px -12px rgba(0, 0, 0, 0.25);
             border: 1px solid rgba(255, 255, 255, 0.5);
             overflow: hidden;
             position: relative;
         }
         
         .email-container::before {
             content: '';
             position: absolute;
             top: 0;
             left: 0;
             right: 0;
             bottom: 0;
             background: url('data:image/svg+xml,%3Csvg width="60" height="60" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg"%3E%3Cg fill="none" fill-rule="evenodd"%3E%3Cg fill="%233b82f6" fill-opacity="0.02"%3E%3Ccircle cx="30" cy="30" r="1.5"/%3E%3C/g%3E%3C/g%3E%3C/svg%3E') repeat;
             pointer-events: none;
         }
        
         .email-header {
             background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%);
             padding: 40px 30px;
             text-align: center;
             position: relative;
             z-index: 2;
         }
        
        .email-header::before {
            content: '';
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            background: url('data:image/svg+xml,%3Csvg width="60" height="60" viewBox="0 0 60 60" xmlns="http://www.w3.org/2000/svg"%3E%3Cg fill="none" fill-rule="evenodd"%3E%3Cg fill="%23ffffff" fill-opacity="0.1"%3E%3Ccircle cx="30" cy="30" r="2"/%3E%3C/g%3E%3C/g%3E%3C/svg%3E') repeat;
            opacity: 0.3;
        }
        
         .logo {
             position: relative;
             z-index: 1;
             color: white;
             font-size: 30px;
             font-weight: 700;
             margin-bottom: 12px;
             letter-spacing: -0.5px;
         }
         
         .header-subtitle {
             position: relative;
             z-index: 1;
             color: rgba(255, 255, 255, 0.95);
             font-size: 15px;
             font-weight: 500;
         }
        
         .email-content {
             padding: 40px 30px;
             position: relative;
             z-index: 1;
         }
        
         .content-title {
             font-size: 26px;
             font-weight: 700;
             color: #1f2937;
             margin-bottom: 20px;
             text-align: center;
             letter-spacing: -0.5px;
         }
        
        .content-message {
            font-size: 16px;
            color: #4b5563;
            margin-bottom: 30px;
            line-height: 1.75;
        }
        
         .cta-button {
             display: inline-block;
             background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%);
             color: white !important;
             text-decoration: none;
             padding: 16px 32px;
             border-radius: 12px;
             font-weight: 600;
             font-size: 16px;
             text-align: center;
             margin: 20px 0;
             box-shadow: 0 10px 25px -5px rgba(37, 99, 235, 0.35);
         }
        
         .info-box {
             background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%);
             border: 1px solid #93c5fd;
             border-radius: 16px;
             padding: 20px;
             margin: 20px 0;
         }
         
         .info-box-title {
             font-weight: 600;
             color: #1d4ed8;
             margin-bottom: 8px;
         }
         
         .info-box-text {
             color: #1e40af;
             font-size: 14px;
             line-height: 1.6;
         }
        
        .warning-box {
            background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%);
            border: 1px solid #f59e0b;
            border-radius: 16px;
            padding: 20px;
            margin: 20px 0;
        }
        
        .warning-box-title {
            font-weight: 600;
            color: #92400e;
            margin-bottom: 8px;
        }
        
        .warning-box-text {
            color: #78350f;
            font-size: 14px;
            line-height: 1.6;
        }
        
         .email-footer {
             background: #f9fafb;
             padding: 30px;
             text-align: center;
             border-top: 1px solid #e5e7eb;
             position: relative;
             z-index: 1;
         }
        
        .footer-text {
            color: #6b7280;
            font-size: 14px;
            margin-bottom: 16px;
            line-height: 1.6;
        }
        
        .footer-links {
            margin-top: 20px;
        }
        
         .footer-link {
             color: #2563eb;
             text-decoration: none;
             margin: 0 10px;
             font-size: 14px;
             font-weight: 500;
         }
        
        .token-display {
            background: #f3f4f6;
            border: 1px solid #d1d5db;
            border-radius: 8px;
            padding: 12px;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            word-break: break-all;
            margin: 15px 0;
            color: #374151;
        }
        
        @media (max-width: 600px) {
            .email-container {
                margin: 10px;
                border-radius: 16px;
            }
            
            .email-header, .email-content, .email-footer {
                padding: 20px;
            }
            
            .content-title {
                font-size: 20px;
            }
            
            .cta-button {
                display: block;
                width: 100%;
            }
        }
    </style>
</head>
<body>
    <div class="email-container">
        <div class="email-header">
            <div class="logo">${BRAND_NAME}</div>
            <div class="header-subtitle">${BRAND_TAGLINE}</div>
        </div>
        
        <div class="email-content">
            <h1 class="content-title">{{title}}</h1>
            <div class="content-message">
                {{{message}}}
            </div>
            
            {{#if ctaButton}}
            <div style="text-align: center;">
                <a href="{{ctaButton.url}}" class="cta-button">{{ctaButton.text}}</a>
            </div>
            {{/if}}
            
            {{#if infoBox}}
            <div class="info-box">
                <div class="info-box-title">{{infoBox.title}}</div>
                <div class="info-box-text">{{{infoBox.text}}}</div>
            </div>
            {{/if}}
            
            {{#if warningBox}}
            <div class="warning-box">
                <div class="warning-box-title">{{warningBox.title}}</div>
                <div class="warning-box-text">{{{warningBox.text}}}</div>
            </div>
            {{/if}}
            
            {{#if token}}
            <div class="token-display">
                Reset Token:<br>
                {{token}}
            </div>
            {{/if}}
        </div>
        
        <div class="email-footer">
            <div class="footer-text">
                This email was sent by <strong>${BRAND_NAME}</strong>, the official PESO Sto. Tomas job matching platform.<br>
                If you did not expect this message, you can safely ignore it.
            </div>
            <div class="footer-links">
                <a href="{{baseUrl}}/login" class="footer-link">Login</a>
                <a href="{{baseUrl}}/register" class="footer-link">Register</a>
                <a href="{{baseUrl}}" class="footer-link">Home</a>
            </div>
        </div>
    </div>
</body>
</html>
`;

const compiledTemplate = handlebars.compile(baseTemplate);

const getPasswordResetEmailData = (
  email,
  resetToken,
  baseUrl = DEFAULT_BASE_URL
) => {
  return {
    title: 'Reset Your Password',
    message: `
      <p style="margin:0 0 14px 0;">Hello,</p>
      <p style="margin:0 0 14px 0;">
        We received a request to reset the password for your <strong>${BRAND_NAME}</strong> account
        associated with <strong>${email}</strong>.
      </p>
      <p style="margin:0 0 14px 0;">
        Click the button below to choose a new password. For your security, this link works only once
        and will expire in one hour.
      </p>
      <p style="margin:0;">
        If you did not request a password reset, no action is needed — your account remains secure.
      </p>
    `,
    ctaButton: {
      text: 'Reset My Password',
      url: `${baseUrl}/reset-password?token=${resetToken}`
    },
    infoBox: {
      title: 'What happens next?',
      text: 'After resetting your password, sign in with your new credentials and continue browsing jobs, managing applications, or posting openings on SmartHire Hub.'
    },
    warningBox: {
      title: 'Security notice',
      text: 'Never share this link with anyone. SmartHire Hub staff will never ask you for your password or reset token.'
    },
    token: process.env.NODE_ENV === 'development' ? resetToken : null,
    baseUrl
  };
};

const getWelcomeEmailData = (firstName, baseUrl = DEFAULT_BASE_URL) => {
  const name = firstName || 'there';
  return {
    title: `Welcome to ${BRAND_NAME}!`,
    message: `
      <p style="margin:0 0 14px 0;">Hi ${name},</p>
      <p style="margin:0 0 14px 0;">
        We’re so glad you’re here. Your account on <strong>${BRAND_NAME}</strong> — the PESO Sto. Tomas
        job matching platform — is ready. We’re here to help you discover meaningful work opportunities
        and connect talent with employers in our community.
      </p>
      <p style="margin:0 0 14px 0;">Here’s how to get the most from your account:</p>
      <ul style="margin:0 0 14px 20px; padding:0; color:#4b5563;">
        <li style="margin-bottom:8px;">Complete your profile so employers can learn about your background</li>
        <li style="margin-bottom:8px;">Upload your résumé or PDS for smarter job matching</li>
        <li style="margin-bottom:8px;">Browse open positions and apply with a few clicks</li>
        <li>Track every application and update from your dashboard</li>
      </ul>
      <p style="margin:0;">We’re rooting for your next career step. Welcome aboard!</p>
    `,
    ctaButton: {
      text: 'Open My Dashboard',
      url: `${baseUrl}/dashboard`
    },
    infoBox: {
      title: 'Need a hand getting started?',
      text: 'Visit your dashboard anytime for personalized job suggestions, document uploads, and application tracking. A complete profile helps us match you with better opportunities.'
    },
    baseUrl
  };
};

const sendPasswordResetEmail = async (email, resetToken, baseUrl) => {
  const templateData = getPasswordResetEmailData(email, resetToken, baseUrl);
  const html = compiledTemplate(templateData);

  const resetUrl = `${String(baseUrl).replace(/\/$/, '')}/reset-password?token=${resetToken}`;
  return {
    to: email,
    subject: `Reset your ${BRAND_NAME} password`,
    html,
    text: [
      `Reset your ${BRAND_NAME} password`,
      '',
      'Open this link to choose a new password (expires soon):',
      resetUrl,
      '',
      'If you did not request this, you can ignore this email.',
      '',
      `— ${BRAND_NAME}`
    ].join('\n')
  };
};

const sendWelcomeEmail = async (email, firstName, baseUrl) => {
  const templateData = getWelcomeEmailData(firstName, baseUrl);
  const html = compiledTemplate(templateData);
  const name = firstName || 'there';
  const dash = `${String(baseUrl).replace(/\/$/, '')}/dashboard`;

  return {
    to: email,
    subject: `Welcome to ${BRAND_NAME} — let’s get started`,
    html,
    text: [
      `Hi ${name},`,
      '',
      `Welcome to ${BRAND_NAME}! Your account is ready.`,
      `Open your dashboard: ${dash}`,
      '',
      `— ${BRAND_NAME}`
    ].join('\n')
  };
};

const sendEmailVerificationEmail = async (
  email,
  firstName,
  verificationToken,
  baseUrl
) => {
  const name = firstName || 'there';
  const verifyUrl = `${String(baseUrl).replace(/\/$/, '')}/verify-email/${verificationToken}`;
  const templateData = {
    title: 'Verify Your Email Address',
    message: `
      <p style="margin:0 0 14px 0;">Hi ${name},</p>
      <p style="margin:0 0 14px 0;">
        Thank you for registering with <strong>${BRAND_NAME}</strong>. We’re excited to have you join
        the PESO Sto. Tomas community of job seekers and employers.
      </p>
      <p style="margin:0 0 14px 0;">
        Please confirm your email address so we can secure your account and unlock the full platform —
        including job applications, profile tools, and personalized matches.
      </p>
      <p style="margin:0;">
        This one-time verification link expires in 24 hours. If it expires, you can request a new one
        from the login page.
      </p>
      <p style="margin:16px 0 0 0;font-size:13px;color:#6b7280;word-break:break-all;">
        Or paste this link in your browser:<br/>
        <a href="${verifyUrl}" style="color:#2563eb;">${verifyUrl}</a>
      </p>
    `,
    ctaButton: {
      text: 'Verify My Email',
      url: verifyUrl
    },
    infoBox: {
      title: 'Why verify?',
      text: 'Email verification helps protect your account, enables important application updates, and ensures we can reach you about interview invitations and job offers.'
    },
    baseUrl,
    year: new Date().getFullYear()
  };

  const html = compiledTemplate(templateData);
  const text = [
    `Hi ${name},`,
    '',
    `Thanks for registering with ${BRAND_NAME}.`,
    'Please verify your email by opening this link:',
    verifyUrl,
    '',
    'This link expires in 24 hours.',
    '',
    `— ${BRAND_NAME}`
  ].join('\n');

  return {
    to: email,
    subject: `Please verify your email — ${BRAND_NAME}`,
    html,
    text
  };
};

const sendApplicationStatusEmail = async (
  email,
  firstName,
  applicationData,
  baseUrl
) => {
  const {
    status,
    jobTitle,
    companyName,
    notes,
    interviewDate,
    interviewLocation,
    interviewType,
    rejectionReason
  } = applicationData;

  const name = firstName || 'there';

  const statusConfig = {
    applied: {
      title: 'Application Received',
      emoji: '📝',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Thank you for applying through <strong>${BRAND_NAME}</strong>. We’ve successfully received your
          application for <strong>${jobTitle}</strong> at <strong>${companyName}</strong>.
        </p>
        <p style="margin:0;">
          Your materials are now with the hiring team. We’ll notify you here as soon as there’s a status
          update. In the meantime, you can track this application anytime from your dashboard.
        </p>
      `,
      ctaText: 'View My Applications',
      ctaUrl: `${baseUrl}/dashboard/applicant/applications`
    },
    screening: {
      title: 'Application Under Review',
      emoji: '🔍',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Good news — your application for <strong>${jobTitle}</strong> at <strong>${companyName}</strong>
          has moved into the screening stage.
        </p>
        <p style="margin:0;">
          The recruitment team is reviewing your qualifications, experience, and documents. We’ll reach out
          with the next steps as soon as they’re ready. Thank you for your patience.
        </p>
      `,
      ctaText: 'Check Application Status',
      ctaUrl: `${baseUrl}/dashboard/applicant/applications`
    },
    interview: {
      title: 'You’re Invited to Interview',
      emoji: '🎉',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Congratulations! We’re pleased to invite you to an interview for the
          <strong>${jobTitle}</strong> position at <strong>${companyName}</strong>.
        </p>
        <p style="margin:0;">
          Please review the interview details carefully, confirm your availability, and prepare any documents
          the employer may request. We wish you the very best — you’ve earned this opportunity.
        </p>
      `,
      ctaText: 'View Interview Details',
      ctaUrl: `${baseUrl}/dashboard/applicant/applications`
    },
    offered: {
      title: 'Job Offer',
      emoji: '🌟',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Wonderful news! After careful consideration, <strong>${companyName}</strong> is delighted to offer
          you the <strong>${jobTitle}</strong> position.
        </p>
        <p style="margin:0;">
          Please review the offer details in your dashboard and respond at your earliest convenience.
          We’re excited for this next chapter in your career journey with ${BRAND_NAME}.
        </p>
      `,
      ctaText: 'Review Offer Details',
      ctaUrl: `${baseUrl}/dashboard/applicant/applications`
    },
    hired: {
      title: 'Welcome Aboard!',
      emoji: '🎊',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Congratulations — you’re officially hired as <strong>${jobTitle}</strong> at
          <strong>${companyName}</strong>!
        </p>
        <p style="margin:0;">
          We’re thrilled to celebrate this milestone with you. Watch for onboarding instructions from HR
          or your hiring contact, and don’t hesitate to keep using ${BRAND_NAME} for future career growth.
          Welcome to the team!
        </p>
      `,
      ctaText: 'Open Dashboard',
      ctaUrl: `${baseUrl}/dashboard/applicant`
    },
    rejected: {
      title: 'Application Update',
      emoji: '📋',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Thank you sincerely for your interest in the <strong>${jobTitle}</strong> role at
          <strong>${companyName}</strong>, and for applying through ${BRAND_NAME}.
        </p>
        <p style="margin:0;">
          After careful consideration, the employer has decided to move forward with other candidates for
          this opening. We encourage you to keep your profile updated and continue exploring other
          opportunities on the platform — new roles are posted regularly.
        </p>
      `,
      ctaText: 'Browse More Jobs',
      ctaUrl: `${baseUrl}/jobs`
    },
    withdrawn: {
      title: 'Application Withdrawn',
      emoji: '↩️',
      message: `
        <p style="margin:0 0 14px 0;">Hi ${name},</p>
        <p style="margin:0 0 14px 0;">
          Your application for <strong>${jobTitle}</strong> at <strong>${companyName}</strong> has been
          withdrawn as requested.
        </p>
        <p style="margin:0;">
          If you’d like to explore other openings, you’re always welcome back on ${BRAND_NAME}. We wish you
          every success in your job search.
        </p>
      `,
      ctaText: 'Browse Jobs',
      ctaUrl: `${baseUrl}/jobs`
    }
  };

  const config = statusConfig[status] || statusConfig.applied;

  const templateData = {
    title: config.title,
    message: config.message,
    ctaButton: {
      text: config.ctaText,
      url: config.ctaUrl
    },
    baseUrl,
    year: new Date().getFullYear()
  };

  if (notes) {
    templateData.infoBox = {
      title: 'Message from the hiring team',
      text: notes
    };
  }

  if (status === 'interview' && interviewDate) {
    const interviewInfo = [];

    const date = new Date(interviewDate);
    interviewInfo.push(
      `<strong>Date &amp; time:</strong> ${date.toLocaleString('en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })}`
    );

    if (interviewType) {
      const typeLabel =
        interviewType === 'in-person'
          ? 'In-person'
          : interviewType === 'phone'
            ? 'Phone call'
            : interviewType === 'video'
              ? 'Video call'
              : interviewType;
      interviewInfo.push(`<strong>Type:</strong> ${typeLabel}`);
    }

    if (interviewLocation) {
      interviewInfo.push(`<strong>Location / link:</strong> ${interviewLocation}`);
    }

    interviewInfo.push(
      'Please confirm your availability and arrive (or join) a few minutes early.'
    );

    templateData.infoBox = {
      title: 'Interview details',
      text: interviewInfo.join('<br>')
    };
  }

  if (status === 'rejected' && rejectionReason) {
    templateData.warningBox = {
      title: 'Feedback from the employer',
      text: rejectionReason
    };
  }

  const html = compiledTemplate(templateData);
  const textLines = [
    `${config.title}: ${jobTitle} at ${companyName}`,
    '',
    `Hi ${name},`,
    `Your application status is now: ${status}.`,
    `Job: ${jobTitle}`,
    `Company: ${companyName}`
  ];
  if (notes) textLines.push('', `Note: ${notes}`);
  if (status === 'interview' && interviewDate) {
    textLines.push('', `Interview: ${new Date(interviewDate).toLocaleString()}`);
    if (interviewType) textLines.push(`Type: ${interviewType}`);
    if (interviewLocation) textLines.push(`Location: ${interviewLocation}`);
  }
  if (status === 'rejected' && rejectionReason) {
    textLines.push('', `Feedback: ${rejectionReason}`);
  }
  textLines.push('', `Open: ${config.ctaUrl}`, '', `— ${BRAND_NAME}`);

  return {
    to: email,
    subject: `${config.emoji} ${config.title}: ${jobTitle} at ${companyName} · ${BRAND_NAME}`,
    html,
    text: textLines.join('\n')
  };
};

/**
 * Weekly digest of latest job recommendations for an active applicant.
 */
const sendWeeklyJobRecommendationsEmail = (
  email,
  firstName,
  jobs = [],
  baseUrl = DEFAULT_BASE_URL
) => {
  const safeBase = String(baseUrl || DEFAULT_BASE_URL).replace(/\/$/, '');
  const name = firstName || 'there';
  const count = jobs.length;

  const jobCards = jobs
    .map(job => {
      const companyName = job.companyName || job.company?.name || '';
      const matchLabel =
        job.matchScore != null
          ? `<span style="display:inline-block;background:#ecfdf5;color:#047857;font-size:12px;font-weight:600;padding:4px 10px;border-radius:999px;margin-bottom:10px;">${Math.round(job.matchScore)}% match</span>`
          : '';
      const salary =
        job.salaryMin != null
          ? `₱${Number(job.salaryMin).toLocaleString()}${
              job.salaryMax != null
                ? ` – ₱${Number(job.salaryMax).toLocaleString()}`
                : '+'
            }`
          : 'Negotiable';
      const desc = job.description
        ? String(job.description).replace(/<[^>]+>/g, '').substring(0, 160) +
          '…'
        : '';

      return `
        <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:18px;margin-bottom:14px;">
          ${matchLabel}
          <h3 style="color:#1f2937;font-size:17px;margin:0 0 6px 0;">${job.title || 'Job opening'}</h3>
          ${
            companyName
              ? `<p style="color:#6b7280;font-size:14px;margin:0 0 8px 0;">${companyName}</p>`
              : ''
          }
          ${
            desc
              ? `<p style="color:#4b5563;font-size:14px;line-height:1.5;margin:0 0 12px 0;">${desc}</p>`
              : ''
          }
          <p style="color:#6b7280;font-size:13px;margin:0 0 14px 0;">
            ${job.location || 'Location TBA'} · ${job.employmentType || 'Full-time'} · ${salary}
          </p>
          <a href="${safeBase}/jobs/${job._id}" style="display:inline-block;background:linear-gradient(135deg,#2563eb 0%,#1d4ed8 100%);color:#ffffff;text-decoration:none;padding:10px 18px;border-radius:8px;font-weight:600;font-size:13px;">View job</a>
        </div>`;
    })
    .join('');

  const html = `
<!DOCTYPE html>
<html lang="en">
<head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><title>Weekly job recommendations</title></head>
<body style="margin:0;padding:24px;background:#f3f4f6;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;color:#374151;">
  <div style="max-width:600px;margin:0 auto;background:#ffffff;border-radius:16px;overflow:hidden;box-shadow:0 10px 25px rgba(0,0,0,0.08);">
    <div style="background:linear-gradient(135deg,#1e3a5f 0%,#2563eb 100%);padding:32px 28px;text-align:center;">
      <p style="color:rgba(255,255,255,0.85);font-size:13px;margin:0 0 8px 0;letter-spacing:0.04em;text-transform:uppercase;">Weekly update</p>
      <h1 style="color:#ffffff;font-size:24px;font-weight:700;margin:0;">Your latest job matches</h1>
      <p style="color:rgba(255,255,255,0.9);font-size:15px;margin:10px 0 0 0;">${BRAND_NAME} · ${BRAND_TAGLINE}</p>
    </div>
    <div style="padding:28px;">
      <p style="font-size:16px;margin:0 0 12px 0;">Hi ${name},</p>
      <p style="font-size:15px;line-height:1.65;margin:0 0 20px 0;color:#4b5563;">
        Here are <strong>${count}</strong> of the latest openings that match your profile this week.
        Apply early — new roles fill quickly.
      </p>
      ${jobCards}
      <div style="text-align:center;margin:28px 0 8px 0;">
        <a href="${safeBase}/dashboard/applicant" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 24px;border-radius:8px;font-weight:600;font-size:14px;">See all recommendations</a>
      </div>
    </div>
    <div style="background:#f9fafb;padding:16px 28px;text-align:center;border-top:1px solid #e5e7eb;">
      <p style="color:#6b7280;font-size:12px;margin:0;">You’re receiving this because you have an active ${BRAND_NAME} applicant account.</p>
    </div>
  </div>
</body>
</html>`;

  const jobLines = (jobs || [])
    .slice(0, 10)
    .map((job, i) => {
      const title = job.title || 'Job opening';
      const company = job.companyName || job.company?.name || '';
      const link = `${safeBase}/jobs/${job._id}`;
      return `${i + 1}. ${title}${company ? ` @ ${company}` : ''}\n   ${link}`;
    })
    .join('\n');

  return {
    to: email,
    subject: `Your weekly job recommendations — ${BRAND_NAME}`,
    html,
    text: [
      `Hi ${name},`,
      '',
      `Here are ${count} job matches from ${BRAND_NAME}:`,
      jobLines || '(No jobs this week)',
      '',
      `See all: ${safeBase}/dashboard/applicant`,
      '',
      `— ${BRAND_NAME}`
    ].join('\n')
  };
};

const sendCampaignEmail = async (email, subject, content, attachedJobs = []) => {
  const baseUrl = String(
    process.env.CLIENT_URL || process.env.FRONTEND_URL || DEFAULT_BASE_URL
  ).replace(/\/$/, '');

  let messageBody = content || '';

  if (attachedJobs && attachedJobs.length > 0) {
    let jobsSection = '<div style="margin-top: 30px;">';
    jobsSection +=
      '<h3 style="color: #1f2937; font-size: 20px; margin-bottom: 20px;">Featured Job Opportunities</h3>';

    attachedJobs.forEach(job => {
      const plainDesc = job.description
        ? String(job.description).replace(/<[^>]+>/g, '')
        : '';
      const desc = plainDesc
        ? plainDesc.substring(0, 200) + (plainDesc.length > 200 ? '…' : '')
        : 'No description available';

      jobsSection += `
        <div style="background: #f9fafb; border: 2px solid #e5e7eb; border-radius: 12px; padding: 20px; margin-bottom: 15px;">
          <h4 style="color: #1f2937; font-size: 18px; margin-bottom: 10px;">${job.title || 'Job opening'}</h4>
          <p style="color: #6b7280; margin-bottom: 10px;">${desc}</p>
          <div style="display: flex; gap: 15px; margin-bottom: 15px; flex-wrap: wrap;">
            <span style="color: #3b82f6; font-size: 14px;">📍 ${job.location || 'N/A'}</span>
            <span style="color: #10b981; font-size: 14px;">💰 ${
              job.salaryMin
                ? '₱' + Number(job.salaryMin).toLocaleString()
                : 'Negotiable'
            }</span>
            <span style="color: #8b5cf6; font-size: 14px;">💼 ${
              job.employmentType || 'Full-time'
            }</span>
          </div>
          <a href="${baseUrl}/jobs/${job._id}" style="display: inline-block; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: white; text-decoration: none; padding: 10px 20px; border-radius: 8px; font-weight: 600; font-size: 14px;">View Job Details</a>
        </div>
      `;
    });

    jobsSection += '</div>';
    messageBody += jobsSection;
  }

  const html = compiledTemplate({
    title: subject,
    message: messageBody,
    ctaButton: {
      text: 'Open SmartHire Hub',
      url: `${baseUrl}/dashboard`
    },
    baseUrl,
    year: new Date().getFullYear()
  });

  const plainContent = String(content || '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return {
    to: email,
    subject,
    html,
    text: [
      subject,
      '',
      plainContent || 'Open SmartHire Hub for the full message.',
      '',
      `${baseUrl}/dashboard`,
      '',
      `— ${BRAND_NAME}`
    ].join('\n')
  };
};

const campaignTemplates = {
  newsletter: {
    subject: `📰 ${BRAND_NAME} Monthly Newsletter — {{month}} {{year}}`,
    content: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
  <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 40px 30px; text-align: center;">
    <h1 style="color: white; font-size: 28px; font-weight: 700; margin: 0 0 10px 0;">${BRAND_NAME}</h1>
    <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">Your monthly career update from PESO Sto. Tomas</p>
  </div>
  
  <div style="padding: 40px 30px;">
    <h2 style="color: #1f2937; font-size: 24px; font-weight: 700; margin: 0 0 20px 0;">Hi {{firstName}},</h2>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 0 0 20px 0;">
      Welcome to this month’s ${BRAND_NAME} newsletter. We’re glad you’re part of our community — here’s what’s new in local employment opportunities, platform updates, and career tips to help you move forward.
    </p>
    
    <div style="background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border-radius: 12px; padding: 20px; margin: 20px 0;">
      <h3 style="color: #1d4ed8; font-size: 18px; font-weight: 600; margin: 0 0 15px 0;">This month’s highlights</h3>
      <ul style="color: #1e40af; margin: 0; padding-left: 20px;">
        <li style="margin-bottom: 10px;">Fresh job openings matched to your interests</li>
        <li style="margin-bottom: 10px;">Platform improvements to make applying easier</li>
        <li style="margin-bottom: 10px;">Career resources from PESO Sto. Tomas</li>
      </ul>
    </div>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 20px 0;">
      Visit your dashboard regularly for personalized matches, and keep your profile up to date so employers can find you.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="{{baseUrl}}/dashboard" style="display: inline-block; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">Open Dashboard</a>
    </div>
  </div>
  
  <div style="background: #f9fafb; padding: 20px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
    <p style="color: #6b7280; font-size: 14px; margin: 0;">© {{year}} ${BRAND_NAME} · PESO Sto. Tomas. All rights reserved.</p>
  </div>
</div>
    `
  },

  job_alert: {
    subject: `🎯 New job matches for you on ${BRAND_NAME}`,
    content: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
  <div style="background: linear-gradient(135deg, #059669 0%, #047857 100%); padding: 40px 30px; text-align: center;">
    <h1 style="color: white; font-size: 28px; font-weight: 700; margin: 0 0 10px 0;">New job matches</h1>
    <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">Opportunities tailored for you on ${BRAND_NAME}</p>
  </div>
  
  <div style="padding: 40px 30px;">
    <h2 style="color: #1f2937; font-size: 24px; font-weight: 700; margin: 0 0 20px 0;">Hi {{firstName}},</h2>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 0 0 20px 0;">
      Great news — we’ve found new openings that align with your skills and preferences. Don’t miss roles that could be a strong fit for your next step.
    </p>
    
    <div style="background: linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%); border-left: 4px solid #10b981; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <p style="color: #065f46; font-size: 14px; font-weight: 600; margin: 0 0 8px 0;">Tip</p>
      <p style="color: #047857; font-size: 14px; margin: 0; line-height: 1.6;">Applications submitted early often get more attention. Review the listings and apply while the positions are still open.</p>
    </div>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 20px 0;">
      Browse the featured roles below or visit your dashboard for the full list of personalized matches.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="{{baseUrl}}/jobs" style="display: inline-block; background: linear-gradient(135deg, #059669 0%, #047857 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">Browse Matching Jobs</a>
    </div>
  </div>
  
  <div style="background: #f9fafb; padding: 20px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
    <p style="color: #6b7280; font-size: 14px; margin: 0;">© {{year}} ${BRAND_NAME} · PESO Sto. Tomas. All rights reserved.</p>
  </div>
</div>
    `
  },

  reminder: {
    subject: `⏰ A friendly nudge: complete your ${BRAND_NAME} profile`,
    content: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
  <div style="background: linear-gradient(135deg, #d97706 0%, #b45309 100%); padding: 40px 30px; text-align: center;">
    <h1 style="color: white; font-size: 28px; font-weight: 700; margin: 0 0 10px 0;">Friendly reminder</h1>
    <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">A complete profile unlocks better matches</p>
  </div>
  
  <div style="padding: 40px 30px;">
    <h2 style="color: #1f2937; font-size: 24px; font-weight: 700; margin: 0 0 20px 0;">Hi {{firstName}},</h2>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 0 0 20px 0;">
      We noticed your ${BRAND_NAME} profile still has a few missing pieces. Completing it helps our matching tools and local employers understand your strengths — and can lead to more relevant job recommendations.
    </p>
    
    <div style="background: linear-gradient(135deg, #fef3c7 0%, #fde68a 100%); border-left: 4px solid #f59e0b; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <p style="color: #92400e; font-size: 14px; font-weight: 600; margin: 0 0 12px 0;">Suggested next steps</p>
      <ul style="color: #78350f; margin: 0; padding-left: 20px;">
        <li style="margin-bottom: 8px;">Upload your résumé or PDS</li>
        <li style="margin-bottom: 8px;">Add work experience and education</li>
        <li style="margin-bottom: 8px;">List your skills and certifications</li>
        <li>Set your preferred roles and locations</li>
      </ul>
    </div>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 20px 0;">
      It only takes a few minutes — and it makes a real difference in how well ${BRAND_NAME} can support your job search.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="{{baseUrl}}/dashboard/applicant/profile" style="display: inline-block; background: linear-gradient(135deg, #d97706 0%, #b45309 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">Complete My Profile</a>
    </div>
  </div>
  
  <div style="background: #f9fafb; padding: 20px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
    <p style="color: #6b7280; font-size: 14px; margin: 0;">© {{year}} ${BRAND_NAME} · PESO Sto. Tomas. All rights reserved.</p>
  </div>
</div>
    `
  },

  announcement: {
    subject: `📢 Important update from ${BRAND_NAME}`,
    content: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
  <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 40px 30px; text-align: center;">
    <h1 style="color: white; font-size: 28px; font-weight: 700; margin: 0 0 10px 0;">Announcement</h1>
    <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">An important update from ${BRAND_NAME}</p>
  </div>
  
  <div style="padding: 40px 30px;">
    <h2 style="color: #1f2937; font-size: 24px; font-weight: 700; margin: 0 0 20px 0;">Hi {{firstName}},</h2>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 0 0 20px 0;">
      We have an important announcement regarding ${BRAND_NAME} — new features, service updates, or community programs from PESO Sto. Tomas.
    </p>
    
    <div style="background: linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%); border-left: 4px solid #2563eb; border-radius: 8px; padding: 20px; margin: 20px 0;">
      <p style="color: #1e40af; font-size: 14px; font-weight: 600; margin: 0 0 12px 0;">What’s new</p>
      <p style="color: #1e3a8a; font-size: 14px; line-height: 1.6; margin: 0;">
        [Add your announcement details here — new features, maintenance windows, policy updates, or special PESO events.]
      </p>
    </div>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 20px 0;">
      Thank you for being a valued member of the ${BRAND_NAME} community. We’re committed to helping job seekers and employers connect with clarity and care.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="{{baseUrl}}/dashboard" style="display: inline-block; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">Learn More</a>
    </div>
  </div>
  
  <div style="background: #f9fafb; padding: 20px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
    <p style="color: #6b7280; font-size: 14px; margin: 0;">© {{year}} ${BRAND_NAME} · PESO Sto. Tomas. All rights reserved.</p>
  </div>
</div>
    `
  },

  custom: {
    subject: `Message from ${BRAND_NAME}`,
    content: `
<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 600px; margin: 0 auto; background: #ffffff; border-radius: 12px; overflow: hidden; box-shadow: 0 4px 6px rgba(0,0,0,0.1);">
  <div style="background: linear-gradient(135deg, #1e3a5f 0%, #2563eb 100%); padding: 40px 30px; text-align: center;">
    <h1 style="color: white; font-size: 28px; font-weight: 700; margin: 0 0 10px 0;">${BRAND_NAME}</h1>
    <p style="color: rgba(255,255,255,0.9); font-size: 16px; margin: 0;">PESO Sto. Tomas · AI-Powered Job Matching</p>
  </div>
  
  <div style="padding: 40px 30px;">
    <h2 style="color: #1f2937; font-size: 24px; font-weight: 700; margin: 0 0 20px 0;">Hi {{firstName}},</h2>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 0 0 20px 0;">
      [Write your custom message here. You can use HTML for formatting.]
    </p>
    
    <p style="color: #4b5563; font-size: 16px; line-height: 1.75; margin: 20px 0;">
      Thank you for being part of the ${BRAND_NAME} community. We’re here to support your job search and hiring goals.
    </p>
    
    <div style="text-align: center; margin: 30px 0;">
      <a href="{{baseUrl}}/dashboard" style="display: inline-block; background: linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%); color: white; text-decoration: none; padding: 14px 28px; border-radius: 8px; font-weight: 600; font-size: 16px;">Visit Dashboard</a>
    </div>
  </div>
  
  <div style="background: #f9fafb; padding: 20px 30px; text-align: center; border-top: 1px solid #e5e7eb;">
    <p style="color: #6b7280; font-size: 14px; margin: 0;">© {{year}} ${BRAND_NAME} · PESO Sto. Tomas. All rights reserved.</p>
  </div>
</div>
    `
  }
};

const getCampaignTemplate = (type, customData = {}) => {
  const template = campaignTemplates[type] || campaignTemplates.custom;
  const currentDate = new Date();

  let subject = template.subject
    .replace(
      '{{month}}',
      currentDate.toLocaleString('default', { month: 'long' })
    )
    .replace('{{year}}', currentDate.getFullYear().toString());

  let content = template.content
    .replace(/{{baseUrl}}/g, process.env.CLIENT_URL || 'http://localhost:3000')
    .replace(/{{year}}/g, currentDate.getFullYear().toString());

  Object.keys(customData).forEach(key => {
    const regex = new RegExp(`{{${key}}}`, 'g');
    subject = subject.replace(regex, customData[key]);
    content = content.replace(regex, customData[key]);
  });

  return {
    subject,
    content
  };
};

const sendEmployerAccountEmail = async (
  email,
  { firstName, companyName, temporaryPassword, loginUrl } = {}
) => {
  const name = firstName || 'there';
  const company = companyName || 'your company';
  const baseUrl = String(
    process.env.CLIENT_URL || process.env.FRONTEND_URL || DEFAULT_BASE_URL
  ).replace(/\/$/, '');
  const login = loginUrl || `${baseUrl}/login`;

  const templateData = {
    title: 'Your Employer Account Is Ready',
    message: `
      <p style="margin:0 0 14px 0;">Hi ${name},</p>
      <p style="margin:0 0 14px 0;">
        An employer account has been created for <strong>${company}</strong> on
        <strong>${BRAND_NAME}</strong>.
      </p>
      <p style="margin:0 0 14px 0;">
        <strong>First, verify your email</strong> using the verification link we
        sent (check inbox and spam). After that you can sign in with these
        credentials, or link Google Sign-In on the login page (use this password
        when asked to connect).
      </p>
      <p style="margin:0 0 14px 0;">Use these credentials after verification:</p>
      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:12px;padding:16px;margin:0 0 14px 0;">
        <p style="margin:0 0 8px 0;"><strong>Email:</strong> ${email}</p>
        <p style="margin:0;"><strong>Temporary password:</strong> ${temporaryPassword}</p>
      </div>
      <p style="margin:0 0 14px 0;">
        Please change your password after your first login. You can also use
        Forgot password once your email is verified.
      </p>
    `,
    ctaButton: {
      text: 'Sign in to SmartHire Hub',
      url: login
    },
    infoBox: {
      title: 'Security tip',
      text: 'Do not share this temporary password. If you did not expect this account, contact PESO Sto. Tomas.'
    },
    baseUrl,
    year: new Date().getFullYear()
  };

  const html = compiledTemplate(templateData);

  return {
    to: email,
    subject: `Employer login for ${company} — ${BRAND_NAME}`,
    html,
    text: [
      `Hi ${name},`,
      '',
      `An employer account for ${company} is ready on ${BRAND_NAME}.`,
      'Verify your email first (separate verification message).',
      `Email: ${email}`,
      `Temporary password: ${temporaryPassword}`,
      '',
      `Sign in: ${login}`,
      'After verifying, you can also link Google Sign-In on the login page.',
      'Please change your password after first login.',
      '',
      `— ${BRAND_NAME}`
    ].join('\n')
  };
};

module.exports = {
  passwordResetTemplate: compiledTemplate,
  getPasswordResetEmailData,
  getWelcomeEmailData,
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendEmailVerificationEmail,
  sendApplicationStatusEmail,
  sendCampaignEmail,
  sendWeeklyJobRecommendationsEmail,
  sendEmployerAccountEmail,
  campaignTemplates,
  getCampaignTemplate
};
