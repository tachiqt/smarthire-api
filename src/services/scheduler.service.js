const cron = require('node-cron');
const jobRecommendationService = require('./job-recommendation.service');
const emailService = require('./email.service');
const {
  sendDueScheduledCampaigns
} = require('./campaign-email.service');
const User = require('../models/user.model');
const Company = require('../models/company.model');
const Job = require('../models/job.model');
const Application = require('../models/application.model');
const { getClientUrl } = require('../utils/getClientUrl');

class SchedulerService {
  constructor() {
    this.jobs = new Map();
  }

  initialize() {
    this.scheduleJobRecommendations('0 9 * * 1');
    this.scheduleExpiringJobsCheck('0 0 * * *');
    this.scheduleApplicationCleanup('0 0 * * 0');
    // Promo / newsletter / event campaigns every 5 minutes
    this.scheduleCampaignSends('*/5 * * * *');

    console.log(
      '[scheduler] Initialized: weekly digests, expiring jobs, application cleanup, scheduled campaigns (every 5m)'
    );
  }

  scheduleJobRecommendations(cronExpression) {
    const job = cron.schedule(
      cronExpression,
      async () => {
        try {
          console.log('[scheduler] Weekly low-cost job digests — starting…');
          const summary =
            await jobRecommendationService.generateRecommendations();
          console.log(
            '[scheduler] Weekly low-cost job digests — finished:',
            summary
          );
        } catch (error) {
          console.error(
            '[scheduler] Weekly job recommendation emails failed:',
            error
          );
        }
      },
      { timezone: 'Asia/Manila' }
    );

    this.jobs.set('jobRecommendations', job);
  }

  scheduleCampaignSends(cronExpression) {
    const job = cron.schedule(
      cronExpression,
      async () => {
        try {
          const results = await sendDueScheduledCampaigns();
          if (results.length) {
            console.log(
              `[scheduler] Scheduled campaigns processed: ${results.length}`,
              results
            );
          }
        } catch (error) {
          console.error('[scheduler] Campaign send cron failed:', error);
        }
      },
      { timezone: 'Asia/Manila' }
    );

    this.jobs.set('scheduledCampaigns', job);
  }

  scheduleExpiringJobsCheck(cronExpression) {
    const job = cron.schedule(
      cronExpression,
      async () => {
        try {
          console.log('Checking for expiring jobs...');
          const expiringJobs = await Job.find({
            status: 'active',
            expiryDate: {
              $gt: new Date(),
              $lt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000)
            }
          });

          const baseUrl = getClientUrl();

          for (const jobDoc of expiringJobs) {
            jobDoc.status = 'expiring';
            await jobDoc.save();

            const company = await Company.findById(jobDoc.companyId);
            if (!company?.adminId) continue;

            const employer = await User.findById(company.adminId);
            if (!employer?.email) continue;

            const daysLeft = Math.ceil(
              (jobDoc.expiryDate - new Date()) / (24 * 60 * 60 * 1000)
            );
            const editUrl = `${baseUrl}/dashboard/employer/jobs/${jobDoc._id}/edit`;

            await emailService.sendCustomEmail(
              employer.email,
              `Job posting expiring soon: ${jobDoc.title}`,
              `
                <h2>Job posting expiring soon</h2>
                <p>Hi ${employer.firstName || 'there'},</p>
                <p>Your job posting "<strong>${jobDoc.title}</strong>" will expire in <strong>${daysLeft}</strong> day(s).</p>
                <p><a href="${editUrl}">Extend or edit this posting</a></p>
              `,
              [
                `Job posting expiring soon: ${jobDoc.title}`,
                '',
                `Hi ${employer.firstName || 'there'},`,
                `Your job "${jobDoc.title}" expires in ${daysLeft} day(s).`,
                `Extend: ${editUrl}`,
                '',
                '— SmartHire Hub'
              ].join('\n')
            );
          }
        } catch (error) {
          console.error('Error checking expiring jobs:', error);
        }
      },
      { timezone: 'Asia/Manila' }
    );

    this.jobs.set('expiringJobsCheck', job);
  }

  scheduleApplicationCleanup(cronExpression) {
    const job = cron.schedule(
      cronExpression,
      async () => {
        try {
          console.log('Cleaning up old applications...');
          const sixMonthsAgo = new Date();
          sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

          await Application.updateMany(
            {
              status: { $in: ['rejected', 'withdrawn'] },
              updatedAt: { $lt: sixMonthsAgo }
            },
            { $set: { isArchived: true } }
          );
        } catch (error) {
          console.error('Error cleaning up applications:', error);
        }
      },
      { timezone: 'Asia/Manila' }
    );

    this.jobs.set('applicationCleanup', job);
  }

  stopAll() {
    for (const [name, job] of this.jobs) {
      job.stop();
      console.log(`Stopped scheduled task: ${name}`);
    }
    this.jobs.clear();
  }

  getStatus() {
    const status = {};
    for (const [name, job] of this.jobs) {
      status[name] = {
        running: job.getStatus() === 'scheduled',
        lastRun: job.lastDate,
        nextRun: job.nextDate
      };
    }
    return status;
  }
}

module.exports = new SchedulerService();
