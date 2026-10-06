const mongoose = require('mongoose');
const mongoosePaginate = require('mongoose-paginate-v2');

const applicantRankingSchema = new mongoose.Schema(
  {
    // Core references
    applicantId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true
    },
    jobId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Job',
      required: true
    },
    applicationId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Application',
      required: true
    },

    // Ranking data
    overallScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    algorithmicScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },
    aiScore: {
      type: Number,
      required: true,
      min: 0,
      max: 100
    },

    // Detailed scoring breakdown (old - kept for backward compatibility)
    scoringBreakdown: {
      experienceScore: {
        type: Number,
        min: 0,
        max: 100
      },
      skillsScore: {
        type: Number,
        min: 0,
        max: 100
      },
      educationScore: {
        type: Number,
        min: 0,
        max: 100
      },
      locationScore: {
        type: Number,
        min: 0,
        max: 100
      },
      atsKeywordsScore: {
        type: Number,
        min: 0,
        max: 100
      }
    },

    // NEW: PDS Score Breakdown
    pdsScoreBreakdown: {
      totalScore: Number,
      maxPossibleScore: Number,
      percentage: Number,
      criteriaScores: {
        education: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        experience: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        training: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        eligibility: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        skills: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        awards: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        relevantExperience: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        },
        certifications: {
          label: String,
          earnedPoints: Number,
          maxPoints: Number,
          weight: Number,
          percentage: Number,
          matchedCriteria: String,
          details: String,
          explanation: String,
          relevantItems: [String],
          excludedItems: [String],
          enabled: Boolean
        }
      },
      scoringSystemUsed: {
        type: String,
        enum: ['default', 'company-custom', 'job-custom']
      },
      calculatedAt: Date
    },

    // Match analysis (AI + rule-based)
    matchReasons: [
      {
        type: String
      }
    ],
    concerns: [
      {
        type: String
      }
    ],
    strengths: [
      {
        type: String
      }
    ],
    aiSummary: {
      type: String
    },
    recommendation: {
      type: String,
      enum: ['strong_hire', 'hire', 'consider', 'weak_fit', 'not_recommended']
    },
    criteriaNotes: [
      {
        criterion: String,
        comment: String
      }
    ],
    scoreComposition: {
      pdsWeight: Number,
      aiWeight: Number,
      pdsPercentage: Number,
      aiScore: Number
    },

    // Ranking metadata
    rank: {
      type: Number,
      required: true
    },
    totalApplicants: {
      type: Number,
      required: true
    },
    percentile: {
      type: Number,
      min: 0,
      max: 100
    },

    // Status and flags
    status: {
      type: String,
      enum: ['pending', 'shortlisted', 'rejected', 'hired'],
      default: 'pending'
    },
    isManuallyAdjusted: {
      type: Boolean,
      default: false
    },
    manualAdjustmentReason: {
      type: String
    },
    adminNotes: {
      type: String
    },

    // Timestamps
    rankedAt: {
      type: Date,
      default: Date.now
    },
    lastUpdated: {
      type: Date,
      default: Date.now
    }
  },
  {
    timestamps: true
  }
);

// Indexes for performance
applicantRankingSchema.index({ jobId: 1, rank: 1 });
applicantRankingSchema.index({ applicantId: 1 });
applicantRankingSchema.index({ overallScore: -1 });
applicantRankingSchema.index({ rankedAt: -1 });
applicantRankingSchema.index({ status: 1 });

// Compound index for job-specific rankings
applicantRankingSchema.index({ jobId: 1, overallScore: -1 });

// Static method to get rankings for a specific job
applicantRankingSchema.statics.getJobRankings = async function (
  jobId,
  options = {}
) {
  const {
    page = 1,
    limit = 10,
    status,
    sortBy = 'rank',
    sortOrder = 'asc'
  } = options;

  const query = { jobId };
  // Treat legacy "shortlisted" as pending for filters
  if (status === 'pending') {
    query.status = { $in: ['pending', 'shortlisted'] };
  } else if (status) {
    query.status = status;
  }

  const sortOptions = {};
  sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

  const rankings = await this.find(query)
    .populate('applicantId', 'firstName lastName email phone location')
    .populate('jobId', 'title companyId')
    .populate('applicationId', 'appliedAt status')
    .sort(sortOptions)
    .skip((page - 1) * limit)
    .limit(parseInt(limit));

  const total = await this.countDocuments(query);

  return {
    rankings,
    totalPages: Math.ceil(total / limit),
    currentPage: parseInt(page),
    total
  };
};

