const {
  sendEmail,
  isEmailConfigured,
  getEmailProvider
} = require('../config/email.config');
const { getClientUrl } = require('../utils/getClientUrl');
const { htmlToText } = require('../utils/htmlToText');
const {
  sendPasswordResetEmail,
  sendWelcomeEmail,
  sendEmailVerificationEmail,
  sendApplicationStatusEmail,
  sendCampaignEmail,
  sendWeeklyJobRecommendationsEmail,
  sendEmployerAccountEmail
} = require('../templates/email.templates');

const isDev = () => process.env.NODE_ENV !== 'production';

class EmailService {
  async ensureConnected() {
    return isEmailConfigured();
  }

  handleUnavailable(action, devPayload) {
    if (isDev()) {
      console.log(`📧 Email service not connected — ${action}`);
      if (devPayload) {
        console.log(devPayload);
      }
      return {
        success: false,
        skipped: true,
        message: 'Logged for development (email not configured)'
      };
    }

    return {
      success: false,
      error:
        'Email service is not configured. On Render, set RESEND_API_KEY (recommended) or EMAIL_USER + EMAIL_PASS.'
    };
  }

  async dispatch(emailData) {
    const text = emailData.text || htmlToText(emailData.html);
    return sendEmail(emailData.to, emailData.subject, emailData.html, text);
  }

  async sendEmailVerification(email, firstName, verificationToken, baseUrl) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable(
          'verification link not sent',
          `Verification link for ${email}: ${baseUrl || getClientUrl()}/verify-email/${verificationToken}`
        );
      }

      const emailData = await sendEmailVerificationEmail(
        email,
        firstName,
        verificationToken,
        baseUrl || getClientUrl()
      );
      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Verification email sent to ${email}`);
        return {
          success: true,
          message: 'Verification email sent successfully'
        };
      }

      console.error(
        `❌ Failed to send verification email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendPasswordReset(email, resetToken, baseUrl) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable(
          'password reset not sent',
          `Reset link for ${email}: ${baseUrl || getClientUrl()}/reset-password?token=${resetToken}`
        );
      }

      const emailData = await sendPasswordResetEmail(
        email,
        resetToken,
        baseUrl || getClientUrl()
      );
      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Password reset email sent to ${email}`);
        return {
          success: true,
          message: 'Password reset email sent successfully'
        };
      }

      console.error(
        `❌ Failed to send password reset email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendWelcome(email, firstName, baseUrl) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable('welcome email skipped');
      }

      const emailData = await sendWelcomeEmail(
        email,
        firstName,
        baseUrl || getClientUrl()
      );
      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Welcome email sent to ${email}`);
        return { success: true, message: 'Welcome email sent successfully' };
      }

      console.error(
        `❌ Failed to send welcome email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendApplicationStatusUpdate(email, firstName, applicationData, baseUrl) {
    try {
      if (!email) {
        return { success: false, error: 'Missing applicant email' };
      }

      if (!(await this.ensureConnected())) {
        return this.handleUnavailable(
          'application status email not sent',
          `Status update for ${email}: ${JSON.stringify(applicationData)}`
        );
      }

      const emailData = await sendApplicationStatusEmail(
        email,
        firstName,
        applicationData,
        baseUrl || getClientUrl()
      );

      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(
          `✅ Application status email sent to ${email} (${applicationData.status})`
        );
        return {
          success: true,
          message: 'Status update email sent successfully'
        };
      }

      console.error(
        `❌ Failed to send status update email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendJobRecommendations(applicantId, recommendations) {
    try {
      const User = require('../models/user.model');
      const applicant = await User.findById(applicantId);
      if (!applicant?.email) {
        return { success: false, error: 'Applicant not found' };
      }

      if (!(await this.ensureConnected())) {
        return this.handleUnavailable(
          'job recommendations not sent',
          `Recommendations for ${applicant.email}: ${recommendations.length} jobs`
        );
      }

      const jobs = recommendations.map(rec => ({
        _id: rec.job._id,
        title: rec.job.title,
        description: rec.job.description,
        location: rec.job.location,
        salaryMin: rec.job.salaryMin,
        salaryMax: rec.job.salaryMax,
        employmentType: rec.job.employmentType,
        matchScore: rec.matchScore,
        companyName: rec.company?.name,
        company: rec.company
      }));

      const emailData = sendWeeklyJobRecommendationsEmail(
        applicant.email,
        applicant.firstName,
        jobs,
        getClientUrl()
      );

      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Weekly job recommendations sent to ${applicant.email}`);
        return { success: true, message: 'Job recommendations sent' };
      }

      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Job recommendations email error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendCustomEmail(to, subject, html, text = null) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable('custom email skipped');
      }

      const result = await sendEmail(
        to,
        subject,
        html,
        text || htmlToText(html)
      );

      if (result.success) {
        console.log(`✅ Custom email sent to ${to}`);
        return { success: true, message: 'Custom email sent successfully' };
      }

      console.error(`❌ Failed to send custom email to ${to}:`, result.error);
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  /** Promo / newsletter / event campaigns — branded wrapper */
  async sendCampaign(email, subject, content, attachedJobs = []) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable('campaign email skipped');
      }

      const emailData = await sendCampaignEmail(
        email,
        subject,
        content,
        attachedJobs
      );
      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Campaign email sent to ${email}`);
        return { success: true, message: 'Campaign email sent successfully' };
      }

      console.error(
        `❌ Failed to send campaign email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Campaign email error:', error.message);
      return { success: false, error: error.message };
    }
  }

  async sendEmployerCredentials(
    email,
    { firstName, companyName, temporaryPassword, loginUrl } = {}
  ) {
    try {
      if (!(await this.ensureConnected())) {
        return this.handleUnavailable(
          'employer credentials email not sent',
          `Employer login for ${email} (password omitted from logs)`
        );
      }

      const emailData = await sendEmployerAccountEmail(email, {
        firstName,
        companyName,
        temporaryPassword,
        loginUrl: loginUrl || `${getClientUrl()}/login`
      });
      const result = await this.dispatch(emailData);

      if (result.success) {
        console.log(`✅ Employer credentials email sent to ${email}`);
        return {
          success: true,
          message: 'Employer credentials email sent successfully'
        };
      }

      console.error(
        `❌ Failed to send employer credentials email to ${email}:`,
        result.error
      );
      return { success: false, error: result.error };
    } catch (error) {
      console.error('❌ Email service error:', error.message);
      return { success: false, error: error.message };
    }
  }

  getConnectionStatus() {
    return isEmailConfigured();
  }

  getProvider() {
    return getEmailProvider();
  }
}

const emailService = new EmailService();

module.exports = emailService;
