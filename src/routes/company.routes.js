const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const Company = require('../models/company.model');
const Job = require('../models/job.model');
const User = require('../models/user.model');
const {
  normalizeEmailAddress,
  gmailCanonical,
  findUserByEmail
} = require('../utils/emailAddress');
const multer = require('multer');
const path = require('path');
const fs = require('fs');

const hashToken = token =>
  crypto.createHash('sha256').update(token).digest('hex');
const {
  persistMulterFileToR2,
  resolveStoredUrl,
  deleteStoredFile,
  isR2Key
} = require('../utils/r2Storage');
const {
  createImageFileFilter,
  isAllowedImageFile,
  normalizeImageUpload
} = require('../utils/imageUpload');

const DEFAULT_EMPLOYER_PASSWORD =
  process.env.DEFAULT_EMPLOYER_PASSWORD || 'Employer@123';

function splitContactName(companyName = '') {
  const cleaned = String(companyName).trim() || 'Employer';
  const parts = cleaned.split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || 'Employer',
    lastName: parts.slice(1).join(' ') || 'Account'
  };
}

// Configure multer for company logo upload
const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/company-logos/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'logo-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 5 * 1024 * 1024
  },
  fileFilter: createImageFileFilter()
});

// Configure multer for verification documents
const documentStorage = multer.diskStorage({
  destination: (req, file, cb) => {
    const uploadDir = 'uploads/verification-documents/';
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
    cb(null, 'doc-' + uniqueSuffix + path.extname(file.originalname));
  }
});

const uploadDocument = multer({
  storage: documentStorage,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB limit
  },
  fileFilter: (req, file, cb) => {
    const allowedDocTypes = [
      'application/pdf',
      'application/msword',
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ];
    if (allowedDocTypes.includes(file.mimetype) || isAllowedImageFile(file)) {
      cb(null, true);
    } else {
      cb(
        new Error(
          'Invalid file type. Allowed: PDF, DOC, DOCX, JPEG, PNG, GIF, WebP, BMP, TIFF, HEIC, HEIF, AVIF.'
        )
      );
    }
  }
});

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Get all companies (public)
router.get('/', async (req, res) => {
  try {
    const {
      search,
      industry,
      isGovernment,
      isVerified,
      location,
      hiring,
      allowsRemote,
      page = 1,
      limit = 10,
      sort = '-createdAt'
    } = req.query;

    const pageNum = Math.max(1, parseInt(page, 10) || 1);
    const limitNum = Math.min(100, Math.max(1, parseInt(limit, 10) || 10));

    // Aggregate active jobs once, then map onto companies (avoid N+1)
    const jobStats = await Job.aggregate([
      { $match: { status: 'active' } },
      {
        $group: {
          _id: '$companyId',
          jobCount: { $sum: 1 },
          remoteCount: {
            $sum: { $cond: [{ $eq: ['$allowsRemote', true] }, 1, 0] }
          }
        }
      }
    ]);

    const statsMap = new Map();
    for (const row of jobStats) {
      if (!row._id) continue;
      statsMap.set(row._id.toString(), {
        jobCount: row.jobCount,
        allowsRemote: row.remoteCount > 0,
        isHiring: row.jobCount > 0
      });
    }

    const query = {};
    const andClauses = [];

    if (industry) {
      query.industry = new RegExp(String(industry), 'i');
    }

    if (isGovernment === 'true' || isGovernment === '1') {
      query.isGovernment = true;
    } else if (isGovernment === 'false' || isGovernment === '0') {
      query.isGovernment = false;
    }

    if (isVerified === 'true' || isVerified === '1') {
      query.isVerified = true;
    } else if (isVerified === 'false' || isVerified === '0') {
      query.isVerified = false;
    }

    if (location) {
      const locRegex = new RegExp(String(location), 'i');
      andClauses.push({
        $or: [
          { 'address.city': locRegex },
          { 'address.province': locRegex }
        ]
      });
    }

    if (search) {
      const searchRegex = new RegExp(String(search), 'i');
      andClauses.push({
        $or: [
          { name: searchRegex },
          { description: searchRegex },
          { industry: searchRegex }
        ]
      });
    }

    const needsHiring =
      hiring === 'true' || hiring === '1';
    const needsRemote =
      allowsRemote === 'true' || allowsRemote === '1';

    if (needsHiring || needsRemote) {
      let eligibleIds = [...statsMap.entries()];
      if (needsHiring) {
        eligibleIds = eligibleIds.filter(([, s]) => s.isHiring);
      }
      if (needsRemote) {
        eligibleIds = eligibleIds.filter(([, s]) => s.allowsRemote);
      }
      const companyIds = eligibleIds.map(([id]) => id);
      if (companyIds.length === 0) {
        const industries = await Company.distinct('industry', {
          industry: { $nin: [null, ''] }
        });
        return res.json({
          companies: [],
          total: 0,
          totalPages: 0,
          currentPage: pageNum,
          industries: industries.filter(Boolean).sort((a, b) => a.localeCompare(b))
        });
      }
      query._id = { $in: companyIds };
    }

    if (andClauses.length) {
      query.$and = andClauses;
    }

    let sortObj = { createdAt: -1 };
    if (sort) {
      const sortStr = String(sort);
      if (sortStr.startsWith('-')) {
        sortObj = { [sortStr.slice(1)]: -1 };
      } else {
        sortObj = { [sortStr]: 1 };
      }
    }

    const [companies, total, industries] = await Promise.all([
      Company.find(query)
        .sort(sortObj)
        .skip((pageNum - 1) * limitNum)
        .limit(limitNum)
        .lean(),
      Company.countDocuments(query),
      Company.distinct('industry', { industry: { $nin: [null, ''] } })
    ]);

    const enriched = companies.map(company => {
      const stats = statsMap.get(company._id.toString()) || {
        jobCount: 0,
        allowsRemote: false,
        isHiring: false
      };
      return {
        ...company,
        jobCount: stats.jobCount,
        allowsRemote: stats.allowsRemote,
        isHiring: stats.isHiring
      };
    });

    res.json({
      companies: enriched,
      total,
      totalPages: Math.ceil(total / limitNum) || 0,
      currentPage: pageNum,
      industries: industries.filter(Boolean).sort((a, b) => a.localeCompare(b))
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching companies', error: error.message });
  }
});

// Get company managed by current employer (auth)
// MUST be before /:id
router.get(
  '/mine',
  [auth, authorize('employer', 'admin')],
  async (req, res) => {
    try {
      const company = await Company.findOne({ adminId: req.user._id });

      if (!company) {
        return res.status(404).json({ message: 'No company found for this user' });
      }

      res.json(company);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error fetching company', error: error.message });
    }
  }
);

// Get company by ID (public)
router.get('/:id', async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    res.json(company);
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching company', error: error.message });
  }
});

