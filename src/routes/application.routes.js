const express = require('express');
const router = express.Router();
const mongoose = require('mongoose');
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const Application = require('../models/application.model');
const Job = require('../models/job.model');
const Document = require('../models/document.model');
const User = require('../models/user.model');
const ApplicantRanking = require('../models/applicantRanking.model');
const Company = require('../models/company.model');
const emailService = require('../services/email.service');
const { getClientUrl } = require('../utils/getClientUrl');

/** Populate + send application status email (never throws to caller). */
async function notifyApplicationStatus(application, overrides = {}) {
  try {
    let app = application;
    const needsPopulate =
      !app?.applicantId?.email ||
      !app?.jobId?.title ||
      (app?.jobId && !app.jobId.companyId?.name && !overrides.companyName);

    if (needsPopulate && app?._id) {
      app = await Application.findById(app._id)
        .populate('applicantId', 'email firstName lastName')
        .populate({
          path: 'jobId',
          select: 'title companyId',
          populate: { path: 'companyId', select: 'name' }
        });
    }

    const email = app?.applicantId?.email;
    if (!email) {
      console.error('⚠️ Status email skipped: missing applicant email');
      return { success: false, error: 'missing applicant email' };
    }

    const jobTitle =
      overrides.jobTitle || app?.jobId?.title || 'the position';
    const companyName =
      overrides.companyName ||
      app?.jobId?.companyId?.name ||
      'the employer';
    const status = overrides.status || app.status;

    const emailResult = await emailService.sendApplicationStatusUpdate(
      email,
      app.applicantId?.firstName,
      {
        status,
        jobTitle,
        companyName,
        notes: overrides.notes ?? app.notes,
        interviewDate: overrides.interviewDate ?? app.interviewDate,
        interviewLocation:
          overrides.interviewLocation ?? app.interviewLocation,
        interviewType: overrides.interviewType ?? app.interviewType,
        rejectionReason: overrides.rejectionReason ?? app.rejectionReason
      },
      getClientUrl()
    );

    if (emailResult?.success) {
      console.log(`✅ Status update email sent to ${email} (${status})`);
    } else {
      console.error(
        `⚠️ Status update email NOT sent to ${email}:`,
        emailResult?.error
      );
    }
    return emailResult;
  } catch (emailError) {
    console.error('⚠️ Failed to send status update email:', emailError);
    return { success: false, error: emailError.message };
  }
}

/** Normalize ObjectId / populated doc / string to a comparable id string. */
function asId(value, depth = 0) {
  if (value == null) return null;
  if (typeof value === 'string' || typeof value === 'number') return String(value);
  if (typeof value !== 'object' || depth > 6) {
    try {
      return String(value);
    } catch {
      return null;
    }
  }
  // BSON / mongoose ObjectId (avoid walking circular _id)
  if (typeof value.toHexString === 'function') {
    try {
      return value.toHexString();
    } catch {
      /* fall through */
    }
  }
  if (value instanceof mongoose.Types.ObjectId) {
    return String(value);
  }
  if (
    value.id != null &&
    value.id !== value &&
    (typeof value.id === 'string' || typeof value.id === 'number')
  ) {
    return String(value.id);
  }
  if (value._id != null && value._id !== value) {
    return asId(value._id, depth + 1);
  }
  try {
    return String(value);
  } catch {
    return null;
  }
}

function sameId(a, b) {
  const left = asId(a);
  const right = asId(b);
  return left != null && right != null && left === right;
}

/** Employer may only access jobs belonging to their company. */
async function getEmployerCompany(userId) {
  return Company.findOne({ adminId: userId });
}

