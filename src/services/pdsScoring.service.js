const { DEFAULT_SCORING_CONFIG, calculateMaxScore } = require('../config/defaultScoring.config');
const {
  filterRelevantItems,
  isItemRelevantToJob,
  getJobPostingText,
  detectDomains,
  areCareerDomainsAligned
} = require('../utils/jobDomainMatch');
const { detectHighestEducationLevel, educationMatchesPrerequisite, getEducationDegreeText } = require('../utils/educationMatch');
const { computeExperienceMetrics } = require('../utils/experienceRelevance');
const {
  parseTrainingDuration,
  scoreTrainingsByDuration
} = require('../utils/trainingDuration');

class PDSScoringService {
  /**
   * Get scoring configuration for a job
   * Implements 3-level hierarchy: Job > Company > System Default
   */
  async getScoringConfig(job) {
    const jobScoring = job.jobScoringConfig || {};

    // Explicit system default for this job
    if (jobScoring.useSystemDefault) {
      return {
        config: DEFAULT_SCORING_CONFIG,
        source: 'default'
      };
    }

    // Level 3: Job-specific custom config (highest priority)
    if (
      !jobScoring.useCompanyDefault &&
      jobScoring.customScoring
    ) {
      return {
        config: this.mergeConfigWithDefaults(jobScoring.customScoring),
        source: 'job-custom'
      };
    }

    // Level 2: Company config (merge with defaults; empty shells → defaults)
    const company = job.companyId;
    if (company && company.scoringConfig) {
      const companyConfig = this.mergeConfigWithDefaults(company.scoringConfig);
      const hasEnabledCriteria = Object.values(companyConfig).some(
        criterion => criterion.enabled === true
      );

      if (hasEnabledCriteria) {
        return {
          config: companyConfig,
          source: 'company-custom'
        };
      }
    }

    // Level 1: System default (fallback / company default with no custom config)
    return {
      config: DEFAULT_SCORING_CONFIG,
      source: 'default'
    };
  }
  
  /**
   * Merge company/job config with system defaults to ensure completeness
   */
  mergeConfigWithDefaults(customConfig) {
    const mergedConfig = {};
    
    Object.keys(DEFAULT_SCORING_CONFIG).forEach(key => {
      const dbCriterion = customConfig[key] || {};
      const defaultCriterion = DEFAULT_SCORING_CONFIG[key];
      
      // Clean DB values - remove undefined/null/empty arrays
      const cleanDbCriterion = {};
      Object.keys(dbCriterion).forEach(field => {
        const value = dbCriterion[field];
        if (value !== undefined && value !== null && 
            !(Array.isArray(value) && value.length === 0)) {
          cleanDbCriterion[field] = value;
        }
      });
      
      // Merge: defaults + cleaned DB values
      mergedConfig[key] = {
        ...defaultCriterion,
        ...cleanDbCriterion
      };
    });
    
    return mergedConfig;
  }
  
