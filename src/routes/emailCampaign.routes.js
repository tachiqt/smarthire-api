const express = require('express');
const router = express.Router();
const EmailCampaign = require('../models/emailCampaign.model');
const User = require('../models/user.model');
const Job = require('../models/job.model');
const emailService = require('../services/email.service');
const {
  sendCampaignById,
  resolveCampaignRecipients
} = require('../services/campaign-email.service');
const { auth, authorize } = require('../middleware/auth.middleware');
const { getCampaignTemplate } = require('../templates/email.templates');

// Get all campaigns
router.get('/', auth, authorize('admin'), async (req, res) => {
  try {
    const { status, type, page = 1, limit = 10 } = req.query;
    const query = {};

    if (status) query.status = status;
    if (type) query.type = type;

    const campaigns = await EmailCampaign.find(query)
      .populate('createdBy', 'firstName lastName email')
      .populate('attachedJobs', 'title company')
      .sort({ createdAt: -1 })
      .limit(limit * 1)
      .skip((page - 1) * limit);

    const count = await EmailCampaign.countDocuments(query);

    res.json({
      campaigns,
      totalPages: Math.ceil(count / limit),
      currentPage: page,
      total: count
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching campaigns', error: error.message });
  }
});

// Get campaign statistics
router.get('/stats/overview', auth, authorize('admin'), async (req, res) => {
  try {
    const totalCampaigns = await EmailCampaign.countDocuments();
    const sentCampaigns = await EmailCampaign.countDocuments({ status: 'sent' });
    const scheduledCampaigns = await EmailCampaign.countDocuments({ status: 'scheduled' });
    const draftCampaigns = await EmailCampaign.countDocuments({ status: 'draft' });

    // Get total emails sent
    const campaigns = await EmailCampaign.find({ status: 'sent' });
    const totalEmailsSent = campaigns.reduce((sum, c) => sum + (c.stats.sent || 0), 0);
    const totalEmailsFailed = campaigns.reduce((sum, c) => sum + (c.stats.failed || 0), 0);

    res.json({
      totalCampaigns,
      sentCampaigns,
      scheduledCampaigns,
      draftCampaigns,
      totalEmailsSent,
      totalEmailsFailed,
      successRate: totalEmailsSent > 0 
        ? ((totalEmailsSent / (totalEmailsSent + totalEmailsFailed)) * 100).toFixed(2)
        : 0
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching statistics', error: error.message });
  }
});

// Get email template by campaign type
router.get('/templates/:type', auth, authorize('admin'), async (req, res) => {
  try {
    const { type } = req.params;
    const validTypes = ['newsletter', 'job_alert', 'reminder', 'announcement', 'custom'];
    
    if (!validTypes.includes(type)) {
      return res.status(400).json({ 
        message: 'Invalid template type', 
        validTypes 
      });
    }
    
    const template = getCampaignTemplate(type);
    
    res.json({
      type,
      template
    });
  } catch (error) {
    res.status(500).json({ message: 'Error fetching template', error: error.message });
  }
});

// Get single campaign
router.get('/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const campaign = await EmailCampaign.findById(req.params.id)
      .populate('createdBy', 'firstName lastName email')
      .populate('attachedJobs');

    if (!campaign) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    res.json(campaign);
  } catch (error) {
    res.status(500).json({ message: 'Error fetching campaign', error: error.message });
  }
});

// Create campaign
router.post('/', auth, authorize('admin'), async (req, res) => {
  try {
    const campaignData = {
      ...req.body,
      createdBy: req.user._id
    };

    const campaign = new EmailCampaign(campaignData);
    await campaign.save();

    res.status(201).json({
      message: 'Campaign created successfully',
      campaign
    });
  } catch (error) {
    res.status(500).json({ message: 'Error creating campaign', error: error.message });
  }
});

// Update campaign
router.put('/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const campaign = await EmailCampaign.findById(req.params.id);

    if (!campaign) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    // Don't allow updating sent campaigns
    if (campaign.status === 'sent') {
      return res.status(400).json({ message: 'Cannot update sent campaigns' });
    }

    Object.assign(campaign, req.body);
    await campaign.save();

    res.json({
      message: 'Campaign updated successfully',
      campaign
    });
  } catch (error) {
    res.status(500).json({ message: 'Error updating campaign', error: error.message });
  }
});

// Delete campaign
router.delete('/:id', auth, authorize('admin'), async (req, res) => {
  try {
    const campaign = await EmailCampaign.findById(req.params.id);

    if (!campaign) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    // Don't allow deleting sent campaigns
    if (campaign.status === 'sent' || campaign.status === 'sending') {
      return res.status(400).json({ message: 'Cannot delete sent or sending campaigns' });
    }

    await EmailCampaign.findByIdAndDelete(req.params.id);

    res.json({ message: 'Campaign deleted successfully' });
  } catch (error) {
    res.status(500).json({ message: 'Error deleting campaign', error: error.message });
  }
});

// Get recipient count
router.post('/recipients/count', auth, authorize('admin'), async (req, res) => {
  try {
    const { recipients } = req.body;
    let count = 0;

    if (recipients.type === 'all') {
      count = await User.countDocuments({ isActive: true });
    } else if (recipients.type === 'applicants') {
      count = await User.countDocuments({ role: 'applicant', isActive: true });
    } else if (recipients.type === 'employers') {
      count = await User.countDocuments({ role: 'employer', isActive: true });
    } else if (recipients.type === 'custom' && recipients.customEmails) {
      count = recipients.customEmails.length;
    }

    res.json({ count });
  } catch (error) {
    res.status(500).json({ message: 'Error counting recipients', error: error.message });
  }
});

// Send campaign immediately
router.post('/:id/send', auth, authorize('admin'), async (req, res) => {
  try {
    const stats = await sendCampaignById(req.params.id);
    res.json({
      message: 'Campaign sent successfully',
      stats
    });
  } catch (error) {
    const status = error.status || 500;
    if (status === 500) {
      try {
        await EmailCampaign.findByIdAndUpdate(req.params.id, {
          status: 'failed'
        });
      } catch {
        /* ignore */
      }
    }
    res.status(status).json({
      message: error.message || 'Error sending campaign',
      error: error.message
    });
  }
});

// Schedule campaign (admin only)
router.post('/:id/schedule', auth, authorize('admin'), async (req, res) => {
  try {
    const { scheduledDate } = req.body;
    const campaign = await EmailCampaign.findById(req.params.id);

    if (!campaign) {
      return res.status(404).json({ message: 'Campaign not found' });
    }

    if (new Date(scheduledDate) <= new Date()) {
      return res
        .status(400)
        .json({ message: 'Scheduled date must be in the future' });
    }

    campaign.scheduledDate = scheduledDate;
    campaign.status = 'scheduled';
    await campaign.save();

    res.json({
      message: 'Campaign scheduled successfully',
      campaign
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error scheduling campaign', error: error.message });
  }
});

// Test email (promo/event preview)
router.post('/test', auth, authorize('admin'), async (req, res) => {
  try {
    const { email, subject, content, attachedJobs } = req.body;

    const result = await emailService.sendCampaign(
      email,
      subject || 'SmartHire Hub test',
      content || '<p>Test promo / event email</p>',
      attachedJobs || []
    );

    if (result.success) {
      res.json({ message: 'Test email sent successfully' });
    } else {
      res
        .status(500)
        .json({ message: 'Failed to send test email', error: result.error });
    }
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error sending test email', error: error.message });
  }
});

module.exports = router;