async function employerOwnsJob(userId, jobOrId) {
  const company = await getEmployerCompany(userId);
  if (!company) return { ok: false, company: null, job: null };

  let job = jobOrId;
  const looksLikeJobDoc =
    job && typeof job === 'object' && (job.companyId != null || job.title != null);
  if (!looksLikeJobDoc) {
    job = await Job.findById(asId(jobOrId));
  }
  if (!job) return { ok: false, company, job: null };

  const companyId = asId(job.companyId);
  if (!sameId(companyId, company._id)) {
    return { ok: false, company, job };
  }
  return { ok: true, company, job };
}

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Get all applications (admin/employer)
router.get(
  '/',
  [auth, authorize('admin', 'employer', 'applicant')],
  async (req, res) => {
    try {
      const {
        jobId,
        applicantId,
        status,
        page = 1,
        limit = 10,
        sort = '-createdAt'
      } = req.query;

      const query = {};

      if (applicantId) query.applicantId = applicantId;
      if (status) query.status = status;

      // Employer: only applications for jobs posted by their company
      if (req.user.role === 'employer') {
        const company = await getEmployerCompany(req.user._id);
        if (!company) {
          return res.json({
            applications: [],
            totalPages: 0,
            currentPage: page,
            total: 0
          });
        }
        const ownedJobs = await Job.find({ companyId: company._id }).select('_id');
        const ownedIds = ownedJobs.map(j => asId(j._id)).filter(Boolean);
        if (!ownedIds.length) {
          return res.json({
            applications: [],
            totalPages: 0,
            currentPage: page,
            total: 0
          });
        }
        if (jobId) {
          if (!ownedIds.includes(asId(jobId))) {
            return res.json({
              applications: [],
              totalPages: 0,
              currentPage: page,
              total: 0
            });
          }
          query.jobId = jobId;
        } else {
          query.jobId = { $in: ownedIds };
        }
      } else if (jobId) {
        query.jobId = jobId;
      }

      const applications = await Application.find(query)
        .sort(sort)
        .skip((page - 1) * limit)
        .limit(parseInt(limit))
        .populate(
          'jobId',
          'title companyId location employmentType salaryMin salaryMax'
        )
        .populate('jobId.companyId', 'name logo industry website')
        .populate('applicantId', 'firstName lastName email')
        .populate('resumeId', 'title fileUrl')
        .populate('pdsId', 'title fileUrl');

      const total = await Application.countDocuments(query);

      res.json({
        applications,
        totalPages: Math.ceil(total / limit),
        currentPage: page,
        total
      });
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error fetching applications', error: error.message });
    }
  }
);

// Application counts for specific jobs (lightweight — for admin job list)
router.get(
  '/counts-by-job',
  [auth, authorize('admin', 'employer')],
  async (req, res) => {
    try {
      const ids = (req.query.jobIds || '')
        .split(',')
        .map(id => id.trim())
        .filter(Boolean);

      if (!ids.length) {
        return res.json({ counts: {} });
      }

      let allowedIds = ids;
      if (req.user.role === 'employer') {
        const company = await getEmployerCompany(req.user._id);
        if (!company) {
          return res.json({ counts: {} });
        }
        const ownedJobs = await Job.find({ companyId: company._id }).select('_id');
        const ownedSet = new Set(ownedJobs.map(j => asId(j._id)));
        allowedIds = ids.filter(id => ownedSet.has(asId(id)));
        if (!allowedIds.length) {
          return res.json({ counts: {} });
        }
      }

      // Prefer per-job countDocuments (reliable on Firestore ODM) over aggregate.
      const counts = {};
      await Promise.all(
        allowedIds.map(async id => {
          const key = asId(id);
          if (!key) return;
          counts[key] = await Application.countDocuments({ jobId: key });
        })
      );

      res.json({ counts });
    } catch (error) {
      res.status(500).json({
        message: 'Error fetching application counts',
        error: error.message
      });
    }
  }
);

