const User = require('../models/user.model');
const Job = require('../models/job.model');
const Document = require('../models/document.model');
const PdsExtractedData = require('../models/pdsExtractedData.model');
const Resume = require('../models/resume.model');
require('../models/company.model');
const {
  generateText,
  parseJsonFromModelText
} = require('../utils/llmClient');
const {
  getEducationDegreeText,
  hasComputingRelatedEducation,
  isComputingRelatedDegree,
  filterFalseEducationGaps,
  formatEducationForPrompt
} = require('../utils/educationMatch');
const { getCached, peekCached } = require('../utils/memoryCache');
const { mapRankingScoreToMatchPayload } = require('../utils/successPredictionBreakdown');
const {
  detectDomains: detectCareerDomains,
  areCareerDomainsAligned,
  getJobPostingText: getJobPostingTextShared
} = require('../utils/jobDomainMatch');
const crypto = require('crypto');

/** Cache full success-prediction payload (scores + AI) for 6 hours */
const SUCCESS_PRED_TTL_MS = 6 * 60 * 60 * 1000;

/** Skill / tech synonyms so related terms still count as a match. */
const SKILL_SYNONYMS = {
  javascript: ['js', 'ecmascript', 'node', 'nodejs', 'node.js'],
  typescript: ['ts'],
  python: ['py', 'django', 'flask', 'fastapi'],
  java: ['spring', 'jvm'],
  react: ['reactjs', 'react.js', 'nextjs', 'next.js'],
  angular: ['angularjs'],
  vue: ['vuejs', 'vue.js', 'nuxt'],
  'node.js': ['nodejs', 'node', 'express'],
  sql: ['mysql', 'postgresql', 'postgres', 'mssql', 'oracle', 'sqlite'],
  nosql: ['mongodb', 'mongo', 'cassandra', 'redis'],
  html: ['html5'],
  css: ['css3', 'sass', 'scss', 'tailwind'],
  mobile: ['android', 'ios', 'flutter', 'react native', 'kotlin', 'swift'],
  ai: [
    'artificial intelligence',
    'machine learning',
    'ml',
    'deep learning',
    'nlp',
    'llm',
    'generative ai'
  ],
  programming: [
    'coding',
    'software development',
    'software engineering',
    'computer programming',
    'developer',
    'programmer'
  ],
  'information technology': [
    'it',
    'ict',
    'computer science',
    'bsit',
    'bscs',
    'information systems'
  ]
};

class JobMatcher {
  constructor() {
    this.weights = {
      education: 0.18,
      experience: 0.34,
      skills: 0.34,
      eligibility: 0.14
    };
    this.profileCache = new Map();
  }

  toStringList(value) {
    if (!value) return [];
    if (Array.isArray(value)) {
      return value
        .map(v => {
          if (typeof v === 'string') return v;
          if (v && typeof v === 'object') {
            return (
              v.name ||
              v.skill ||
              v.title ||
              v.eligibility ||
              v.careerService ||
              v.careerServiceOrEligibility ||
              v.career_service ||
              ''
            );
          }
          return String(v || '');
        })
        .map(s => s.trim())
        .filter(Boolean);
    }
    if (typeof value === 'string') {
      return value
        .split(/[,;\n|/]+/)
        .map(s => s.trim())
        .filter(Boolean);
    }
    return [];
  }