// Create new company (admin only)
// When contactEmail is provided, also create/link an employer login with a default password.
// New employers start unverified: we email a verification link so they can login / link Google.
router.post(
  '/',
  [
    auth,
    authorize('admin')
    // body('name').notEmpty(),
    // body('industry').notEmpty(),
    // validate
  ],
  async (req, res) => {
    try {
      const contactEmail = normalizeEmailAddress(req.body.contactEmail);

      let employerUser = null;
      let createdEmployer = false;
      let defaultPassword = null;

      if (contactEmail) {
        employerUser = await findUserByEmail(User, contactEmail);
        if (employerUser && employerUser.role !== 'employer') {
          return res.status(400).json({
            message: `Email ${contactEmail} is already registered as ${employerUser.role}. Use a different contact email for the employer account.`
          });
        }

        if (!employerUser) {
          const { firstName, lastName } = splitContactName(req.body.name);
          defaultPassword = DEFAULT_EMPLOYER_PASSWORD;
          employerUser = new User({
            email: contactEmail,
            emailCanonical: gmailCanonical(contactEmail),
            password: defaultPassword,
            role: 'employer',
            firstName,
            lastName,
            phoneNumber: req.body.contactPhone || undefined,
            isVerified: false,
            isActive: true,
            authProvider: 'local'
          });
          await employerUser.save();
          createdEmployer = true;
        }
      }

      const company = new Company({
        ...req.body,
        contactEmail: contactEmail || req.body.contactEmail,
        adminId: employerUser ? employerUser._id : req.user._id
      });

      await company.save();

      const payload =
        typeof company.toObject === 'function' ? company.toObject() : { ...company };
      if (createdEmployer) {
        payload.employerAccount = {
          email: contactEmail,
          defaultPassword,
          created: true,
          requiresVerification: true
        };

        const emailService = require('../services/email.service');
        const { getClientUrl } = require('../utils/getClientUrl');

        // 1) Email verification — required before password login
        try {
          const verificationToken = crypto.randomBytes(32).toString('hex');
          employerUser.emailVerificationToken = hashToken(verificationToken);
          employerUser.emailVerificationExpires = new Date(
            Date.now() + 24 * 60 * 60 * 1000
          );
          await employerUser.save();

          const verifyResult = await emailService.sendEmailVerification(
            contactEmail,
            employerUser.firstName,
            verificationToken,
            getClientUrl()
          );
          payload.employerAccount.verificationEmailSent = Boolean(
            verifyResult?.success
          );
          if (!verifyResult?.success) {
            payload.employerAccount.verificationEmailError =
              verifyResult?.error || 'send failed';
            console.error(
              'Employer verification email failed:',
              verifyResult?.error
            );
          }
        } catch (verifyErr) {
          payload.employerAccount.verificationEmailSent = false;
          payload.employerAccount.verificationEmailError = verifyErr.message;
          console.error(
            'Employer verification email error:',
            verifyErr.message
          );
        }

        // 2) Credentials email with default password (login after verify; can also link Google)
        try {
          const emailResult = await emailService.sendEmployerCredentials(
            contactEmail,
            {
              firstName: employerUser.firstName,
              companyName: company.name,
              temporaryPassword: defaultPassword,
              loginUrl: `${getClientUrl()}/login`
            }
          );
          payload.employerAccount.emailSent = Boolean(emailResult?.success);
          if (!emailResult?.success) {
            payload.employerAccount.emailError = emailResult?.error || 'send failed';
            console.error(
              'Employer credentials email failed:',
              emailResult?.error
            );
          }
        } catch (emailErr) {
          payload.employerAccount.emailSent = false;
          payload.employerAccount.emailError = emailErr.message;
          console.error('Employer credentials email error:', emailErr.message);
        }
      } else if (employerUser) {
        payload.employerAccount = {
          email: contactEmail,
          created: false,
          message:
            'Existing employer account linked. Password was not changed.'
        };
      }

      res.status(201).json(payload);
    } catch (error) {
      console.log({ error });
      res
        .status(500)
        .json({ message: 'Error creating company', error: error.message });
    }
  }
);