// Get current user's applications (applicant only)
router.get(
  '/list/my-applications',
  [auth, authorize('applicant')],
  async (req, res) => {
    try {
      const applications = await Application.find({ applicantId: req.user._id })
        .sort('-createdAt')
        .populate({
          path: 'jobId',
          select:
            'title companyId location employmentType salaryMin salaryMax postedDate description',
          populate: {
            path: 'companyId',
            select: 'name logo industry website description'
          }
        })
        .populate('resumeId', 'title fileUrl')
        .populate('pdsId', 'title fileUrl');
      res.json({ applications });
    } catch (error) {
      res.status(500).json({
        message: 'Error fetching your applications',
        error: error.message
      });
    }
  }
);

// Export applicants for a specific job (admin/employer)
router.get(
  '/export/job/:jobId',
  [auth, authorize('admin', 'employer')],
  async (req, res) => {
    try {
      const { jobId } = req.params;
      const { format = 'csv' } = req.query;

      // Verify job exists
      const job = await Job.findById(jobId).populate('companyId', 'name');
      if (!job) {
        return res.status(404).json({ message: 'Job not found' });
      }

      // If employer, verify they own this job
      if (req.user.role === 'employer') {
        const ownership = await employerOwnsJob(req.user._id, job);
        if (!ownership.ok) {
          return res.status(403).json({
            message: 'Not authorized to export applicants for this job'
          });
        }
      }

      // Get applications with populated data
      const applications = await Application.find({ jobId })
        .populate('applicantId', 'firstName lastName email phone address')
        .populate('resumeId', 'title fileUrl')
        .populate('pdsId', 'title fileUrl')
        .sort('-createdAt');

      if (format === 'csv') {
        // Generate CSV
        const csvHeader = [
          'Applicant Name',
          'Email',
          'Phone',
          'Address',
          'Application Date',
          'Status',
          'Resume File',
          'PDS File',
          'Cover Letter',
          'Notes'
        ].join(',');

        const csvRows = applications.map(app => {
          const applicant = app.applicantId;
          return [
            `"${applicant.firstName} ${applicant.lastName}"`,
            `"${applicant.email}"`,
            `"${applicant.phone || ''}"`,
            `"${applicant.address || ''}"`,
            `"${new Date(app.createdAt).toLocaleDateString()}"`,
            `"${app.status}"`,
            `"${app.resumeId?.fileUrl || ''}"`,
            `"${app.pdsId?.fileUrl || ''}"`,
            `"${app.coverLetter || ''}"`,
            `"${app.notes || ''}"`
          ].join(',');
        });

        const csvContent = [csvHeader, ...csvRows].join('\n');

        res.setHeader('Content-Type', 'text/csv');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="applicants-${job.title.replace(
            /[^a-zA-Z0-9]/g,
            '_'
          )}-${new Date().toISOString().split('T')[0]}.csv"`
        );
        res.send(csvContent);
      } else {
        // Return JSON
        res.json({
          job: {
            title: job.title,
            company: job.companyId.name,
            location: job.location
          },
          applications: applications.map(app => ({
            applicantName: `${app.applicantId.firstName} ${app.applicantId.lastName}`,
            email: app.applicantId.email,
            phone: app.applicantId.phoneNumber,
            address: app.applicantId.address,
            applicationDate: app.createdAt,
            status: app.status,
            resumeFile: app.resumeId?.fileUrl,
            pdsFile: app.pdsId?.fileUrl,
            coverLetter: app.coverLetter,
            notes: app.notes
          }))
        });
      }
    } catch (error) {
      res.status(500).json({
        message: 'Error exporting applicants',
        error: error.message
      });
    }
  }
);