// Static method to get overall rankings across all jobs
applicantRankingSchema.statics.getOverallRankings = async function (
  options = {}
) {
  const {
    page = 1,
    limit = 10,
    dateRange,
    sortBy = 'overallScore',
    sortOrder = 'desc'
  } = options;

  const query = {};

  if (dateRange) {
    const { startDate, endDate } = dateRange;
    query.rankedAt = {};
    if (startDate) query.rankedAt.$gte = new Date(startDate);
    if (endDate) query.rankedAt.$lte = new Date(endDate);
  }

  const sortOptions = {};
  sortOptions[sortBy] = sortOrder === 'desc' ? -1 : 1;

  const rankings = await this.find(query)
    .populate('applicantId', 'firstName lastName email phone location')
    .populate('jobId', 'title companyId')
    .populate('applicationId', 'appliedAt status')
    .sort(sortOptions)
    .skip((page - 1) * limit)
    .limit(parseInt(limit));

  const total = await this.countDocuments(query);

  return {
    rankings,
    totalPages: Math.ceil(total / limit),
    currentPage: parseInt(page),
    total
  };
};

// Static method to recalculate rankings for a job
applicantRankingSchema.statics.recalculateJobRankings = async function (jobId) {
  // Get all applications for this job
  const Application = require('./application.model');
  const applications = await Application.find({ jobId })
    .populate('applicantId')
    .populate('jobId');

  if (applications.length === 0) {
    return { message: 'No applications found for this job' };
  }

  // Calculate scores for each application
  const rankings = [];
  for (const application of applications) {
    const ranking = await this.calculateApplicantScore(application);
    rankings.push(ranking);
  }

  // Sort by overall score and assign ranks
  rankings.sort((a, b) => b.overallScore - a.overallScore);

  rankings.forEach((ranking, index) => {
    ranking.rank = index + 1;
    ranking.totalApplicants = rankings.length;
    ranking.percentile = Math.round(
      ((rankings.length - index) / rankings.length) * 100
    );
  });

  // Save or update rankings
  const savedRankings = [];
  for (const ranking of rankings) {
    const existingRanking = await this.findOne({
      applicantId: ranking.applicantId,
      jobId: ranking.jobId
    });

    if (existingRanking) {
      Object.assign(existingRanking, ranking);
      await existingRanking.save();
      savedRankings.push(existingRanking);
    } else {
      const newRanking = new this(ranking);
      await newRanking.save();
      savedRankings.push(newRanking);
    }
  }

  return savedRankings;
};

// Merge AI per-criterion notes into PDS breakdown for display
function mergeCriteriaExplanations(pdsBreakdown, criteriaNotes) {
  if (!pdsBreakdown?.criteriaScores) return pdsBreakdown;

  const notesMap = {};
  if (Array.isArray(criteriaNotes)) {
    for (const note of criteriaNotes) {
      if (note?.criterion && note?.comment) {
        notesMap[String(note.criterion)] = String(note.comment).slice(0, 600);
      }
    }
  }

  for (const [key, criterion] of Object.entries(pdsBreakdown.criteriaScores)) {
    if (!criterion || criterion.enabled === false) continue;
    if (!criterion.explanation && criterion.details) {
      criterion.explanation = criterion.details;
    }
    if (notesMap[key]) {
      criterion.aiInsight = notesMap[key];
    }
  }

  return pdsBreakdown;
}

function normalizePdsPercentage(pdsBreakdown) {
  if (!pdsBreakdown) return null;
  return Math.min(
    100,
    Math.max(
      0,
      Number(
        pdsBreakdown.percentage != null
          ? pdsBreakdown.percentage
          : pdsBreakdown.maxPossibleScore > 0
            ? (pdsBreakdown.totalScore / pdsBreakdown.maxPossibleScore) * 100
            : pdsBreakdown.totalScore
      )
    )
  );
}

/**
 * Differentiated fit estimate when OpenAI is skipped or unavailable.
 * Uses skills overlap, experience, certifications, and PDS/algorithmic signals.
 */
function estimateProfileAiScore(profile, job, pdsPercentage, algorithmicScore) {
  const jobSkills = (job.skills || []).map(skill => String(skill).toLowerCase());
  const profileSkills = (profile.skills || []).map(skill =>
    String(skill).toLowerCase()
  );
  let skillOverlap = 0;
  for (const jobSkill of jobSkills) {
    if (
      profileSkills.some(
        profileSkill =>
          profileSkill.includes(jobSkill) || jobSkill.includes(profileSkill)
      )
    ) {
      skillOverlap += 1;
    }
  }
  const skillRatio = jobSkills.length ? skillOverlap / jobSkills.length : 0.5;
  const expYears = Number(
    profile.relevantYears ?? profile.totalYears ?? profile.yearsOfExperience ?? 0
  );
  const minExp = Math.max(1, Number(job.minExperience) || 2);
  const expFactor = Math.min(1, expYears / minExp);
  const certs = profile.certifications || profile.certification || [];
  const certBonus = Math.min(0.1, (Array.isArray(certs) ? certs.length : 0) * 0.035);
  const eduBonus = (profile.education || []).length ? 0.06 : 0;
  const basePct = (pdsPercentage ?? algorithmicScore ?? 50) / 100;
  const seed = String(profile.email || profile.fullName || 'profile')
    .split('')
    .reduce((sum, char) => sum + char.charCodeAt(0), 0);
  const jitter = ((seed % 21) - 10) / 100;
  const raw =
    basePct * 0.4 + skillRatio * 0.32 + expFactor * 0.14 + certBonus + eduBonus + jitter;
  return Math.round(Math.min(97, Math.max(28, raw * 100)));
}