// Update company (admin/company admin only)
router.put(
  '/:id',
  [auth, authorize('admin', 'employer'), validate],
  async (req, res) => {
    try {
      const company = await Company.findById(req.params.id);

      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      // Check if user has permission to update this company
      if (
        req.user.role === 'employer' &&
        company.adminId.toString() !== req.user._id.toString()
      ) {
        return res
          .status(403)
          .json({ message: 'Not authorized to update this company' });
      }

      Object.assign(company, req.body);
      await company.save();

      res.json(company);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error updating company', error: error.message });
    }
  }
);

// Upload company logo (admin/company admin only)
router.post(
  '/:id/logo',
  [
    auth,
    authorize('admin', 'employer'),
    upload.single('logo'),
    normalizeImageUpload(),
    persistMulterFileToR2('company-logos')
  ],
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
      }

      const company = await Company.findById(req.params.id);

      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      // Check if user has permission to update this company
      if (
        req.user.role === 'employer' &&
        company.adminId.toString() !== req.user._id.toString()
      ) {
        return res
          .status(403)
          .json({ message: 'Not authorized to update this company' });
      }

      // Delete old logo if exists
      if (company.logo) {
        await deleteStoredFile(company.logo);
      }

      company.logo = resolveStoredUrl(req.file);
      await company.save();

      res.json(company);
    } catch (error) {
      res
        .status(500)
        .json({ message: 'Error uploading logo', error: error.message });
    }
  }
);

// Delete company (admin only)
router.delete('/:id', [auth, authorize('admin')], async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    // Delete company logo if exists
    if (company.logo) {
      const fs = require('fs');
      const logoPath = path.join(__dirname, '../../', company.logo);
      if (fs.existsSync(logoPath)) {
        fs.unlinkSync(logoPath);
      }
    }

    await Company.findByIdAndDelete(req.params.id);
    res.json({ message: 'Company deleted successfully' });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error deleting company', error: error.message });
  }
});

