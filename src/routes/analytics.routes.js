const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const Analytics = require('../models/analytics.model');
const Job = require('../models/job.model');
const Application = require('../models/application.model');
const User = require('../models/user.model');
const Document = require('../models/document.model');
const { getCached } = require('../utils/memoryCache');

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

/** Active jobs: status active and not past expiry (missing expiry = still open). */
function activeJobFilter(now = new Date()) {
  return {
    status: 'active',
    $or: [
      { expiryDate: { $gt: now } },
      { expiryDate: { $exists: false } }
    ]
  };
}

/** Inactive / closed: not active, or explicitly expired. */
function inactiveJobFilter(now = new Date()) {
  return {
    $or: [
      { status: { $ne: 'active' } },
      {
        $and: [
          { expiryDate: { $exists: true } },
          { expiryDate: { $lte: now } }
        ]
      }
    ]
  };
}

// Get analytics data (admin only)
router.get('/', [auth, authorize('admin')], async (req, res) => {
  try {
    const { type, startDate, endDate, page = 1, limit = 10 } = req.query;

    const query = {};

    if (type) query.type = type;
    if (startDate || endDate) {
      query.date = {};
      if (startDate) query.date.$gte = new Date(startDate);
      if (endDate) query.date.$lte = new Date(endDate);
    }

    const analytics = await Analytics.find(query)
      .sort('-date')
      .skip((page - 1) * limit)
      .limit(parseInt(limit));

    const total = await Analytics.countDocuments(query);

    res.json({
      analytics,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching analytics', error: error.message });
  }
});

// Get dashboard summary (admin only)
router.get('/dashboard', [auth, authorize('admin')], async (req, res) => {
  try {
    const today = new Date();
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [
      totalJobs,
      activeJobs,
      totalApplications,
      totalApplicants,
      totalDocuments,
      applicationsByStatus,
      recentApplications,
      recentJobs,
      recentApplicants
    ] = await Promise.all([
      Job.countDocuments(),
      Job.countDocuments(activeJobFilter()),
      Application.countDocuments(),
      User.countDocuments({ role: 'applicant' }),
      Document.countDocuments(),
      Application.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Application.find()
        .sort('-createdAt')
        .limit(5)
        .populate('jobId', 'title')
        .populate('applicantId', 'firstName lastName')
        .lean(),
      Job.find()
        .sort('-postedDate')
        .limit(4)
        .populate('companyId', 'name')
        .select('title status postedDate location companyId')
        .lean(),
      User.find({ role: 'applicant' })
        .sort('-createdAt')
        .limit(4)
        .select('firstName lastName createdAt')
        .lean()
    ]);

    const statusMap = applicationsByStatus.reduce((acc, curr) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});

    const successfulMatches =
      (statusMap.hired || 0) + (statusMap.offered || 0);
    const successRate =
      totalApplications > 0
        ? Math.round((successfulMatches / totalApplications) * 100)
        : 0;

    const [jobViews, userRegistrations] = await Promise.all([
      Analytics.find({ type: 'job-views', date: { $gte: thirtyDaysAgo } })
        .sort('date')
        .lean(),
      Analytics.find({
        type: 'user-registrations',
        date: { $gte: thirtyDaysAgo }
      })
        .sort('date')
        .lean()
    ]);

    res.json({
      summary: {
        totalJobs,
        activeJobs,
        totalApplications,
        totalUsers: totalApplicants,
        totalApplicants,
        totalDocuments,
        successfulMatches,
        successRate
      },
      recentApplications,
      recentJobs,
      recentApplicants,
      applicationsByStatus: statusMap,
      analytics: {
        jobViews,
        userRegistrations
      }
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching dashboard data', error: error.message });
  }
});

const MONTH_LABELS = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec'
];

const SALARY_RANGE_LABELS = [
  { min: 0, max: 25000, label: 'PHP 0 - 25,000' },
  { min: 25000, max: 40000, label: 'PHP 25,000 - 40,000' },
  { min: 40000, max: 60000, label: 'PHP 40,000 - 60,000' },
  { min: 60000, max: 100000, label: 'PHP 60,000 - 100,000' },
  { min: 100000, max: Infinity, label: 'PHP 100,000+' }
];

function formatMonthYear(year, month) {
  return `${MONTH_LABELS[(month || 1) - 1]} ${year}`;
}

/** Consecutive month buckets with zero-fill for readable chart labels. */
function buildRollingMonthTrend(aggregateRows, monthCount = 6) {
  const now = new Date();
  const buckets = [];
  for (let i = monthCount - 1; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    buckets.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      label: formatMonthYear(d.getFullYear(), d.getMonth() + 1)
    });
  }

  const countByKey = Object.fromEntries(
    (aggregateRows || []).map(row => [
      `${row._id.year}-${row._id.month}`,
      row.count
    ])
  );

  return buckets.map(bucket => ({
    month: bucket.label,
    count: countByKey[`${bucket.year}-${bucket.month}`] || 0
  }));
}