  normalizeText(value) {
    return String(value || '')
      .toLowerCase()
      .replace(/[_/]+/g, ' ')
      .replace(/[^a-z0-9+#. ]+/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  tokenize(text) {
    return this.normalizeText(text)
      .split(/\s+/)
      .filter(t => t.length > 2);
  }

  /**
   * Parse PDS/resume dates: year-only ("2024"), MM/YYYY, ISO, Present.
   */
  parseFlexibleDate(raw, { endOfYear = false } = {}) {
    if (raw == null || raw === '') return null;
    const s = String(raw).trim();
    const lower = s.toLowerCase();
    if (
      !s ||
      lower === 'present' ||
      lower === 'current' ||
      lower === 'ongoing' ||
      lower === 'now' ||
      lower === 'n/a'
    ) {
      return endOfYear ? new Date() : null;
    }

    if (/^\d{4}$/.test(s)) {
      const year = Number(s);
      return endOfYear
        ? new Date(year, 11, 31)
        : new Date(year, 0, 1);
    }

    const mmyyyy = s.match(/^(\d{1,2})[\/\-](\d{4})$/);
    if (mmyyyy) {
      const month = Number(mmyyyy[1]) - 1;
      const year = Number(mmyyyy[2]);
      return endOfYear
        ? new Date(year, month + 1, 0)
        : new Date(year, month, 1);
    }

    const d = new Date(s);
    if (!Number.isNaN(d.getTime())) return d;
    return null;
  }

  getExperienceDateRange(exp) {
    const startRaw =
      exp.startDate ||
      exp.from ||
      exp.inclusiveDatesFrom ||
      exp.inclusive_dates?.from ||
      exp.inclusiveDates?.from ||
      exp.periodOfAttendance?.from ||
      exp.period_attendance?.from;

    const endRaw =
      exp.endDate ||
      exp.to ||
      exp.inclusiveDatesTo ||
      exp.dateTo ||
      exp.inclusive_dates?.to ||
      exp.inclusiveDates?.to ||
      exp.periodOfAttendance?.to ||
      exp.period_attendance?.to;

    const status = String(
      exp.statusOfAppointment || exp.status_of_appointment || ''
    ).toLowerCase();
    const isCurrent =
      exp.isCurrentPosition ||
      status === 'ongoing' ||
      !endRaw ||
      ['present', 'current', 'ongoing', 'now'].includes(
        String(endRaw).toLowerCase()
      );

    const startDate = this.parseFlexibleDate(startRaw, { endOfYear: false });
    const endDate = isCurrent
      ? new Date()
      : this.parseFlexibleDate(endRaw, { endOfYear: true }) || new Date();

    return { startDate, endDate, isCurrent };
  }

  yearsBetween(startDate, endDate) {
    if (!startDate || !endDate || Number.isNaN(startDate.getTime())) return 0;
    const ms = endDate.getTime() - startDate.getTime();
    const years = ms / (1000 * 60 * 60 * 24 * 365.25);
    // Same-year roles (internships) still count as partial experience
    if (years <= 0) return 0.25;
    return years;
  }

  getPositionTitle(exp) {
    return (
      exp.positionTitle ||
      exp.position_title ||
      exp.title ||
      exp.position ||
      exp.jobTitle ||
      exp.role ||
      ''
    );
  }

  /**
   * Whole-word / phrase match so "encoding" does not count as "coding".
   */
  textHasKeyword(text, keyword) {
    const hay = this.normalizeText(text);
    const needle = this.normalizeText(keyword);
    if (!hay || !needle) return false;
    if (needle.includes(' ')) return hay.includes(needle);
    const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(hay);
  }

  detectDomains(text) {
    return detectCareerDomains(text);
  }

  expandSkillTerms(skill) {
    const base = this.normalizeText(skill);
    const terms = new Set([base]);
    for (const [canonical, aliases] of Object.entries(SKILL_SYNONYMS)) {
      const family = [canonical, ...aliases].map(t => this.normalizeText(t));
      if (family.some(t => base.includes(t) || t.includes(base))) {
        family.forEach(t => terms.add(t));
      }
    }
    // Token pieces for multi-word skills
    this.tokenize(base).forEach(t => terms.add(t));
    return [...terms];
  }

  skillsOverlapRatio(applicantSkills, requiredSkills) {
    const appExpanded = new Set();
    applicantSkills.forEach(s =>
      this.expandSkillTerms(s).forEach(t => appExpanded.add(t))
    );

    if (!requiredSkills.length) return null;
    if (!appExpanded.size) return 0;

    let matched = 0;
    for (const req of requiredSkills) {
      const reqTerms = this.expandSkillTerms(req);
      const hit = reqTerms.some(
        t =>
          appExpanded.has(t) ||
          [...appExpanded].some(a => a.includes(t) || t.includes(a))
      );
      if (hit) matched += 1;
    }
    return matched / requiredSkills.length;
  }

  extractJobRequirementSkills(job) {
    const fromList = this.toStringList(job.skills);
    const blob = [
      job.title,
      job.description,
      job.responsibilities,
      typeof job.requirements === 'string' ? job.requirements : '',
      ...(Array.isArray(job.requirements) ? job.requirements : [])
    ]
      .filter(Boolean)
      .join(' ');

    const techHints = [
      'javascript',
      'typescript',
      'python',
      'java',
      'c#',
      'c++',
      'php',
      'react',
      'angular',
      'vue',
      'node',
      'nodejs',
      'sql',
      'mysql',
      'mongodb',
      'html',
      'css',
      'android',
      'ios',
      'flutter',
      'kotlin',
      'swift',
      'aws',
      'azure',
      'docker',
      'kubernetes',
      'git',
      'linux',
      'machine learning',
      'artificial intelligence',
      'nlp',
      'api',
      'rest',
      'excel',
      'powerpoint',
      'communication',
      'teamwork',
      'programming',
      'software development',
      'web development',
      'mobile development'
    ];

    const normalizedBlob = this.normalizeText(blob);
    const fromText = techHints.filter(h => this.textHasKeyword(normalizedBlob, h));

    // Domain cues primarily from job title (avoid description false positives)
    const titleDomains = this.detectDomains(job.title || '');
    if (titleDomains.includes('software')) {
      fromText.push(
        'programming',
        'software development',
        'information technology'
      );
    }

    return [...new Set([...fromList, ...fromText].map(s => s.trim()).filter(Boolean))];
  }

  deriveSkillsFromProfile(parts) {
    const derived = new Set();
    parts.forEach(p => {
      this.toStringList(p).forEach(s => derived.add(s));
      const domains = this.detectDomains(p);
      if (domains.includes('software')) {
        [
          'programming',
          'software development',
          'information technology',
          'coding'
        ].forEach(s => derived.add(s));
      }
      if (domains.includes('data')) {
        ['data analysis', 'analytics', 'sql'].forEach(s => derived.add(s));
      }
      if (domains.includes('design')) {
        ['ui/ux', 'design'].forEach(s => derived.add(s));
      }
    });
    return [...derived];
  }

  async buildApplicantProfile(applicantId, { useCache = true } = {}) {
    const key = String(applicantId);
    if (useCache && this.profileCache.has(key)) {
      return this.profileCache.get(key);
    }

    const ApplicantRanking = require('../models/applicantRanking.model');

    const [user, pdsDoc, pdsExtracted, resume, latestDocs] = await Promise.all([
      User.findById(applicantId),
      Document.findOne({ userId: applicantId, type: 'pds' }).sort({
        createdAt: -1
      }),
      PdsExtractedData.findOne({ userId: applicantId }).sort({ createdAt: -1 }),
      Resume.findOne({ userId: applicantId }).sort({ createdAt: -1 }),
      Document.find({
        userId: applicantId,
        type: { $in: ['resume', 'cv', 'pds'] }
      })
        .sort({ createdAt: -1 })
        .limit(5)
        .lean()
    ]);

    if (!user) {
      throw new Error('Applicant not found');
    }

    const hasDocumentData =
      pdsDoc || pdsExtracted || resume || latestDocs?.length;

    if (!hasDocumentData) {
      throw new Error(
        'No PDS or resume data found. Upload and parse your documents first.'
      );
    }

    const profile = ApplicantRanking.buildApplicantProfileFromPdsAndResume({
      user,
      pds: pdsExtracted || pdsDoc,
      resume,
      documents: latestDocs || []
    });

    const positionTitles = (profile.workExperience || [])
      .map(w => this.getPositionTitle(w))
      .filter(Boolean);

    profile.positionTitles = positionTitles;
    profile.domains = [
      ...new Set(
        this.detectDomains(
          [
            ...positionTitles,
            ...(profile.skills || []),
            ...(profile.education || []).map(
              e =>
                e.basicEducationDegreeCourse ||
                e.basic_education_degree_course ||
                e.degree ||
                ''
            )
          ].join(' ')
        )
      )
    ];
    profile.summaryText = [
      ...positionTitles,
      ...(profile.skills || []).slice(0, 20)
    ]
      .filter(Boolean)
      .join('; ')
      .slice(0, 1200);

    this.profileCache.set(key, profile);
    setTimeout(() => this.profileCache.delete(key), 60_000).unref?.();

    return profile;
  }

  async calculateMatchScore(applicantId, jobId, options = {}) {
    try {
      const [profile, job] = await Promise.all([
        options.profile || this.buildApplicantProfile(applicantId),
        typeof jobId === 'object' && jobId?._id
          ? Promise.resolve(jobId)
          : Job.findById(jobId).populate(
              'companyId',
              'name logo industry website'
            )
      ]);

      if (!job) {
        throw new Error('Job not found');
      }

      const scored = await this.scoreProfileAgainstJob(profile, job, options);
      return scored;
    } catch (error) {
      console.error('Error calculating match score:', error);
      throw error;
    }
  }

  async scoreProfileAgainstJob(profile, job, options = {}) {
    const ApplicantRanking = require('../models/applicantRanking.model');

    if (options.storedRanking) {
      return mapRankingScoreToMatchPayload(
        profile,
        job,
        options.storedRanking
      );
    }

    const unified = await ApplicantRanking.computeMatchScoreFromProfile(
      profile,
      job,
      { includeAI: options.includeAI !== false }
    );

    return mapRankingScoreToMatchPayload(profile, job, unified);
  }

  calculateRoleRelevance(profile, jobText) {
    const jobDomains = this.detectDomains(jobText);
    const profileDomains = profile.domains?.length
      ? profile.domains
      : this.detectDomains(profile.summaryText || '');

    if (!areCareerDomainsAligned(profileDomains, jobDomains)) {
      return 0.05;
    }

    if (!jobDomains.length) {
      // Soft signal from shared title tokens
      const jobTokens = new Set(this.tokenize(jobText));
      const titleBlob = this.normalizeText(
        (profile.positionTitles || []).join(' ')
      );
      if (!jobTokens.size || !titleBlob) return 0.45;
      const hits = [...jobTokens].filter(t => titleBlob.includes(t)).length;
      return Math.min(1, 0.35 + hits / Math.max(6, jobTokens.size));
    }

    if (!profileDomains.length) return 0.25;

    const overlap = jobDomains.filter(d => profileDomains.includes(d));
    if (overlap.length) return Math.min(1, 0.7 + overlap.length * 0.15);

    // Related: software ↔ data
    if (
      (jobDomains.includes('software') && profileDomains.includes('data')) ||
      (jobDomains.includes('data') && profileDomains.includes('software'))
    ) {
      return 0.65;
    }

    return 0.2;
  }

  estimateRelevantYears(experience, job) {
    const jobText = [
      job.title,
      ...(job.skills || []),
      job.department,
      typeof job.requirements === 'string' ? job.requirements : '',
      job.description
    ]
      .filter(Boolean)
      .join(' ');

    const jobDomains = this.detectDomains(jobText);
    const jobTokens = [
      ...new Set(this.tokenize(jobText).filter(t => t.length > 3))
    ].slice(0, 50);

    let relevant = 0;
    let total = 0;

    for (const exp of experience || []) {
      const { startDate, endDate } = this.getExperienceDateRange(exp);
      const years = this.yearsBetween(startDate, endDate);
      total += years;

      const title = this.normalizeText(this.getPositionTitle(exp));
      const expDomains = this.detectDomains(title);
      const domainHit =
        jobDomains.length &&
        expDomains.some(d => jobDomains.includes(d));
      const tokenHit = jobTokens.some(t => title.includes(t));

      if (domainHit || tokenHit) {
        relevant += years;
      }
    }

    if (relevant <= 0 && total > 0) {
      const domainScore = this.calculateRoleRelevance(
        {
          domains: this.detectDomains(
            (experience || []).map(e => this.getPositionTitle(e)).join(' ')
          ),
          positionTitles: [],
          summaryText: ''
        },
        jobText
      );
      if (domainScore >= 0.65) {
        relevant = total * 0.85;
      }
    }

    // Never report more relevant years than total experience
    return Math.min(relevant, total);
  }

  calculateEducationScore(education, job) {
    if (!education?.length) return 0.25;
    if (!job.educationLevel && !job.requirements) return 0.55;

    const normalizeLevel = text => {
      if (!text) return 0;
      const t = String(text).toLowerCase();
      if (t.includes('doctor') || t.includes('phd')) return 5;
      if (t.includes('master') || t.includes('graduate')) return 4;
      if (
        t.includes('bachelor') ||
        t.includes('college') ||
        t.includes('university') ||
        t.includes('bs ') ||
        t.includes('ba ') ||
        t === 'college' ||
        t.includes('tertiary')
      )
        return 3;
      if (t.includes('associate') || t.includes('vocational') || t.includes('tesda'))
        return 2;
      if (t.includes('high school') || t.includes('secondary') || t.includes('senior high'))
        return 1;
      if (t.includes('elementary')) return 0;
      return 0;
    };

    const requiredLevel = normalizeLevel(job.educationLevel) || 3;
    let highestEducation = 0;
    let fieldText = '';

    for (const edu of education) {
      const level = Math.max(
        normalizeLevel(edu.degree),
        normalizeLevel(edu.level),
        normalizeLevel(edu.school),
        normalizeLevel(edu.nameOfSchool),
        normalizeLevel(edu.school_name),
        normalizeLevel(edu.basicEducationDegreeCourse),
        normalizeLevel(edu.basic_education_degree_course)
      );
      if (level > highestEducation) highestEducation = level;
      fieldText += ` ${getEducationDegreeText(edu)}`;
    }

    let levelScore = 0.35;
    if (highestEducation === 0) levelScore = 0.4;
    else if (highestEducation >= requiredLevel) levelScore = 1.0;
    else if (highestEducation === requiredLevel - 1) levelScore = 0.72;
    else levelScore = 0.35;

    const jobBlob = `${job.title || ''} ${job.description || ''} ${
      typeof job.requirements === 'string' ? job.requirements : ''
    }`;
    let fieldRelevance = this.calculateRoleRelevance(
      {
        domains: this.detectDomains(fieldText),
        positionTitles: [],
        summaryText: fieldText
      },
      jobBlob
    );

    // BSIT / Information Technology counts as CS-related for IT software jobs
    if (
      isComputingRelatedDegree(fieldText) &&
      (this.detectDomains(jobBlob).includes('software') ||
        /computer science|information technology|software|programmer|developer|related field/i.test(
          jobBlob
        ))
    ) {
      fieldRelevance = Math.max(fieldRelevance, 0.95);
    }

    return Math.min(1, levelScore * 0.7 + fieldRelevance * 0.3);
  }

  calculateExperienceScore(experience, job, profile) {
    if (!experience?.length) return 0.12;

    const totalYears =
      profile?.totalYears ??
      experience.reduce((sum, exp) => {
        const { startDate, endDate } = this.getExperienceDateRange(exp);
        return sum + this.yearsBetween(startDate, endDate);
      }, 0);

    const relevantYears = this.estimateRelevantYears(experience, job);
    const roleRelevance = this.calculateRoleRelevance(
      profile || {
        domains: this.detectDomains(
          experience.map(e => this.getPositionTitle(e)).join(' ')
        ),
        positionTitles: experience.map(e => this.getPositionTitle(e)),
        summaryText: ''
      },
      `${job.title || ''} ${job.description || ''}`
    );

    const minYears =
      job.experienceYearsMin ??
      job.minExperience ??
      this.minYearsFromExperienceLevel(job.experienceLevel);
    const maxYears =
      job.experienceYearsMax ?? job.maxExperience ?? Math.max(minYears + 4, minYears);

    let yearsScore;
    const yearsForFit = Math.max(relevantYears, totalYears * roleRelevance);

    if (yearsForFit <= 0) {
      yearsScore = 0.15;
    } else if (minYears <= 0) {
      yearsScore = Math.min(1, 0.55 + yearsForFit / 8);
    } else if (yearsForFit >= maxYears) {
      yearsScore = 1.0;
    } else if (yearsForFit >= minYears) {
      yearsScore = 0.82 + 0.18 * ((yearsForFit - minYears) / Math.max(1, maxYears - minYears));
    } else {
      yearsScore = Math.max(0.3, yearsForFit / Math.max(minYears, 1));
    }

    // Strong role match (e.g. Computer Programmer → Developer) lifts experience score
    return Math.min(1, yearsScore * 0.55 + roleRelevance * 0.45);
  }

  minYearsFromExperienceLevel(level) {
    const map = {
      'Entry Level': 0,
      Junior: 1,
      'Mid-Level': 3,
      Senior: 5,
      Expert: 8
    };
    return map[level] ?? 0;
  }

  calculateSkillsScore(applicantSkills, job, profile) {
    const required = this.extractJobRequirementSkills(job);
    const appList = this.toStringList(applicantSkills);

    if (!appList.length) return 0.12;

    const overlap = this.skillsOverlapRatio(appList, required);
    if (overlap == null) {
      // No explicit skills on job — use role relevance as proxy
      return Math.min(
        1,
        0.4 +
          this.calculateRoleRelevance(
            profile || { domains: [], positionTitles: [], summaryText: appList.join(' ') },
            `${job.title || ''} ${job.description || ''}`
          ) * 0.55
      );
    }

    // Partial credit for close domain even when exact skill list is sparse
    const roleBoost =
      this.calculateRoleRelevance(
        profile || { domains: [], positionTitles: [], summaryText: appList.join(' ') },
        `${job.title || ''} ${job.description || ''}`
      ) * 0.2;

    return Math.min(1, overlap * 0.85 + roleBoost);
  }

  calculateEligibilityScore(applicantEligibility, jobEligibility, job) {
    const jobList = this.toStringList(jobEligibility);
    const appList = this.toStringList(applicantEligibility).map(s =>
      s.toLowerCase()
    );

    // Private / non-CSC roles: eligibility should not punish skilled applicants
    if (!jobList.length) {
      const looksGovernment =
        /government|csc|civil service|lgu|peso|plantilla/i.test(
          `${job?.title || ''} ${job?.description || ''}`
        );
      if (!looksGovernment) return 0.78;
      return appList.length ? 0.55 : 0.35;
    }

    if (!appList.length) return 0.18;

    const normalizedJob = jobList.map(s => s.toLowerCase());
    const matching = normalizedJob.filter(elig =>
      appList.some(appElig => appElig.includes(elig) || elig.includes(appElig))
    );

    return matching.length / normalizedJob.length;
  }

  /**
   * Keep only openings aligned with the applicant's career domain/industry.
   */
  isResumeRelatedMatch(match, profile) {
    const job = match.job || {};
    const jobDomains = this.detectDomains(getJobPostingTextShared(job));
    const applicantDomains = profile?.domains?.length
      ? profile.domains
      : this.detectDomains(
          [
            ...(profile?.positionTitles || []),
            profile?.summaryText || ''
          ].join(' ')
        );

    if (!areCareerDomainsAligned(applicantDomains, jobDomains)) {
      return false;
    }

    const details = match.matchDetails || {};
    const pdsPct =
      details.pdsPercentage ??
      details.scoreComposition?.pdsPercentage ??
      null;
    const score = Number(match.matchScore) || 0;
    const relExp =
      Number(details.relevantExperienceScore) ||
      Number(details.criteriaBreakdown?.relevantExperience?.score) ||
      0;

    if (pdsPct != null && pdsPct >= 45) return true;
    if (score >= 50) return true;
    if (relExp >= 55) return true;
    return false;
  }

  rankingResultFromStored(stored) {
    if (!stored || stored.overallScore == null) return null;
    return {
      overallScore: stored.overallScore,
      pdsBreakdown: stored.pdsScoreBreakdown,
      pdsPercentage: stored.scoreComposition?.pdsPercentage,
      aiScore: stored.aiScore,
      scoreComposition: stored.scoreComposition,
      scoringSource: stored.pdsScoreBreakdown?.scoringSystemUsed,
      usedAI: Number(stored.aiScore) > 0,
      strengths: stored.strengths || [],
      gaps: stored.concerns || [],
      concerns: stored.concerns || [],
      aiSummary: stored.aiSummary || ''
    };
  }

  async enrichTopMatchesWithUnifiedRanking(
    profile,
    matches,
    rankingByJob,
    options = {}
  ) {
    const skipAi = options.skipAiEnrichment === true;
    if (skipAi) return matches;

    const { canCallAI } = require('../utils/llmClient');
    // Interactive default matches pre-cost-control behavior (top 10 AI enrich)
    const defaultTop = 10;
    const TOP = Math.max(
      0,
      Math.min(
        10,
        parseInt(options.maxAiEnrichments ?? defaultTop, 10) || defaultTop
      )
    );

    for (let i = 0; i < Math.min(TOP, matches.length); i++) {
      if (!canCallAI()) {
        console.warn(
          '[job-matcher] AI enrichment stopped early — OpenAI daily budget reached; remaining matches stay rule-based'
        );
        break;
      }

      const m = matches[i];
      const jobId = String(m.job?._id || '');
      if (rankingByJob.has(jobId)) continue;

      try {
        const result = await this.scoreProfileAgainstJob(profile, m.job, {
          includeAI: true
        });
        matches[i] = { job: m.job, ...result };
      } catch (err) {
        console.warn(`AI ranking enrichment skipped for ${jobId}:`, err.message);
      }
    }
    return matches;
  }

  profileCacheKey(profile) {
    return crypto
      .createHash('sha1')
      .update(
        JSON.stringify({
          skills: (profile.skills || []).slice(0, 30),
          titles: profile.positionTitles || [],
          years: profile.totalYears || 0,
          domains: profile.domains || [],
          education: formatEducationForPrompt(profile.education || [], 5)
        })
      )
      .digest('hex')
      .slice(0, 12);
  }

  jobsCacheKey(jobs) {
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

  toPlainMatch(match) {
    const job = match.job;
    const plainJob =
      job && typeof job.toObject === 'function'
        ? job.toObject({ virtuals: true })
        : job;
    return {
      job: plainJob,
      matchScore: match.matchScore,
      matchDetails: match.matchDetails,
      analysis: match.analysis
    };
  }

  async findMatchingJobs(applicantId, limit = 10, options = {}) {
    try {
      const forceRefresh = !!options.forceRefresh;
      const skipAiEnrichment = options.skipAiEnrichment === true;
      const maxAiEnrichments =
        options.maxAiEnrichments !== undefined
          ? options.maxAiEnrichments
          : skipAiEnrichment
            ? 0
            : 10; // interactive path: full accuracy (same as before cost controls)
      const jobScanLimit = Math.min(
        80,
        Math.max(10, parseInt(options.jobScanLimit, 10) || 80)
      );
      const page = Math.max(1, parseInt(options.page, 10) || 1);
      const pageSize = Math.min(
        50,
        Math.max(1, parseInt(options.limit, 10) || limit || 6)
      );
      const profile = await this.buildApplicantProfile(applicantId, {
        useCache: !forceRefresh
      });

      const activeJobs = await Job.find({
        status: 'active'
      })
        .sort({ postedDate: -1 })
        .populate('companyId', 'name logo industry website scoringConfig')
        .limit(jobScanLimit);

      const ApplicantRanking = require('../models/applicantRanking.model');
      const storedRankings = await ApplicantRanking.find({
        applicantId
      }).lean();
      const rankingByJob = new Map(
        storedRankings.map(r => [String(r.jobId), r])
      );

      // Cost-mode in key so weekly digest (no AI) does not poison interactive cache
      const cacheKey = [
        'success-pred-v7-cost',
        String(applicantId),
        this.profileCacheKey(profile),
        this.jobsCacheKey(activeJobs),
        `ai${maxAiEnrichments}`,
        skipAiEnrichment ? 'noai' : 'ai'
      ].join(':');

      const hadCache = !forceRefresh && !!peekCached(cacheKey);
      const allRelated = await getCached(
        cacheKey,
        SUCCESS_PRED_TTL_MS,
        async () => {
          const matchScores = await Promise.all(
            activeJobs.map(async job => {
              try {
                const jobKey = String(job._id);
                const stored = rankingByJob.get(jobKey);
                const storedResult = this.rankingResultFromStored(stored);
                const result = storedResult
                  ? await this.scoreProfileAgainstJob(profile, job, {
                      storedRanking: storedResult
                    })
                  : await this.scoreProfileAgainstJob(profile, job, {
                      includeAI: false
                    });
                return {
                  job,
                  matchScore: result.matchScore,
                  matchDetails: result.matchDetails,
                  analysis: result.analysis
                };
              } catch (err) {
                console.warn(
                  `Match score skipped for job ${job._id}:`,
                  err.message
                );
                return null;
              }
            })
          );

          let ranked = matchScores
            .filter(Boolean)
            .filter(m => this.isResumeRelatedMatch(m, profile))
            .sort((a, b) => b.matchScore - a.matchScore);

          ranked = await this.enrichTopMatchesWithUnifiedRanking(
            profile,
            ranked,
            rankingByJob,
            { skipAiEnrichment, maxAiEnrichments }
          );
          ranked = ranked.sort((a, b) => b.matchScore - a.matchScore);

          return ranked.map(m => this.toPlainMatch(m));
        },
        { force: forceRefresh }
      );

      const total = allRelated.length;
      const totalPages = Math.max(1, Math.ceil(total / pageSize));
      const safePage = Math.min(page, totalPages);
      const start = (safePage - 1) * pageSize;
      const matches = allRelated.slice(start, start + pageSize);

      return {
        matches,
        total,
        page: safePage,
        pageSize,
        totalPages,
        fromCache: hadCache && !forceRefresh,
        cacheTtlHours: SUCCESS_PRED_TTL_MS / (60 * 60 * 1000)
      };
    } catch (error) {
      console.error('Error finding matching jobs:', error);
      throw error;
    }
  }

  async findMatchingApplicants(jobId, limit = 10) {
    try {
      const job = await Job.findById(jobId).populate(
        'companyId',
        'name logo industry website'
      );
      if (!job) throw new Error('Job not found');

      const applicants = await User.find({ role: 'applicant', isActive: true });

      const matchScores = await Promise.all(
        applicants.map(async applicant => {
          try {
            const profile = await this.buildApplicantProfile(applicant._id);
            const result = await this.scoreProfileAgainstJob(profile, job);
            return {
              applicant,
              matchScore: result.matchScore,
              matchDetails: result.matchDetails,
              analysis: result.analysis
            };
          } catch {
            return null;
          }
        })
      );

      return matchScores
        .filter(Boolean)
        .sort((a, b) => b.matchScore - a.matchScore)
        .slice(0, limit);
    } catch (error) {
      console.error('Error finding matching applicants:', error);
      throw error;
    }
  }
}

module.exports = new JobMatcher();
