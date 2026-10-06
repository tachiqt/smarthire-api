const express = require('express');
const router = express.Router();
const { body, validationResult } = require('express-validator');
const { auth, authorize } = require('../middleware/auth.middleware');
const CareerPath = require('../models/career-path.model');
const CareerGoal = require('../models/career-goal.model');
const User = require('../models/user.model');
const PdsExtractedData = require('../models/pdsExtractedData.model');
const Resume = require('../models/resume.model');
const { generateText, parseJsonFromModelText } = require('../utils/llmClient');
const {
  getEducationDegreeText,
  educationMatchesPrerequisite,
  formatEducationForPrompt,
  filterFalseEducationGaps,
  hasComputingRelatedEducation
} = require('../utils/educationMatch');
const { getCached, peekCached } = require('../utils/memoryCache');
const crypto = require('crypto');

/** Cache AI career paths per user+profile for 24h to avoid repeat OpenAI spend */
const CAREER_PATH_AI_TTL_MS = 24 * 60 * 60 * 1000;

function buildCareerPathCacheKey(userId, derived, query = {}) {
  const fingerprint = crypto
    .createHash('sha1')
    .update(
      JSON.stringify({
        skills: (derived.skills || []).slice(0, 20),
        years: derived.totalYears || 0,
        education: (derived.education || []).slice(0, 5).map(e => ({
          degree: e.degree || e.basicEducationDegreeCourse || e.course || ''
        })),
        titles: (derived.workExperience || []).slice(0, 5).map(
          w => w.positionTitle || w.title || w.position || ''
        )
      })
    )
    .digest('hex')
    .slice(0, 12);

  return [
    'career-ai',
    String(userId),
    fingerprint,
    String(query.category || 'all'),
    String(query.level || 'all'),
    String(query.limit || 3)
  ].join(':');
}

// Middleware for validation
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({ errors: errors.array() });
  }
  next();
};

// Get all career paths with AI-powered recommendations (authenticated)
router.get('/', [auth, authorize('applicant')], async (req, res) => {
  try {
    const {
      category,
      level,
      difficulty,
      limit = 3,
      page = 1,
      aiEnabled = true,
      refresh
    } = req.query;

    const forceRefresh =
      refresh === 'true' || refresh === '1' || refresh === true;

    const user = await User.findById(req.user._id);
    const pds = await PdsExtractedData.findOne({ userId: req.user._id }).sort({
      createdAt: -1
    });
    const resume = await Resume.findOne({ userId: req.user._id }).sort({
      createdAt: -1
    });

    const derived = buildApplicantProfileFromPdsAndResume({
      user,
      pds,
      resume
    });

    const useAi = aiEnabled === 'true' || aiEnabled === true;
    let careerPaths = [];
    let usedFallback = false;
    let fromCache = false;

    const cacheKey = buildCareerPathCacheKey(req.user._id, derived, {
      category,
      level,
      limit
    });

    if (useAi) {
      try {
        const existing = !forceRefresh ? peekCached(cacheKey) : null;
        if (existing) {
          careerPaths = existing.value;
          fromCache = true;
        } else {
          careerPaths = await getCached(
            cacheKey,
            CAREER_PATH_AI_TTL_MS,
            () =>
              generateCareerPathsWithAI(derived, {
                category,
                level,
                difficulty,
                limit: parseInt(limit, 10) || 3
              }),
            { force: forceRefresh }
          );
          fromCache = false;
        }
      } catch (aiError) {
        console.warn(
          'Career path AI unavailable, using personalized fallback:',
          aiError.message
        );
        // Do not poison the AI cache with fallbacks
        careerPaths = getPersonalizedFallbackPaths(derived);
        usedFallback = true;
      }
    } else {
      careerPaths = getPersonalizedFallbackPaths(derived);
      usedFallback = true;
    }

    if (!Array.isArray(careerPaths) || careerPaths.length === 0) {
      careerPaths = getPersonalizedFallbackPaths(derived);
      usedFallback = true;
    }

    const pathsWithScores = careerPaths.map(path => {
      const normalized = enrichCareerPathRoadmap(
        normalizeCareerPathForClient(path)
      );
      const matchScore = calculateCareerMatchScore(normalized, derived);
      return {
        ...normalized,
        matchScore,
        algorithmicScore: matchScore,
        aiScore: null,
        aiInsights: null,
        userProgress: 0,
        isRecommended: matchScore >= 70
      };
    });

    const sortedPaths = pathsWithScores.sort(
      (a, b) => b.matchScore - a.matchScore
    );
    const pageNum = parseInt(page, 10) || 1;
    const limitNum = parseInt(limit, 10) || 3;

    res.json({
      careerPaths: sortedPaths,
      totalPages: Math.max(1, Math.ceil(sortedPaths.length / limitNum)),
      currentPage: pageNum,
      total: sortedPaths.length,
      userProfile: {
        hasPds: !!pds,
        hasResume: !!resume,
        profileCompleteness: calculateProfileCompletenessFromDerived(derived),
        currentSkills: derived.skills?.slice(0, 10) || [],
        totalExperience: derived.totalYears || 0
      },
      aiEnabled: useAi && !usedFallback,
      usedFallback,
      fromCache,
      cacheTtlHours: CAREER_PATH_AI_TTL_MS / (60 * 60 * 1000)
    });
  } catch (error) {
    console.error('Error fetching career paths:', error);
    try {
      // Last-resort response so the UI never hard-fails
      const fallback = getBasicCareerPaths().map(path => {
        const normalized = enrichCareerPathRoadmap(
          normalizeCareerPathForClient(path)
        );
        return {
          ...normalized,
          matchScore: 60,
          algorithmicScore: 60,
          aiScore: null,
          aiInsights: null,
          userProgress: 0,
          isRecommended: false
        };
      });
      return res.status(200).json({
        careerPaths: fallback,
        totalPages: 1,
        currentPage: 1,
        total: fallback.length,
        userProfile: {
          hasPds: false,
          hasResume: false,
          profileCompleteness: 0,
          currentSkills: [],
          totalExperience: 0
        },
        aiEnabled: false,
        usedFallback: true,
        warning: 'Career paths loaded in fallback mode'
      });
    } catch (fallbackError) {
      res.status(500).json({
        message: 'Error fetching career paths',
        error: error.message
      });
    }
  }
});

// Get career goals (authenticated) - MUST be before /:id route
router.get('/goals', [auth, authorize('applicant')], async (req, res) => {
  try {
    const goals = await CareerGoal.find({ userId: req.user._id }).sort({
      createdAt: -1
    });

    res.json({ goals });
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching career goals',
      error: error.message
    });
  }
});

// Get career insights (authenticated) - MUST be before /:id route
router.get('/insights', [auth, authorize('applicant')], async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Generate personalized insights based on user profile
    const insights = generateCareerInsights(user);

    res.json({ insights });
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching career insights',
      error: error.message
    });
  }
});