const STATUS_ORDER = [
  'applied',
  'screening',
  'interview',
  'offered',
  'hired',
  'rejected',
  'withdrawn'
];

async function getChartsPayload() {
  const now = new Date();
  // Rolling last 12 months (ending current month) so trends always show recent activity
  const monthBuckets = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthBuckets.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      label: MONTH_LABELS[d.getMonth()]
    });
  }
  const rangeStart = new Date(
    monthBuckets[0].year,
    monthBuckets[0].month - 1,
    1
  );
  const rangeEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);

  const [
    applicantMonthly,
    jobCategoryRows,
    statusRows,
    applicationsPerJobRows
  ] = await Promise.all([
    User.aggregate([
      {
        $match: {
          role: 'applicant',
          createdAt: { $gte: rangeStart, $lt: rangeEnd }
        }
      },
      {
        $group: {
          _id: {
            year: { $year: '$createdAt' },
            month: { $month: '$createdAt' }
          },
          count: { $sum: 1 }
        }
      },
      { $sort: { '_id.year': 1, '_id.month': 1 } }
    ]),
    Job.aggregate([
      { $group: { _id: '$categoryId', value: { $sum: 1 } } },
      {
        $lookup: {
          from: 'jobcategories',
          localField: '_id',
          foreignField: '_id',
          as: 'category'
        }
      },
      {
        $project: {
          name: {
            $ifNull: [{ $arrayElemAt: ['$category.name', 0] }, 'Other']
          },
          value: 1
        }
      },
      { $sort: { value: -1 } }
    ]),
    Application.aggregate([
      { $group: { _id: '$status', count: { $sum: 1 } } }
    ]),
    Application.aggregate([
      { $group: { _id: '$jobId', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 10 },
      {
        $lookup: {
          from: 'jobs',
          localField: '_id',
          foreignField: '_id',
          as: 'job'
        }
      },
      {
        $project: {
          title: {
            $ifNull: [{ $arrayElemAt: ['$job.title', 0] }, 'Unknown']
          },
          count: 1
        }
      }
    ])
  ]);

  const countByKey = Object.fromEntries(
    applicantMonthly.map(row => [
      `${row._id.year}-${row._id.month}`,
      row.count
    ])
  );

  const applicantTrends = monthBuckets.map(bucket => ({
    month: bucket.label,
    count: countByKey[`${bucket.year}-${bucket.month}`] || 0
  }));

  const statusMap = statusRows.reduce((acc, row) => {
    acc[row._id] = row.count;
    return acc;
  }, {});

  return {
    applicantTrends,
    jobCategoryDistribution: jobCategoryRows,
    applicationStatusBreakdown: STATUS_ORDER.map(status => ({
      name: status.charAt(0).toUpperCase() + status.slice(1),
      count: statusMap[status] || 0
    })),
    applicationsPerJob: applicationsPerJobRows
  };
}

