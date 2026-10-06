const express = require('express');
const mongoose = require('mongoose');
const crypto = require('crypto');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const Job = require('../models/job.model');
const Company = require('../models/company.model');
const { generateText, parseJsonFromModelText } = require('../utils/llmClient');
const { getCached, peekCached } = require('../utils/memoryCache');

const JOB_RECS_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours — same idea as success prediction

function hashRecommendationsProfile(derived) {
  return crypto
    .createHash('sha1')
    .update(
      JSON.stringify({
        skills: (derived.skills || []).slice(0, 40),
        education: (derived.education || []).slice(0, 5),
        experience: (derived.workExperience || derived.experience || []).slice(
          0,
          8
        ),
        titles: derived.positionTitles || derived.titles || [],
        years: derived.totalYears || derived.yearsOfExperience || 0,
        summary: String(derived.professionalSummary || '').slice(0, 240),
        source: derived.primarySource || 'mixed'
      })
    )
    .digest('hex')
    .slice(0, 12);
}

function hashJobsForRecs(jobs) {
  return crypto
    .createHash('sha1')
    .update(
      jobs
        .map(j => {
          const id = j._id != null ? String(j._id) : '';
          const updated =
            j.updatedAt instanceof Date
              ? j.updatedAt.getTime()
              : j.updatedAt || '';
          return `${id}:${updated}`;
        })
        .join('|')
    )
    .digest('hex')
    .slice(0, 12);
}

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Get all jobs (public)
router.get('/', async (req, res) => {
  try {
    const {
      category,
      location,
      type,
      search,
      companyId,
      government,
      experienceLevel,
      allowsRemote,
      salaryMin,
      salaryMax,
      postedWithin,
      page = 1,
      limit = 10,
      sort = '-postedDate'
    } = req.query;

    const query = {
      status: 'active'
      // expiryDate: { $gt: new Date() }
    };

    if (category) query.categoryId = category;
    if (companyId) query.companyId = companyId;
    if (location) query.location = new RegExp(location, 'i');

    // Employment type: single value or comma-separated list
    if (type) {
      const types = String(type)
        .split(',')
        .map(t => t.trim())
        .filter(Boolean);
      query.employmentType = types.length === 1 ? types[0] : { $in: types };
    }

    // Experience level: single value or comma-separated list (matches job posting enums)
    if (experienceLevel) {
      const levels = String(experienceLevel)
        .split(',')
        .map(l => l.trim())
        .filter(Boolean);
      query.experienceLevel =
        levels.length === 1 ? levels[0] : { $in: levels };
    }

    if (allowsRemote === 'true' || allowsRemote === '1') {
      query.allowsRemote = true;
    } else if (allowsRemote === 'false' || allowsRemote === '0') {
      query.allowsRemote = false;
    }

    // Salary overlap: job range intersects selected range
    if (salaryMin !== undefined && salaryMin !== '') {
      const min = Number(salaryMin);
      if (!Number.isNaN(min)) {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { salaryMax: { $gte: min } },
            { salaryMax: { $exists: false } },
            { salaryMax: null }
          ]
        });
      }
    }
    if (salaryMax !== undefined && salaryMax !== '') {
      const max = Number(salaryMax);
      if (!Number.isNaN(max)) {
        query.$and = query.$and || [];
        query.$and.push({
          $or: [
            { salaryMin: { $lte: max } },
            { salaryMin: { $exists: false } },
            { salaryMin: null }
          ]
        });
      }
    }

    if (postedWithin && postedWithin !== 'any') {
      const since = new Date();
      if (postedWithin === 'today') since.setDate(since.getDate() - 1);
      else if (postedWithin === 'week') since.setDate(since.getDate() - 7);
      else if (postedWithin === 'month') since.setMonth(since.getMonth() - 1);
      if (postedWithin === 'today' || postedWithin === 'week' || postedWithin === 'month') {
        query.postedDate = { $gte: since };
      }
    }

    if (search) {
      query.$or = [
        { title: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') },
        { location: new RegExp(search, 'i') }
      ];
    }
    if (government === 'true' || government === '1') {
      const governmentCompanies = await Company.find({
        isGovernment: true
      }).select('_id');
      query.companyId = {
        $in: governmentCompanies.map(company => company._id)
      };
    }

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    const jobs = await Job.find(query)
      .sort(sort)
      .skip((pageNum - 1) * limitNum)
      .limit(limitNum)
      .populate('companyId', 'name logo isGovernment')
      .populate('categoryId', 'name');

    const total = await Job.countDocuments(query);

    res.json({
      jobs,
      totalPages: Math.ceil(total / limitNum),
      currentPage: pageNum,
      total
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching jobs', error: error.message });
  }
});