/**
 * Unified score using job/company PDS criteria + optional AI (same formula as ranking).
 */
applicantRankingSchema.statics.computeMatchScoreFromProfile = async function (
  profile,
  job,
  options = {}
) {
  const { includeAI = true } = options;
  const PDSScoringService = require('../services/pdsScoring.service');
  const scoringService = new PDSScoringService();
  const { config: scoringConfig, source: scoringSource } =
    await scoringService.getScoringConfig(job);

  const { computeExperienceMetrics } = require('../utils/experienceRelevance');
  const expMetrics = computeExperienceMetrics(
    profile.workExperience || [],
    job,
    {
      supplementaryExperience: profile.supplementaryExperience || []
    }
  );
  profile.totalYears = expMetrics.totalYears;
  profile.relevantYears = expMetrics.relevantYears;
  profile.relevantRoles = expMetrics.relevantRoles;
  profile.experienceRoles = expMetrics.roles;

  let pdsBreakdown = null;
  try {
    pdsBreakdown = await scoringService.calculatePDSScore(profile, job);
  } catch (error) {
    console.error('Error calculating PDS score:', error);
  }

  const pdsPercentage = normalizePdsPercentage(pdsBreakdown);

  const algorithmicScore = await this.calculateAlgorithmicScore(
    job._id,
    profile
  );

  let aiScore = {
    score: 0,
    usedAI: false,
    reasons: [],
    concerns: [],
    strengths: [],
    summary: '',
    criteriaNotes: []
  };

  if (includeAI) {
    const { canCallAI } = require('../utils/llmClient');
    if (!canCallAI()) {
      aiScore = {
        score: 0,
        usedAI: false,
        reasons: ['AI skipped — daily OpenAI budget reached; using profile-based estimate.'],
        concerns: [],
        strengths: [],
        summary: '',
        criteriaNotes: []
      };
    } else {
      try {
        aiScore = await this.calculateAIScore(job._id, profile, {
          job,
          scoringConfig,
          scoringSource,
          pdsBreakdown
        });
      } catch (err) {
        if (err.code === 'AI_BUDGET_EXCEEDED') {
          aiScore = {
            score: 0,
            usedAI: false,
            reasons: ['AI skipped — daily OpenAI budget reached.'],
            concerns: [],
            strengths: [],
            summary: '',
            criteriaNotes: []
          };
        } else {
          throw err;
        }
      }
    }
  }

  if (!aiScore.usedAI && (Number(aiScore.score) || 0) <= 0) {
    const estimated = estimateProfileAiScore(
      profile,
      job,
      pdsPercentage,
      algorithmicScore
    );
    const matchedSkills = (profile.skills || []).length;
    const relevantYears = Math.round(
      Number(
        profile.relevantYears ??
          profile.totalYears ??
          profile.yearsOfExperience ??
          0
      )
    );
    aiScore = {
      ...aiScore,
      score: estimated,
      summary:
        aiScore.summary ||
        'Profile-based fit estimate from skills, experience, and criteria alignment.',
      reasons: aiScore.reasons?.length
        ? aiScore.reasons
        : [
            `Estimated fit from ${matchedSkills} profile skills and ${relevantYears} relevant years.`
          ]
    };
  }

  const aiPct = Math.min(100, Math.max(0, Number(aiScore.score) || 0));
  const PDS_WEIGHT = 0.7;
  const AI_WEIGHT = 0.3;
  let overallScore;
  if (pdsPercentage != null && aiPct > 0) {
    overallScore = Math.round(pdsPercentage * PDS_WEIGHT + aiPct * AI_WEIGHT);
  } else if (pdsPercentage != null) {
    overallScore = Math.round(pdsPercentage);
  } else if (aiScore.usedAI) {
    overallScore = Math.round(algorithmicScore * 0.4 + aiPct * 0.6);
  } else {
    overallScore = Math.round(algorithmicScore);
  }

  overallScore = Math.min(100, Math.max(0, overallScore));

  const criteriaNotes = Array.isArray(aiScore.criteriaNotes)
    ? aiScore.criteriaNotes
    : [];

  if (pdsBreakdown) {
    mergeCriteriaExplanations(pdsBreakdown, criteriaNotes);
  }

  return {
    overallScore,
    algorithmicScore,
    aiScore: aiPct,
    pdsBreakdown,
    pdsPercentage,
    scoringConfig,
    scoringSource,
    usedAI: !!aiScore.usedAI,
    scoringBreakdown: aiScore.scoringBreakdown || {},
    scoreComposition: {
      pdsWeight: pdsPercentage != null ? PDS_WEIGHT : 0,
      aiWeight:
        aiPct > 0 ? (pdsPercentage != null ? AI_WEIGHT : 1) : 0,
      pdsPercentage: pdsPercentage != null ? Math.round(pdsPercentage) : null,
      aiScore: aiPct,
      usedOpenAI: !!aiScore.usedAI
    },
    strengths: aiScore.strengths || [],
    gaps: aiScore.concerns || [],
    concerns: aiScore.concerns || [],
    aiSummary: aiScore.summary || '',
    matchReasons: aiScore.reasons || [],
    criteriaNotes
  };
};