// Export all applicants across all jobs (admin only)
router.get('/export/all', [auth, authorize('admin')], async (req, res) => {
  try {
    const { format = 'csv', jobId, status, dateFrom, dateTo } = req.query;

    // Build query
    const query = {};
    if (jobId) query.jobId = jobId;
    if (status) query.status = status;
    if (dateFrom || dateTo) {
      query.createdAt = {};
      if (dateFrom) query.createdAt.$gte = new Date(dateFrom);
      if (dateTo) query.createdAt.$lte = new Date(dateTo);
    }

    // Get applications with populated data
    const applications = await Application.find(query)
      .populate('applicantId', 'firstName lastName email phoneNumber address')
      .populate('jobId', 'title companyId location')
      .populate({
        path: 'jobId',
        populate: {
          path: 'companyId',
          select: 'name'
        }
      })
      .populate('resumeId', 'title fileUrl')
      .populate('pdsId', 'title fileUrl')
      .sort('-createdAt');

    if (format === 'csv') {
      // Generate CSV
      const csvHeader = [
        'Applicant Name',
        'Email',
        'Phone',
        'Address',
        'Job Title',
        'Company',
        'Job Location',
        'Application Date',
        'Status',
        'Resume File',
        'PDS File',
        'Cover Letter',
        'Notes'
      ].join(',');

      const csvRows = applications.map(app => {
        const applicant = app.applicantId;
        const job = app.jobId;
        return [
          `"${applicant.firstName} ${applicant.lastName}"`,
          `"${applicant.email}"`,
          `"${applicant.phoneNumber || ''}"`,
          `"${applicant.address ? `${applicant.address.street || ''}, ${applicant.address.city || ''}, ${applicant.address.province || ''}, ${applicant.address.zipCode || ''}`.trim().replace(/^,\s*|,\s*$/g, '') : ''}"`,
          `"${job.title}"`,
          `"${job.companyId.name}"`,
          `"${job.location}"`,
          `"${new Date(app.createdAt).toLocaleDateString()}"`,
          `"${app.status}"`,
          `"${app.resumeId?.fileUrl || ''}"`,
          `"${app.pdsId?.fileUrl || ''}"`,
          `"${app.coverLetter || ''}"`,
          `"${app.notes || ''}"`
        ].join(',');
      });

      const csvContent = [csvHeader, ...csvRows].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="all-applicants-${
          new Date().toISOString().split('T')[0]
        }.csv"`
      );
      res.send(csvContent);
    } else {
      // Return JSON
      res.json({
        applications: applications.map(app => ({
          applicantName: `${app.applicantId.firstName} ${app.applicantId.lastName}`,
          email: app.applicantId.email,
          phone: app.applicantId.phoneNumber,
          address: app.applicantId.address,
          jobTitle: app.jobId.title,
          company: app.jobId.companyId.name,
          jobLocation: app.jobId.location,
          applicationDate: app.createdAt,
          status: app.status,
          resumeFile: app.resumeId?.fileUrl,
          pdsFile: app.pdsId?.fileUrl,
          coverLetter: app.coverLetter,
          notes: app.notes
        }))
      });
    }
  } catch (error) {
    res.status(500).json({
      message: 'Error exporting all applicants',
      error: error.message
    });
  }
});

