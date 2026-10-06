const nodemailer = require('nodemailer');

const SMTP_TIMEOUT_MS = Number(process.env.EMAIL_TIMEOUT_MS) || 15000;
const resendApiKey = process.env.RESEND_API_KEY?.trim();

const emailUser = process.env.EMAIL_USER?.trim();
// Gmail App Passwords are 16 chars; strip spaces/newlines from Secret Manager values
const emailPass = process.env.EMAIL_PASS?.replace(/\s+/g, '').trim();

const smtpPort = Number(process.env.EMAIL_PORT) || 587;
const smtpSecure = smtpPort === 465;

let lastEmailError = null;
let lastEmailSuccessAt = null;

const emailConfig = {
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: smtpPort,
  secure: smtpSecure,
  auth:
    emailUser && emailPass
      ? {
          user: emailUser,
          pass: emailPass
        }
      : undefined,
  connectionTimeout: SMTP_TIMEOUT_MS,
  greetingTimeout: SMTP_TIMEOUT_MS,
  socketTimeout: SMTP_TIMEOUT_MS,
  tls: {
    minVersion: 'TLSv1.2'
  },
  pool: false,
  requireTLS: smtpPort === 587
};

const transporter =
  emailConfig.auth && !resendApiKey
    ? nodemailer.createTransport(emailConfig)
    : null;

const getEmailProvider = () => {
  if (resendApiKey) return 'resend';
  if (emailUser && emailPass) return 'smtp';
  return null;
};

const isEmailConfigured = () => Boolean(getEmailProvider());

const getFromAddress = () => {
  const from =
    process.env.RESEND_FROM?.trim() ||
    process.env.EMAIL_FROM?.trim() ||
    (emailUser ? `"SmartHire Hub" <${emailUser}>` : null);
  return from || 'SmartHire Hub <onboarding@resend.dev>';
};

const getEmailDiagnostics = () => ({
  provider: getEmailProvider(),
  configured: isEmailConfigured(),
  from: getFromAddress(),
  host: process.env.EMAIL_HOST || 'smtp.gmail.com',
  port: smtpPort,
  userSet: Boolean(emailUser),
  passSet: Boolean(emailPass),
  passLength: emailPass ? emailPass.length : 0,
  resendConfigured: Boolean(resendApiKey),
  lastError: lastEmailError,
  lastSuccessAt: lastEmailSuccessAt
});

const withTimeout = (promise, label) =>
  Promise.race([
    promise,
    new Promise((_, reject) => {
      setTimeout(
        () => reject(new Error(`${label} timed out after ${SMTP_TIMEOUT_MS}ms`)),
        SMTP_TIMEOUT_MS
      );
    })
  ]);

const recordFailure = error => {
  lastEmailError = {
    message: error?.message || String(error),
    at: new Date().toISOString()
  };
};

const recordSuccess = messageId => {
  lastEmailError = null;
  lastEmailSuccessAt = new Date().toISOString();
  return messageId;
};

const sendViaResend = async (to, subject, html, text = null) => {
  if (!resendApiKey) {
    const error = 'RESEND_API_KEY is not configured';
    recordFailure({ message: error });
    return { success: false, error };
  }

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), SMTP_TIMEOUT_MS);

    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${resendApiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({
        from: getFromAddress(),
        to: [to],
        subject,
        html,
        ...(text ? { text } : {})
      }),
      signal: controller.signal
    });

    clearTimeout(timer);

    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      const message =
        body?.message || body?.error || `Resend API error (${response.status})`;
      console.error('❌ Resend send failed:', message);
      recordFailure({ message });
      return { success: false, error: message };
    }

    console.log('📧 Email sent via Resend:', body.id || 'ok');
    recordSuccess(body.id);
    return { success: true, messageId: body.id };
  } catch (error) {
    const message =
      error.name === 'AbortError'
        ? `Resend request timed out after ${SMTP_TIMEOUT_MS}ms`
        : error.message;
    console.error('❌ Resend send failed:', message);
    recordFailure({ message });
    return { success: false, error: message };
  }
};

const verifyEmailConnection = async ({ forceSmtpVerify = false } = {}) => {
  const provider = getEmailProvider();

  if (!provider) {
    console.warn(
      '⚠️ Email not configured. Set RESEND_API_KEY (recommended on Cloud Run) or EMAIL_USER + EMAIL_PASS.'
    );
    recordFailure({
      message:
        'Email not configured (missing EMAIL_USER/EMAIL_PASS or RESEND_API_KEY)'
    });
    return false;
  }

  if (provider === 'resend') {
    console.log('✅ Email ready via Resend API');
    return true;
  }

  if (!transporter) {
    recordFailure({ message: 'SMTP transporter not created' });
    return false;
  }

  // Gmail SMTP often times out on cloud hosts — skip verify unless explicitly requested.
  if (!forceSmtpVerify || process.env.EMAIL_SKIP_SMTP_VERIFY === 'true') {
    console.log(
      '✅ Email configured via SMTP (connection verify skipped for cloud deploy)'
    );
    return true;
  }

  try {
    await withTimeout(transporter.verify(), 'SMTP verify');
    console.log('✅ Email server is ready to send messages');
    return true;
  } catch (error) {
    console.error('❌ Email server connection failed:', error.message);
    recordFailure(error);
    return false;
  }
};

const sendViaSmtp = async (to, subject, html, text = null) => {
  const mailOptions = {
    from: getFromAddress(),
    to,
    subject,
    html,
    text: text || html.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim(),
    replyTo: emailUser || undefined,
    headers: {
      'X-SmartHire-Mail': '1'
    }
  };

  return withTimeout(transporter.sendMail(mailOptions), 'SMTP send');
};

const sendEmail = async (to, subject, html, text = null) => {
  if (getEmailProvider() === 'resend') {
    return sendViaResend(to, subject, html, text);
  }

  if (!transporter || !emailConfig.auth) {
    const error =
      'Email service is not configured. Use RESEND_API_KEY on Cloud Run or set EMAIL_USER and EMAIL_PASS.';
    recordFailure({ message: error });
    return { success: false, error };
  }

  try {
    const result = await sendViaSmtp(to, subject, html, text);
    console.log('📧 Email sent successfully:', result.messageId, 'to=', to);
    recordSuccess(result.messageId);
    return { success: true, messageId: result.messageId };
  } catch (firstError) {
    try {
      console.warn('⚠️ SMTP send failed, retrying once:', firstError.message);
      const result = await sendViaSmtp(to, subject, html, text);
      console.log(
        '📧 Email sent successfully (retry):',
        result.messageId,
        'to=',
        to
      );
      recordSuccess(result.messageId);
      return { success: true, messageId: result.messageId, retried: true };
    } catch (error) {
      console.error('❌ Failed to send email:', error.message);
      recordFailure(error);
      return {
        success: false,
        error: error.message
      };
    }
  }
};

module.exports = {
  transporter,
  sendEmail,
  verifyEmailConnection,
  isEmailConfigured,
  getEmailProvider,
  getFromAddress,
  getEmailDiagnostics,
  emailConfig,
  SMTP_TIMEOUT_MS
};
