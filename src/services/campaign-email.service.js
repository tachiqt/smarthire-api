const EmailCampaign = require('../models/emailCampaign.model');
const User = require('../models/user.model');
const emailService = require('./email.service');

async function resolveCampaignRecipients(campaign) {
  const type = campaign?.recipients?.type || 'all';
  const filters = campaign?.recipients?.filters || {};

  if (type === 'custom') {
    return (campaign.recipients.customEmails || []).map(email => ({
      email: String(email || '')
        .trim()
        .toLowerCase(),
      firstName: 'User'
    })).filter(r => r.email);
  }

  const query = { isActive: true };
  if (type === 'applicants') query.role = 'applicant';
  if (type === 'employers') query.role = 'employer';
  if (filters.role && type === 'all') query.role = filters.role;
  if (filters.isVerified === true) query.isVerified = true;
  if (filters.isVerified === false) query.isVerified = false;

  return User.find(query).select('email firstName');
}

/**
 * Deliver one campaign to all recipients. Updates campaign stats/status.
 */
async function deliverCampaign(campaign) {
  const recipients = await resolveCampaignRecipients(campaign);
  campaign.stats = campaign.stats || {};
  campaign.stats.totalRecipients = recipients.length;
  campaign.status = 'sending';
  await campaign.save();

  let sentCount = 0;
  let failedCount = 0;
  const attachedJobs = Array.isArray(campaign.attachedJobs)
    ? campaign.attachedJobs
    : [];

  for (const recipient of recipients) {
    const to = recipient?.email;
    if (!to) {
      failedCount += 1;
      continue;
    }

    try {
      let content = String(campaign.content || '');
      content = content.replace(
        /\{\{firstName\}\}/g,
        recipient.firstName || 'User'
      );
      content = content.replace(/\{\{email\}\}/g, to);

      const result = await emailService.sendCampaign(
        to,
        campaign.subject,
        content,
        attachedJobs
      );

      if (result?.success) sentCount += 1;
      else failedCount += 1;
    } catch (error) {
      console.error(`Campaign send failed for ${to}:`, error.message);
      failedCount += 1;
    }
  }

  campaign.stats.sent = sentCount;
  campaign.stats.failed = failedCount;
  campaign.status = 'sent';
  campaign.sentDate = new Date();
  await campaign.save();

  return {
    total: recipients.length,
    sent: sentCount,
    failed: failedCount
  };
}

async function sendCampaignById(campaignId) {
  const campaign = await EmailCampaign.findById(campaignId).populate(
    'attachedJobs'
  );
  if (!campaign) {
    throw Object.assign(new Error('Campaign not found'), { status: 404 });
  }
  if (campaign.status === 'sent') {
    throw Object.assign(new Error('Campaign already sent'), { status: 400 });
  }
  return deliverCampaign(campaign);
}

/**
 * Send all due scheduled promo/event/newsletter campaigns.
 */
async function sendDueScheduledCampaigns() {
  const due = await EmailCampaign.find({
    status: 'scheduled',
    scheduledDate: { $lte: new Date() }
  }).populate('attachedJobs');

  const results = [];
  for (const campaign of due) {
    try {
      console.log(
        `[campaign] Sending scheduled campaign ${campaign._id} (${campaign.subject})`
      );
      const stats = await deliverCampaign(campaign);
      results.push({ id: campaign._id, success: true, stats });
    } catch (error) {
      console.error(
        `[campaign] Scheduled send failed for ${campaign._id}:`,
        error.message
      );
      try {
        campaign.status = 'failed';
        await campaign.save();
      } catch {
        /* ignore */
      }
      results.push({
        id: campaign._id,
        success: false,
        error: error.message
      });
    }
  }
  return results;
}

module.exports = {
  resolveCampaignRecipients,
  deliverCampaign,
  sendCampaignById,
  sendDueScheduledCampaigns
};