// Combined admin home — one round trip for dashboard + charts
router.get('/admin-home', [auth, authorize('admin')], async (req, res) => {
  try {
    const payload = await getCached('analytics:admin-home', 60_000, async () => {
    const today = new Date();
    const thirtyDaysAgo = new Date(today);
    thirtyDaysAgo.setDate(thirtyDaysAgo.getDate() - 30);

    const [
      totalJobs,
      activeJobs,
      totalApplications,
      totalApplicants,
      totalDocuments,
      applicationsByStatus,
      recentApplications,
      recentJobs,
      recentApplicants,
      charts,
      jobViews,
      userRegistrations
    ] = await Promise.all([
      Job.countDocuments(),
      Job.countDocuments(activeJobFilter()),
      Application.countDocuments(),
      User.countDocuments({ role: 'applicant' }),
      Document.countDocuments(),
      Application.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Application.find()
        .sort('-createdAt')
        .limit(5)
        .populate('jobId', 'title')
        .populate('applicantId', 'firstName lastName')
        .lean(),
      Job.find()
        .sort('-postedDate')
        .limit(4)
        .populate('companyId', 'name')
        .select('title status postedDate location companyId')
        .lean(),
      User.find({ role: 'applicant' })
        .sort('-createdAt')
        .limit(4)
        .select('firstName lastName createdAt')
        .lean(),
      getChartsPayload(),
      Analytics.find({ type: 'job-views', date: { $gte: thirtyDaysAgo } })
        .sort('date')
        .lean(),
      Analytics.find({
        type: 'user-registrations',
        date: { $gte: thirtyDaysAgo }
      })
        .sort('date')
        .lean()
    ]);

    const statusMap = applicationsByStatus.reduce((acc, curr) => {
      acc[curr._id] = curr.count;
      return acc;
    }, {});

    const successfulMatches =
      (statusMap.hired || 0) + (statusMap.offered || 0);
    const successRate =
      totalApplications > 0
        ? Math.round((successfulMatches / totalApplications) * 100)
        : 0;

    return {
      summary: {
        totalJobs,
        activeJobs,
        totalApplications,
        totalUsers: totalApplicants,
        totalApplicants,
        totalDocuments,
        successfulMatches,
        successRate
      },
      recentApplications,
      recentJobs,
      recentApplicants,
      applicationsByStatus: statusMap,
      charts,
      analytics: {
        jobViews,
        userRegistrations
      }
    };
    });

    res.json(payload);
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching admin home data',
      error: error.message
    });
  }
});

// Server-aggregated chart data (admin only) — avoids client bulk fetches
router.get('/charts', [auth, authorize('admin')], async (req, res) => {
  try {
    res.json(await getChartsPayload());
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching chart data', error: error.message });
  }
});