// Get company jobs (public)
router.get('/:id/jobs', async (req, res) => {
  try {
    const { status = 'active', page = 1, limit = 10 } = req.query;

    const query = {
      companyId: req.params.id,
      status,
      expiryDate: { $gt: new Date() }
    };

    const jobs = await Job.find(query)
      .sort('-postedDate')
      .skip((page - 1) * limit)
      .limit(parseInt(limit))
      .populate('categoryId', 'name');

    const total = await Job.countDocuments(query);

    res.json({
      jobs,
      totalPages: Math.ceil(total / limit),
      currentPage: page,
      total
    });
  } catch (error) {
    res
      .status(500)
      .json({ message: 'Error fetching company jobs', error: error.message });
  }
});

// Update company scoring configuration
router.put(
  '/:id/scoring-config',
  [auth, authorize('admin')],
  async (req, res) => {
    try {
      const { scoringConfig } = req.body;

      const company = await Company.findByIdAndUpdate(
        req.params.id,
        { scoringConfig },
        { new: true }
      );

      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      res.json({
        success: true,
        message: 'Scoring configuration updated successfully',
        company
      });
    } catch (error) {
      res.status(500).json({
        message: 'Error updating scoring configuration',
        error: error.message
      });
    }
  }
);

// Delete company scoring configuration (use system default)
router.delete(
  '/:id/scoring-config',
  [auth, authorize('admin')],
  async (req, res) => {
    try {
      const company = await Company.findById(req.params.id);

      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      // Check if company has a custom scoring config
      const hadCustomConfig = !!company.scoringConfig;

      // Remove scoring config (if it exists)
      company.scoringConfig = undefined;
      await company.save();

      res.json({
        success: true,
        message: hadCustomConfig 
          ? 'Scoring configuration removed. Company will use system default.'
          : 'Company is already using system default.',
        company,
        hadCustomConfig
      });
    } catch (error) {
      res.status(500).json({
        message: 'Error removing scoring configuration',
        error: error.message
      });
    }
  }
);

// Upload verification document
router.post(
  '/upload-verification-document',
  [
    auth,
    authorize('admin'),
    uploadDocument.single('document'),
    persistMulterFileToR2('verification-documents')
  ],
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ message: 'No file uploaded' });
      }

      const stored = resolveStoredUrl(req.file);
      const fileUrl =
        stored && (isR2Key(stored) || /^https?:\/\//i.test(stored))
          ? stored
          : `/uploads/verification-documents/${req.file.filename}`;

      res.json({
        success: true,
        message: 'Document uploaded successfully',
        url: fileUrl,
        filename: req.file.filename,
        originalName: req.file.originalname,
        size: req.file.size
      });
    } catch (error) {
      res.status(500).json({
        message: 'Error uploading document',
        error: error.message
      });
    }
  }
);

// Get company scoring configuration (authenticated company owner or admin)
router.get('/:id/scoring-config', auth, async (req, res) => {
  try {
    const company = await Company.findById(req.params.id);

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    if (req.user.role !== 'admin') {
      const ownsCompany =
        company.adminId &&
        company.adminId.toString() === req.user._id.toString();
      if (!ownsCompany) {
        return res.status(403).json({
          message: 'Not authorized to view this scoring configuration'
        });
      }
    }

    const {
      DEFAULT_SCORING_CONFIG
    } = require('../config/defaultScoring.config');

    console.log('📊 Company has scoringConfig:', !!company.scoringConfig);
    console.log('📋 DEFAULT_SCORING_CONFIG keys:', Object.keys(DEFAULT_SCORING_CONFIG));
    console.log('📋 DEFAULT education sample:', DEFAULT_SCORING_CONFIG.education);

    // Merge company config with defaults to ensure all fields are present
    // This handles incomplete configs from the database
    let scoringConfig;
    if (company.scoringConfig) {
      console.log('🔄 Merging with database config...');
      console.log('🗃️ DB config keys:', Object.keys(company.scoringConfig));
      console.log('🗃️ DB education sample:', company.scoringConfig.education);
      
      // Merge each criterion with defaults to fill in missing fields
      // Filter out undefined/null/empty values from DB config to prevent overriding defaults
      scoringConfig = {};
      Object.keys(DEFAULT_SCORING_CONFIG).forEach(key => {
        const dbCriterion = company.scoringConfig[key] || {};
        const defaultCriterion = DEFAULT_SCORING_CONFIG[key];
        
        // Clean DB values - remove undefined/null/empty arrays
        const cleanDbCriterion = {};
        Object.keys(dbCriterion).forEach(field => {
          const value = dbCriterion[field];
          
          // Skip if undefined or null
          if (value === undefined || value === null) {
            return;
          }
          
          // Skip if empty array (especially for subCriteria)
          if (Array.isArray(value) && value.length === 0) {
            return;
          }
          
          // Keep the value
          cleanDbCriterion[field] = value;
        });
        
        // Merge: defaults + cleaned DB values
        scoringConfig[key] = {
          ...defaultCriterion,
          ...cleanDbCriterion
        };
      });
      console.log('✅ Merged education sample:', scoringConfig.education);
    } else {
      console.log('📋 Using DEFAULT_SCORING_CONFIG (no custom config)');
      scoringConfig = DEFAULT_SCORING_CONFIG;
    }

    console.log('📤 Sending scoringConfig with keys:', Object.keys(scoringConfig));

    res.json({
      success: true,
      scoringConfig,
      hasCustomConfig: !!company.scoringConfig
    });
  } catch (error) {
    console.error('❌ Error in scoring-config endpoint:', error);
    res.status(500).json({
      message: 'Error fetching scoring configuration',
      error: error.message
    });
  }
});

