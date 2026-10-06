/**
 * Verify SMTP and optionally send sample emails for each template type.
 *
 * Usage:
 *   node scripts/prove-email.js
 *   node scripts/prove-email.js --send-all
 *   node scripts/prove-email.js --send-all --to cyrusperez1213@gmail.com
 */
require('dotenv').config();

const {
  verifyEmailConnection,
  sendEmail,
  getEmailProvider,
  isEmailConfigured
} = require('../src/config/email.config');
const emailService = require('../src/services/email.service');
const { getClientUrl } = require('../src/utils/getClientUrl');
const {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendEmailVerificationEmail,
  sendApplicationStatusEmail,
  sendWeeklyJobRecommendationsEmail,
  sendCampaignEmail
} = require('../src/templates/email.templates');

const sendAll = process.argv.includes('--send-all');
const toArgIndex = process.argv.indexOf('--to');
const testEmail =
  (toArgIndex >= 0 ? process.argv[toArgIndex + 1] : null) ||
  process.env.EMAIL_TEST_TO ||
  process.env.EMAIL_USER;
const baseUrl = getClientUrl();

const APPLICATION_STATUSES = [
  'applied',
  'screening',
  'interview',
  'offered',
  'hired',
  'rejected',
  'withdrawn'
];

async function main() {
  console.log('SmartHire Hub — email diagnostics\n');
  console.log('NODE_ENV:', process.env.NODE_ENV || 'development');
  console.log('EMAIL_HOST:', process.env.EMAIL_HOST || '(default smtp.gmail.com)');
  console.log('EMAIL_USER:', process.env.EMAIL_USER ? 'set' : 'MISSING');
  console.log('EMAIL_PASS:', process.env.EMAIL_PASS ? 'set' : 'MISSING');
  console.log('RESEND_API_KEY:', process.env.RESEND_API_KEY ? 'set' : 'MISSING');
  console.log('Provider:', getEmailProvider() || 'none');
  console.log('CLIENT_URL:', baseUrl);
  console.log('');

  const connected = await verifyEmailConnection();
  console.log(connected ? '✅ SMTP connection OK' : '❌ SMTP connection FAILED');

  if (!isEmailConfigured()) {
    console.log(
      '\nFix: set RESEND_API_KEY (Render) or EMAIL_USER + EMAIL_PASS (local Gmail)'
    );
    process.exit(1);
  }

  if (!sendAll) {
    console.log('\nPass --send-all to deliver sample emails.');
    console.log('Optional: --to recipient@email.com (defaults to EMAIL_USER)');
    process.exit(connected ? 0 : 1);
  }

  if (!testEmail) {
    console.error('Recipient required: pass --to or set EMAIL_USER / EMAIL_TEST_TO');
    process.exit(1);
  }

  console.log(`\nSending all template samples to: ${testEmail}\n`);

  const samples = [
    {
      name: 'verification',
      data: await sendEmailVerificationEmail(
        testEmail,
        'Cyrus',
        'sample-verification-token',
        baseUrl
      )
    },
    {
      name: 'password-reset',
      data: await sendPasswordResetEmail(
        testEmail,
        'sample-reset-token',
        baseUrl
      )
    },
    {
      name: 'welcome',
      data: await sendWelcomeEmail(testEmail, 'Cyrus', baseUrl)
    }
  ];

  for (const status of APPLICATION_STATUSES) {
    const applicationData = {
      status,
      jobTitle: 'Sample Job — Web Developer',
      companyName: 'SmartHire Demo Company',
      notes:
        status === 'screening'
          ? 'Please keep your phone available this week.'
          : undefined,
      interviewDate:
        status === 'interview' ? new Date(Date.now() + 86400000 * 3) : undefined,
      interviewLocation:
        status === 'interview' ? 'PESO Sto. Tomas Office / Google Meet' : undefined,
      interviewType: status === 'interview' ? 'video' : undefined,
      rejectionReason:
        status === 'rejected'
          ? 'Position filled by a candidate with closer domain experience.'
          : undefined
    };

    samples.push({
      name: `application-status:${status}`,
      data: await sendApplicationStatusEmail(
        testEmail,
        'Cyrus',
        applicationData,
        baseUrl
      )
    });
  }

  const jobRec = sendWeeklyJobRecommendationsEmail(
    testEmail,
    'Cyrus',
    [
      {
        _id: 'sample-job-1',
        title: 'Frontend Developer',
        description:
          'Build responsive dashboards and applicant-facing flows with React and Next.js.',
        location: 'Sto. Tomas, Batangas',
        salaryMin: 25000,
        salaryMax: 35000,
        employmentType: 'Full-time',
        matchScore: 88,
        companyName: 'Tech Solutions Inc.'
      },
      {
        _id: 'sample-job-2',
        title: 'Full Stack Developer',
        description:
          'Maintain API services, MongoDB data models, and Cloud Run deployments.',
        location: 'Lipa City, Batangas',
        salaryMin: 30000,
        salaryMax: 45000,
        employmentType: 'Full-time',
        matchScore: 82,
        companyName: 'Digital Works Co.'
      }
    ],
    baseUrl
  );
  samples.push({ name: 'job-recommendations', data: jobRec });

  const campaign = await sendCampaignEmail(
    testEmail,
    'New opportunities on SmartHire Hub',
    '<p>We have fresh job openings that match your profile. Log in to explore and apply today.</p>',
    [
      {
        _id: 'sample-campaign-job',
        title: 'Administrative Assistant',
        location: 'Sto. Tomas, Batangas',
        employmentType: 'Full-time'
      }
    ]
  );
  samples.push({ name: 'campaign', data: campaign });

  let failed = 0;
  for (const sample of samples) {
    const result = await sendEmail(
      sample.data.to,
      `[TEST] ${sample.data.subject}`,
      sample.data.html
    );
    if (result.success) {
      console.log(`✅ ${sample.name}`);
    } else {
      failed += 1;
      console.log(`❌ ${sample.name}:`, result.error);
    }
  }

  const custom = await emailService.sendCustomEmail(
    testEmail,
    '[TEST] Custom / admin email',
    '<p>This confirms the custom email path used by admin campaigns and notifications.</p>'
  );
  console.log(custom.success ? '✅ custom' : `❌ custom: ${custom.error}`);
  if (!custom.success) failed += 1;

  console.log(
    `\nDone. ${samples.length + 1} messages attempted; ${failed} failed.`
  );
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