  /**
   * Calculate complete PDS score breakdown for an applicant
   */
  async calculatePDSScore(applicantData, job) {
    const { config, source } = await this.getScoringConfig(job);

    // Enrich profile with job context for relevance-aware scoring
    const expMetrics = computeExperienceMetrics(
      applicantData.workExperience || [],
      job,
      {
        supplementaryExperience: applicantData.supplementaryExperience || []
      }
    );

    const enriched = {
      ...applicantData,
      jobSkills: Array.isArray(job?.skills) ? job.skills : [],
      jobTitle: job?.title || '',
      job,
      totalYears: expMetrics.totalYears,
      relevantYears: expMetrics.relevantYears,
      relevantRoles: expMetrics.relevantRoles,
      experienceRoles: expMetrics.roles
    };

    const breakdown = {
      totalScore: 0,
      maxPossibleScore: calculateMaxScore(config),
      percentage: 0,
      criteriaScores: {},
      scoringSystemUsed: source,
      calculatedAt: new Date()
    };
    
    // Calculate each criterion
    for (const [key, criteria] of Object.entries(config)) {
      if (!criteria.enabled) {
        breakdown.criteriaScores[key] = {
          label: criteria.label,
          earnedPoints: 0,
          maxPoints: criteria.maxPoints,
          weight: criteria.weight,
          percentage: 0,
          enabled: false
        };
        continue;
      }
      
      const criteriaScore = this.evaluateCriterion(key, enriched, criteria);
      
      breakdown.criteriaScores[key] = {
        label: criteria.label,
        earnedPoints: criteriaScore.points,
        maxPoints: criteria.maxPoints,
        weight: criteria.weight,
        percentage: criteria.maxPoints > 0 ? (criteriaScore.points / criteria.maxPoints) * 100 : 0,
        matchedCriteria: criteriaScore.matchedCriteria,
        details: criteriaScore.details,
        explanation: criteriaScore.explanation || criteriaScore.details,
        relevantItems: criteriaScore.relevantItems || [],
        excludedItems: criteriaScore.excludedItems || [],
        enabled: true
      };
      
      breakdown.totalScore += criteriaScore.points;
    }
    
    breakdown.percentage = breakdown.maxPossibleScore > 0 
      ? (breakdown.totalScore / breakdown.maxPossibleScore) * 100 
      : 0;
    
    return breakdown;
  }
  
  /**
   * Evaluate a single criterion
   */
  evaluateCriterion(criterionKey, applicantData, criteria) {
    switch (criterionKey) {
      case 'education':
        return this.evaluateEducation(applicantData, criteria);
      case 'experience':
        return this.evaluateExperience(applicantData, criteria);
      case 'training':
        return this.evaluateTraining(applicantData, criteria);
      case 'eligibility':
        return this.evaluateEligibility(applicantData, criteria);
      case 'skills':
        return this.evaluateSkills(applicantData, criteria);
      case 'awards':
        return this.evaluateAwards(applicantData, criteria);
      case 'relevantExperience':
        return this.evaluateRelevantExperience(applicantData, criteria);
      case 'certifications':
        return this.evaluateCertifications(applicantData, criteria);
      default:
        return { points: 0, matchedCriteria: 'Unknown', details: '' };
    }
  }
  
  /**
   * Education scoring
   */
  evaluateEducation(applicantData, criteria) {
    const education = applicantData.education || [];
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';
    if (education.length === 0) {
      return {
        points: 0,
        matchedCriteria: 'No education data',
        details: 'No educational background provided',
        explanation:
          'No education records were found on the applicant profile. Without verified educational attainment, this criterion received 0 points because the minimum qualification could not be confirmed.'
      };
    }

    const highest = detectHighestEducationLevel(education);
    const subNameMap = {
      Doctorate: 'doctorate',
      "Master's Degree": 'master',
      "Bachelor's Degree": 'bachelor',
      'Vocational/Technical': 'vocational',
      'High School': 'high school'
    };
    const searchKey = subNameMap[highest.label] || 'high school';
    const matchedSub =
      criteria.subCriteria.find(s =>
        s.name.toLowerCase().includes(searchKey)
      ) ||
      criteria.subCriteria.find(s =>
        s.name.toLowerCase().includes(highest.label.toLowerCase())
      );

    const points = matchedSub ? matchedSub.points : 8;
    const bucket = matchedSub ? matchedSub.name : highest.label;

    const jobPostingText = job ? getJobPostingText(job) : '';
    const fieldRelevant =
      job &&
      education.some(edu => {
        const degreeText = getEducationDegreeText(edu);
        const degreeDomains = detectDomains(degreeText);
        const jobDomains = detectDomains(jobPostingText);
        if (degreeDomains.length && jobDomains.length) {
          return areCareerDomainsAligned(degreeDomains, jobDomains);
        }
        return educationMatchesPrerequisite(education, jobPostingText);
      });
    const fieldNote =
      job && jobPostingText
        ? fieldRelevant
          ? ` The degree field aligns with the requirements of ${jobTitle}.`
          : ` Note: verify whether ${highest.degreeText || highest.label} meets the specific field requirements for ${jobTitle}.`
        : '';

    return {
      points,
      matchedCriteria: bucket,
      details: `Highest education: ${highest.label}`,
      explanation: `Verified highest qualification on profile: ${highest.degreeText || highest.label}. This maps to the "${bucket}" tier for ${jobTitle}, earning ${points} of ${criteria.maxPoints} points.${fieldNote}`,
      relevantItems: education
        .map(getEducationDegreeText)
        .filter(Boolean)
        .slice(0, 4)
    };
  }
  