// Fix/cleanup incomplete scoring configurations
router.post('/fix-scoring-configs', [auth, authorize('admin')], async (req, res) => {
  try {
    const { DEFAULT_SCORING_CONFIG } = require('../config/defaultScoring.config');
    
    // Find all companies with incomplete scoring configs
    const companies = await Company.find({ scoringConfig: { $ne: null } });
    let fixedCount = 0;

    for (const company of companies) {
      let needsUpdate = false;
      const mergedConfig = {};

      // Check and merge each criterion
      Object.keys(DEFAULT_SCORING_CONFIG).forEach(key => {
        const dbCriterion = company.scoringConfig[key] || {};
        const defaultCriterion = DEFAULT_SCORING_CONFIG[key];

        // Check if any required field is missing, undefined, or if subCriteria is empty
        if (!dbCriterion.label || !dbCriterion.hasOwnProperty('maxPoints') || 
            !dbCriterion.hasOwnProperty('weight') || !dbCriterion.hasOwnProperty('enabled') ||
            dbCriterion.label === undefined || dbCriterion.maxPoints === undefined ||
            (Array.isArray(dbCriterion.subCriteria) && dbCriterion.subCriteria.length === 0)) {
          needsUpdate = true;
        }

        // Clean DB values - remove undefined/null/empty arrays
        const cleanDbCriterion = {};
        Object.keys(dbCriterion).forEach(field => {
          const value = dbCriterion[field];
          
          // Skip if undefined or null
          if (value === undefined || value === null) {
            return;
          }
          
          // Skip if empty array (especially for subCriteria)
          if (Array.isArray(value) && value.length === 0) {
            return;
          }
          
          // Keep the value
          cleanDbCriterion[field] = value;
        });

        // Merge with defaults
        mergedConfig[key] = {
          ...defaultCriterion,
          ...cleanDbCriterion
        };
      });

      // Update if needed
      if (needsUpdate) {
        company.scoringConfig = mergedConfig;
        await company.save();
        fixedCount++;
      }
    }

    res.json({
      success: true,
      message: `Fixed ${fixedCount} incomplete scoring configurations`,
      fixedCount,
      totalChecked: companies.length
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error fixing scoring configurations',
      error: error.message
    });
  }
});

// Update company verification status
router.put('/:id/verify', [auth, authorize('admin')], async (req, res) => {
  try {
    const { isVerified, verificationNotes } = req.body;

    const company = await Company.findByIdAndUpdate(
      req.params.id,
      {
        isVerified,
        verificationNotes,
        verificationDate: isVerified ? new Date() : null
      },
      { new: true }
    );

    if (!company) {
      return res.status(404).json({ message: 'Company not found' });
    }

    res.json({
      success: true,
      message: `Company ${isVerified ? 'verified' : 'unverified'} successfully`,
      company
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error updating verification status',
      error: error.message
    });
  }
});