// Export ranked applicants (admin only)
router.get('/export/rankings', [auth, authorize('admin')], async (req, res) => {
  try {
    const { format = 'csv', jobId, status, sortBy = 'rank' } = req.query;

    // Build query
    const query = {};
    if (jobId) query.jobId = jobId;
    if (status) query.status = status;

    // Get rankings with populated data
    const rankings = await ApplicantRanking.find(query)
      .populate('applicantId', 'firstName lastName email phoneNumber address')
      .populate('jobId', 'title companyId location')
      .populate({
        path: 'jobId',
        populate: {
          path: 'companyId',
          select: 'name'
        }
      })
      .sort(sortBy === 'rank' ? 'rank' : '-overallScore');

    if (format === 'csv') {
      // Generate CSV
      const csvHeader = [
        'Rank',
        'Applicant Name',
        'Email',
        'Phone',
        'Job Title',
        'Company',
        'Job Location',
        'Overall Score',
        'Algorithmic Score',
        'Experience Score',
        'Skills Match %',
        'Education Score',
        'Status',
        'Match Reasons',
        'Notes'
      ].join(',');

      const csvRows = rankings.map(ranking => {
        const applicant = ranking.applicantId;
        const job = ranking.jobId;
        return [
          ranking.rank,
          `"${applicant.firstName} ${applicant.lastName}"`,
          `"${applicant.email}"`,
          `"${applicant.phoneNumber || ''}"`,
          `"${job.title}"`,
          `"${job.companyId.name}"`,
          `"${job.location}"`,
          ranking.overallScore,
          ranking.algorithmicScore,
          ranking.scoreBreakdown?.experience || 0,
          ranking.scoreBreakdown?.skillsMatch || 0,
          ranking.scoreBreakdown?.education || 0,
          `"${ranking.status}"`,
          `"${ranking.matchReasons?.join('; ') || ''}"`,
          `"${ranking.notes || ''}"`
        ].join(',');
      });

      const csvContent = [csvHeader, ...csvRows].join('\n');

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="ranked-applicants-${
          jobId ? 'job-' + jobId : 'all'
        }-${new Date().toISOString().split('T')[0]}.csv"`
      );
      res.send(csvContent);
    } else {
      // Return JSON
      res.json({
        rankings: rankings.map(ranking => ({
          rank: ranking.rank,
          applicantName: `${ranking.applicantId.firstName} ${ranking.applicantId.lastName}`,
          email: ranking.applicantId.email,
          phone: ranking.applicantId.phoneNumber,
          address: ranking.applicantId.address,
          jobTitle: ranking.jobId.title,
          company: ranking.jobId.companyId.name,
          jobLocation: ranking.jobId.location,
          overallScore: ranking.overallScore,
          algorithmicScore: ranking.algorithmicScore,
          experienceScore: ranking.scoreBreakdown?.experience || 0,
          skillsMatch: ranking.scoreBreakdown?.skillsMatch || 0,
          educationScore: ranking.scoreBreakdown?.education || 0,
          status: ranking.status,
          matchReasons: ranking.matchReasons,
          notes: ranking.notes
        }))
      });
    }
  } catch (error) {
    res.status(500).json({
      message: 'Error exporting ranked applicants',
      error: error.message
    });
  }
});

// Get application by ID (admin/employer/applicant)
router.get('/:id', auth, async (req, res) => {
  try {
    const application = await Application.findById(req.params.id)
      .populate(
        'jobId',
        'title companyId location employmentType salaryMin salaryMax'
      )
      .populate('jobId.companyId', 'name logo industry website')
      .populate('applicantId', 'firstName lastName email')
      .populate('resumeId', 'title fileUrl')
      .populate('pdsId', 'title fileUrl')
      .populate('additionalDocuments', 'title fileUrl');

    if (!application) {
      return res.status(404).json({ message: 'Application not found' });
    }

    // Check permissions
    if (
      req.user.role === 'applicant' &&
      !sameId(application.applicantId, req.user._id)
    ) {
      return res
        .status(403)
        .json({ message: 'Not authorized to view this application' });
    }

    if (req.user.role === 'employer') {
      const ownership = await employerOwnsJob(
        req.user._id,
        application.jobId || application.jobId?._id
      );
      if (!ownership.ok) {
        return res
          .status(403)
          .json({ message: 'Not authorized to view this application' });
      }
    }

    res.json(application);
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching application', error: error.message });
  }
});

