const express = require('express');
const router = express.Router();
const { auth, authorize } = require('../middleware/auth.middleware');
const emailService = require('../services/email.service');
const { verifyEmailConnection } = require('../config/email.config');
const { getClientUrl } = require('../utils/getClientUrl');
const Job = require('../models/job.model');
const User = require('../models/user.model');
const Application = require('../models/application.model');

// @route   GET /api/stats/hero
// @desc    Get hero section statistics
// @access  Public
router.get('/hero', async (req, res) => {
  try {
    console.log('Stats route hit - fetching hero statistics...');
    
    // Get active jobs count
    const activeJobsCount = await Job.countDocuments({
      status: 'active',
      isActive: true
    });
    console.log('Active jobs count:', activeJobsCount);

    // Get total job seekers count (users with role 'applicant')
    const jobSeekersCount = await User.countDocuments({
      role: 'applicant',
      isActive: true
    });
    console.log('Job seekers count:', jobSeekersCount);

    // Get total applications count
    const totalApplications = await Application.countDocuments();
    console.log('Total applications:', totalApplications);

    // Get successful applications count (you can define your own criteria for success)
    // For now, let's use applications with status 'hired' or 'accepted'
    const successfulApplications = await Application.countDocuments({
      status: { $in: ['hired', 'accepted', 'completed'] }
    });
    console.log('Successful applications:', successfulApplications);

    // Calculate success rate
    const successRate =
      totalApplications > 0
        ? Math.round((successfulApplications / totalApplications) * 100)
        : 0;

    const stats = {
      activeJobs: activeJobsCount,
      jobSeekers: jobSeekersCount,
      successRate: successRate,
      totalApplications: totalApplications,
      successfulApplications: successfulApplications
    };

    console.log('Final stats object:', stats);

    res.json({
      success: true,
      data: stats,
      message: 'Hero statistics retrieved successfully'
    });
  } catch (error) {
    console.error('Error fetching hero statistics:', error);
    res.status(500).json({
      success: false,
      message: 'Server error while fetching hero statistics',
      error: error.message
    });
  }
});

// @route   GET /api/stats/sidebar
// @desc    Lightweight counts for admin sidebar badges
// @access  Private/Admin
router.get('/sidebar', auth, authorize('admin'), async (req, res) => {
  try {
    const [jobsCount, applicantsCount] = await Promise.all([
      Job.countDocuments(),
      User.countDocuments({ role: 'applicant' })
    ]);

    res.json({
      jobsCount,
      applicantsCount
    });
  } catch (error) {
    console.error('Error fetching sidebar stats:', error);
    res.status(500).json({
      message: 'Server error while fetching sidebar statistics',
      error: error.message
    });
  }
});

// @route   GET /api/stats/email-health
// @desc    SMTP connectivity (admin)
// @access  Admin
router.get('/email-health', auth, authorize('admin'), async (req, res) => {
  try {
    const {
      verifyEmailConnection,
      isEmailConfigured,
      getEmailProvider,
      getFromAddress,
      getEmailDiagnostics
    } = require('../config/email.config');
    const connected = await verifyEmailConnection({
      forceSmtpVerify: req.query.verify === 'true'
    });
    res.json({
      configured: isEmailConfigured(),
      connected,
      provider: getEmailProvider(),
      from: getFromAddress(),
      clientUrl: getClientUrl(),
      host: process.env.EMAIL_HOST || 'smtp.gmail.com',
      port: Number(process.env.EMAIL_PORT) || 587,
      resendConfigured: Boolean(process.env.RESEND_API_KEY),
      serviceStatus: emailService.getConnectionStatus(),
      diagnostics: getEmailDiagnostics()
    });
  } catch (error) {
    res.status(500).json({
      configured: false,
      connected: false,
      error: error.message
    });
  }
});

// @route   POST /api/stats/email-test
// @desc    Send a real test email through every core template path (admin)
// @access  Admin
router.post('/email-test', auth, authorize('admin'), async (req, res) => {
  try {
    const to = String(req.body?.to || req.user.email || '')
      .trim()
      .toLowerCase();
    if (!to) {
      return res.status(400).json({ message: 'Recipient email (to) is required' });
    }

    const baseUrl = getClientUrl();
    const results = {};

    results.custom = await emailService.sendCustomEmail(
      to,
      '[SmartHire] Email system test',
      `<p>This confirms the SmartHire Hub email pipeline is working.</p><p>Time: ${new Date().toISOString()}</p>`
    );

    results.verification = await emailService.sendEmailVerification(
      to,
      req.user.firstName || 'Admin',
      'email-test-token',
      baseUrl
    );

    results.passwordReset = await emailService.sendPasswordReset(
      to,
      'email-test-reset-token',
      baseUrl
    );

    results.welcome = await emailService.sendWelcome(
      to,
      req.user.firstName || 'Admin',
      baseUrl
    );

    results.applicationStatus = await emailService.sendApplicationStatusUpdate(
      to,
      req.user.firstName || 'Admin',
      {
        status: 'screening',
        jobTitle: 'Email Pipeline Test Role',
        companyName: 'SmartHire Hub',
        notes: 'This is a test status notification.'
      },
      baseUrl
    );

    results.interviewInvite = await emailService.sendApplicationStatusUpdate(
      to,
      req.user.firstName || 'Admin',
      {
        status: 'interview',
        jobTitle: 'Email Pipeline Test Role',
        companyName: 'SmartHire Hub',
        interviewDate: new Date(Date.now() + 3 * 24 * 60 * 60 * 1000),
        interviewType: 'video',
        interviewLocation: 'Google Meet'
      },
      baseUrl
    );

    results.employerCredentials = await emailService.sendEmployerCredentials(
      to,
      {
        firstName: req.user.firstName || 'Employer',
        companyName: 'Email Pipeline Test Co',
        temporaryPassword: 'Employer@123',
        loginUrl: `${baseUrl}/login`
      }
    );

    results.campaignPromo = await emailService.sendCampaign(
      to,
      '[SmartHire] Promo / Event test',
      `<p>Hi {{firstName}},</p><p>This is a <strong>promo / event / newsletter</strong> campaign test for SmartHire Hub.</p><p>If you received this, marketing emails are working.</p>`,
      []
    );

    const failed = Object.entries(results)
      .filter(([, r]) => !r?.success)
      .map(([name, r]) => ({ name, error: r?.error }));

    const {
      getEmailDiagnostics,
      getEmailProvider
    } = require('../config/email.config');

    res.status(failed.length ? 500 : 200).json({
      success: failed.length === 0,
      to,
      provider: getEmailProvider(),
      results,
      failed,
      diagnostics: getEmailDiagnostics()
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Email test failed',
      error: error.message
    });
  }
});

module.exports = router;