// Admin: reset employer password for a company.
// - Google-linked + verified + has email → send password-reset link
// - No associated email OR unverified account → restore default password
// - Local verified account → admin-provided password (emailed when possible)
router.post(
  '/:id/reset-password',
  [
    auth,
    authorize('admin'),
    body('password')
      .optional({ values: 'falsy' })
      .isString()
      .isLength({ min: 8 })
      .withMessage('Password must be at least 8 characters'),
    validate
  ],
  async (req, res) => {
    try {
      const company = await Company.findById(req.params.id);
      if (!company) {
        return res.status(404).json({ message: 'Company not found' });
      }

      let employer = null;
      if (company.adminId) {
        employer = await User.findById(company.adminId);
      }
      if (!employer && company.contactEmail) {
        employer = await findUserByEmail(
          User,
          normalizeEmailAddress(company.contactEmail)
        );
      }

      if (!employer || employer.role !== 'employer') {
        return res.status(404).json({
          message:
            'No employer account is linked to this company. Add a contact email or link an employer first.'
        });
      }

      const emailService = require('../services/email.service');
      const { getClientUrl } = require('../utils/getClientUrl');
      const hasEmail = Boolean(employer.email);
      const isGoogleLinked = Boolean(employer.googleId);
      const isAccountVerified = Boolean(employer.isVerified);

      // Verified Google-linked account with email → send reset link (do not change password here)
      if (isGoogleLinked && isAccountVerified && hasEmail) {
        const resetToken = crypto.randomBytes(32).toString('hex');
        employer.passwordResetToken = hashToken(resetToken);
        employer.passwordResetExpires = new Date(Date.now() + 60 * 60 * 1000);
        await employer.save();

        const emailResult = await emailService.sendPasswordReset(
          employer.email,
          resetToken,
          getClientUrl()
        );

        return res.json({
          success: true,
          method: 'email_reset',
          email: employer.email,
          googleLinked: true,
          emailSent: Boolean(emailResult?.success),
          emailError: emailResult?.success
            ? undefined
            : emailResult?.error || 'send failed',
          message: emailResult?.success
            ? `Password reset link sent to ${employer.email} (Google-linked account).`
            : `Reset token created but email failed to send to ${employer.email}.`
        });
      }

      // No email, or unverified (including Google not fully usable yet) → keep default password
      const useDefaultPassword = !hasEmail || !isAccountVerified;
      const password = useDefaultPassword
        ? DEFAULT_EMPLOYER_PASSWORD
        : typeof req.body.password === 'string'
          ? req.body.password.trim()
          : '';

      if (!useDefaultPassword && (!password || password.length < 8)) {
        return res.status(400).json({
          message:
            'Password is required and must be at least 8 characters for verified local accounts.'
        });
      }

      employer.password = password;
      employer.passwordResetToken = undefined;
      employer.passwordResetExpires = undefined;
      if (!employer.authProvider && !isGoogleLinked) {
        employer.authProvider = 'local';
      }
      await employer.save();

      let emailSent = false;
      let emailError;
      if (hasEmail) {
        try {
          const emailResult = await emailService.sendEmployerCredentials(
            employer.email,
            {
              firstName: employer.firstName,
              companyName: company.name,
              temporaryPassword: password,
              loginUrl: `${getClientUrl()}/login`
            }
          );
          emailSent = Boolean(emailResult?.success);
          if (!emailResult?.success) {
            emailError = emailResult?.error || 'send failed';
          }
        } catch (emailErr) {
          emailError = emailErr.message;
        }
      }

      const method = useDefaultPassword ? 'default_password' : 'admin_set';
      const reason = !hasEmail
        ? 'no_email'
        : !isAccountVerified
          ? 'unverified'
          : undefined;

      return res.json({
        success: true,
        method,
        reason,
        email: employer.email || null,
        googleLinked: isGoogleLinked,
        defaultPassword: useDefaultPassword ? password : undefined,
        emailSent,
        emailError,
        message: useDefaultPassword
          ? !hasEmail
            ? `No associated email — password restored to default (${DEFAULT_EMPLOYER_PASSWORD}).`
            : `Unverified account — password restored to default (${DEFAULT_EMPLOYER_PASSWORD}).${
                emailSent ? ' Credentials emailed.' : ''
              }`
          : emailSent
            ? `Password updated and credentials emailed to ${employer.email}.`
            : `Password updated for ${employer.email}.${
                emailError ? ` Credentials email failed (${emailError}).` : ''
              }`
      });
    } catch (error) {
      console.error('Error resetting employer password:', error);
      res.status(500).json({
        message: 'Error resetting employer password',
        error: error.message
      });
    }
  }
);

module.exports = router;