// Aggregated breakdown for analytics & reports pages — one round trip
router.get('/breakdown', [auth, authorize('admin')], async (req, res) => {
  try {
    const payload = await getCached('analytics:breakdown', 90_000, async () => {
    const monthNames = MONTH_LABELS;
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);

    const [
      totalJobs,
      activeJobs,
      totalApplications,
      totalApplicants,
      inactiveJobs,
      applicationsByStatus,
      jobsByCategory,
      jobsByLocation,
      jobsByEmploymentType,
      applicationsByMonth,
      applicationsByJob,
      jobsByMonth,
      usersByMonth,
      newApplicantsThisMonth,
      educationRows,
      locationRows,
      experienceCountRows,
      salaryByRangeRows
    ] = await Promise.all([
      Job.countDocuments(),
      Job.countDocuments(activeJobFilter()),
      Application.countDocuments(),
      User.countDocuments({ role: 'applicant' }),
      Job.countDocuments(inactiveJobFilter()),
      Application.aggregate([
        { $group: { _id: '$status', count: { $sum: 1 } } }
      ]),
      Job.aggregate([
        {
          $lookup: {
            from: 'jobcategories',
            localField: 'categoryId',
            foreignField: '_id',
            as: 'category'
          }
        },
        {
          $group: {
            _id: {
              $ifNull: [{ $arrayElemAt: ['$category.name', 0] }, 'Uncategorized']
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 10 }
      ]),
      Job.aggregate([
        {
          $project: {
            location: {
              $arrayElemAt: [{ $split: ['$location', ','] }, 0]
            }
          }
        },
        { $group: { _id: '$location', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
        { $limit: 10 }
      ]),
      Job.aggregate([
        { $group: { _id: '$employmentType', count: { $sum: 1 } } },
        { $sort: { count: -1 } }
      ]),
      Application.aggregate([
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
        { $limit: 12 }
      ]),
      Application.aggregate([
        {
          $group: {
            _id: '$jobId',
            count: { $sum: 1 },
            successful: {
              $sum: {
                $cond: [{ $in: ['$status', ['hired', 'offered']] }, 1, 0]
              }
            }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 20 },
        {
          $lookup: {
            from: 'jobs',
            localField: '_id',
            foreignField: '_id',
            as: 'job'
          }
        },
        {
          $lookup: {
            from: 'companies',
            localField: 'job.companyId',
            foreignField: '_id',
            as: 'company'
          }
        },
        {
          $project: {
            jobTitle: { $arrayElemAt: ['$job.title', 0] },
            company: {
              $ifNull: [{ $arrayElemAt: ['$company.name', 0] }, 'Unknown']
            },
            count: 1,
            successful: 1,
            jobId: '$_id'
          }
        }
      ]),
      Job.aggregate([
        {
          $group: {
            _id: {
              year: {
                $year: { $ifNull: ['$postedDate', '$createdAt'] }
              },
              month: {
                $month: { $ifNull: ['$postedDate', '$createdAt'] }
              }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
        { $limit: 12 }
      ]),
      User.aggregate([
        { $match: { role: 'applicant' } },
        {
          $group: {
            _id: {
              year: { $year: '$createdAt' },
              month: { $month: '$createdAt' }
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { '_id.year': 1, '_id.month': 1 } },
        { $limit: 12 }
      ]),
      User.countDocuments({
        role: 'applicant',
        createdAt: { $gte: monthStart }
      }),
      User.aggregate([
        { $match: { role: 'applicant', 'education.0': { $exists: true } } },
        { $unwind: '$education' },
        {
          $group: {
            _id: { $ifNull: ['$education.degree', 'Unknown'] },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } }
      ]),
      User.aggregate([
        { $match: { role: 'applicant' } },
        {
          $group: {
            _id: {
              $ifNull: [
                '$address.city',
                { $ifNull: ['$address.province', 'Unknown'] }
              ]
            },
            count: { $sum: 1 }
          }
        },
        { $sort: { count: -1 } },
        { $limit: 20 }
      ]),
      User.aggregate([
        { $match: { role: 'applicant' } },
        {
          $project: {
            expCount: { $size: { $ifNull: ['$experience', []] } }
          }
        },
        { $group: { _id: '$expCount', count: { $sum: 1 } } }
      ]),
      Job.aggregate([
        {
          $group: {
            _id: {
              $switch: {
                branches: [
                  {
                    case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 25000] },
                    then: 'PHP 0 - 25,000'
                  },
                  {
                    case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 40000] },
                    then: 'PHP 25,000 - 40,000'
                  },
                  {
                    case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 60000] },
                    then: 'PHP 40,000 - 60,000'
                  },
                  {
                    case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 100000] },
                    then: 'PHP 60,000 - 100,000'
                  }
                ],
                default: 'PHP 100,000+'
              }
            },
            count: { $sum: 1 }
          }
        }
      ])
    ]);

    const statusMap = applicationsByStatus.reduce((acc, row) => {
      acc[row._id] = row.count;
      return acc;
    }, {});

    const uniqueCompanies = await Job.distinct('companyId', {
      companyId: { $ne: null }
    });

    const salaryRanges = SALARY_RANGE_LABELS;

    const salaryCount = salaryByRangeRows.reduce((acc, row) => {
      acc[row._id] = row.count;
      return acc;
    }, {});

    const formatMonthRow = row =>
      formatMonthYear(row._id.year, row._id.month);

    const experienceRanges = [
      { range: '0-1 years', min: 0, max: 1 },
      { range: '2-3 years', min: 2, max: 3 },
      { range: '4-5 years', min: 4, max: 5 },
      { range: '6-10 years', min: 6, max: 10 },
      { range: '10+ years', min: 10, max: Infinity }
    ];
    const experienceCounts = Object.fromEntries(
      experienceRanges.map(r => [r.range, 0])
    );
    experienceCountRows.forEach(row => {
      const expCount = row._id || 0;
      const range = experienceRanges.find(
        r => expCount >= r.min && expCount <= r.max
      );
      if (range) {
        experienceCounts[range.range] += row.count;
      }
    });

    const asLabel = (value, fallback = 'Unknown') => {
      if (typeof value === 'string' && value.trim()) return value;
      if (typeof value === 'number' && Number.isFinite(value)) return String(value);
      if (value && typeof value === 'object') {
        if (typeof value.title === 'string') return value.title;
        if (typeof value.name === 'string') return value.name;
      }
      return fallback;
    };

    const applicationsPerJobWithSuccess = applicationsByJob
      .slice(0, 15)
      .map(row => ({
        jobTitle: asLabel(row.jobTitle, 'Untitled job'),
        company: asLabel(row.company, 'Unknown'),
        applications: Number(row.count) || 0,
        successRate:
          row.count > 0
            ? Math.round((row.successful / row.count) * 100)
            : 0
      }));

    const pct = (count, total) =>
      total > 0 ? Math.round((count / total) * 1000) / 10 : 0;

    return {
      overview: {
        totalJobs,
        activeJobs,
        inactiveJobs,
        totalApplicants,
        totalApplications,
        totalCompanies: uniqueCompanies.length,
        pendingApplications:
          (statusMap.applied || 0) + (statusMap.screening || 0),
        approvedApplications:
          (statusMap.offered || 0) + (statusMap.hired || 0),
        rejectedApplications: statusMap.rejected || 0,
        newApplicantsThisMonth
      },
      jobStats: {
        byCategory: jobsByCategory.map(row => ({
          category: row._id,
          count: row.count,
          percentage: pct(row.count, totalJobs)
        })),
        byLocation: jobsByLocation.map(row => ({
          location: row._id || 'Unknown',
          count: row.count,
          percentage: pct(row.count, totalJobs)
        })),
        byEmploymentType: jobsByEmploymentType.map(row => ({
          type: row._id || 'Unknown',
          count: row.count,
          percentage: pct(row.count, totalJobs)
        })),
        bySalaryRange: salaryRanges
          .map(r => ({
            range: r.label,
            count: salaryCount[r.label] || 0,
            percentage: pct(salaryCount[r.label] || 0, totalJobs)
          }))
          .filter(r => r.count > 0)
      },
      applicationStats: {
        byStatus: Object.entries(statusMap)
          .filter(([status]) => status !== 'withdrawn')
          .map(([status, count]) => ({
            status: status.charAt(0).toUpperCase() + status.slice(1),
            count,
            percentage: pct(count, totalApplications)
          }))
          .sort((a, b) => b.count - a.count),
        byMonth: buildRollingMonthTrend(applicationsByMonth, 12),
        byJob: applicationsByJob.slice(0, 10).map(row => ({
          jobTitle: asLabel(row.jobTitle, 'Untitled job'),
          company: asLabel(row.company, 'Unknown'),
          count: Number(row.count) || 0
        }))
      },
      trends: {
        jobPostings: buildRollingMonthTrend(jobsByMonth, 6),
        applications: buildRollingMonthTrend(applicationsByMonth, 6),
        userRegistrations: buildRollingMonthTrend(usersByMonth, 6)
      },
      reports: {
        byEducation: educationRows.map(row => ({
          level: asLabel(row._id, 'Unknown'),
          count: Number(row.count) || 0
        })),
        byExperience: experienceRanges.map(r => ({
          range: r.range,
          count: experienceCounts[r.range]
        })),
        byLocation: locationRows.map(row => ({
          location: asLabel(row._id, 'Unknown'),
          count: Number(row.count) || 0
        })),
        applicationsPerJob: applicationsPerJobWithSuccess,
        topPerformingJobs: applicationsByJob.slice(0, 5).map(row => ({
          jobTitle: asLabel(row.jobTitle, 'Untitled job'),
          company: asLabel(row.company, 'Unknown'),
          applications: Number(row.count) || 0
        }))
      }
    };
    });

    res.json(payload);
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching analytics breakdown',
      error: error.message
    });
  }
});