// Static method to calculate applicant score
applicantRankingSchema.statics.calculateApplicantScore = async function (
  application
) {
  const { applicantId, jobId } = application;

  const User = require('./user.model');
  const PdsExtractedData = require('./pdsExtractedData.model');
  const Resume = require('./resume.model');
  const Document = require('./document.model');
  const Job = require('./job.model');

  const [applicant, pds, resume, job, latestDocs] = await Promise.all([
    User.findById(applicantId),
    PdsExtractedData.findOne({ userId: applicantId }).sort({ createdAt: -1 }),
    Resume.findOne({ userId: applicantId }).sort({ createdAt: -1 }),
    Job.findById(jobId).populate('companyId'),
    Document.find({
      userId: applicantId,
      type: { $in: ['resume', 'cv', 'pds'] }
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean()
  ]);

  if (!job) {
    throw new Error('Job not found for ranking');
  }

  const applicantProfile = this.buildApplicantProfileFromPdsAndResume({
    user: applicant,
    pds,
    resume,
    documents: latestDocs
  });

  const unified = await this.computeMatchScoreFromProfile(
    applicantProfile,
    job,
    { includeAI: true }
  );

  return {
    applicantId,
    jobId,
    applicationId: application._id,
    overallScore: unified.overallScore,
    algorithmicScore: unified.algorithmicScore,
    aiScore: unified.aiScore,
    scoringBreakdown: {
      experienceScore: unified.scoringBreakdown?.experience || 0,
      skillsScore: unified.scoringBreakdown?.skills || 0,
      educationScore: unified.scoringBreakdown?.education || 0,
      locationScore: unified.scoringBreakdown?.location || 0,
      atsKeywordsScore: unified.scoringBreakdown?.atsKeywords || 0
    },
    pdsScoreBreakdown: unified.pdsBreakdown || null,
    matchReasons: unified.matchReasons || [],
    concerns: unified.concerns || [],
    strengths: unified.strengths || [],
    aiSummary: unified.aiSummary || undefined,
    recommendation: undefined,
    criteriaNotes: unified.criteriaNotes || [],
    scoreComposition: unified.scoreComposition
  };
};

// Helper method to build applicant profile
applicantRankingSchema.statics.buildApplicantProfileFromPdsAndResume =
  function ({ user, pds, resume, documents = [] }) {
    const p = pds?.data || pds?.normalizedData || {};
    const r = resume?.resumeData || resume?.atsResumeData || {};
    const pi = p.personal_information || p.personalInformation || {};

    const asArray = value => {
      if (!value) return [];
      if (Array.isArray(value)) return value;
      if (typeof value === 'string') {
        return value
          .split(/[,;|]/)
          .map(s => s.trim())
          .filter(Boolean);
      }
      return [];
    };

    const pdsSkills = asArray(
      p.skills ||
        p.other_information?.special_skills_hobbies ||
        pi.skills ||
        p.otherInformation?.specialSkillsHobbies
    );
    const resumeCore = asArray(r.coreCompetencies || r.skills);
    const resumeTech = r.technicalSkills
      ? Object.values(r.technicalSkills).flat().filter(Boolean)
      : [];
    const userSkills = asArray(user?.skills);
    const documentSkills = documents.flatMap(doc =>
      asArray(doc?.parsedData?.skills)
    );
    const documentCertifications = documents.flatMap(doc =>
      asArray(doc?.parsedData?.certifications)
    );

    const skills = [
      ...new Set(
        [
          ...pdsSkills,
          ...resumeCore,
          ...resumeTech,
          ...userSkills,
          ...documentSkills
        ].map(s => String(s).toLowerCase().trim())
      )
    ].filter(Boolean);

    const education =
      (Array.isArray(r.education) && r.education.length
        ? r.education
        : null) ||
      (Array.isArray(p.educationalBackground) && p.educationalBackground.length
        ? p.educationalBackground
        : null) ||
      (Array.isArray(p.educational_background) &&
      p.educational_background.length
        ? p.educational_background
        : null) ||
      (Array.isArray(p.education) && p.education.length ? p.education : []) ||
      (Array.isArray(user?.education) ? user.education : []);

    const workExperience =
      (Array.isArray(r.workExperience) && r.workExperience.length
        ? r.workExperience
        : null) ||
      (Array.isArray(p.workExperience) && p.workExperience.length
        ? p.workExperience
        : null) ||
      (Array.isArray(p.work_experience) && p.work_experience.length
        ? p.work_experience
        : null) ||
      (Array.isArray(user?.experience) ? user.experience : []);

    const training =
      p.learningAndDevelopment ||
      p.learning_and_development ||
      p.trainings ||
      p.training ||
      p.trainingSeminars ||
      r.trainings ||
      [];

    const voluntaryWork =
      p.voluntaryWork || p.voluntary_work || [];

    const supplementaryExperience = (Array.isArray(voluntaryWork)
      ? voluntaryWork
      : []
    )
      .map(v => ({
        positionTitle:
          v.positionNatureOfWork ||
          v.position_nature_of_work ||
          v.title ||
          '',
        companyName: v.nameAndAddress || v.name_and_address || '',
        from: v.from || v.startDate || '',
        to: v.to || v.endDate || '',
        numberOfHours: v.numberOfHours || v.number_of_hours || ''
      }))
      .filter(v => v.positionTitle);

    const eligibility =
      p.civilServiceEligibility ||
      p.civil_service_eligibility ||
      p.eligibility ||
      r.licenses ||
      user?.eligibility ||
      [];

    const awards =
      p.otherInformation?.nonAcademicDistinctions ||
      p.other_information?.non_academic_distinctions ||
      p.awards ||
      r.awards ||
      [];

    const certifications = [
      ...asArray(r.certifications),
      ...asArray(p.certifications),
      ...asArray(user?.certification),
      ...documentCertifications,
      ...asArray(p.other_information?.membership_in_organizations)
    ].filter(Boolean);

    const { computeExperienceMetrics } = require('../utils/experienceRelevance');
    const expMetrics = computeExperienceMetrics(workExperience, null, {
      supplementaryExperience
    });

    const location =
      (typeof r.personalInfo?.address === 'string'
        ? r.personalInfo.address
        : null) ||
      [
        pi.residential_address?.city || pi.residentialAddress?.city,
        pi.residential_address?.province || pi.residentialAddress?.province
      ]
        .filter(Boolean)
        .join(', ') ||
      user?.address?.city ||
      user?.location ||
      '';

    const fullName =
      [user?.firstName, user?.lastName].filter(Boolean).join(' ') ||
      r.personalInfo?.fullName ||
      [pi.first_name || pi.firstName, pi.last_name || pi.lastName]
        .filter(Boolean)
        .join(' ') ||
      '';

    const atsKeywords = asArray(
      r.atsOptimization?.industryKeywords || r.keywords
    );

    const hasPds = !!(pds || documents.some(d => d.type === 'pds'));
    const hasResume = !!(
      resume || documents.some(d => d.type === 'resume' || d.type === 'cv')
    );

    return {
      fullName,
      email: user?.email || r.personalInfo?.email || pi.email || '',
      skills,
      education,
      workExperience,
      training: Array.isArray(training) ? training : asArray(training),
      trainingSeminars: Array.isArray(training) ? training : asArray(training),
      eligibility: Array.isArray(eligibility)
        ? eligibility
        : asArray(eligibility),
      awards: Array.isArray(awards) ? awards : asArray(awards),
      certifications: Array.isArray(certifications)
        ? certifications
        : asArray(certifications),
      supplementaryExperience,
      totalYears: expMetrics.totalYears,
      location,
      employmentPreference: user?.preferences?.employmentType || null,
      atsKeywords,
      profileCompleteness: {
        hasPds,
        hasResume,
        educationCount: education.length,
        experienceCount: workExperience.length,
        skillCount: skills.length
      }
    };
  };

applicantRankingSchema.statics.estimateRelevantYears = function (
  applicantProfile,
  job
) {
  const { computeExperienceMetrics } = require('../utils/experienceRelevance');
  return computeExperienceMetrics(
    applicantProfile.workExperience || [],
    job,
    {
      supplementaryExperience: applicantProfile.supplementaryExperience || []
    }
  ).relevantYears;
};

// Helper method to estimate years from experience
applicantRankingSchema.statics.estimateYearsFromExperience = function (
  workExperience
) {
  const { computeExperienceMetrics } = require('../utils/experienceRelevance');
  return computeExperienceMetrics(workExperience || [], null).totalYears;
};

// Helper method to parse MM/YYYY date format
applicantRankingSchema.statics.parseDateMMYYYY = function (s) {
  if (!s) return null;
  const [mm, yyyy] = String(s)
    .split('/')
    .map(x => parseInt(x, 10));
  if (!mm || !yyyy) return null;
  return new Date(yyyy, mm - 1, 1);
};

// Helper method to calculate algorithmic score
applicantRankingSchema.statics.calculateAlgorithmicScore = async function (
  jobId,
  applicant
) {
  const Job = require('./job.model');
  const job = await Job.findById(jobId);

  if (!job) return 0;

  let score = 0;

  // Education match (25% weight)
  if (job.educationLevel && applicant.education?.length) {
    const { detectHighestEducationLevel } = require('../utils/educationMatch');
    const highest = detectHighestEducationLevel(applicant.education);
    const jobEduLevel = job.educationLevel.toLowerCase();
    const levelRank = {
      'high school': 1,
      associate: 2,
      bachelor: 3,
      master: 4,
      doctorate: 5
    };
    const applicantRank =
      highest.key === 'high_school'
        ? 1
        : highest.key === 'vocational'
          ? 2
          : highest.key === 'bachelor'
            ? 3
            : highest.key === 'master'
              ? 4
              : highest.key === 'doctorate'
                ? 5
                : 0;
    const requiredRank = levelRank[jobEduLevel] || 0;
    if (applicantRank >= requiredRank && requiredRank > 0) score += 25;
  }

  // Experience match (25% weight)
  if (job.experienceYearsMin !== undefined) {
    const reqYears = job.experienceYearsMin || 0;
    if (applicant.totalYears >= reqYears) {
      score += 25;
    } else if (applicant.totalYears > 0) {
      score += Math.min(25, (applicant.totalYears / reqYears) * 25);
    }
  }

  // Skills match (35% weight)
  if (job.skills?.length && applicant.skills?.length) {
    const required = job.skills.map(s => s.toLowerCase());
    const userSkills = new Set(applicant.skills);
    const matched = required.filter(
      s =>
        userSkills.has(s) ||
        [...userSkills].some(u => u.includes(s) || s.includes(u))
    );
    score += Math.min(35, (matched.length / required.length) * 35);
  }

  // ATS keyword boost (10% weight)
  if (applicant.atsKeywords?.length && (job.description || job.requirements)) {
    const jobText = `${job.description || ''} ${
      job.requirements || ''
    }`.toLowerCase();
    const matchedKw = applicant.atsKeywords.filter(k =>
      jobText.includes(String(k).toLowerCase())
    );
    score += Math.min(10, matchedKw.length);
  }

  // Location match (3% weight)
  if (job.location && applicant.location) {
    const jl = job.location.toLowerCase();
    const al = String(applicant.location).toLowerCase();
    const jobCity = jl.split(',')[0].trim();
    const userCity = al.split(',')[0].trim();
    if (
      jl.includes(userCity) ||
      al.includes(jobCity) ||
      jl.includes(al) ||
      al.includes(jl)
    ) {
      score += 3;
    }
  }

  // Employment type preference (2% weight)
  if (
    applicant.employmentPreference &&
    job.employmentType === applicant.employmentPreference
  ) {
    score += 2;
  }

  return Math.round(score);
};

// Helper method to calculate AI score using OpenAI (grounded in job scoring criteria)
applicantRankingSchema.statics.calculateAIScore = async function (
  jobId,
  applicant,
  options = {}
) {
  const empty = {
    score: 0,
    scoringBreakdown: {},
    criteriaNotes: [],
    reasons: [],
    concerns: [],
    strengths: [],
    summary: '',
    recommendation: '',
    usedAI: false
  };

  try {
    const {
      generateText,
      parseJsonFromModelText
    } = require('../utils/llmClient');
    const Job = require('./job.model');

    const job = options.job || (await Job.findById(jobId));
    if (!job) return empty;

    const scoringConfig = options.scoringConfig || null;
    const scoringSource = options.scoringSource || 'default';
    const pdsBreakdown = options.pdsBreakdown || null;

    const criteriaForPrompt = scoringConfig
      ? Object.entries(scoringConfig)
          .filter(([, c]) => c && c.enabled !== false)
          .map(([key, c]) => ({
            key,
            label: c.label,
            weight: c.weight,
            maxPoints: c.maxPoints,
            description: c.description,
            subCriteria: (c.subCriteria || [])
              .slice(0, 6)
              .map(s => ({ name: s.name, points: s.points }))
          }))
      : [];

    const ruleBasedSummary = pdsBreakdown
      ? {
          totalScore: pdsBreakdown.totalScore,
          maxPossibleScore: pdsBreakdown.maxPossibleScore,
          percentage: Math.round(pdsBreakdown.percentage || 0),
          scoringSystemUsed: pdsBreakdown.scoringSystemUsed || scoringSource,
          criteria: Object.entries(pdsBreakdown.criteriaScores || {}).map(
            ([key, c]) => ({
              key,
              label: c.label,
              earnedPoints: c.earnedPoints,
              maxPoints: c.maxPoints,
              weight: c.weight,
              matchedCriteria: c.matchedCriteria,
              details: c.details,
              enabled: c.enabled
            })
          )
        }
      : null;

    const {
      formatEducationForPrompt,
      filterFalseEducationGaps,
      hasComputingRelatedEducation,
      detectHighestEducationLevel
    } = require('../utils/educationMatch');
    const {
      buildRankingVerifiedFacts,
      buildDeterministicSummary,
      buildDeterministicStrengths,
      buildDeterministicConcerns,
      sanitizeAiAssessment
    } = require('../utils/rankingFactsRag');

    const verifiedFacts = buildRankingVerifiedFacts(
      applicant,
      job,
      pdsBreakdown
    );

    const candidateProfile = {
      fullName: verifiedFacts.applicant.fullName,
      email: verifiedFacts.applicant.email,
      skills: verifiedFacts.applicant.skills,
      education: verifiedFacts.applicant.educationRecords,
      highestEducationLevel: verifiedFacts.applicant.highestEducationLevel,
      highestEducationDegree: verifiedFacts.applicant.highestEducationDegree,
      workExperience: verifiedFacts.applicant.workExperience,
      allTrainingsListed: verifiedFacts.applicant.allTrainingsListed,
      jobRelevantTrainings: verifiedFacts.applicant.jobRelevantTrainings,
      allCertificationsListed: verifiedFacts.applicant.allCertificationsListed,
      jobRelevantCertifications:
        verifiedFacts.applicant.jobRelevantCertifications,
      eligibility: verifiedFacts.applicant.eligibility,
      awards: verifiedFacts.applicant.awards,
      totalYearsExperience: verifiedFacts.applicant.totalYearsExperience,
      relevantYearsExperience: verifiedFacts.applicant.relevantYearsExperience,
      location: verifiedFacts.applicant.location,
      profileCompleteness: verifiedFacts.applicant.profileCompleteness
    };

    const jobData = {
      title: job.title,
      description: String(job.description || '').slice(0, 2500),
      responsibilities: String(job.responsibilities || '').slice(0, 1500),
      requirements: String(job.requirements || '').slice(0, 1500),
      skills: job.skills || [],
      eligibility: job.eligibility || [],
      educationLevel: job.educationLevel || '',
      experienceLevel: job.experienceLevel || '',
      experienceYearsMin: job.experienceYearsMin || 0,
      experienceYearsMax: job.experienceYearsMax || 0,
      location: job.location || '',
      employmentType: job.employmentType || '',
      allowsRemote: !!job.allowsRemote,
      department: job.department || ''
    };

    const prompt = `You are an expert Philippine PESO / HR recruitment AI for SmartHire Hub.
Evaluate ONE applicant against ONE job posting for ranking.

## RAG MODE — VERIFIED FACTS ONLY
You MUST treat the VERIFIED_FACTS block below as the ONLY source of truth about this applicant.
- Do NOT invent, assume, or infer credentials, degrees, honors, years, trainings, or certifications not explicitly listed.
- If a field is empty or zero, state that fact — never guess.
- Use highestEducationLevel and highestEducationDegree EXACTLY as written in VERIFIED_FACTS.
- Use totalYearsExperience and relevantYearsExperience EXACTLY as written — never claim different year counts.
- For training/certifications, ONLY mention items under jobRelevantTrainings / jobRelevantCertifications as counted; excluded items are NOT gaps unless explicitly noted.
- criteriaNotes comments must restate the rule-based explanation from computedScores.criteria without adding new facts.

Scoring source in use: ${scoringSource}

## VERIFIED_FACTS (RAG — only cite from here)
${JSON.stringify(verifiedFacts, null, 2)}

## Employer scoring criteria
${JSON.stringify(criteriaForPrompt, null, 2)}

## Job posting
${JSON.stringify(jobData, null, 2)}

## Rules
- Return score from 0–100 for overall FIT QUALITY (not a duplicate of rule-based points).
- Validate against VERIFIED_FACTS only; if data is thin, say so — do not fabricate.
- Never claim "Master's" unless highestEducationLevel says Master's Degree.
- Never claim "Bachelor's with honors" unless honors appear in educationRecords.
- Never claim more years of experience than totalYearsExperience.
- Training and certifications: only job-relevant items in VERIFIED_FACTS count toward scoring.
- CRITICAL: BSIT / Information Technology satisfies "Computer Science or related field".
- recommendation must be one of: strong_hire, hire, consider, weak_fit, not_recommended
- criteriaNotes MUST include one entry per enabled criterion key using exact keys: education, experience, training, eligibility, skills, awards, relevantExperience, certifications.
- Each criteriaNotes comment must explain WHY the rule-based points were assigned using ONLY VERIFIED_FACTS.

Return ONLY valid JSON:
{
  "score": 78,
  "summary": "2-3 sentence hiring assessment using ONLY verified facts.",
  "recommendation": "consider",
  "scoringBreakdown": {
    "experience": 20,
    "skills": 30,
    "education": 15,
    "location": 8,
    "atsKeywords": 5
  },
  "criteriaNotes": [
    { "criterion": "education", "comment": "..." },
    { "criterion": "training", "comment": "..." }
  ],
  "reasons": ["...", "...", "..."],
  "concerns": ["...", "..."],
  "strengths": ["...", "..."]
}`;

    const { text } = await generateText(prompt, {
      json: true,
      temperature: 0.1
    });

    let matchResult;
    try {
      matchResult = parseJsonFromModelText(text);
    } catch (parseError) {
      console.error('Error parsing OpenAI JSON response:', parseError);
      const fallbackPct = ruleBasedSummary?.percentage ?? 50;
      return {
        score: fallbackPct,
        scoringBreakdown: {},
        criteriaNotes: Object.entries(
          verifiedFacts.computedScores.criteria || {}
        ).map(([key, c]) => ({
          criterion: key,
          comment: c.explanation || c.matchedCriteria || ''
        })),
        reasons: [
          'AI response could not be parsed; used rule-based score as AI component.'
        ],
        concerns: buildDeterministicConcerns(verifiedFacts),
        strengths: buildDeterministicStrengths(verifiedFacts),
        summary: buildDeterministicSummary(verifiedFacts),
        recommendation: fallbackPct >= 70 ? 'consider' : 'weak_fit',
        usedAI: false
      };
    }

    const score = Math.min(
      100,
      Math.max(0, Math.round(Number(matchResult.score) || 0))
    );

    let concerns = Array.isArray(matchResult.concerns)
      ? matchResult.concerns.slice(0, 6)
      : [];
    let strengths = Array.isArray(matchResult.strengths)
      ? matchResult.strengths.slice(0, 6)
      : [];
    concerns = filterFalseEducationGaps(concerns, applicant.education || []);
    strengths = filterFalseEducationGaps(strengths, applicant.education || []);

    const highest = detectHighestEducationLevel(applicant.education || []);
    if (
      highest.degreeText &&
      !strengths.some(s =>
        s.toLowerCase().includes(highest.degreeText.toLowerCase().slice(0, 12))
      )
    ) {
      strengths.unshift(`Verified education: ${highest.degreeText}`);
    }

    const trainingCriterion = pdsBreakdown?.criteriaScores?.training;
    const certCriterion = pdsBreakdown?.criteriaScores?.certifications;
    if (trainingCriterion?.relevantItems?.length) {
      concerns = concerns.filter(
        c =>
          !/no relevant training|no training|lack.*training|without training/i.test(
            c
          )
      );
    }
    if (certCriterion?.relevantItems?.length) {
      concerns = concerns.filter(
        c =>
          !/no relevant cert|no certification|lack.*cert|without cert/i.test(c)
      );
    }

    const sanitized = sanitizeAiAssessment(
      {
        score,
        scoringBreakdown: matchResult.scoringBreakdown || {},
        criteriaNotes: Array.isArray(matchResult.criteriaNotes)
          ? matchResult.criteriaNotes
          : [],
        reasons: Array.isArray(matchResult.reasons) ? matchResult.reasons : [],
        concerns,
        strengths,
        summary: String(matchResult.summary || ''),
        recommendation: matchResult.recommendation || ''
      },
      verifiedFacts,
      pdsBreakdown
    );

    return {
      score: sanitized.score ?? score,
      scoringBreakdown: sanitized.scoringBreakdown || {},
      criteriaNotes: (sanitized.criteriaNotes || []).slice(0, 12).map(n => ({
        criterion: String(n.criterion),
        comment: String(n.comment).slice(0, 600)
      })),
      reasons: (sanitized.reasons || []).slice(0, 6),
      concerns: sanitized.concerns || [],
      strengths: sanitized.strengths || [],
      summary: String(sanitized.summary || buildDeterministicSummary(verifiedFacts)).slice(0, 800),
      recommendation: [
        'strong_hire',
        'hire',
        'consider',
        'weak_fit',
        'not_recommended'
      ].includes(sanitized.recommendation)
        ? sanitized.recommendation
        : '',
      usedAI: true
    };
  } catch (error) {
    console.error('Error in AI ranking:', error);
    const fallbackPct = options.pdsBreakdown
      ? Math.round(options.pdsBreakdown.percentage || 0)
      : 45;
    return {
      score: fallbackPct,
      scoringBreakdown: {},
      reasons: [],
      concerns: [
        error.message?.includes('OPENAI_API_KEY')
          ? 'OpenAI API key is not configured — ranking used rule-based scores only.'
          : 'AI analysis unavailable — ranking used rule-based scores only.'
      ],
      strengths: [],
      summary: '',
      recommendation: '',
      usedAI: false
    };
  }
};

// Apply pagination plugin
applicantRankingSchema.plugin(mongoosePaginate);

module.exports = mongoose.model('ApplicantRanking', applicantRankingSchema);