// Create new application (applicant only)
router.post(
  '/',
  [
    auth,
    authorize('applicant'),
    body('jobId').notEmpty(),
    // At least one of resumeId or pdsId must be provided
    // Validation will be done in the route handler based on job type
    validate
  ],
  async (req, res) => {
    try {
      // Check if job exists and is active
      const job = await Job.findOne({
        _id: req.body.jobId,
        status: 'active',
        expiryDate: { $gt: new Date() }
      }).populate('companyId', 'isGovernment');

      if (!job) {
        return res.status(400).json({ message: 'Job not found or not active' });
      }

      // Check if user has already applied
      const existingApplication = await Application.findOne({
        jobId: req.body.jobId,
        applicantId: req.user._id
      });

      if (existingApplication) {
        return res
          .status(400)
          .json({ message: 'You have already applied for this job' });
      }

      // Validate required documents based on job type
      const isGovernmentJob = job?.companyId?.isGovernment || false;

      if (isGovernmentJob && !req.body.pdsId) {
        return res.status(400).json({
          message:
            'PDS (Personal Data Sheet) is required for government job applications'
        });
      }

      if (!isGovernmentJob && !req.body.resumeId) {
        return res.status(400).json({
          message: 'Resume/CV is required for this job application'
        });
      }

      // Verify documents belong to user
      const requestedDocIds = [
        req.body.resumeId,
        req.body.pdsId,
        ...(req.body.additionalDocuments || [])
      ]
        .map(id => asId(id))
        .filter(Boolean);

      const documents = await Document.find({
        _id: { $in: requestedDocIds },
        userId: asId(req.user._id)
      });

      if (documents.length !== requestedDocIds.length) {
        return res.status(400).json({
          message:
            'Invalid document IDs — document not found or does not belong to you'
        });
      }

      const application = new Application({
        ...req.body,
        applicantId: req.user._id,
        status: 'applied'
      });

      await application.save();

      // Update job application count
      await Job.findByIdAndUpdate(req.body.jobId, {
        $inc: { applicationCount: 1 }
      });

      // Automatically calculate ranking for this applicant
      try {
        const ApplicantRanking = require('../models/applicantRanking.model');
        console.log('🎯 Auto-calculating ranking for new application...');

        const rankingData = await ApplicantRanking.calculateApplicantScore(
          application
        );

        const existingRankings = await ApplicantRanking.find({
          jobId: req.body.jobId
        }).sort({ overallScore: -1 });

        const allScores = [
          ...existingRankings.map(r => r.overallScore),
          rankingData.overallScore
        ];
        allScores.sort((a, b) => b - a);
        const rank = allScores.indexOf(rankingData.overallScore) + 1;
        const totalApplicants = allScores.length;
        const percentile = Math.round(
          ((totalApplicants - rank + 1) / totalApplicants) * 100
        );

        const existingRanking = await ApplicantRanking.findOne({
          applicantId: req.user._id,
          jobId: req.body.jobId
        });

        if (existingRanking) {
          Object.assign(existingRanking, {
            ...rankingData,
            rank,
            totalApplicants,
            percentile
          });
          await existingRanking.save();
        } else {
          await ApplicantRanking.create({
            ...rankingData,
            rank,
            totalApplicants,
            percentile
          });
        }

        const updatedRankings = await ApplicantRanking.find({
          jobId: req.body.jobId
        }).sort({ overallScore: -1 });

        for (let i = 0; i < updatedRankings.length; i++) {
          updatedRankings[i].rank = i + 1;
          updatedRankings[i].totalApplicants = updatedRankings.length;
          updatedRankings[i].percentile = Math.round(
            ((updatedRankings.length - i) / updatedRankings.length) * 100
          );
          await updatedRankings[i].save();
        }

        console.log('✅ Ranking calculated successfully');
      } catch (rankingError) {
        console.error('⚠️ Error calculating ranking:', rankingError);
      }

      // Application received confirmation email
      await notifyApplicationStatus(application, { status: 'applied' });

      res.status(201).json(application);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error creating application', error: error.message });
    }
  }
);