// AI insight summaries for analytics visualizations
router.post('/insights', [auth, authorize('admin')], async (req, res) => {
  try {
    const { breakdown } = req.body || {};
    if (!breakdown?.overview) {
      return res.status(400).json({ message: 'Analytics breakdown payload is required' });
    }

    const {
      generateAnalyticsInsights
    } = require('../services/analyticsInsights.service');
    const result = await generateAnalyticsInsights(breakdown);
    res.json(result);
  } catch (error) {
    res.status(500).json({
      message: 'Error generating analytics insights',
      error: error.message
    });
  }
});

// Record job view
router.post('/job-view/:jobId', async (req, res) => {
  try {
    const job = await Job.findById(req.params.jobId);

    if (!job) {
      return res.status(404).json({ message: 'Job not found' });
    }

    // Increment job view count
    job.viewCount = (job.viewCount || 0) + 1;
    await job.save();

    // Record analytics
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const analytics = await Analytics.findOne({
      type: 'job-views',
      date: today
    });

    if (analytics) {
      analytics.data.totalViews = (analytics.data.totalViews || 0) + 1;
      analytics.data.jobViews = analytics.data.jobViews || {};
      analytics.data.jobViews[req.params.jobId] =
        (analytics.data.jobViews[req.params.jobId] || 0) + 1;
      await analytics.save();
    } else {
      await Analytics.create({
        type: 'job-views',
        date: today,
        data: {
          totalViews: 1,
          uniqueViews: 1,
          jobViews: {
            [req.params.jobId]: 1
          }
        }
      });
    }

    res.json({ message: 'View recorded successfully' });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error recording job view', error: error.message });
  }
});