// Get all jobs for admin (includes all statuses)
router.get('/admin/all', [auth, authorize('admin')], async (req, res) => {
  try {
    const {
      category,
      location,
      type,
      search,
      companyId,
      status,
      page = 1,
      limit = 10,
      sort = '-postedDate'
    } = req.query;

    const query = {};

    // Add filters
    if (category) query.categoryId = category;
    if (companyId) query.companyId = companyId;
    if (location) query.location = new RegExp(location, 'i');
    if (type) query.employmentType = type;
    if (status) query.status = status;
    if (search) {
      query.$or = [
        { title: new RegExp(search, 'i') },
        { description: new RegExp(search, 'i') }
      ];
    }

    const jobs = await Job.find(query)
      .sort(sort)
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('companyId', 'name logo isGovernment')
      .populate('categoryId', 'name');

    const total = await Job.countDocuments(query);

    res.json({
      jobs,
      totalPages: Math.ceil(total / limit),
      currentPage: parseInt(page),
      total
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching jobs', error: error.message });
  }
});

// Get jobs for logged-in employer (all statuses for their company)
// MUST be before /:id
router.get(
  '/employer/mine',
  [auth, authorize('employer')],
  async (req, res) => {
    try {
      const {
        status,
        search,
        page = 1,
        limit = 50,
        sort = '-postedDate'
      } = req.query;

      const company = await Company.findOne({ adminId: req.user._id });
      if (!company) {
        return res.status(404).json({
          message: 'No company found for this employer',
          jobs: [],
          total: 0,
          company: null
        });
      }

      const query = { companyId: company._id };

      if (status) {
        const statuses = String(status)
          .split(',')
          .map(s => s.trim())
          .filter(Boolean);
        query.status = statuses.length === 1 ? statuses[0] : { $in: statuses };
      }

      if (search) {
        query.$or = [
          { title: new RegExp(search, 'i') },
          { description: new RegExp(search, 'i') }
        ];
      }

      const pageNum = Math.max(1, parseInt(page, 10) || 1);
      const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 50));

      const jobs = await Job.find(query)
        .sort(sort)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .populate('companyId', 'name logo isGovernment')
        .populate('categoryId', 'name');

      const total = await Job.countDocuments(query);

      res.json({
        jobs,
        totalPages: Math.ceil(total / limitNum),
        currentPage: pageNum,
        total,
        company
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error fetching employer jobs', error: error.message });
    }
  }
);

// Get job recommendations for applicant (authenticated) - MUST be before /:id route
router.get(
  '/recommendations',
  [auth, authorize('applicant')],
  async (req, res) => {
    console.log('🎯 RECOMMENDATIONS ROUTE HIT!', req.url, req.query);
    try {
      const {
        minMatchScore = 50,
        location,
        employmentType,
        category,
        salaryRange,
        limit = 20,
        refresh
      } = req.query;

      const forceRefresh =
        refresh === 'true' || refresh === '1' || refresh === true;

      const User = require('../models/user.model');
      const Document = require('../models/document.model');
      const PdsExtractedData = require('../models/pdsExtractedData.model');
      const Resume = require('../models/resume.model');

      const user = await User.findById(req.user._id);

      if (!user) {
        return res.status(404).json({ message: 'User profile not found' });
      }

      const [pds, resume, resumeDoc, pdsDoc] = await Promise.all([
        PdsExtractedData.findOne({ userId: req.user._id }).sort({
          createdAt: -1
        }),
        Resume.findOne({ userId: req.user._id }).sort({ createdAt: -1 }),
        Document.findOne({
          userId: req.user._id,
          type: { $in: ['resume', 'cv'] }
        }).sort({ createdAt: -1 }),
        Document.findOne({ userId: req.user._id, type: 'pds' }).sort({
          createdAt: -1
        })
      ]);

      const derived = buildApplicantProfileFromPdsAndResume({
        user,
        pds,
        resume,
        resumeDoc,
        pdsDoc
      });

      const resultLimit = Math.min(Math.max(parseInt(limit, 10) || 20, 5), 40);
      // Score a wide active pool (not only the newest N) so aligned older jobs still appear
      const poolLimit = Math.min(Math.max(resultLimit * 10, 100), 250);

      const jobs = await Job.find({
        status: 'active',
        $or: [
          { expiryDate: { $gt: new Date() } },
          { expiryDate: null },
          { expiryDate: { $exists: false } }
        ]
      })
        .populate('companyId', 'name logo isGovernment')
        .populate('categoryId', 'name')
        .sort('-postedDate')
        .limit(poolLimit);

      // Cache scored list without limit so dashboard (4) and tab (20) share one source.
      const cacheKey = [
        'job-recs-v4',
        String(req.user._id),
        hashRecommendationsProfile(derived),
        hashJobsForRecs(jobs)
      ].join(':');

      const hadCache = !forceRefresh && !!peekCached(cacheKey);
      const hasResumeProfile =
        derived.primarySource === 'resume' ||
        !!(derived.skills?.length && resume);

      const scoredAll = await getCached(
        cacheKey,
        JOB_RECS_TTL_MS,
        async () => {
          // 1) Algorithmic pre-rank across the active pool
          const preScored = jobs
            .map(job => {
              const algorithmicScore = calculateRichMatchScore(job, derived);
              const algorithmicReasons = generateRichMatchReasons(
                job,
                derived
              );
              return {
                job,
                algorithmicScore,
                algorithmicReasons
              };
            })
            .sort((a, b) => b.algorithmicScore - a.algorithmicScore);

          // 2) AI ranks/scores the strongest candidates using full resume context
          const aiPoolSize = Math.min(40, preScored.length);
          const aiCandidates = preScored.slice(0, aiPoolSize);

          const batchAi = await calculateBatchAIMatchScores(
            aiCandidates.map(c => c.job),
            derived
          );

          const aiByJobId = new Map(
            (batchAi.matches || []).map(m => [String(m.jobId), m])
          );

          const scored = await Promise.all(
            preScored.map(async ({ job, algorithmicScore, algorithmicReasons }) => {
              const jobId = String(job._id);
              let aiMatchResult = aiByJobId.get(jobId);

              // Fallback for jobs outside AI pool (keep relative score lower)
              if (!aiMatchResult) {
                aiMatchResult = {
                  score: Math.max(0, Math.round(algorithmicScore * 0.9)),
                  reasons: algorithmicReasons.slice(0, 2),
                  concerns: [],
                  strengths: []
                };
              }

              // Resume-led recommendations weight AI more heavily
              const aiWeight = hasResumeProfile ? 0.65 : 0.45;
              const algoWeight = 1 - aiWeight;
              let combinedScore = Math.round(
                algorithmicScore * algoWeight +
                  Number(aiMatchResult.score || 0) * aiWeight
              );

              // Keep solid algorithmic matches from being crushed below the UI threshold
              if (algorithmicScore >= 55) {
                combinedScore = Math.max(
                  combinedScore,
                  Math.round(algorithmicScore * 0.9)
                );
              }

              const combinedReasons = [
                ...(aiMatchResult.reasons || []),
                ...algorithmicReasons
              ]
                .filter(Boolean)
                .filter((r, i, arr) => arr.indexOf(r) === i)
                .slice(0, 5);

              const plain =
                typeof job.toObject === 'function'
                  ? job.toObject({ virtuals: true })
                  : job;

              return {
                ...plain,
                matchScore: combinedScore,
                matchReasons: combinedReasons,
                algorithmicScore,
                aiScore: Number(aiMatchResult.score || 0),
                skillsMatch: extractSkillsMatchRich(job, derived),
                experienceMatch: extractExperienceMatchRich(job, derived),
                educationMatch: extractEducationMatchRich(job, derived),
                eligibilityMatch: extractEligibilityMatch(job, derived),
                aiConcerns: aiMatchResult.concerns || [],
                aiStrengths: aiMatchResult.strengths || []
              };
            })
          );

          return scored.sort((a, b) => b.matchScore - a.matchScore);
        },
        { force: forceRefresh }
      );

      const minScore = parseInt(minMatchScore, 10) || 60;

      // Filter by threshold first, then take top N (avoids cutting aligned jobs early)
      let filteredRecommendations = (scoredAll || []).filter(
        rec => rec.matchScore >= minScore
      );

      // If the bar is too strict for this profile, still surface the best near-matches
      if (
        filteredRecommendations.length < 5 &&
        Array.isArray(scoredAll) &&
        scoredAll.length > filteredRecommendations.length
      ) {
        const softFloor = Math.max(40, minScore - 15);
        const extras = scoredAll.filter(
          rec =>
            rec.matchScore >= softFloor &&
            !filteredRecommendations.some(f => String(f._id) === String(rec._id))
        );
        filteredRecommendations = [...filteredRecommendations, ...extras];
      }

      filteredRecommendations = filteredRecommendations.slice(0, resultLimit);

      if (location && location !== 'all') {
        const locRe = new RegExp(String(location), 'i');
        filteredRecommendations = filteredRecommendations.filter(rec =>
          locRe.test(rec.location || '')
        );
      }
      if (employmentType && employmentType !== 'all') {
        filteredRecommendations = filteredRecommendations.filter(
          rec =>
            String(rec.employmentType || '').toLowerCase() ===
            String(employmentType).toLowerCase()
        );
      }
      if (category && category !== 'all') {
        filteredRecommendations = filteredRecommendations.filter(rec => {
          const catId = rec.categoryId?._id || rec.categoryId;
          const catName = rec.categoryId?.name;
          return (
            String(catId) === String(category) ||
            String(catName || '').toLowerCase() ===
              String(category).toLowerCase()
          );
        });
      }
      if (salaryRange && salaryRange !== 'all') {
        filteredRecommendations = filteredRecommendations.filter(rec => {
          const max = Number(rec.salary?.max || rec.salaryMax || 0);
          const min = Number(rec.salary?.min || rec.salaryMin || 0);
          if (!max && !min) return true;
          const mid = (max + min) / 2 || max || min;
          if (salaryRange === 'below-30k') return mid < 30000;
          if (salaryRange === '30k-50k') return mid >= 30000 && mid < 50000;
          if (salaryRange === '50k-80k') return mid >= 50000 && mid < 80000;
          if (salaryRange === '80k-plus' || salaryRange === '80k+')
            return mid >= 80000;
          return true;
        });
      }

      res.json({
        recommendations: filteredRecommendations,
        total: filteredRecommendations.length,
        userProfile: {
          hasPds: !!(pds || pdsDoc),
          hasResume: !!(resume || resumeDoc),
          hasDocuments: user.documents && user.documents.length > 0,
          profileCompleteness:
            calculateProfileCompletenessFromDerived(derived),
          primarySource: derived.primarySource,
          resumeSkillsCount: (derived.skills || []).length
        },
        matchingMethod: hasResumeProfile
          ? 'resume-ai-hybrid'
          : 'hybrid',
        aiEnabled: true,
        fromCache: hadCache && !forceRefresh,
        cacheTtlHours: JOB_RECS_TTL_MS / (60 * 60 * 1000)
      });
    } catch (error) {
      console.error('Error fetching job recommendations:', error);
      res.status(500).json({
        message: 'Error fetching job recommendations',
        error: error.message
      });
    }
  }
);

// Get featured jobs (public) - MUST be before /:id route
router.get('/featured/list', async (req, res) => {
  try {
    const jobs = await Job.find({
      status: 'active',
      isFeatured: true,
      expiryDate: { $gt: new Date() }
    })
      .sort('-postedDate')
      .limit(6)
      .populate('companyId', 'name logo isGovernment')
      .populate('categoryId', 'name');

    res.json(jobs);
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching featured jobs', error: error.message });
  }
});

// Get government jobs (public) - MUST be before /:id route
router.get('/government/list', async (req, res) => {
  try {
    const governmentCompanies = await Company.find({
      isGovernment: true
    }).select('_id');
    const companyIds = governmentCompanies.map(company => company._id);

    const jobs = await Job.find({
      companyId: { $in: companyIds },
      status: 'active',
      expiryDate: { $gt: new Date() }
    })
      .sort('-postedDate')
      .limit(4)
      .populate('companyId', 'name logo isGovernment')
      .populate('categoryId', 'name');

    res.json(jobs);
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching government jobs',
      error: error.message
    });
  }
});