// Update application status (admin/employer only)
router.patch(
  '/:id/status',
  [
    auth,
    authorize('admin', 'employer'),
    body('status').isIn([
      'screening',
      'interview',
      'offered',
      'hired',
      'rejected',
      'withdrawn'
    ]),
    body('notes').optional(),
    body('interviewDate').optional(),
    body('interviewLocation').optional(),
    body('interviewType').optional(),
    body('rejectionReason').optional(),
    validate
  ],
  async (req, res) => {
    try {
      const application = await Application.findById(req.params.id)
        .populate('applicantId', 'email firstName lastName')
        .populate('jobId', 'title companyId')
        .populate({
          path: 'jobId',
          populate: {
            path: 'companyId',
            select: 'name'
          }
        });

      if (!application) {
        return res.status(404).json({ message: 'Application not found' });
      }

      // Check if employer has permission (own company's jobs only)
      if (req.user.role === 'employer') {
        const ownership = await employerOwnsJob(
          req.user._id,
          application.jobId
        );
        if (!ownership.ok) {
          return res
            .status(403)
            .json({ message: 'Not authorized to update this application' });
        }
      }

      // Update application
      application.status = req.body.status;
      if (req.body.notes) application.notes = req.body.notes;
      if (req.body.interviewDate)
        application.interviewDate = req.body.interviewDate;
      if (req.body.interviewLocation)
        application.interviewLocation = req.body.interviewLocation;
      if (req.body.interviewType)
        application.interviewType = req.body.interviewType;
      if (req.body.rejectionReason)
        application.rejectionReason = req.body.rejectionReason;

      await application.save();

      await notifyApplicationStatus(application);

      res.json(application);
    } catch (error) {
      res.status(500).json({
        message: 'Error updating application status',
        error: error.message
      });
    }
  }
);

// Schedule interview (admin/employer only)
router.post(
  '/:id/interview',
  [
    auth,
    authorize('admin', 'employer'),
    body('interviewDate').isISO8601(),
    body('interviewLocation').notEmpty(),
    body('interviewType').isIn(['in-person', 'phone', 'video']),
    validate
  ],
  async (req, res) => {
    try {
      const application = await Application.findById(req.params.id)
        .populate('applicantId', 'email firstName lastName')
        .populate({
          path: 'jobId',
          select: 'title companyId',
          populate: { path: 'companyId', select: 'name' }
        });

      if (!application) {
        return res.status(404).json({ message: 'Application not found' });
      }

      // Check if employer has permission (own company's jobs only)
      if (req.user.role === 'employer') {
        const ownership = await employerOwnsJob(
          req.user._id,
          application.jobId
        );
        if (!ownership.ok) {
          return res
            .status(403)
            .json({ message: 'Not authorized to schedule interview' });
        }
      }

      application.interviewDate = req.body.interviewDate;
      application.interviewLocation = req.body.interviewLocation;
      application.interviewType = req.body.interviewType;
      application.status = 'interview';

      await application.save();

      await notifyApplicationStatus(application, { status: 'interview' });

      res.json(application);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error scheduling interview', error: error.message });
    }
  }
);

// Withdraw application (applicant only)
router.post(
  '/:id/withdraw',
  [auth, authorize('applicant')],
  async (req, res) => {
    try {
      const application = await Application.findById(req.params.id)
        .populate('applicantId', 'email firstName lastName')
        .populate({
          path: 'jobId',
          select: 'title companyId',
          populate: { path: 'companyId', select: 'name' }
        });

      if (!application) {
        return res.status(404).json({ message: 'Application not found' });
      }

      if (asId(application.applicantId) !== asId(req.user._id)) {
        return res
          .status(403)
          .json({ message: 'Not authorized to withdraw this application' });
      }

      if (application.status === 'withdrawn') {
        return res
          .status(400)
          .json({ message: 'Application already withdrawn' });
      }

      application.status = 'withdrawn';
      await application.save();

      await notifyApplicationStatus(application, { status: 'withdrawn' });

      res.json(application);
    } catch (error) {
      res.status(500).json({
        message: 'Error withdrawing application',
        error: error.message
      });
    }
  }
);

module.exports = router;
