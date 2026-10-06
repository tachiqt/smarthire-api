const User = require('../models/user.model');
const Company = require('../models/company.model');
const jobMatcher = require('./job-matcher.service');
const emailService = require('./email.service');
const { getBudgetStatus } = require('../utils/llmClient');

const DAY_MS = 24 * 60 * 60 * 1000;
/** Prefer jobs posted within this window for the weekly digest */
const LATEST_WINDOW_DAYS = 14;

function readInt(value, fallback) {
  const n = parseInt(value, 10);
  return Number.isFinite(n) && n >= 0 ? n : fallback;
}

function sleep(ms) {
  return new Promise(resolve => setTimeout(resolve, ms));
}

class JobRecommendationService {
  constructor() {
    // Slightly lower than interactive UI so heuristic digests still send
    this.recommendationThreshold = readInt(
      process.env.WEEKLY_REC_SCORE_THRESHOLD,
      60
    );
    this.maxRecommendations = readInt(process.env.WEEKLY_REC_MAX_JOBS, 5);
  }

  jobPostedAt(job) {
    if (!job) return 0;
    const raw = job.postedDate || job.createdAt;
    const t = raw ? new Date(raw).getTime() : 0;
    return Number.isFinite(t) ? t : 0;
  }

  /**
   * Rank matches for the weekly email: recent posts first, then higher score.
   */
  pickLatestRecommendations(matches) {
    const threshold = this.recommendationThreshold;
    const now = Date.now();
    const windowMs = LATEST_WINDOW_DAYS * DAY_MS;

    const eligible = (matches || []).filter(
      match => (match?.matchScore ?? 0) >= threshold && match?.job
    );

    const scored = eligible.map(match => {
      const postedAt = this.jobPostedAt(match.job);
      const isLatest = postedAt > 0 && now - postedAt <= windowMs;
      return { match, postedAt, isLatest };
    });

    scored.sort((a, b) => {
      if (a.isLatest !== b.isLatest) return a.isLatest ? -1 : 1;
      if (b.postedAt !== a.postedAt) return b.postedAt - a.postedAt;
      return (b.match.matchScore ?? 0) - (a.match.matchScore ?? 0);
    });

    return scored.slice(0, this.maxRecommendations).map(s => s.match);
  }

  /**
   * Low-cost weekly blast for all active applicants.
   * - No OpenAI enrichment (heuristic + stored rankings only)
   * - Reuses match cache (no forceRefresh)
   * - Scans fewer jobs + throttles email sends for SMTP / memory safety
   */
  async generateRecommendations() {
    const emailDelayMs = readInt(process.env.WEEKLY_REC_EMAIL_DELAY_MS, 250);
    const pauseEvery = readInt(process.env.WEEKLY_REC_PAUSE_EVERY, 50);
    const pauseMs = readInt(process.env.WEEKLY_REC_PAUSE_MS, 2000);
    const maxEmails = readInt(process.env.WEEKLY_REC_MAX_EMAILS, 0); // 0 = no cap

    const applicants = await User.find({
      role: 'applicant',
      isActive: true,
      email: { $exists: true, $ne: '' }
    })
      .select('_id email firstName')
      .lean();

    const summary = {
      totalApplicants: applicants.length,
      emailed: 0,
      skippedNoMatches: 0,
      failed: 0,
      mode: 'heuristic-digest',
      aiBudget: getBudgetStatus()
    };

    console.log(
      `[weekly-recommendations] Starting low-cost digest for ${applicants.length} applicant(s) ` +
        `(threshold=${this.recommendationThreshold}, emailDelay=${emailDelayMs}ms)`
    );

    for (let i = 0; i < applicants.length; i++) {
      const applicant = applicants[i];

      if (maxEmails > 0 && summary.emailed >= maxEmails) {
        summary.stoppedEarly = `WEEKLY_REC_MAX_EMAILS=${maxEmails}`;
        break;
      }

      try {
        const sent = await this.generateRecommendationsForApplicant(
          applicant._id,
          { digestMode: true }
        );
        if (sent) {
          summary.emailed += 1;
          if (emailDelayMs > 0) await sleep(emailDelayMs);
        } else {
          summary.skippedNoMatches += 1;
        }
      } catch (error) {
        summary.failed += 1;
        console.error(
          `[weekly-recommendations] Failed for ${applicant.email}:`,
          error.message
        );
      }

      if (pauseEvery > 0 && (i + 1) % pauseEvery === 0) {
        console.log(
          `[weekly-recommendations] Progress ${i + 1}/${applicants.length} — pausing ${pauseMs}ms`
        );
        if (pauseMs > 0) await sleep(pauseMs);
      }
    }

    summary.aiBudget = getBudgetStatus();
    console.log('[weekly-recommendations] Done:', summary);
    return summary;
  }

  /**
   * @param {string} applicantId
   * @param {{ digestMode?: boolean }} [opts]
   * @returns {Promise<boolean>} true if an email was sent
   */
  async generateRecommendationsForApplicant(applicantId, opts = {}) {
    // Only the scheduled weekly blast uses digestMode (no AI).
    // Explicit false keeps interactive / test sends on the full matcher path.
    const digestMode = opts.digestMode === true;

    const result = await jobMatcher.findMatchingJobs(applicantId, 20, {
      forceRefresh: false,
      skipAiEnrichment: digestMode,
      maxAiEnrichments: digestMode ? 0 : 10,
      jobScanLimit: digestMode ? 40 : 80,
      limit: 40
    });
    const matches = Array.isArray(result) ? result : result.matches || [];

    let recommendations = this.pickLatestRecommendations(matches);

    // Soft fallback: still email top recent matches so users hear from us
    if (recommendations.length === 0 && matches.length > 0) {
      const now = Date.now();
      recommendations = [...matches]
        .sort((a, b) => {
          const d =
            this.jobPostedAt(b.job) - this.jobPostedAt(a.job) ||
            (b.matchScore ?? 0) - (a.matchScore ?? 0);
          return d;
        })
        .filter(m => now - this.jobPostedAt(m.job) <= 30 * DAY_MS)
        .slice(0, Math.min(3, this.maxRecommendations));
    }

    if (recommendations.length === 0) {
      return false;
    }

    const recommendationsWithCompanies = await Promise.all(
      recommendations.map(async rec => {
        let company = rec.job?.companyId;
        if (company && typeof company === 'object' && company.name) {
          return { ...rec, company };
        }
        const companyId =
          typeof company === 'object' ? company?._id : company;
        company = companyId ? await Company.findById(companyId) : null;
        return { ...rec, company };
      })
    );

    const emailResult = await emailService.sendJobRecommendations(
      applicantId,
      recommendationsWithCompanies
    );

    if (!emailResult?.success) {
      throw new Error(
        emailResult?.error || 'Failed to send recommendation email'
      );
    }

    return true;
  }

  updateSettings(settings) {
    if (settings.recommendationThreshold) {
      this.recommendationThreshold = settings.recommendationThreshold;
    }
    if (settings.maxRecommendations) {
      this.maxRecommendations = settings.maxRecommendations;
    }
  }

  getSettings() {
    return {
      recommendationThreshold: this.recommendationThreshold,
      maxRecommendations: this.maxRecommendations,
      latestWindowDays: LATEST_WINDOW_DAYS,
      digestMode: 'heuristic-no-ai'
    };
  }
}

module.exports = new JobRecommendationService();