// Get saved jobs for applicant (authenticated) - MUST be before /:id route
router.get('/saved', [auth, authorize('applicant')], async (req, res) => {
  try {
    const User = require('../models/user.model');
    const user = await User.findById(req.user._id).populate('savedJobs');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const savedJobs = await Job.find({
      _id: { $in: user.savedJobs },
      status: 'active'
    })
      .populate('companyId', 'name logo isGovernment')
      .populate('categoryId', 'name');

    res.json({ savedJobs });
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching saved jobs',
      error: error.message
    });
  }
});

// Get job by ID (public) - MUST be last among GET routes
router.get('/:id', async (req, res) => {
  try {
    if (!mongoose.isValidObjectId(req.params.id)) {
      return res.status(400).json({ message: 'Invalid job ID' });
    }

    const job = await Job.findById(req.params.id)
      .populate(
        'companyId',
        'name logo description industry website isGovernment'
      )
      .populate('categoryId', 'name');

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    // Increment view count
    job.viewCount += 1;
    await job.save();

    res.json(job);
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching job', error: error.message });
  }
});

// Create new job (employer/admin only)
router.post(
  '/',
  [
    auth,
    authorize('employer', 'admin'),
    body('title').notEmpty(),
    body('companyId').isMongoId(),
    body('categoryId').isMongoId(),
    body('location').notEmpty(),
    body('employmentType').isIn([
      'Full-time',
      'Part-time',
      'Contract',
      'Temporary',
      'Internship'
    ]),
    validate
  ],
  async (req, res) => {
    try {
      // Employers may only create jobs for their own company
      if (req.user.role === 'employer') {
        const company = await Company.findOne({ adminId: req.user._id });
        if (!company) {
          return res
            .status(403)
            .json({ message: 'No company found for this employer' });
        }
        if (req.body.companyId.toString() !== company._id.toString()) {
          return res.status(403).json({
            message: 'Not authorized to create jobs for this company'
          });
        }
      }

      const jobData = {
        ...req.body,
        createdBy: req.user._id
      };

      const job = new Job(jobData);
      await job.save();

      res.status(201).json(job);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error creating job', error: error.message });
    }
  }
);

// Update job (employer/admin only)
router.put(
  '/:id',
  [auth, authorize('employer', 'admin'), validate],
  async (req, res) => {
    try {
      const job = await Job.findById(req.params.id);

      if (!job) {
        return res.status(404).json({ message: 'Job not found' });
      }

      // Check if user has permission to update this job
      if (req.user.role === 'employer') {
        const company = await Company.findOne({ adminId: req.user._id });
        if (!company || job.companyId.toString() !== company._id.toString()) {
          return res
            .status(403)
            .json({ message: 'Not authorized to update this job' });
        }
      }

      Object.assign(job, req.body);
      await job.save();

      res.json(job);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error updating job', error: error.message });
    }
  }
);