// Record user registration
router.post('/user-registration', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const analytics = await Analytics.findOne({
      type: 'user-registrations',
      date: today
    });

    if (analytics) {
      analytics.data.totalRegistrations =
        (analytics.data.totalRegistrations || 0) + 1;
      analytics.data.registrationsByRole =
        analytics.data.registrationsByRole || {};
      analytics.data.registrationsByRole[req.body.role] =
        (analytics.data.registrationsByRole[req.body.role] || 0) + 1;
      await analytics.save();
    } else {
      await Analytics.create({
        type: 'user-registrations',
        date: today,
        data: {
          totalRegistrations: 1,
          registrationsByRole: {
            [req.body.role]: 1
          }
        }
      });
    }

    res.json({ message: 'Registration recorded successfully' });
  } catch (error) {
    res.status(500).json({
      message: 'Error recording user registration',
      error: error.message
    });
  }
});

// Record document upload
router.post('/document-upload', async (req, res) => {
  try {
    const today = new Date();
    today.setHours(0, 0, 0, 0);

    const analytics = await Analytics.findOne({
      type: 'document-uploads',
      date: today
    });

    if (analytics) {
      analytics.data.totalUploads = (analytics.data.totalUploads || 0) + 1;
      analytics.data.uploadsByType = analytics.data.uploadsByType || {};
      analytics.data.uploadsByType[req.body.type] =
        (analytics.data.uploadsByType[req.body.type] || 0) + 1;
      await analytics.save();
    } else {
      await Analytics.create({
        type: 'document-uploads',
        date: today,
        data: {
          totalUploads: 1,
          uploadsByType: {
            [req.body.type]: 1
          }
        }
      });
    }

    res.json({ message: 'Document upload recorded successfully' });
  } catch (error) {
    res.status(500).json({
      message: 'Error recording document upload',
      error: error.message
    });
  }
});

module.exports = router;