  /**
   * Experience scoring
   */
  evaluateExperience(applicantData, criteria) {
    const totalYears = applicantData.totalYears || 0;
    const jobTitle = applicantData.jobTitle || 'this position';
    const roles = applicantData.experienceRoles || [];
    const roleSummary = roles
      .slice(0, 5)
      .map(r => r.title)
      .filter(Boolean);

    let matchedSub = null;
    
    if (totalYears >= 10) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('10+'));
    } else if (totalYears >= 7) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('7-9'));
    } else if (totalYears >= 4) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('4-6'));
    } else if (totalYears >= 2) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('2-3'));
    } else {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('0-1'));
    }

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : 'No experience';
    
    return {
      points,
      matchedCriteria: bucket,
      details: `Total experience: ${totalYears} years`,
      explanation: `The applicant has ${totalYears} year${totalYears === 1 ? '' : 's'} of verified professional work experience${
        roleSummary.length
          ? ` including: ${roleSummary.join(', ')}${roles.length > 5 ? '…' : ''}`
          : ''
      }. For ${jobTitle}, this falls in the "${bucket}" band (${points}/${criteria.maxPoints} points). Freelance, internship, and part-time roles are included when dates are recorded on the profile.`,
      relevantItems: roleSummary
    };
  }
  
  /**
   * Training scoring — only job-relevant trainings; points weighted by duration
   */
  evaluateTraining(applicantData, criteria) {
    const trainings = applicantData.training || applicantData.trainingSeminars || [];
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';
    const totalCount = Array.isArray(trainings) ? trainings.length : 0;

    const { relevant, irrelevant } = filterRelevantItems(trainings, job);
    const relevantWithDuration = relevant.map(r => ({
      ...r,
      duration: parseTrainingDuration(r.item)
    }));
    const excludedTitles = irrelevant.map(r => r.title);

    const scored = scoreTrainingsByDuration(
      relevantWithDuration,
      criteria.maxPoints
    );
    const points = scored.points;
    const bucket = scored.matchedCriteria;

    let explanation;
    if (relevantWithDuration.length === 0) {
      explanation =
        totalCount === 0
          ? `No training or seminar records were found on the profile, so this criterion received 0 points for ${jobTitle}.`
          : `The applicant listed ${totalCount} training/seminar record${totalCount === 1 ? '' : 's'}, but none were relevant to ${jobTitle}${
              excludedTitles.length
                ? ` (e.g. ${excludedTitles.slice(0, 3).join(', ')}${excludedTitles.length > 3 ? '…' : ''})`
                : ''
            }. Only job-related trainings are scored.`;
    } else {
      const durationDetail = scored.breakdown
        .slice(0, 4)
        .map(b => `${b.title} (${b.durationLabel}, weight ${b.weight})`)
        .join('; ');
      explanation = `${relevantWithDuration.length} job-relevant training${relevantWithDuration.length === 1 ? '' : 's'} counted (${scored.totalDays} total day-equivalents). Duration-weighted scoring: ${durationDetail}${scored.breakdown.length > 4 ? '…' : ''}. Shorter 1-day seminars score lower than multi-day programs (e.g. 5-day bootcamps). Final: "${bucket}" — ${points}/${criteria.maxPoints} points.${
        excludedTitles.length
          ? ` ${excludedTitles.length} unrelated training${excludedTitles.length === 1 ? '' : 's'} excluded.`
          : ''
      }`;
    }

    return {
      points,
      matchedCriteria: bucket,
      details:
        relevantWithDuration.length > 0
          ? `${relevantWithDuration.length} relevant trainings, ${scored.totalDays} day-equivalents (${totalCount} total listed)`
          : totalCount > 0
            ? `0 of ${totalCount} trainings relevant to job`
            : 'No training records',
      explanation,
      relevantItems: scored.breakdown.map(b => `${b.title} (${b.durationLabel})`),
      excludedItems: excludedTitles,
      trainingBreakdown: scored.breakdown
    };
  }
  
  /**
   * Eligibility scoring
   */
  evaluateEligibility(applicantData, criteria) {
    const eligibilities = applicantData.eligibility || [];
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';
    if (!Array.isArray(eligibilities) || eligibilities.length === 0) {
      return {
        points: 0,
        matchedCriteria: 'None',
        details: 'No eligibility recorded',
        explanation: `No civil service eligibility or professional license was found on the profile. For ${jobTitle}, this criterion received 0 points because government eligibility credentials were not verified.`
      };
    }
    
    const eligNames = eligibilities.map(e => e.name || e.title || '').filter(Boolean);
    const jobRequired = Array.isArray(job?.eligibility) ? job.eligibility : [];
    const jobRelevantNames = job
      ? eligNames.filter(name => isItemRelevantToJob(name, job))
      : eligNames;
    const eligString = eligNames.map(n => n.toLowerCase()).join(' ');
    
    let matchedSub = null;
    
    if (eligString.includes('license') && eligString.includes('professional')) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('License + CS Professional'));
    } else if (eligString.includes('cs professional') || eligString.includes('professional')) {
      matchedSub = criteria.subCriteria.find(s => s.name === 'CS Professional');
    } else if (eligString.includes('sub-professional')) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('Sub-Professional'));
    } else if (eligString.includes('ra 1080') || eligString.includes('ra1080')) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('RA 1080'));
    }

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : eligNames[0] || 'Other';
    const jobMatchNote =
      jobRequired.length > 0
        ? jobRelevantNames.length > 0
          ? ` Matches posted eligibility for ${jobTitle}: ${jobRelevantNames.join(', ')}.`
          : ` None of the recorded eligibilities match the posted requirements (${jobRequired.join(', ')}).`
        : jobRelevantNames.length > 0
          ? ` Credentials align with the field of ${jobTitle}: ${jobRelevantNames.join(', ')}.`
          : '';
    
    return {
      points,
      matchedCriteria: bucket,
      details: `Eligibilities: ${eligNames.join(', ')}`,
      explanation: `Recorded eligibilities: ${eligNames.join(', ')}. The highest applicable tier for ${jobTitle} is "${bucket}", worth ${points} of ${criteria.maxPoints} points.${jobMatchNote} ${
        points === 0
          ? 'The listed credentials did not match a scored civil service eligibility band.'
          : 'This reflects the strongest verified eligibility on the applicant profile.'
      }`.trim(),
      relevantItems: jobRelevantNames.length > 0 ? jobRelevantNames : eligNames.slice(0, 4),
      excludedItems:
        job && jobRelevantNames.length < eligNames.length
          ? eligNames.filter(n => !jobRelevantNames.includes(n))
          : []
    };
  }
  
  /**
   * Skills scoring
   */
  evaluateSkills(applicantData, criteria) {
    const skills = (applicantData.skills || []).map(s =>
      String(s).toLowerCase()
    );
    const jobSkills = (applicantData.jobSkills || []).map(s =>
      String(s).toLowerCase()
    );
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';

    let matchedJobSkills = [];
    if (jobSkills.length > 0 && skills.length > 0) {
      matchedJobSkills = jobSkills.filter(js =>
        skills.some(s => s.includes(js) || js.includes(s))
      );
    }

    // Also match skills that align with the job posting domain/requirements
    let domainMatchedSkills = [];
    if (job && skills.length > 0) {
      domainMatchedSkills = skills.filter(s =>
        isItemRelevantToJob(s, job)
      );
    }

    const effectiveMatches = [
      ...new Set([...matchedJobSkills, ...domainMatchedSkills])
    ];
    const effectiveCount = effectiveMatches.length;

    let matchedSub = null;
    if (effectiveCount >= 5) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('5+'));
    } else if (effectiveCount >= 3) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('3-4'));
    } else if (effectiveCount >= 2) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('2 skills'));
    } else if (effectiveCount >= 1) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('1 skill'));
    } else {
      matchedSub = criteria.subCriteria.find(s => s.name === 'None');
    }

    const skillCount = skills.length;

    const details =
      effectiveMatches.length > 0
        ? jobSkills.length > 0
          ? `Matched job skills (${matchedJobSkills.length}/${jobSkills.length}): ${effectiveMatches.slice(0, 6).join(', ')}`
          : `Skills aligned with ${jobTitle}: ${effectiveMatches.slice(0, 6).join(', ')}`
        : skillCount > 0
          ? `Skills listed: ${skills.slice(0, 5).join(', ')}${skills.length > 5 ? '...' : ''}`
          : 'No skills listed';

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : 'None';

    const explanation =
      effectiveMatches.length > 0
        ? `For ${jobTitle}, ${effectiveMatches.length} skill${effectiveMatches.length === 1 ? '' : 's'} matched the posted requirements or job field (${effectiveMatches.slice(0, 6).join(', ')}${effectiveMatches.length > 6 ? '…' : ''}). Scored as "${bucket}" (${points}/${criteria.maxPoints} points).`
        : skillCount > 0
          ? `The applicant listed ${skillCount} skill${skillCount === 1 ? '' : 's'}, but none matched the required skills or domain of ${jobTitle}.`
          : `No skills were listed on the profile, so this criterion received 0 points for ${jobTitle}.`;

    return {
      points,
      matchedCriteria: bucket,
      details,
      explanation,
      relevantItems:
        effectiveMatches.length > 0 ? effectiveMatches.slice(0, 8) : []
    };
  }
  
  /**
   * Awards scoring
   */
  evaluateAwards(applicantData, criteria) {
    const awards = applicantData.awards || applicantData.recognitions || [];
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';
    const totalCount = Array.isArray(awards) ? awards.length : 0;

    const awardItems = (Array.isArray(awards) ? awards : []).map(a =>
      typeof a === 'string' ? a : a.title || a.name || a.award || String(a)
    );
    const { relevant, irrelevant } = filterRelevantItems(awardItems, job);
    const relevantCount = relevant.length;
    const relevantTitles = relevant.map(r => r.title);
    const excludedTitles = irrelevant.map(r => r.title);

    let matchedSub = null;
    if (relevantCount >= 5) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('5+'));
    } else if (relevantCount >= 3) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('3-4'));
    } else if (relevantCount >= 1) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('1-2'));
    } else {
      matchedSub = criteria.subCriteria.find(s => s.name === 'None');
    }

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : 'None';

    return {
      points,
      matchedCriteria: bucket,
      details:
        relevantCount > 0
          ? `${relevantCount} job-relevant awards (${totalCount} total listed)`
          : totalCount > 0
            ? `0 of ${totalCount} awards relevant to job`
            : 'No awards recorded',
      explanation:
        relevantCount > 0
          ? `${relevantCount} award${relevantCount === 1 ? '' : 's'}/recognition${relevantCount === 1 ? '' : 's'} relevant to ${jobTitle}: ${relevantTitles.join(', ')}. Scored as "${bucket}" (${points}/${criteria.maxPoints} points).${
              excludedTitles.length
                ? ` ${excludedTitles.length} unrelated award${excludedTitles.length === 1 ? '' : 's'} excluded.`
                : ''
            }`
          : totalCount > 0
            ? `The applicant has ${totalCount} award${totalCount === 1 ? '' : 's'}, but none matched the field or requirements of ${jobTitle}.`
            : `No awards or formal recognitions were found on the profile.`,
      relevantItems: relevantTitles,
      excludedItems: excludedTitles
    };
  }
  
  /**
   * Relevant Experience scoring
   */
  evaluateRelevantExperience(applicantData, criteria) {
    const relevantYears = applicantData.relevantYears || 0;
    const relevantRoles = applicantData.relevantRoles || [];
    const jobTitle = applicantData.jobTitle || 'this position';
    let matchedSub = null;
    
    if (relevantYears >= 5) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('5+'));
    } else if (relevantYears >= 3) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('3-4'));
    } else if (relevantYears >= 1) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('1-2'));
    } else if (relevantYears > 0) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('Somewhat'));
    } else {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('Not Relevant'));
    }

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : 'Not Relevant';

    const roleList = relevantRoles
      .map(r => {
        const yrs = r.years != null ? `, ${r.years}y` : '';
        return `${r.title}${yrs}`;
      })
      .slice(0, 6);
    
    return {
      points,
      matchedCriteria: bucket,
      details:
        relevantYears > 0
          ? `${relevantYears} years relevant (${relevantRoles.length} role${relevantRoles.length === 1 ? '' : 's'})`
          : 'No job-relevant roles identified',
      explanation:
        relevantRoles.length > 0
          ? `${relevantYears} year${relevantYears === 1 ? '' : 's'} of experience directly relevant to ${jobTitle} from: ${roleList.join('; ')}${relevantRoles.length > 6 ? '…' : ''}. Only roles aligned with this posting's field and requirements are counted. Classified as "${bucket}" (${points}/${criteria.maxPoints} points).`
          : `No work history titles or duties matched the domain/requirements of ${jobTitle}. Relevant experience scored as "${bucket}" (${points}/${criteria.maxPoints} points).`,
      relevantItems: roleList
    };
  }
  
  /**
   * Certifications scoring — only job-relevant certifications count
   */
  evaluateCertifications(applicantData, criteria) {
    const certifications = applicantData.certifications || [];
    const job = applicantData.job || null;
    const jobTitle = applicantData.jobTitle || 'this position';
    const totalCount = Array.isArray(certifications) ? certifications.length : 0;

    const { relevant, irrelevant } = filterRelevantItems(certifications, job);
    const relevantCount = relevant.length;
    const relevantTitles = relevant.map(r => r.title);
    const excludedTitles = irrelevant.map(r => r.title);

    let matchedSub = null;
    if (relevantCount >= 3) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('3+'));
    } else if (relevantCount >= 2) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('2 certifications'));
    } else if (relevantCount >= 1) {
      matchedSub = criteria.subCriteria.find(s => s.name.includes('1 certification'));
    } else {
      matchedSub = criteria.subCriteria.find(s => s.name === 'None');
    }

    const points = matchedSub ? matchedSub.points : 0;
    const bucket = matchedSub ? matchedSub.name : 'None';

    let explanation;
    if (relevantCount === 0) {
      explanation =
        totalCount === 0
          ? `No professional certifications were found on the profile, so this criterion received 0 points for ${jobTitle}.`
          : `The applicant listed ${totalCount} certification${totalCount === 1 ? '' : 's'}, but none were judged relevant to ${jobTitle}${
              excludedTitles.length
                ? ` (e.g. ${excludedTitles.slice(0, 3).join(', ')}${excludedTitles.length > 3 ? '…' : ''})`
                : ''
            }. Only credentials aligned with the job title, required skills, or posting requirements are counted.`;
    } else {
      explanation = `${relevantCount} job-relevant certification${relevantCount === 1 ? '' : 's'} counted for ${jobTitle}: ${relevantTitles.join(', ')}. This maps to "${bucket}" (${points}/${criteria.maxPoints} points).${
        excludedTitles.length
          ? ` ${excludedTitles.length} other certification${excludedTitles.length === 1 ? '' : 's'} were excluded as not related to this role.`
          : ''
      }`;
    }

    return {
      points,
      matchedCriteria: bucket,
      details:
        relevantCount > 0
          ? `${relevantCount} job-relevant certification${relevantCount === 1 ? '' : 's'} (${totalCount} total listed)`
          : totalCount > 0
            ? `0 of ${totalCount} certifications relevant to job`
            : 'No certifications',
      explanation,
      relevantItems: relevantTitles,
      excludedItems: excludedTitles
    };
  }
}

module.exports = PDSScoringService;