// Update job status (admin only)
router.patch(
  '/:id/status',
  [auth, authorize('admin')],
  async (req, res) => {
    try {
      const { status } = req.body;
      
      // Validate status
      const validStatuses = ['draft', 'active', 'paused', 'closed', 'archived'];
      if (!status || !validStatuses.includes(status)) {
        return res.status(400).json({ 
          message: 'Invalid status. Must be one of: draft, active, paused, closed, archived' 
        });
      }

      const job = await Job.findById(req.params.id);

      if (!job) {
        return res.status(404).json({ message: 'Job not found' });
      }

      job.status = status;
      await job.save();

      res.json({ 
        message: 'Job status updated successfully',
        job 
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error updating job status', error: error.message });
    }
  }
);

// Delete job (employer/admin only)
router.delete(
  '/:id',
  [auth, authorize('employer', 'admin')],
  async (req, res) => {
    try {
      const job = await Job.findById(req.params.id);

      if (!job) {
        return res.status(404).json({ message: 'Job not found' });
      }

      // Check if user has permission to delete this job
      if (req.user.role === 'employer') {
        const company = await Company.findOne({ adminId: req.user._id });
        if (!company || job.companyId.toString() !== company._id.toString()) {
          return res
            .status(403)
            .json({ message: 'Not authorized to delete this job' });
        }
      }

      await Job.findByIdAndDelete(req.params.id);
      res.json({ message: 'Job deleted successfully' });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error deleting job', error: error.message });
    }
  }
);

// Save job for applicant (authenticated)
router.post('/:id/save', [auth, authorize('applicant')], async (req, res) => {
  try {
    const User = require('../models/user.model');
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const jobId = req.params.id;
    const job = await Job.findById(jobId);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    // Add job to saved jobs if not already saved
    if (!user.savedJobs.includes(jobId)) {
      user.savedJobs.push(jobId);
      await user.save();
    }

    res.json({ message: 'Job saved successfully' });
  } catch (error) {
    res.status(500).json({
      message: 'Error saving job',
      error: error.message
    });
  }
});

// Unsave job for applicant (authenticated)
router.delete('/:id/save', [auth, authorize('applicant')], async (req, res) => {
  try {
    const User = require('../models/user.model');
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const jobId = req.params.id;

    // Remove job from saved jobs
    user.savedJobs = user.savedJobs.filter(id => id.toString() !== jobId);
    await user.save();

    res.json({ message: 'Job unsaved successfully' });
  } catch (error) {
    res.status(500).json({
      message: 'Error unsaving job',
      error: error.message
    });
  }
});

// Helper function to build applicant profile from PDS + Resume
function toSkillList(value) {
  if (!value) return [];
  if (Array.isArray(value)) {
    return value
      .flatMap(v => (typeof v === 'string' ? v.split(/[,;/|]/) : [v]))
      .map(v => String(v || '').trim())
      .filter(Boolean);
  }
  if (typeof value === 'string') {
    return value
      .split(/[,;/|]/)
      .map(s => s.trim())
      .filter(Boolean);
  }
  return [];
}

function mapParsedResumeDoc(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;
  const pi = parsed.personal_information || parsed.personalInfo || {};
  const tech = parsed.technical_skills || parsed.technicalSkills || {};
  return {
    personalInfo: {
      address: pi.address || '',
      fullName: pi.full_name || pi.fullName || '',
      professionalTitle: pi.professional_title || pi.professionalTitle || ''
    },
    professionalSummary:
      parsed.professional_summary || parsed.professionalSummary || '',
    workExperience: Array.isArray(parsed.work_experience)
      ? parsed.work_experience.map(exp => ({
          position: exp.position || exp.title || '',
          company: exp.company || '',
          startDate: exp.start_date || exp.startDate || '',
          endDate: exp.end_date || exp.endDate || '',
          responsibilities: exp.responsibilities || [],
          achievements: exp.achievements || []
        }))
      : Array.isArray(parsed.workExperience)
        ? parsed.workExperience
        : [],
    education: Array.isArray(parsed.education)
      ? parsed.education.map(ed => ({
          degree: ed.degree || ed.basicEducationDegreeCourse || '',
          school: ed.institution || ed.school || '',
          year: ed.graduation_year || ed.year || ''
        }))
      : [],
    coreCompetencies: toSkillList(parsed.soft_skills || parsed.softSkills),
    technicalSkills: {
      programmingLanguages: toSkillList(
        tech.programming_languages || tech.programmingLanguages
      ),
      frameworksLibraries: toSkillList(
        tech.frameworks_libraries || tech.frameworksLibraries
      ),
      toolsPlatforms: toSkillList(tech.tools_platforms || tech.toolsPlatforms),
      databases: toSkillList(tech.databases),
      other: toSkillList(tech.other)
    },
    certifications: Array.isArray(parsed.certifications)
      ? parsed.certifications
      : [],
    projects: Array.isArray(parsed.projects) ? parsed.projects : [],
    atsOptimization: parsed.atsOptimization || {
      industryKeywords: [],
      atsScore: 0
    }
  };
}

function buildApplicantProfileFromPdsAndResume({
  user,
  pds,
  resume,
  resumeDoc,
  pdsDoc
}) {
  const p = pds?.data || pdsDoc?.parsedData || {};
  const fromAtsResume = resume?.resumeData || {};
  const fromUploadedDoc = mapParsedResumeDoc(resumeDoc?.parsedData) || {};

  // Prefer structured ATS resume, then uploaded resume parse, then PDS
  const r =
    (fromAtsResume.workExperience?.length ||
      fromAtsResume.coreCompetencies?.length ||
      fromAtsResume.technicalSkills) &&
    Object.keys(fromAtsResume).length
      ? fromAtsResume
      : Object.keys(fromUploadedDoc).length
        ? fromUploadedDoc
        : {};

  const hasResumeContent = !!(
    r.workExperience?.length ||
    r.coreCompetencies?.length ||
    r.technicalSkills ||
    r.professionalSummary
  );

  const pdsSkills = [
    ...toSkillList(p.skills),
    ...toSkillList(p.personalInformation?.skills),
    ...toSkillList(p.specialSkills),
    ...toSkillList(p.otherInformation?.special_skills_hobbies),
    ...toSkillList(p.other_information?.special_skills_hobbies)
  ];
  const resumeCore = toSkillList(r.coreCompetencies);
  const resumeTech = r.technicalSkills
    ? toSkillList(Object.values(r.technicalSkills).flat())
    : [];
  const resumeKw = toSkillList(r.atsOptimization?.industryKeywords);
  const certNames = (r.certifications || [])
    .map(c => (typeof c === 'string' ? c : c.name || c.title || ''))
    .filter(Boolean);
  const projectSkills = (r.projects || []).flatMap(pr =>
    toSkillList(pr.technologies || pr.techStack || pr.skills || [])
  );

  const workExperience =
    Array.isArray(r.workExperience) && r.workExperience.length
      ? r.workExperience
      : Array.isArray(p.workExperience)
        ? p.workExperience
        : Array.isArray(p.work_experience)
          ? p.work_experience
          : Array.isArray(user.experience)
            ? user.experience
            : [];

  const education =
    Array.isArray(r.education) && r.education.length
      ? r.education
      : Array.isArray(p.education)
        ? p.education
        : Array.isArray(p.educationalBackground)
          ? p.educationalBackground
          : Array.isArray(user.education)
            ? user.education
            : [];

  const positionTitles = workExperience
    .map(
      w =>
        w.position ||
        w.title ||
        w.positionTitle ||
        w.positionNatureOfWork ||
        ''
    )
    .filter(Boolean);

  const derivedTitleSkills = positionTitles.flatMap(t =>
    String(t)
      .split(/[|/,-]/)
      .map(s => s.trim())
      .filter(s => s.length > 2)
  );

  const skills = [
    ...new Set(
      [
        ...pdsSkills,
        ...resumeCore,
        ...resumeTech,
        ...resumeKw,
        ...certNames,
        ...projectSkills,
        ...derivedTitleSkills
      ].map(s => String(s).toLowerCase().trim())
    )
  ].filter(Boolean);

  const totalYears = estimateYearsFromExperience(workExperience);

  const location =
    r.personalInfo?.address ||
    r.personal_information?.address ||
    p.personalInformation?.address ||
    p.personal_information?.address ||
    user.location ||
    user.address?.city ||
    '';

  const employmentPreference = user.preferences?.employmentType || null;
  const atsKeywords = [
    ...new Set([
      ...toSkillList(r.atsOptimization?.industryKeywords),
      ...skills.slice(0, 25)
    ])
  ];

  const professionalSummary =
    r.professionalSummary ||
    r.professional_summary ||
    p.professionalSummary ||
    '';

  return {
    skills,
    education,
    workExperience,
    totalYears,
    location,
    employmentPreference,
    atsKeywords,
    professionalSummary,
    certifications: r.certifications || [],
    projects: r.projects || [],
    positionTitles,
    targetRole:
      resume?.metadata?.targetRole ||
      r.personalInfo?.professionalTitle ||
      positionTitles[0] ||
      '',
    primarySource: hasResumeContent ? 'resume' : pds || pdsDoc ? 'pds' : 'user'
  };
}

// Helper function to estimate years from work experience
function estimateYearsFromExperience(workExperience) {
  try {
    return workExperience.reduce((sum, w) => {
      const start = parseDateMMYYYY(w.startDate);
      const end =
        w.endDate && w.endDate.toLowerCase() !== 'present'
          ? parseDateMMYYYY(w.endDate)
          : new Date();
      if (!start) return sum;
      const years = Math.max(0, (end - start) / (1000 * 60 * 60 * 24 * 365));
      return sum + years;
    }, 0).toFixed
      ? Number(
          workExperience
            .reduce((sum, w) => {
              const start = parseDateMMYYYY(w.startDate);
              const end =
                w.endDate && w.endDate.toLowerCase() !== 'present'
                  ? parseDateMMYYYY(w.endDate)
                  : new Date();
              if (!start) return sum;
              const years = Math.max(
                0,
                (end - start) / (1000 * 60 * 60 * 24 * 365)
              );
              return sum + years;
            }, 0)
            .toFixed(1)
        )
      : 0;
  } catch {
    return 0;
  }
}

// Helper function to parse MM/YYYY date format
function parseDateMMYYYY(s) {
  if (!s) return null;
  const [mm, yyyy] = String(s)
    .split('/')
    .map(x => parseInt(x, 10));
  if (!mm || !yyyy) return null;
  return new Date(yyyy, mm - 1, 1);
}

// Helper function to calculate rich match score using PDS + Resume data
function calculateRichMatchScore(job, applicant) {
  let score = 0;

  // Education match (25% weight) - using educationLevel field
  if (job.educationLevel && applicant.education?.length) {
    const jobEduLevel = job.educationLevel.toLowerCase();
    const hasMatch = applicant.education.some(e => {
      const degree = (e.degree || '').toLowerCase();
      // Match based on education level
      if (jobEduLevel === 'high school' && degree.includes('high school'))
        return true;
      if (
        jobEduLevel === 'associate' &&
        (degree.includes('associate') || degree.includes('diploma'))
      )
        return true;
      if (
        jobEduLevel === 'bachelor' &&
        (degree.includes('bachelor') ||
          degree.includes('bs') ||
          degree.includes('ba'))
      )
        return true;
      if (
        jobEduLevel === 'master' &&
        (degree.includes('master') ||
          degree.includes('ms') ||
          degree.includes('ma'))
      )
        return true;
      if (
        jobEduLevel === 'doctorate' &&
        (degree.includes('phd') || degree.includes('doctor'))
      )
        return true;
      return false;
    });
    if (hasMatch) score += 25;
  }

  // Experience match (25% weight) - using experienceYearsMin/Max fields
  if (job.experienceYearsMin !== undefined) {
    const reqYears = job.experienceYearsMin || 0;
    if (applicant.totalYears >= reqYears) {
      score += 25;
    } else if (applicant.totalYears > 0) {
      score += Math.min(25, (applicant.totalYears / reqYears) * 25);
    }
  }

  // Skills match (35% weight) - using skills array field
  if (job.skills?.length && applicant.skills?.length) {
    const required = job.skills.map(s => s.toLowerCase());
    const userSkills = new Set(applicant.skills);
    const matched = required.filter(
      s =>
        userSkills.has(s) ||
        [...userSkills].some(u => u.includes(s) || s.includes(u))
    );
    score += Math.min(35, (matched.length / required.length) * 35);
  } else if (applicant.skills?.length) {
    // Fallback: jobs without a skills list still match against title/description
    const jobText = `${job.title || ''} ${job.description || ''} ${
      job.requirements || ''
    }`.toLowerCase();
    const matched = applicant.skills.filter(s => {
      const skill = String(s || '').toLowerCase().trim();
      return skill.length > 2 && jobText.includes(skill);
    });
    if (matched.length) {
      score += Math.min(28, matched.length * 4);
    }
  }

  // Role/title affinity (up to 12%) — catches aligned jobs the skills list misses
  if (applicant.positionTitles?.length || applicant.targetRole) {
    const titles = [
      ...(applicant.positionTitles || []),
      applicant.targetRole || ''
    ]
      .map(t => String(t || '').toLowerCase().trim())
      .filter(t => t.length > 2);
    const jobTitle = String(job.title || '').toLowerCase();
    if (titles.some(t => jobTitle.includes(t) || t.includes(jobTitle))) {
      score += 12;
    } else {
      const titleTokens = jobTitle.split(/[^a-z0-9+#]+/).filter(t => t.length > 2);
      const overlap = titles.some(t =>
        titleTokens.some(tok => t.includes(tok) || tok.includes(t))
      );
      if (overlap) score += 8;
    }
  }

  // ATS keyword boost (10% weight) - search in description and requirements
  if (applicant.atsKeywords?.length && (job.description || job.requirements)) {
    const jobText = `${job.description || ''} ${
      job.requirements || ''
    }`.toLowerCase();
    const matchedKw = applicant.atsKeywords.filter(k =>
      jobText.includes(String(k).toLowerCase())
    );
    score += Math.min(10, matchedKw.length); // 1pt per keyword up to 10
  }

  // Location match (3% weight)
  if (job.location && applicant.location) {
    const jl = job.location.toLowerCase();
    const al = String(applicant.location).toLowerCase();
    // Extract city names for better matching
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

  return Math.min(100, Math.round(score));
}

// Helper function to generate rich match reasons
function generateRichMatchReasons(job, applicant) {
  const reasons = [];

  if (job.educationLevel && applicant.education?.length) {
    const jobEduLevel = job.educationLevel.toLowerCase();
    const matches = applicant.education.filter(e => {
      const degree = (e.degree || '').toLowerCase();
      if (jobEduLevel === 'high school' && degree.includes('high school'))
        return true;
      if (
        jobEduLevel === 'associate' &&
        (degree.includes('associate') || degree.includes('diploma'))
      )
        return true;
      if (
        jobEduLevel === 'bachelor' &&
        (degree.includes('bachelor') ||
          degree.includes('bs') ||
          degree.includes('ba'))
      )
        return true;
      if (
        jobEduLevel === 'master' &&
        (degree.includes('master') ||
          degree.includes('ms') ||
          degree.includes('ma'))
      )
        return true;
      if (
        jobEduLevel === 'doctorate' &&
        (degree.includes('phd') || degree.includes('doctor'))
      )
        return true;
      return false;
    });
    if (matches.length) {
      reasons.push(`Education match: ${matches[0].degree}`);
    }
  }

  if (job.experienceYearsMin !== undefined) {
    const reqYears = job.experienceYearsMin || 0;
    if (applicant.totalYears >= reqYears) {
      reasons.push(
        `${
          applicant.totalYears.toFixed
            ? applicant.totalYears.toFixed(1)
            : applicant.totalYears
        }+ yrs experience meets requirement`
      );
    }
  }

  if (job.skills?.length && applicant.skills?.length) {
    const required = job.skills.map(s => s.toLowerCase());
    const userSkills = new Set(applicant.skills);
    const matched = required.filter(
      s =>
        userSkills.has(s) ||
        [...userSkills].some(u => u.includes(s) || s.includes(u))
    );
    if (matched.length) {
      reasons.push(`Skills match: ${matched.slice(0, 5).join(', ')}`);
    }
  }

  return reasons;
}

// Helper function to extract skills match (rich version)
function extractSkillsMatchRich(job, applicant) {
  if (!job.skills?.length || !applicant.skills?.length) {
    return [];
  }
  const userSkills = new Set(applicant.skills);
  return job.skills.filter(
    s =>
      userSkills.has(s.toLowerCase()) ||
      [...userSkills].some(
        u => u.includes(s.toLowerCase()) || s.toLowerCase().includes(u)
      )
  );
}

// Helper function to extract experience match (rich version)
function extractExperienceMatchRich(job, applicant) {
  if (job.experienceYearsMin === undefined) return [];
  const reqYears = job.experienceYearsMin || 0;
  return applicant.totalYears >= reqYears
    ? [`${applicant.totalYears}+ years experience`]
    : [];
}

// Helper function to extract education match (rich version)
function extractEducationMatchRich(job, applicant) {
  if (!job.educationLevel || !applicant.education?.length) {
    return [];
  }
  const jobEduLevel = job.educationLevel.toLowerCase();
  return applicant.education
    .filter(e => {
      const degree = (e.degree || '').toLowerCase();
      if (jobEduLevel === 'high school' && degree.includes('high school'))
        return true;
      if (
        jobEduLevel === 'associate' &&
        (degree.includes('associate') || degree.includes('diploma'))
      )
        return true;
      if (
        jobEduLevel === 'bachelor' &&
        (degree.includes('bachelor') ||
          degree.includes('bs') ||
          degree.includes('ba'))
      )
        return true;
      if (
        jobEduLevel === 'master' &&
        (degree.includes('master') ||
          degree.includes('ms') ||
          degree.includes('ma'))
      )
        return true;
      if (
        jobEduLevel === 'doctorate' &&
        (degree.includes('phd') || degree.includes('doctor'))
      )
        return true;
      return false;
    })
    .map(e => e.degree);
}

// Helper function to calculate profile completeness from derived data
function calculateProfileCompletenessFromDerived(applicant) {
  const fields = ['skills', 'education', 'workExperience', 'location'];
  const present = fields.filter(f => {
    const v = applicant[f];
    return Array.isArray(v) ? v.length > 0 : !!v;
  }).length;
  return Math.round((present / fields.length) * 100);
}

// Helper function to calculate match score (legacy - keeping for backward compatibility)
function calculateMatchScore(job, user) {
  let score = 0;
  let factors = 0;

  // Education match (30% weight)
  if (job.requirements && job.requirements.education) {
    factors += 1;
    if (
      user.education &&
      user.education.some(
        edu =>
          edu.degree &&
          edu.degree
            .toLowerCase()
            .includes(job.requirements.education.toLowerCase())
      )
    ) {
      score += 30;
    }
  }

  // Experience match (25% weight)
  if (job.requirements && job.requirements.experience) {
    factors += 1;
    const requiredExp = parseInt(job.requirements.experience) || 0;
    const userExp = user.experience ? user.experience.length : 0;
    if (userExp >= requiredExp) {
      score += 25;
    } else if (userExp > 0) {
      score += (userExp / requiredExp) * 25;
    }
  }

  // Skills match (25% weight)
  if (job.requirements && job.requirements.skills) {
    factors += 1;
    const requiredSkills = job.requirements.skills.map(s => s.toLowerCase());
    const userSkills = user.skills ? user.skills.map(s => s.toLowerCase()) : [];
    const matchedSkills = requiredSkills.filter(skill =>
      userSkills.some(
        userSkill => userSkill.includes(skill) || skill.includes(userSkill)
      )
    );
    score += (matchedSkills.length / requiredSkills.length) * 25;
  }

  // Location match (10% weight)
  if (job.location && user.location) {
    factors += 1;
    if (
      job.location.toLowerCase().includes(user.location.toLowerCase()) ||
      user.location.toLowerCase().includes(job.location.toLowerCase())
    ) {
      score += 10;
    }
  }

  // Employment type preference (10% weight)
  if (
    job.employmentType &&
    user.preferences &&
    user.preferences.employmentType
  ) {
    factors += 1;
    if (job.employmentType === user.preferences.employmentType) {
      score += 10;
    }
  }

  return Math.round(score);
}

// Helper function to generate match reasons
function generateMatchReasons(job, user) {
  const reasons = [];

  if (job.requirements && job.requirements.education && user.education) {
    const hasEducationMatch = user.education.some(
      edu =>
        edu.degree &&
        edu.degree
          .toLowerCase()
          .includes(job.requirements.education.toLowerCase())
    );
    if (hasEducationMatch) {
      reasons.push(`Education background matches requirement`);
    }
  }

  if (job.requirements && job.requirements.experience) {
    const userExp = user.experience ? user.experience.length : 0;
    const requiredExp = parseInt(job.requirements.experience) || 0;
    if (userExp >= requiredExp) {
      reasons.push(`${userExp}+ years experience meets requirement`);
    }
  }

  if (job.requirements && job.requirements.skills && user.skills) {
    const requiredSkills = job.requirements.skills;
    const matchedSkills = requiredSkills.filter(skill =>
      user.skills.some(userSkill =>
        userSkill.toLowerCase().includes(skill.toLowerCase())
      )
    );
    if (matchedSkills.length > 0) {
      reasons.push(`Skills match: ${matchedSkills.slice(0, 3).join(', ')}`);
    }
  }

  return reasons;
}

// Helper function to extract skills match
function extractSkillsMatch(job, user) {
  if (!job.requirements || !job.requirements.skills || !user.skills) {
    return [];
  }

  return job.requirements.skills.filter(skill =>
    user.skills.some(userSkill =>
      userSkill.toLowerCase().includes(skill.toLowerCase())
    )
  );
}

// Helper function to extract experience match
function extractExperienceMatch(job, user) {
  if (!job.requirements || !job.requirements.experience) {
    return [];
  }

  const userExp = user.experience ? user.experience.length : 0;
  const requiredExp = parseInt(job.requirements.experience) || 0;

  if (userExp >= requiredExp) {
    return [`${userExp}+ years experience`];
  }

  return [];
}

// Helper function to extract education match
function extractEducationMatch(job, user) {
  if (!job.requirements || !job.requirements.education || !user.education) {
    return [];
  }

  return user.education
    .filter(
      edu =>
        edu.degree &&
        edu.degree
          .toLowerCase()
          .includes(job.requirements.education.toLowerCase())
    )
    .map(edu => edu.degree);
}

// Helper function to extract eligibility match
function extractEligibilityMatch(job, user) {
  if (!job.requirements || !job.requirements.eligibility || !user.eligibility) {
    return [];
  }

  return job.requirements.eligibility.filter(elig =>
    user.eligibility.some(userElig =>
      userElig.toLowerCase().includes(elig.toLowerCase())
    )
  );
}

// Helper function to calculate profile completeness
function calculateProfileCompleteness(user) {
  let completeness = 0;
  let totalFields = 0;

  const fields = [
    'firstName',
    'lastName',
    'email',
    'phone',
    'location',
    'education',
    'experience',
    'skills',
    'summary'
  ];

  fields.forEach(field => {
    totalFields++;
    if (
      user[field] &&
      (Array.isArray(user[field]) ? user[field].length > 0 : user[field])
    ) {
      completeness++;
    }
  });

  return Math.round((completeness / totalFields) * 100);
}

// Helper function to calculate AI-powered match score using OpenAI
async function calculateBatchAIMatchScores(jobs, applicant) {
  if (!jobs?.length) {
    return { matches: [] };
  }

  try {
    const candidateProfile = {
      primarySource: applicant.primarySource || 'mixed',
      targetRole: applicant.targetRole || '',
      professionalSummary: applicant.professionalSummary || '',
      skills: (applicant.skills || []).slice(0, 40),
      positionTitles: (applicant.positionTitles || []).slice(0, 8),
      education: (applicant.education || []).slice(0, 5).map(e => ({
        degree: e.degree || e.basicEducationDegreeCourse || e.course || '',
        school: e.school || e.institution || e.nameOfSchool || ''
      })),
      recentExperience: (applicant.workExperience || []).slice(0, 5).map(w => ({
        position: w.position || w.title || '',
        company: w.company || w.companyName || '',
        highlights: (w.responsibilities || w.achievements || w.duties || [])
          .slice(0, 3)
          .map(String)
      })),
      totalYearsExperience: applicant.totalYears || 0,
      certifications: (applicant.certifications || [])
        .slice(0, 8)
        .map(c => (typeof c === 'string' ? c : c.name || c.title || ''))
        .filter(Boolean),
      projects: (applicant.projects || []).slice(0, 4).map(p => ({
        name: p.name || p.title || '',
        technologies: toSkillList(p.technologies || p.techStack || []).slice(
          0,
          8
        )
      })),
      location: applicant.location || '',
      atsKeywords: (applicant.atsKeywords || []).slice(0, 20)
    };

    const jobList = jobs.map(job => ({
      jobId: String(job._id),
      title: job.title,
      company: job.companyId?.name || '',
      description: String(job.description || '').slice(0, 500),
      requirements: String(job.requirements || '').slice(0, 500),
      skills: job.skills || [],
      educationLevel: job.educationLevel || '',
      experienceYearsMin: job.experienceYearsMin || 0,
      location: job.location || '',
      employmentType: job.employmentType || '',
      department: job.department || ''
    }));

    const prompt = `You are an AI job-matching assistant for SmartHire Hub (PESO Sto. Tomas).
Score EACH job against the candidate's RESUME-BASED profile.

## Candidate Resume Profile (JSON)
${JSON.stringify(candidateProfile, null, 2)}

## Job Listings (JSON)
${JSON.stringify(jobList, null, 2)}

## Rules
1. Ground every score in the resume profile (skills, titles, experience, education, certifications, projects).
2. Prefer semantic skill matches (e.g. "React" matches "Frontend", "MS Excel" matches "Office tools").
3. Do NOT invent skills the candidate does not have.
4. Score each job 0–100 using: Skills 40%, Experience 25%, Education 20%, Location 10%, Keyword/role fit 5%.
5. For each job return 2–4 short match reasons tied to resume evidence.

Return ONLY valid JSON:
{
  "matches": [
    {
      "jobId": "<exact jobId from input>",
      "score": 82,
      "reasons": ["...", "..."],
      "concerns": ["..."],
      "strengths": ["..."]
    }
  ]
}`;

    const { text } = await generateText(prompt, { json: true });
    const parsed = parseJsonFromModelText(text);
    const matches = Array.isArray(parsed?.matches) ? parsed.matches : [];

    // Ensure every requested job has an entry
    const byId = new Map(matches.map(m => [String(m.jobId), m]));
    const normalized = jobs.map(job => {
      const id = String(job._id);
      const m = byId.get(id);
      if (m) {
        return {
          jobId: id,
          score: Math.max(0, Math.min(100, Number(m.score) || 0)),
          reasons: Array.isArray(m.reasons) ? m.reasons : [],
          concerns: Array.isArray(m.concerns) ? m.concerns : [],
          strengths: Array.isArray(m.strengths) ? m.strengths : []
        };
      }
      return {
        jobId: id,
        score: 45,
        reasons: ['Partial resume-job fit (AI incomplete coverage)'],
        concerns: [],
        strengths: []
      };
    });

    return { matches: normalized };
  } catch (error) {
    console.error('Error in batch AI matching:', error);
    // Fallback: use per-job heuristic so recommendations still work
    const matches = await Promise.all(
      jobs.map(async job => {
        const solo = await calculateAIMatchScore(job, applicant);
        return {
          jobId: String(job._id),
          score: solo.score,
          reasons: solo.reasons,
          concerns: solo.concerns,
          strengths: solo.strengths
        };
      })
    );
    return { matches };
  }
}

async function calculateAIMatchScore(job, applicant) {
  try {
    // Prepare candidate profile data — resume-first
    const candidateProfile = {
      primarySource: applicant.primarySource || 'mixed',
      targetRole: applicant.targetRole || '',
      professionalSummary: applicant.professionalSummary || '',
      skills: applicant.skills || [],
      positionTitles: applicant.positionTitles || [],
      education: applicant.education || [],
      workExperience: applicant.workExperience || [],
      certifications: applicant.certifications || [],
      projects: applicant.projects || [],
      totalYearsExperience: applicant.totalYears || 0,
      location: applicant.location || '',
      atsKeywords: applicant.atsKeywords || []
    };

    // Prepare job data
    const jobData = {
      title: job.title,
      description: job.description || '',
      responsibilities: job.responsibilities || '',
      requirements: job.requirements || '',
      skills: job.skills || [],
      educationLevel: job.educationLevel || '',
      experienceYearsMin: job.experienceYearsMin || 0,
      experienceYearsMax: job.experienceYearsMax || 0,
      location: job.location || '',
      employmentType: job.employmentType || '',
      salaryMin: job.salaryMin || 0,
      salaryMax: job.salaryMax || 0,
      department: job.department || ''
    };

    const prompt = `You are an AI-powered ATS (Applicant Tracking System) and Job Matching Assistant.  
Your task is to evaluate a candidate's RESUME profile against a job posting and generate ATS-style match results in JSON format.  
Focus on resume evidence: skills, titles, experience, education, certifications, and projects.  

---

## Candidate Resume Profile (JSON)
${JSON.stringify(candidateProfile, null, 2)}

---

## Job Listing (JSON)
${JSON.stringify(jobData, null, 2)}

---

## Instructions
1. Compare the **Candidate Resume Profile** against the **Job Listing**.  
2. Score the job on a scale of 0–100 using this formula:  

**Scoring Formula:**
- **Skills Match (40%)**: How well do the candidate's resume skills align with job requirements?
- **Experience Match (25%)**: Do resume roles/years meet requirements?
- **Education Match (20%)**: Does the candidate's education level match job requirements?
- **Location Compatibility (10%)**: Is the candidate's location compatible with job location?
- **ATS Keywords / Role Fit (5%)**: Keywords + target role alignment from the resume

3. Generate 3-5 specific match reasons tied to resume evidence.
4. Identify any potential concerns or gaps.
5. Do not invent skills not present in the resume profile.

**Return ONLY a valid JSON object with this exact structure:**
{
  "score": 85,
  "reasons": [
    "Strong technical skills match in web development and programming languages",
    "Relevant prior role title aligns with the job",
    "Bachelor's degree matches the education requirement"
  ],
  "concerns": [
    "Limited overlap with one required tool"
  ],
  "strengths": [
    "Resume skills closely match the role",
    "Relevant work history"
  ]
}`;

    const { text } = await generateText(prompt, { json: true });
    console.log('Raw OpenAI match response:', text);

    let matchResult;
    try {
      matchResult = parseJsonFromModelText(text);
    } catch (parseError) {
      console.error('Error parsing OpenAI JSON response:', parseError);
      console.log('Raw response that failed to parse:', text);

      const scoreMatch = text.match(/"score":\s*(\d+)/);
      const reasonsMatch = text.match(/"reasons":\s*\[(.*?)\]/s);

      matchResult = {
        score: scoreMatch ? parseInt(scoreMatch[1]) : 50,
        reasons: reasonsMatch
          ? reasonsMatch[1].split(',').map(r => r.trim().replace(/"/g, ''))
          : ['AI analysis completed'],
        concerns: [],
        strengths: []
      };
    }

    return {
      score: matchResult.score || 0,
      reasons: matchResult.reasons || [],
      concerns: matchResult.concerns || [],
      strengths: matchResult.strengths || []
    };
  } catch (error) {
    console.error('Error in AI matching:', error);
    return {
      score: 50,
      reasons: ['AI analysis unavailable'],
      concerns: [],
      strengths: []
    };
  }
}

module.exports = router;