// Get user's overall career progress (authenticated) - MUST be before /:id route
router.get('/progress', [auth, authorize('applicant')], async (req, res) => {
  try {
    const user = await User.findById(req.user._id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Calculate overall progress
    const activeCareerPaths = await CareerPath.find({
      _id: { $in: user.activeCareerPaths || [] }
    });

    const totalMilestones = activeCareerPaths.reduce(
      (total, path) => total + path.milestones.length,
      0
    );

    const completedMilestones = user.completedMilestones
      ? user.completedMilestones.length
      : 0;
    const overallProgress =
      totalMilestones > 0
        ? Math.round((completedMilestones / totalMilestones) * 100)
        : 0;

    res.json({
      overallProgress,
      activeCareerPaths: activeCareerPaths.length,
      totalMilestones,
      completedMilestones
    });
  } catch (error) {
    res.status(500).json({
      message: 'Error fetching career progress',
      error: error.message
    });
  }
});

// Get career path by ID (authenticated) - MUST be last among GET routes
router.get('/:id', [auth, authorize('applicant')], async (req, res) => {
  try {
    let careerPath = await CareerPath.findById(req.params.id);

    if (!careerPath) {
      return res.status(404).json({ message: 'Career path not found' });
    }

    // Expand sparse AI paths into a full roadmap (existing single-milestone records)
    if (!careerPath.milestones || careerPath.milestones.length < 4) {
      const enriched = enrichCareerPathRoadmap(careerPath.toObject());
      careerPath.milestones = enriched.milestones;
      careerPath.prerequisites =
        enriched.prerequisites?.length > 0
          ? enriched.prerequisites
          : careerPath.prerequisites;
      if (
        (!careerPath.careerProgression ||
          careerPath.careerProgression.length === 0) &&
        enriched.careerProgression
      ) {
        careerPath.careerProgression = enriched.careerProgression;
      }
      if (!careerPath.estimatedDuration || careerPath.estimatedDuration < 6) {
        careerPath.estimatedDuration = enriched.estimatedDuration || 18;
      }
      await careerPath.save();
    } else {
      // Refresh weak stop details (add Action checklists) without dropping IDs
      const defaults = buildDefaultMilestones(careerPath.toObject());
      let changed = false;
      careerPath.milestones.forEach((m, i) => {
        const def = defaults[i];
        if (!def) return;
        const res = Array.isArray(m.resources) ? m.resources : [];
        const hasActions = res.some(r =>
          String(r).toLowerCase().startsWith('action:')
        );
        if (!hasActions && def.resources?.length) {
          m.resources = def.resources;
          if (def.description) m.description = def.description;
          if (def.title) m.title = def.title;
          changed = true;
        }
      });
      if (changed) await careerPath.save();
    }

    const user = await User.findById(req.user._id);
    const userProgress = getUserProgress(careerPath, user);
    const matchScore = calculateMatchScore(careerPath, user);
    const pathId = String(careerPath._id);
    const hasStarted = !!(user?.activeCareerPaths || []).some(
      p => String(p) === pathId
    );
    const completed = user?.completedMilestones || [];

    const pathObj = careerPath.toObject();
    const roadmapMeta = enrichCareerPathRoadmap(pathObj);

    const milestones = (careerPath.milestones || []).map((m, index) => {
      const obj = typeof m.toObject === 'function' ? m.toObject() : { ...m };
      const mid = obj._id != null ? String(obj._id) : '';
      return {
        ...obj,
        stepNumber: index + 1,
        isCompleted: !!(mid && completed.some(c => String(c) === mid))
      };
    });

    const nextStep = milestones.find(m => !m.isCompleted) || null;

    res.json({
      ...pathObj,
      milestones,
      userProgress,
      matchScore,
      isRecommended: matchScore >= 80,
      hasStarted,
      isActiveForUser: hasStarted,
      experiencesNeeded: roadmapMeta.experiencesNeeded,
      gettingStarted: roadmapMeta.gettingStarted,
      nextStep,
      careerProgression:
        pathObj.careerProgression?.length > 0
          ? pathObj.careerProgression
          : roadmapMeta.careerProgression
    });
  } catch (error) {
    console.error('Error fetching career path:', error);
    res.status(500).json({
      message: 'Error fetching career path',
      error: error.message
    });
  }
});

// Start a career path (authenticated).
// Supports Mongo IDs and AI/basic generated ids via request body.path
router.post('/:id/start', [auth, authorize('applicant')], async (req, res) => {
  try {
    let careerPath = null;
    const id = req.params.id;
    const isGenerated =
      !id ||
      id.startsWith('generated_') ||
      id.startsWith('basic_') ||
      !/^[a-f\d]{24}$/i.test(id);

    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    if (!user.activeCareerPaths) {
      user.activeCareerPaths = [];
    }

    if (!isGenerated) {
      careerPath = await CareerPath.findById(id);
    }

    // Persist AI/basic paths; reuse an existing path with the same title for this user
    if (!careerPath) {
      const raw = req.body?.path || req.body?.careerPath || req.body;
      if (!raw || !raw.title) {
        return res.status(404).json({
          message:
            'Career path not found. Refresh the list and try Start again.'
        });
      }

      const existing = await CareerPath.findOne({
        title: raw.title,
        createdBy: req.user._id,
        isActive: true
      }).sort({ createdAt: -1 });

      careerPath =
        existing ||
        (await CareerPath.create(
          normalizeCareerPathForPersist(raw, req.user._id)
        ));
    }

    const pathIdStr = String(careerPath._id);
    const already = user.activeCareerPaths.some(p => String(p) === pathIdStr);

    if (!already) {
      user.activeCareerPaths.push(careerPath._id);
      await user.save();
    }

    // Idempotent: already started is still a success so Open Details / Continue works
    res.json({
      message: already
        ? 'Career path already started'
        : 'Career path started successfully',
      careerPath: careerPath.title,
      careerPathId: careerPath._id,
      userProgress: getUserProgress(careerPath, user),
      alreadyStarted: already
    });
  } catch (error) {
    console.error('Error starting career path:', error);
    res.status(500).json({
      message: 'Error starting career path',
      error: error.message
    });
  }
});

// Complete a milestone (authenticated)
router.post(
  '/milestones/:milestoneId/complete',
  [auth, authorize('applicant')],
  async (req, res) => {
    try {
      const user = await User.findById(req.user._id);

      if (!user) {
        return res.status(404).json({ message: 'User not found' });
      }

      // Find the milestone in user's completed milestones
      if (!user.completedMilestones) {
        user.completedMilestones = [];
      }

      // Check if milestone already completed
      if (user.completedMilestones.includes(req.params.milestoneId)) {
        return res.status(400).json({ message: 'Milestone already completed' });
      }

      // Add milestone to completed list
      user.completedMilestones.push(req.params.milestoneId);
      await user.save();

      res.json({
        message: 'Milestone completed successfully',
        milestoneId: req.params.milestoneId
      });
    } catch (error) {
      res.status(500).json({
        message: 'Error completing milestone',
        error: error.message
      });
    }
  }
);

// Create a new career goal (authenticated)
router.post(
  '/goals',
  [
    auth,
    authorize('applicant'),
    body('title').notEmpty().withMessage('Title is required'),
    body('description').notEmpty().withMessage('Description is required'),
    body('targetDate').isISO8601().withMessage('Valid target date is required'),
    validate
  ],
  async (req, res) => {
    try {
      const goalData = {
        ...req.body,
        userId: req.user._id,
        status: 'Planning',
        progress: 0
      };

      const goal = new CareerGoal(goalData);
      await goal.save();

      res.status(201).json(goal);
    } catch (error) {
      res.status(500).json({
        message: 'Error creating career goal',
        error: error.message
      });
    }
  }
);

// Update a career goal (authenticated)
router.put(
  '/goals/:id',
  [auth, authorize('applicant'), validate],
  async (req, res) => {
    try {
      const goal = await CareerGoal.findOne({
        _id: req.params.id,
        userId: req.user._id
      });

      if (!goal) {
        return res.status(404).json({ message: 'Career goal not found' });
      }

      Object.assign(goal, req.body);
      await goal.save();

      res.json(goal);
    } catch (error) {
      res.status(500).json({
        message: 'Error updating career goal',
        error: error.message
      });
    }
  }
);

// Delete a career goal (authenticated)
router.delete(
  '/goals/:id',
  [auth, authorize('applicant')],
  async (req, res) => {
    try {
      const goal = await CareerGoal.findOneAndDelete({
        _id: req.params.id,
        userId: req.user._id
      });

      if (!goal) {
        return res.status(404).json({ message: 'Career goal not found' });
      }

      res.json({ message: 'Career goal deleted successfully' });
    } catch (error) {
      res.status(500).json({
        message: 'Error deleting career goal',
        error: error.message
      });
    }
  }
);

// AI-powered career path generation using OpenAI
async function generateCareerPathsWithAI(applicant, options = {}) {
  try {
    // Prepare candidate profile data
    const candidateProfile = {
      skills: applicant.skills || [],
      education: applicant.education || [],
      workExperience: applicant.workExperience || [],
      totalYearsExperience: applicant.totalYears || 0,
      location: applicant.location || '',
      atsKeywords: applicant.atsKeywords || []
    };

    const prompt = `Generate ${
      options.limit || 3
    } personalized career paths for this Philippine jobseeker (PESO / SmartHire Hub).

## Candidate Profile
Skills: ${candidateProfile.skills.slice(0, 15).join(', ') || 'not listed'}
Experience: ${candidateProfile.totalYearsExperience} years
Education: ${formatEducationForPrompt(candidateProfile.education, 5)
      .map(e => e.degree)
      .filter(Boolean)
      .join(', ') || 'not listed'}
Recent roles: ${(candidateProfile.workExperience || [])
      .slice(0, 5)
      .map(w => w.positionTitle || w.title || w.position || '')
      .filter(Boolean)
      .join('; ') || 'not listed'}

IMPORTANT:
- BS Information Technology (BSIT) and similar computing degrees ARE valid Computer Science–related credentials.
- Each path MUST include 6–8 ordered milestones (step-by-step). First milestone must be what to do THIS week (where to start).
- Include prerequisites, experiences needed, certifications, related jobs, and skills.
- Milestone fields: title, description, type (skill|certification|experience|education), priority (High|Medium|Low), estimatedTime (number of weeks), resources (array of strings).
- Make paths practical for the Philippines job market (salaries in PHP monthly ranges via entry/mid/senior/executive).

**Return ONLY a JSON object:**
{
  "careerPaths": [
    {
      "_id": "generated_1",
      "title": "Software Developer",
      "description": "Build and maintain applications for companies or government offices.",
      "category": "Information Technology",
      "level": "Mid",
      "difficulty": "Medium",
      "prerequisites": ["BSIT or related degree", "Portfolio or relevant experience"],
      "skills": ["JavaScript", "Python", "React", "Node.js", "Git", "SQL"],
      "certifications": ["AWS Cloud Practitioner"],
      "averageSalary": { "entry": 25000, "mid": 45000, "senior": 80000, "executive": 120000 },
      "jobMarketDemand": "Very High",
      "growthPotential": "High",
      "relatedJobs": ["Computer Programmer", "Full Stack Developer", "Web Developer"],
      "milestones": [
        {
          "title": "Step 1 — Assess starting point",
          "description": "Update resume/PDS and list skill gaps",
          "type": "education",
          "priority": "High",
          "estimatedTime": 2,
          "resources": ["SmartHire Hub profile"]
        }
      ]
    }
  ]
}`;

    const { text } = await generateText(prompt, { json: true });
    console.log('Raw OpenAI career paths response:', text);

    let careerPaths;
    try {
      const parsed = parseJsonFromModelText(text);
      careerPaths = Array.isArray(parsed)
        ? parsed
        : parsed.careerPaths || parsed.paths || getBasicCareerPaths();
    } catch (parseError) {
      console.error('Error parsing OpenAI career paths JSON:', parseError);
      console.log('Raw response that failed to parse:', text);
      careerPaths = getBasicCareerPaths();
    }

    return careerPaths.map(p => enrichCareerPathRoadmap(p));
  } catch (error) {
    console.error('Error generating career paths with AI:', error);
    // Fallback to basic career paths if AI fails
    return getBasicCareerPaths();
  }
}

// Fallback basic career paths when AI is not available
function getPersonalizedFallbackPaths(derived = {}) {
  const skills = (derived.skills || []).map(s => String(s).toLowerCase());
  const titles = (derived.workExperience || [])
    .map(w =>
      String(w.positionTitle || w.title || w.position || '').toLowerCase()
    )
    .join(' ');
  const blob = `${skills.join(' ')} ${titles}`;
  const isSoftware =
    /program|develop|software|javascript|python|react|node|IT|information technology|bsit|coder/.test(
      blob
    ) || skills.length === 0;

  const years = Number(derived.totalYears) || 0;
  const level =
    years >= 5 ? 'Senior' : years >= 2 ? 'Mid' : years > 0 ? 'Junior' : 'Entry';
  // Map Junior to Mid for schema enum
  const schemaLevel = level === 'Junior' ? 'Mid' : level === 'Entry' ? 'Entry' : level;

  const base = getBasicCareerPaths();
  if (!isSoftware) return base;

  const softwareFocus = enrichCareerPathRoadmap({
    _id: 'basic_software_1',
    title:
      schemaLevel === 'Senior'
        ? 'Senior Software Developer'
        : 'Software Developer',
    description:
      'Build and maintain applications using modern web and software stacks — aligned with your IT/programming background.',
    category: 'Information Technology',
    level: schemaLevel === 'Entry' ? 'Entry' : schemaLevel,
    difficulty: schemaLevel === 'Senior' ? 'Hard' : 'Medium',
    prerequisites: [
      'BS Information Technology, Computer Science, or related field',
      years > 0
        ? `${Math.max(1, Math.round(years))} year(s) programming or project experience`
        : 'Portfolio projects or internship experience'
    ],
    skills: [
      ...new Set([
        ...skills
          .map(s => s)
          .filter(Boolean)
          .slice(0, 6)
          .map(s => s.replace(/\b\w/g, c => c.toUpperCase())),
        'JavaScript',
        'Python',
        'React',
        'Node.js',
        'Git',
        'SQL'
      ])
    ].slice(0, 8),
    certifications: ['AWS Cloud Practitioner', 'Meta Front-End Developer'],
    averageSalary: { min: 35000, max: 110000, currency: 'PHP' },
    jobMarketDemand: 'Very High',
    growthPotential: 75,
    relatedJobs: [
      'Computer Programmer',
      'Full Stack Developer',
      'Web Developer',
      'Software Engineer'
    ],
    milestones: [],
    isActive: true,
    createdAt: new Date().toISOString()
  });

  const fullstack = enrichCareerPathRoadmap({
    _id: 'basic_software_2',
    title: 'Full Stack Developer',
    description:
      'Deliver front-end and back-end features end-to-end for web products.',
    category: 'Information Technology',
    level: 'Mid',
    difficulty: 'Medium',
    prerequisites: [
      'BSIT or related degree',
      'Comfortable with HTML/CSS/JS and one backend stack'
    ],
    skills: ['JavaScript', 'React', 'Node.js', 'SQL', 'Git', 'REST APIs'],
    certifications: ['AWS Cloud Practitioner'],
    averageSalary: { min: 40000, max: 120000, currency: 'PHP' },
    jobMarketDemand: 'Very High',
    growthPotential: 80,
    relatedJobs: ['Software Developer', 'Backend Developer', 'Frontend Developer'],
    milestones: [],
    isActive: true,
    createdAt: new Date().toISOString()
  });

  const mobileOrAi = enrichCareerPathRoadmap({
    _id: 'basic_software_3',
    title: /ai|ml|machine|nlp/.test(blob)
      ? 'AI / ML Engineer Path'
      : 'Mobile Developer',
    description: /ai|ml|machine|nlp/.test(blob)
      ? 'Apply AI/ML skills to products — from models to practical demos and APIs.'
      : 'Build Android/iOS or cross-platform apps with a solid programming foundation.',
    category: 'Information Technology',
    level: 'Mid',
    difficulty: 'Hard',
    prerequisites: ['Programming fundamentals', 'BSIT or related preferred'],
    skills: /ai|ml|machine|nlp/.test(blob)
      ? ['Python', 'Machine Learning', 'NLP', 'APIs', 'Git']
      : ['JavaScript', 'React Native', 'Mobile UI', 'Git', 'APIs'],
    certifications: /ai|ml|machine|nlp/.test(blob)
      ? ['Google Data Analytics', 'AWS Cloud Practitioner']
      : ['Meta Front-End Developer'],
    averageSalary: { min: 40000, max: 130000, currency: 'PHP' },
    jobMarketDemand: 'High',
    growthPotential: 78,
    relatedJobs: /ai|ml|machine|nlp/.test(blob)
      ? ['AI Engineer', 'Data Scientist', 'Software Developer']
      : ['Android Developer', 'iOS Developer', 'Software Developer'],
    milestones: [],
    isActive: true,
    createdAt: new Date().toISOString()
  });

  return [softwareFocus, fullstack, mobileOrAi];
}

function getBasicCareerPaths() {
  return [
    enrichCareerPathRoadmap({
      _id: 'basic_1',
      title: 'Software Developer',
      description:
        'Develop and maintain software applications using modern programming languages and frameworks.',
      category: 'Information Technology',
      level: 'Mid',
      estimatedDuration: 18,
      difficulty: 'Medium',
      prerequisites: [
        "Bachelor's degree in Information Technology, Computer Science, or related field",
        '1–2 years coding experience or strong portfolio'
      ],
      skills: ['JavaScript', 'Python', 'React', 'Node.js', 'Git', 'SQL'],
      certifications: ['AWS Certified Cloud Practitioner', 'Meta Front-End Developer'],
      averageSalary: { min: 60000, max: 120000, currency: 'PHP' },
      jobMarketDemand: 'High',
      growthPotential: 70,
      relatedJobs: [
        'Full Stack Developer',
        'Frontend Developer',
        'Backend Developer'
      ],
      milestones: [],
      isActive: true,
      createdAt: new Date().toISOString()
    }),
    enrichCareerPathRoadmap({
      _id: 'basic_2',
      title: 'Data Analyst',
      description:
        'Analyze data to help organizations make informed business decisions.',
      category: 'Data Science',
      level: 'Entry',
      estimatedDuration: 12,
      difficulty: 'Easy',
      prerequisites: [
        "Bachelor's degree in IT, Statistics, Mathematics, or related field"
      ],
      skills: ['SQL', 'Python', 'Excel', 'Tableau', 'Statistics'],
      certifications: ['Google Data Analytics Certificate'],
      averageSalary: { min: 50000, max: 95000, currency: 'PHP' },
      jobMarketDemand: 'High',
      growthPotential: 55,
      relatedJobs: ['Business Analyst', 'Data Scientist', 'Research Analyst'],
      milestones: [],
      isActive: true,
      createdAt: new Date().toISOString()
    })
  ];
}

/**
 * Build a complete, actionable roadmap when AI returns sparse milestones.
 */
function buildDefaultMilestones(path = {}) {
  const title = String(path.title || 'this role').toLowerCase();
  const level = path.level || 'Mid';
  const skills = Array.isArray(path.skills) ? path.skills.filter(Boolean) : [];
  const skillFocus =
    skills.slice(0, 4).join(', ') || 'core tools for this field';
  const isSoftware =
    /software|developer|programmer|engineer|fullstack|full-stack|frontend|backend|it |web|mobile|devops/.test(
      title
    ) || path.category === 'Information Technology';
  const isData =
    /data|analyst|scientist|bi |business intelligence/.test(title) ||
    path.category === 'Data Science';

  if (isSoftware) {
    return [
      {
        title: 'Step 1 — Assess your starting point',
        description:
          'Know exactly where you are before you learn more. List your languages, frameworks, and projects; pick 2–3 gaps vs this role; refresh your PDS/resume with BSIT and programming experience.',
        type: 'education',
        priority: 'High',
        estimatedTime: 2,
        phase: 'Foundation',
        resources: [
          'Action: Open SmartHire profile / PDS and confirm education is listed',
          'Action: Write a 1-page skill inventory (have vs need)',
          'Action: Update GitHub About + pin 2 best repos',
          'Resume / PDS on SmartHire Hub',
          'GitHub profile'
        ]
      },
      {
        title: 'Step 2 — Strengthen core programming',
        description: `Build daily coding habits with ${skillFocus}. Aim for consistent practice and small public commits employers can verify.`,
        type: 'skill',
        priority: 'High',
        estimatedTime: 8,
        phase: 'Foundation',
        resources: [
          'Action: Code at least 5 days/week for 45–60 minutes',
          'Action: Finish 1 guided mini-app this month',
          'Action: Push solutions/notes to a public GitHub repo',
          'freeCodeCamp',
          'MDN / official docs',
          'LeetCode easy–medium'
        ]
      },
      {
        title: 'Step 3 — Build 2 portfolio projects',
        description:
          'Ship proof of skill: one substantial (or full-stack) project and one focused specialty project (API, mobile, or automation), each with a clear README and demo.',
        type: 'experience',
        priority: 'High',
        estimatedTime: 10,
        phase: 'Build & Prove',
        resources: [
          'Action: Define project specs and user stories',
          'Action: Deploy a live demo link',
          'Action: Add README screenshots + your exact role',
          'GitHub',
          'Vercel / Render'
        ]
      },
      {
        title: 'Step 4 — Gain real-world experience',
        description:
          level === 'Entry'
            ? 'Get workplace exposure via internship, freelance, volunteer systems work, or open source so your resume shows real delivery.'
            : 'Target Computer Programmer / Software Developer work. Showcase freelance, OJT, and production contributions on applications.',
        type: 'experience',
        priority: 'High',
        estimatedTime: 12,
        phase: 'Build & Prove',
        resources: [
          'Action: Apply to 5 relevant openings this week',
          'Action: Log every project with impact (what you built / fixed)',
          'SmartHire Hub job listings',
          'LinkedIn',
          'PESO openings'
        ]
      },
      {
        title: 'Step 5 — Earn a relevant certification',
        description:
          'Add one credential employers recognize (cloud, frontend, or Python) and put it on SmartHire + LinkedIn.',
        type: 'certification',
        priority: 'Medium',
        estimatedTime: 6,
        phase: 'Credentials',
        resources: [
          'Action: Pick one cert and set a finish date',
          'Action: Upload certificate to SmartHire profile',
          ...(Array.isArray(path.certifications)
            ? path.certifications
            : ['AWS Cloud Practitioner'])
        ]
      },
      {
        title: 'Step 6 — Master collaboration tools',
        description:
          'Work like a product team: Git branching, PRs, code review, Agile basics, and clear technical communication for interviews.',
        type: 'skill',
        priority: 'Medium',
        estimatedTime: 4,
        phase: 'Credentials',
        resources: [
          'Action: Practice PR workflow on a portfolio repo',
          'Action: Write a short “design decision” note for one feature',
          'GitHub Flow',
          'Atlassian Agile guides'
        ]
      },
      {
        title: 'Step 7 — Apply and interview for target roles',
        description: `Convert preparation into interviews. Apply weekly to ${
          (path.relatedJobs || []).slice(0, 3).join(', ') ||
          'Software Developer / Programmer'
        } roles and rehearse coding + communication.`,
        type: 'experience',
        priority: 'High',
        estimatedTime: 8,
        phase: 'Land the role',
        resources: [
          'Action: Submit applications with tailored resume bullets',
          'Action: Do 2 mock interviews (friend or recording)',
          'SmartHire Hub Success Prediction',
          'Interview practice'
        ]
      },
      {
        title: 'Step 8 — Grow into the next level',
        description:
          level === 'Senior' || level === 'Executive'
            ? 'Operate as a senior: lead features, mentor others, own architecture, and track measurable impact.'
            : 'After you land a role, own a module, learn testing/CI, and set a 12–24 month plan toward Senior.',
        type: 'experience',
        priority: 'Medium',
        estimatedTime: 16,
        phase: 'Land the role',
        resources: [
          'Action: Set quarterly growth goals with your lead/mentor',
          'Action: Document one shipped improvement with metrics',
          'Tech lead playbooks',
          'Mentorship'
        ]
      }
    ];
  }

  if (isData) {
    return [
      {
        title: 'Step 1 — Map your data skills',
        description:
          'Inventory Excel/Sheets, SQL, Python/R, and visualization tools you already know. Note gaps vs this Data Analyst path.',
        type: 'education',
        priority: 'High',
        estimatedTime: 2,
        resources: []
      },
      {
        title: 'Step 2 — Learn SQL and Excel deeply',
        description:
          'Practice joins, window functions, pivots, and clean datasets. Build 2 analysis notebooks or workbooks.',
        type: 'skill',
        priority: 'High',
        estimatedTime: 8,
        resources: ['Mode SQL tutorials', 'Excel for Analysis']
      },
      {
        title: 'Step 3 — Visualization portfolio',
        description:
          'Create dashboards in Tableau, Power BI, or Looker Studio with clear business questions and insights.',
        type: 'experience',
        priority: 'High',
        estimatedTime: 8,
        resources: ['Tableau Public', 'Power BI Desktop']
      },
      {
        title: 'Step 4 — Python for analytics',
        description:
          'Use pandas for cleaning/analysis and share one end-to-end project on GitHub.',
        type: 'skill',
        priority: 'Medium',
        estimatedTime: 8,
        resources: ['Kaggle Learn', 'pandas docs']
      },
      {
        title: 'Step 5 — Certification',
        description:
          'Complete Google Data Analytics or equivalent and add it to your profile.',
        type: 'certification',
        priority: 'Medium',
        estimatedTime: 6,
        resources: path.certifications || ['Google Data Analytics']
      },
      {
        title: 'Step 6 — Apply for analyst roles',
        description:
          'Target Data Analyst / Business Analyst roles. Prepare case-study interviews with charts and recommendations.',
        type: 'experience',
        priority: 'High',
        estimatedTime: 8,
        resources: ['SmartHire Hub jobs']
      }
    ];
  }

  return [
    {
      title: 'Step 1 — Clarify your starting point',
      description: `Review education, skills, and experience for ${
        path.title || 'this career'
      }. List gaps against the prerequisites.`,
      type: 'education',
      priority: 'High',
      estimatedTime: 2,
      resources: []
    },
    {
      title: 'Step 2 — Build foundational skills',
      description: `Study and practice: ${skillFocus}.`,
      type: 'skill',
      priority: 'High',
      estimatedTime: 8,
      resources: []
    },
    {
      title: 'Step 3 — Get hands-on experience',
      description:
        'Complete internships, freelance, volunteer, or workplace projects you can show on your resume.',
      type: 'experience',
      priority: 'High',
      estimatedTime: 12,
      resources: ['SmartHire Hub']
    },
    {
      title: 'Step 4 — Earn a certification',
      description: 'Complete one credential that employers recognize for this field.',
      type: 'certification',
      priority: 'Medium',
      estimatedTime: 6,
      resources: path.certifications || []
    },
    {
      title: 'Step 5 — Apply for roles',
      description: `Apply to ${(path.relatedJobs || []).slice(0, 3).join(', ') || path.title || 'related'} openings and track interviews.`,
      type: 'experience',
      priority: 'High',
      estimatedTime: 8,
      resources: []
    },
    {
      title: 'Step 6 — Advance your career',
      description:
        'After you land a role, set a 12-month growth plan toward the next level.',
      type: 'experience',
      priority: 'Medium',
      estimatedTime: 12,
      resources: []
    }
  ];
}

function buildExperiencesNeeded(path = {}) {
  const level = path.level || 'Mid';
  const title = String(path.title || 'target role');
  const byLevel = {
    Entry: [
      `Internship, OJT, or campus projects related to ${title}`,
      'Personal portfolio or GitHub with at least 1–2 demos',
      'Basic tools practice (Office, Git, or domain software)'
    ],
    Mid: [
      `1–3 years experience (or strong project proof) toward ${title}`,
      'Ownership of a feature, module, or recurring deliverable',
      'Collaboration experience (team, clients, or stakeholders)'
    ],
    Senior: [
      `3–5+ years relevant experience for ${title}`,
      'Evidence of mentoring, code/design review, or leading delivery',
      'Complex project ownership and measurable impact'
    ],
    Executive: [
      'Leadership of teams or multi-project portfolios',
      'Strategy, budgeting, or stakeholder management experience',
      'Track record of organizational outcomes'
    ]
  };
  return byLevel[level] || byLevel.Mid;
}

function buildGettingStarted(path = {}) {
  const firstSkill = (path.skills || [])[0] || 'core skills';
  return {
    summary: `Start here: confirm your education and experience on SmartHire, then begin Step 1 of the roadmap while practicing ${firstSkill}.`,
    firstActions: [
      'Update your PDS/resume so education (e.g. BSIT) and work history are complete',
      'Open Step 1 in the roadmap and mark it Done when finished',
      'Apply to matching jobs on SmartHire Hub while you progress'
    ]
  };
}

function enrichCareerPathRoadmap(path = {}) {
  const normalized = { ...path };
  const existing = Array.isArray(normalized.milestones)
    ? normalized.milestones
    : [];
  if (existing.length < 4) {
    normalized.milestones = buildDefaultMilestones(normalized);
  } else {
    normalized.milestones = existing.map((m, i) => ({
      ...m,
      title: m.title || `Step ${i + 1}`,
      description: m.description || m.title || 'Career milestone',
      type: ['skill', 'certification', 'experience', 'education'].includes(
        m.type
      )
        ? m.type
        : 'skill',
      priority: ['High', 'Medium', 'Low'].includes(m.priority)
        ? m.priority
        : i < 3
          ? 'High'
          : 'Medium',
      estimatedTime:
        typeof m.estimatedTime === 'number'
          ? m.estimatedTime
          : Number(String(m.estimatedTime || '').match(/\d+/)?.[0] || 8),
      resources: Array.isArray(m.resources) ? m.resources : []
    }));
  }

  if (
    !Array.isArray(normalized.prerequisites) ||
    normalized.prerequisites.length === 0
  ) {
    normalized.prerequisites = [
      'Relevant education or equivalent experience',
      'Demonstrable skills for this role'
    ];
  }

  normalized.experiencesNeeded = buildExperiencesNeeded(normalized);
  normalized.gettingStarted = buildGettingStarted(normalized);
  normalized.estimatedDuration =
    estimateDurationMonths(normalized) || normalized.estimatedDuration || 18;

  if (
    !Array.isArray(normalized.careerProgression) ||
    normalized.careerProgression.length === 0
  ) {
    const t = normalized.title || 'Professional';
    normalized.careerProgression = [
      {
        title: `Junior / Entry ${t}`,
        description: 'Learn fundamentals and contribute to team deliverables',
        requirements: ['Foundation skills', 'Mentored projects']
      },
      {
        title: t,
        description: 'Independent delivery on core responsibilities',
        requirements: normalized.skills?.slice(0, 3) || []
      },
      {
        title: `Senior ${t}`,
        description: 'Lead workstreams and mentor others',
        requirements: ['Depth in stack', 'Communication', 'Ownership']
      }
    ];
  }

  return normalized;
}

function mapCategory(category) {
  const allowed = [
    'Information Technology',
    'Data Science',
    'Marketing',
    'Finance',
    'Healthcare',
    'Education',
    'Engineering',
    'Design',
    'Sales',
    'Human Resources',
    'Operations',
    'Consulting'
  ];
  if (allowed.includes(category)) return category;
  const t = String(category || '').toLowerCase();
  if (t.includes('tech') || t.includes('software') || t.includes('it'))
    return 'Information Technology';
  if (t.includes('data') || t.includes('analytics')) return 'Data Science';
  if (t.includes('market')) return 'Marketing';
  if (t.includes('financ') || t.includes('account')) return 'Finance';
  if (t.includes('health') || t.includes('medical')) return 'Healthcare';
  if (t.includes('educat')) return 'Education';
  if (t.includes('engineer')) return 'Engineering';
  if (t.includes('design') || t.includes('ux') || t.includes('ui'))
    return 'Design';
  if (t.includes('sales')) return 'Sales';
  if (t.includes('human') || t.includes('hr')) return 'Human Resources';
  if (t.includes('operat')) return 'Operations';
  if (t.includes('consult')) return 'Consulting';
  return 'Information Technology';
}

function mapDifficulty(difficulty) {
  const t = String(difficulty || '').toLowerCase();
  if (t === 'easy' || t === 'low') return 'Easy';
  if (t === 'hard' || t === 'difficult') return 'Hard';
  if (t === 'expert') return 'Expert';
  return 'Medium';
}

function mapGrowthPotential(value) {
  if (typeof value === 'number' && !Number.isNaN(value)) return value;
  const t = String(value || '').toLowerCase();
  if (t.includes('very')) return 85;
  if (t === 'high') return 70;
  if (t === 'medium' || t === 'moderate') return 50;
  if (t === 'low') return 30;
  return 50;
}

function normalizeSalary(salary, level = 'Mid') {
  if (!salary || typeof salary !== 'object') {
    return { min: 0, max: 0, currency: 'PHP' };
  }
  if (salary.min != null || salary.max != null) {
    return {
      min: Number(salary.min) || 0,
      max: Number(salary.max) || Number(salary.min) || 0,
      currency: salary.currency || 'PHP'
    };
  }
  const entry = Number(salary.entry) || 0;
  const mid = Number(salary.mid) || entry;
  const senior = Number(salary.senior) || mid;
  const executive = Number(salary.executive) || senior;
  const byLevel = { Entry: entry, Mid: mid, Senior: senior, Executive: executive };
  const center = byLevel[level] || mid || entry;
  return {
    min: Math.round(center * 0.85) || entry || mid,
    max: Math.round(center * 1.25) || senior || mid,
    currency: salary.currency || 'PHP'
  };
}

function estimateDurationMonths(path) {
  if (typeof path.estimatedDuration === 'number' && path.estimatedDuration > 0) {
    return path.estimatedDuration;
  }
  const milestones = Array.isArray(path.milestones) ? path.milestones : [];
  const weeks = milestones.reduce((sum, m) => {
    if (typeof m.estimatedTime === 'number') return sum + m.estimatedTime;
    const str = String(m.estimatedTime || '');
    const nums = str.match(/\d+/g);
    if (!nums) return sum + 8;
    return sum + Number(nums[nums.length - 1] || 8);
  }, 0);
  if (weeks > 0) return Math.max(3, Math.round(weeks / 4));
  const levelDefault = { Entry: 12, Mid: 18, Senior: 24, Executive: 30 };
  return levelDefault[path.level] || 18;
}

function normalizeCareerPathForClient(path) {
  const level = ['Entry', 'Mid', 'Senior', 'Executive'].includes(path.level)
    ? path.level
    : 'Mid';
  const averageSalary = normalizeSalary(path.averageSalary, level);
  const estimatedDuration = estimateDurationMonths(path);
  return {
    ...path,
    category: mapCategory(path.category),
    level,
    difficulty: mapDifficulty(path.difficulty),
    growthPotential: mapGrowthPotential(path.growthPotential),
    estimatedDuration,
    averageSalary,
    skills: Array.isArray(path.skills) ? path.skills : [],
    milestones: Array.isArray(path.milestones) ? path.milestones : [],
    jobMarketDemand: ['Low', 'Medium', 'High', 'Very High'].includes(
      path.jobMarketDemand
    )
      ? path.jobMarketDemand
      : 'Medium'
  };
}

function normalizeCareerPathForPersist(path, userId) {
  const enriched = enrichCareerPathRoadmap(
    normalizeCareerPathForClient(path)
  );
  const milestones = (enriched.milestones || []).map(m => ({
    title: m.title || 'Milestone',
    description: m.description || m.title || 'Career milestone',
    type: ['skill', 'certification', 'experience', 'education'].includes(m.type)
      ? m.type
      : 'skill',
    priority: ['High', 'Medium', 'Low'].includes(m.priority)
      ? m.priority
      : 'Medium',
    estimatedTime:
      typeof m.estimatedTime === 'number'
        ? m.estimatedTime
        : Number(String(m.estimatedTime || '').match(/\d+/)?.[0] || 8),
    resources: Array.isArray(m.resources) ? m.resources : []
  }));

  return {
    title: enriched.title,
    description: enriched.description || enriched.title,
    category: enriched.category,
    level: enriched.level,
    estimatedDuration: enriched.estimatedDuration || 18,
    difficulty: enriched.difficulty,
    prerequisites: enriched.prerequisites || [],
    skills: enriched.skills || [],
    certifications: enriched.certifications || [],
    averageSalary: {
      min: enriched.averageSalary?.min || 30000,
      max:
        enriched.averageSalary?.max ||
        enriched.averageSalary?.min ||
        60000,
      currency: enriched.averageSalary?.currency || 'PHP'
    },
    jobMarketDemand: enriched.jobMarketDemand,
    growthPotential:
      typeof enriched.growthPotential === 'number'
        ? enriched.growthPotential
        : 50,
    relatedJobs: enriched.relatedJobs || [],
    careerProgression: enriched.careerProgression || [],
    milestones,
    tags: [
      ...(Array.isArray(enriched.tags) ? enriched.tags : []),
      ...(enriched.experiencesNeeded || []).slice(0, 3)
    ].slice(0, 12),
    isActive: true,
    createdBy: userId
  };
}

// Helper function to calculate match score
function calculateMatchScore(careerPath, user) {
  let score = 0;
  let factors = 0;

  // Skills match (40% weight)
  if (careerPath.skills && user.skills) {
    factors += 1;
    const requiredSkills = careerPath.skills.map(s => s.toLowerCase());
    const userSkills = user.skills.map(s => s.toLowerCase());
    const matchedSkills = requiredSkills.filter(skill =>
      userSkills.some(
        userSkill => userSkill.includes(skill) || skill.includes(userSkill)
      )
    );
    score += (matchedSkills.length / requiredSkills.length) * 40;
  }

  // Education match (25% weight)
  if (careerPath.prerequisites && user.education) {
    factors += 1;
    const hasEducationMatch = user.education.some(edu =>
      careerPath.prerequisites.some(prereq =>
        educationMatchesPrerequisite([edu], prereq)
      )
    );
    if (hasEducationMatch) {
      score += 25;
    }
  }

  // Experience match (20% weight)
  if (careerPath.level && user.experience) {
    factors += 1;
    const userExpLevel = user.experience.length;
    const requiredLevel =
      careerPath.level === 'Entry'
        ? 0
        : careerPath.level === 'Mid'
        ? 2
        : careerPath.level === 'Senior'
        ? 5
        : 8;

    if (userExpLevel >= requiredLevel) {
      score += 20;
    } else if (userExpLevel > 0) {
      score += (userExpLevel / requiredLevel) * 20;
    }
  }

  // Interest/preference match (15% weight)
  if (user.preferences && user.preferences.careerInterests) {
    factors += 1;
    const hasInterestMatch = user.preferences.careerInterests.includes(
      careerPath.category
    );
    if (hasInterestMatch) {
      score += 15;
    }
  }

  return Math.round(score);
}

// Helper function to get user progress for a career path
function getUserProgress(careerPath, user) {
  const idStr = careerPath?._id != null ? String(careerPath._id) : '';

  // AI/basic generated ids (not yet persisted) have no tracked progress
  if (
    !idStr ||
    idStr.startsWith('generated_') ||
    idStr.startsWith('basic_')
  ) {
    return 0;
  }

  const active = user?.activeCareerPaths || [];
  const isActive = active.some(p => String(p) === idStr);
  if (!isActive) {
    return 0;
  }

  const milestones = Array.isArray(careerPath.milestones)
    ? careerPath.milestones
    : [];
  const totalMilestones = milestones.length;
  const completed = user?.completedMilestones || [];
  const completedMilestones = milestones.filter(milestone => {
    const mid = milestone?._id != null ? String(milestone._id) : '';
    return mid && completed.some(c => String(c) === mid);
  }).length;

  return totalMilestones > 0
    ? Math.round((completedMilestones / totalMilestones) * 100)
    : 0;
}

// Helper function to generate career insights
function generateCareerInsights(user) {
  const insights = [];

  // Skill gap analysis
  if (user.skills && user.skills.length < 5) {
    insights.push({
      type: 'skill_gap',
      title: 'Skill Development Opportunity',
      description:
        'Consider expanding your skill set to increase career opportunities.',
      impact: 'High',
      actionable: true,
      recommendation:
        'Focus on learning in-demand skills like cloud computing, AI/ML, or data analysis.'
    });
  }

  // Market trend insights
  insights.push({
    type: 'market_trend',
    title: 'Remote Work Opportunities',
    description:
      'Remote work opportunities have increased significantly in your field.',
    impact: 'Medium',
    actionable: true,
    recommendation:
      'Consider highlighting remote work experience and skills in your profile.'
  });

  // Salary insights
  if (user.experience && user.experience.length >= 3) {
    insights.push({
      type: 'salary_insight',
      title: 'Senior Level Opportunities',
      description:
        'With your experience level, you may be ready for senior positions.',
      impact: 'High',
      actionable: true,
      recommendation:
        'Look for senior-level positions that match your experience and skills.'
    });
  }

  // Growth opportunities
  insights.push({
    type: 'growth_opportunity',
    title: 'Certification Benefits',
    description:
      'Industry certifications can significantly boost your career prospects.',
    impact: 'Medium',
    actionable: true,
    recommendation: 'Consider pursuing relevant certifications in your field.'
  });

  return insights;
}

// Helper function to build applicant profile from PDS + Resume (same as job routes)
function buildApplicantProfileFromPdsAndResume({ user, pds, resume }) {
  const p = pds?.data || {};
  const r = resume?.resumeData || {};

  // Extract skills from multiple sources
  const pdsSkills =
    (p.skills && Array.isArray(p.skills) ? p.skills : []) ||
    (p.personalInformation?.skills ? p.personalInformation.skills : []);
  const resumeCore = Array.isArray(r.coreCompetencies)
    ? r.coreCompetencies
    : [];
  const resumeTech = r.technicalSkills
    ? Object.values(r.technicalSkills).flat().filter(Boolean)
    : [];

  const skills = [...new Set([...pdsSkills, ...resumeCore, ...resumeTech])].map(
    s => String(s).toLowerCase()
  );

  // Extract education (prefer resume, fallback to PDS)
  const education =
    Array.isArray(r.education) && r.education.length
      ? r.education
      : Array.isArray(p.educationalBackground) && p.educationalBackground.length
        ? p.educationalBackground
        : Array.isArray(p.education)
          ? p.education
          : [];

  // Extract work experience (prefer resume, fallback to PDS)
  const workExperience =
    Array.isArray(r.workExperience) && r.workExperience.length
      ? r.workExperience
      : Array.isArray(p.workExperience)
      ? p.workExperience
      : [];

  // Calculate total years of experience
  const totalYears = estimateYearsFromExperience(workExperience);

  // Extract location (prefer resume, fallback to PDS, then user)
  const location =
    r.personalInfo?.address ||
    p.personalInformation?.address ||
    user.location ||
    '';

  const employmentPreference = user.preferences?.employmentType || null;
  const atsKeywords = r.atsOptimization?.industryKeywords || [];

  return {
    skills,
    education,
    workExperience,
    totalYears,
    location,
    employmentPreference,
    atsKeywords
  };
}

// Helper function to estimate years from work experience
function estimateYearsFromExperience(workExperience) {
  try {
    return Number(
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
    );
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

// Enhanced career match scoring using derived profile
function calculateCareerMatchScore(careerPath, applicant) {
  let score = 0;

  // Skills match (40% weight)
  if (careerPath.skills?.length && applicant.skills?.length) {
    const required = careerPath.skills.map(s => s.toLowerCase());
    const userSkills = new Set(applicant.skills);
    const matched = required.filter(
      s =>
        userSkills.has(s) ||
        [...userSkills].some(u => u.includes(s) || s.includes(u))
    );
    score += Math.min(40, (matched.length / required.length) * 40);
  }

  // Experience level match (25% weight)
  if (careerPath.level && applicant.totalYears) {
    const levelScores = {
      Entry:
        applicant.totalYears <= 2
          ? 25
          : Math.max(15, 25 - (applicant.totalYears - 2) * 2),
      Mid:
        applicant.totalYears >= 2 && applicant.totalYears <= 5
          ? 25
          : Math.max(10, 25 - Math.abs(applicant.totalYears - 3.5) * 3),
      Senior:
        applicant.totalYears >= 5 && applicant.totalYears <= 10
          ? 25
          : Math.max(10, 25 - Math.abs(applicant.totalYears - 7.5) * 2),
      Executive:
        applicant.totalYears >= 10
          ? 25
          : Math.max(5, (applicant.totalYears / 10) * 25)
    };
    score += levelScores[careerPath.level] || 0;
  }

  // Education match (20% weight)
  if (careerPath.prerequisites?.length && applicant.education?.length) {
    const hasEducationMatch = careerPath.prerequisites.some(req =>
      educationMatchesPrerequisite(applicant.education, req)
    );
    if (hasEducationMatch) score += 20;
  }

  // ATS keywords match (10% weight)
  if (applicant.atsKeywords?.length && careerPath.description) {
    const description = careerPath.description.toLowerCase();
    const matchedKw = applicant.atsKeywords.filter(k =>
      description.includes(String(k).toLowerCase())
    );
    score += Math.min(10, matchedKw.length);
  }

  // Market demand bonus (5% weight)
  const demandBonus = {
    Low: 1,
    Medium: 2,
    High: 4,
    'Very High': 5
  };
  score += demandBonus[careerPath.jobMarketDemand] || 0;

  return Math.round(score);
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

// AI-powered career insights using OpenAI
async function generateAICareerInsights(careerPath, applicant) {
  try {
    // Prepare candidate profile data
    const candidateProfile = {
      skills: applicant.skills || [],
      education: applicant.education || [],
      workExperience: applicant.workExperience || [],
      totalYearsExperience: applicant.totalYears || 0,
      location: applicant.location || '',
      atsKeywords: applicant.atsKeywords || []
    };

    // Prepare career path data
    const careerData = {
      title: careerPath.title,
      description: careerPath.description,
      category: careerPath.category,
      level: careerPath.level,
      difficulty: careerPath.difficulty,
      prerequisites: careerPath.prerequisites || [],
      skills: careerPath.skills || [],
      certifications: careerPath.certifications || [],
      averageSalary: careerPath.averageSalary || {},
      jobMarketDemand: careerPath.jobMarketDemand,
      growthPotential: careerPath.growthPotential,
      relatedJobs: careerPath.relatedJobs || [],
      milestones: careerPath.milestones || []
    };

    const prompt = `Analyze candidate fit for career path: ${careerPath.title}

Candidate: ${candidateProfile.skills.slice(0, 5).join(', ')} | ${
      candidateProfile.totalYearsExperience
    } years exp
Career: ${careerPath.skills.slice(0, 5).join(', ')} | ${careerPath.level} level

**Return ONLY JSON:**
{
  "score": 78,
  "reasons": ["Strong technical skills match", "Experience level aligns"],
  "skillGaps": ["Cloud computing", "DevOps"],
  "learningRecommendations": ["Complete AWS certification", "Learn Kubernetes"],
  "careerProgression": ["Senior Developer", "Tech Lead", "Architect"],
  "strengths": ["Programming experience", "Problem-solving"],
  "concerns": ["May need modern tech updates"],
  "marketInsights": {
    "demand": "Very High",
    "salaryRange": "Competitive",
    "growthTrend": "Positive",
    "remoteOpportunities": "Excellent"
  }
}`;

    const { text } = await generateText(prompt, { json: true });
    console.log('Raw OpenAI career insights response:', text);

    let insightsResult;
    try {
      insightsResult = parseJsonFromModelText(text);
    } catch (parseError) {
      console.error('Error parsing OpenAI career insights JSON:', parseError);
      console.log('Raw response that failed to parse:', text);

      // Fallback: try to extract score from text if JSON parsing fails
      const scoreMatch = text.match(/"score":\s*(\d+)/);

      insightsResult = {
        score: scoreMatch ? parseInt(scoreMatch[1]) : 50,
        reasons: ['AI career analysis completed'],
        skillGaps: [],
        learningRecommendations: [],
        careerProgression: [],
        strengths: [],
        concerns: [],
        marketInsights: {
          demand: 'Medium',
          salaryRange: 'Competitive',
          growthTrend: 'Stable',
          remoteOpportunities: 'Good'
        }
      };
    }

    insightsResult.concerns = filterFalseEducationGaps(
      insightsResult.concerns || [],
      applicant.education || []
    );
    insightsResult.skillGaps = filterFalseEducationGaps(
      insightsResult.skillGaps || [],
      applicant.education || []
    );
    if (
      hasComputingRelatedEducation(applicant.education || []) &&
      Array.isArray(insightsResult.strengths) &&
      !insightsResult.strengths.some(s =>
        /information technology|bsit|degree|education/i.test(s)
      )
    ) {
      const deg = formatEducationForPrompt(applicant.education || [], 1)[0]
        ?.degree;
      if (deg) insightsResult.strengths.unshift(`Holds ${deg}`);
    }

    return insightsResult;
  } catch (error) {
    console.error('Error in AI career insights:', error);
    // Fallback to basic insights if AI fails
    return {
      score: 50,
      reasons: ['AI analysis unavailable'],
      skillGaps: [],
      learningRecommendations: [],
      careerProgression: [],
      strengths: [],
      concerns: [],
      marketInsights: {
        demand: 'Medium',
        salaryRange: 'Competitive',
        growthTrend: 'Stable',
        remoteOpportunities: 'Good'
      }
    };
  }
}

module.exports = router;
