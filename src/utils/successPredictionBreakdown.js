const {
  detectHighestEducationLevel,
  educationMatchesPrerequisite,
  getEducationDegreeText,
  formatEducationForPrompt,
  hasComputingRelatedEducation
} = require('./educationMatch');
const {
  filterRelevantItems,
  isItemRelevantToJob,
  getJobPostingText
} = require('./jobDomainMatch');
const { computeExperienceMetrics } = require('./experienceRelevance');

function toPct01(value) {
  return Math.round(Math.min(100, Math.max(0, Number(value) || 0) * 100));
}

function normalizeSkill(s) {
  return String(s || '')
    .toLowerCase()
    .trim();
}

function matchSkillsToJob(applicantSkills = [], job) {
  const jobSkills = (Array.isArray(job?.skills) ? job.skills : []).map(normalizeSkill);
  const userSkills = (applicantSkills || []).map(normalizeSkill).filter(Boolean);
  const matched = [];
  const domainMatched = [];

  for (const skill of userSkills) {
    const directHit = jobSkills.some(
      js => skill.includes(js) || js.includes(skill)
    );
    const domainHit = job ? isItemRelevantToJob(skill, job) : false;
    if (directHit || domainHit) {
      matched.push(skill);
    } else if (jobSkills.length === 0 && domainHit) {
      domainMatched.push(skill);
    }
  }

  const effective = [...new Set([...matched, ...domainMatched])];
  const excluded = userSkills.filter(s => !effective.includes(s));

  const requiredHits = jobSkills.filter(js =>
    userSkills.some(s => s.includes(js) || js.includes(s))
  );
  const missingRequired = jobSkills.filter(js => !requiredHits.includes(js));

  return {
    matched: effective,
    excluded: excluded.slice(0, 12),
    requiredHits,
    missingRequired: missingRequired.slice(0, 8),
    jobSkills
  };
}

function matchEligibility(applicantEligibility = [], job) {
  const appList = (applicantEligibility || [])
    .map(e => (typeof e === 'string' ? e : e.name || e.title || ''))
    .filter(Boolean);
  const jobRequired = Array.isArray(job?.eligibility) ? job.eligibility : [];

  const relevant = job
    ? appList.filter(name => isItemRelevantToJob(name, job))
    : appList;
  const matchedRequired = jobRequired.filter(req =>
    appList.some(
      app =>
        normalizeSkill(app).includes(normalizeSkill(req)) ||
        normalizeSkill(req).includes(normalizeSkill(app))
    )
  );

  return {
    all: appList,
    relevant,
    matchedRequired,
    missingRequired: jobRequired.filter(r => !matchedRequired.includes(r))
  };
}

/**
 * Build ranking-style criterion explanations for Success Prediction.
 */
function buildSuccessPredictionBreakdown(profile, job, options = {}) {
  const {
    scores = {},
    weights = {
      education: 0.18,
      experience: 0.34,
      skills: 0.34,
      eligibility: 0.14
    },
    roleRelevance = 0,
    matchScorePct = 0
  } = options;

  const jobTitle = job?.title || 'this position';
  const jobPostingText = job ? getJobPostingText(job) : '';

  const expMetrics = computeExperienceMetrics(
    profile.workExperience || [],
    job,
    {
      supplementaryExperience: profile.supplementaryExperience || []
    }
  );

  const totalYears = Number(
    options.totalYears ?? expMetrics.totalYears ?? profile.totalYears ?? 0
  );
  const relevantYears = Math.min(
    Number(options.relevantYears ?? expMetrics.relevantYears ?? 0),
    totalYears
  );
  const relevantRoles = options.relevantRoles || expMetrics.relevantRoles || [];

  const highest = detectHighestEducationLevel(profile.education || []);
  const educationRecords = formatEducationForPrompt(profile.education || [], 5);
  const degreeTexts = (profile.education || [])
    .map(getEducationDegreeText)
    .filter(Boolean);
  const fieldAligns =
    job &&
    (degreeTexts.some(d => isItemRelevantToJob(d, job)) ||
      educationMatchesPrerequisite(profile.education || [], jobPostingText));

  const skillMatch = matchSkillsToJob(profile.skills || [], job);
  const eligMatch = matchEligibility(profile.eligibility || [], job);

  const { relevant: relTrain, irrelevant: exclTrain } = filterRelevantItems(
    profile.trainings || [],
    job
  );
  const { relevant: relCert, irrelevant: exclCert } = filterRelevantItems(
    profile.certifications || [],
    job
  );

  const minYears =
    job?.experienceYearsMin ??
    job?.minExperience ??
    (job?.experienceLevel === 'Senior'
      ? 5
      : job?.experienceLevel === 'Mid-Level'
        ? 3
        : job?.experienceLevel === 'Junior'
          ? 1
          : 0);

  const educationPct = toPct01(scores.educationScore);
  const experiencePct = toPct01(scores.experienceScore);
  const skillsPct = toPct01(scores.skillsScore);
  const eligibilityPct = toPct01(scores.eligibilityScore);
  const rolePct = Math.round(Math.min(100, Math.max(0, roleRelevance * 100)));

  const weightPct = key => Math.round((weights[key] || 0) * 100);

  const contribution = (scorePct, weightKey) =>
    Math.round((scorePct / 100) * (weights[weightKey] || 0) * 1000) / 10;

  const educationExplanation = !educationRecords.length
    ? `No education records were found on your profile. For ${jobTitle}, education scored ${educationPct}% (${contribution(educationPct, 'education')} of ${matchScorePct}% overall) because qualifications could not be verified.`
    : `Your highest verified qualification is ${highest.degreeText || highest.label}.${fieldAligns ? ` This degree/field aligns with the requirements of ${jobTitle}.` : jobPostingText ? ` Review whether ${highest.degreeText || highest.label} meets the specific field requirements listed for ${jobTitle}.` : ''} Education contributes ${contribution(educationPct, 'education')} points toward your ${matchScorePct}% match (weight ${weightPct('education')}%).`;

  const roleList = relevantRoles
    .slice(0, 6)
    .map(r => `${r.title}${r.years != null ? ` (${r.years}y)` : ''}`)
    .join('; ');

  const experienceExplanation =
    relevantRoles.length > 0
      ? `You have ${totalYears} year${totalYears === 1 ? '' : 's'} total experience, with ${relevantYears} year${relevantYears === 1 ? '' : 's'} directly relevant to ${jobTitle}${roleList ? `: ${roleList}` : ''}. ${minYears > 0 ? `This posting asks for at least ${minYears} year${minYears === 1 ? '' : 's'}.` : ''} Experience contributes ${contribution(experiencePct, 'experience')} points (weight ${weightPct('experience')}%).`
      : totalYears > 0
        ? `You have ${totalYears} year${totalYears === 1 ? '' : 's'} of work history, but no roles clearly matched the domain or requirements of ${jobTitle}. Experience scored ${experiencePct}% and adds ${contribution(experiencePct, 'experience')} points toward your overall match.`
        : `No dated work experience was found on your profile. Experience scored ${experiencePct}% for ${jobTitle}.`;

  const skillsExplanation =
    skillMatch.matched.length > 0
      ? `${skillMatch.matched.length} skill${skillMatch.matched.length === 1 ? '' : 's'} on your profile match ${jobTitle}${skillMatch.jobSkills.length ? ` (posted: ${skillMatch.jobSkills.slice(0, 6).join(', ')}${skillMatch.jobSkills.length > 6 ? '…' : ''})` : ''}: ${skillMatch.matched.slice(0, 8).join(', ')}${skillMatch.matched.length > 8 ? '…' : ''}. Skills contribute ${contribution(skillsPct, 'skills')} points (weight ${weightPct('skills')}%).${skillMatch.missingRequired.length ? ` Still missing from posting: ${skillMatch.missingRequired.join(', ')}.` : ''}`
      : (profile.skills || []).length > 0
        ? `You listed ${profile.skills.length} skill${profile.skills.length === 1 ? '' : 's'}, but none matched the required skills or career field of ${jobTitle}. Skills scored ${skillsPct}%.`
        : `No skills were listed on your profile, so skills scored ${skillsPct}% for ${jobTitle}.`;

  const eligibilityExplanation =
    eligMatch.all.length === 0
      ? `No civil service eligibility or professional license was recorded. For ${jobTitle}, eligibility scored ${eligibilityPct}%.`
      : eligMatch.matchedRequired.length > 0
        ? `Your eligibilities (${eligMatch.all.join(', ')}) include ${eligMatch.matchedRequired.join(', ')}, which match what ${jobTitle} requires. Eligibility adds ${contribution(eligibilityPct, 'eligibility')} points (weight ${weightPct('eligibility')}%).`
        : eligMatch.relevant.length > 0
          ? `Recorded: ${eligMatch.all.join(', ')}. ${eligMatch.relevant.join(', ')} align${eligMatch.relevant.length === 1 ? 's' : ''} with the field of ${jobTitle}. Eligibility scored ${eligibilityPct}%.`
          : `Recorded eligibilities (${eligMatch.all.join(', ')}) did not match the posted requirements${eligMatch.missingRequired.length ? ` (${eligMatch.missingRequired.join(', ')})` : ''} for ${jobTitle}.`;

  const roleExplanation =
    rolePct >= 70
      ? `Your past job titles and career domain strongly align with ${jobTitle} (${rolePct}% role relevance). This boosts experience and skills scoring.`
      : rolePct >= 45
        ? `Partial alignment between your work history and ${jobTitle} (${rolePct}% role relevance). Highlight the most related roles when you apply.`
        : `Your work titles appear in a different field from ${jobTitle} (${rolePct}% role relevance), which lowers your predicted success unless you show transferable skills.`;

  const criteriaBreakdown = {
    education: {
      label: 'Education',
      score: educationPct,
      weight: weightPct('education'),
      weightedContribution: contribution(educationPct, 'education'),
      matchedCriteria: highest.label,
      explanation: educationExplanation,
      relevantItems: degreeTexts.slice(0, 4),
      excludedItems: []
    },
    experience: {
      label: 'Experience',
      score: experiencePct,
      weight: weightPct('experience'),
      weightedContribution: contribution(experiencePct, 'experience'),
      matchedCriteria:
        relevantYears >= minYears && minYears > 0
          ? 'Meets minimum'
          : relevantYears > 0
            ? `${relevantYears}y relevant`
            : totalYears > 0
              ? `${totalYears}y total`
              : 'None recorded',
      explanation: experienceExplanation,
      relevantItems: relevantRoles.map(r => r.title).slice(0, 8),
      excludedItems: (profile.positionTitles || [])
        .filter(t => !relevantRoles.some(r => r.title === t))
        .slice(0, 6)
    },
    skills: {
      label: 'Skills',
      score: skillsPct,
      weight: weightPct('skills'),
      weightedContribution: contribution(skillsPct, 'skills'),
      matchedCriteria:
        skillMatch.matched.length >= 5
          ? '5+ matched'
          : skillMatch.matched.length >= 3
            ? '3–4 matched'
            : skillMatch.matched.length >= 1
              ? `${skillMatch.matched.length} matched`
              : 'None matched',
      explanation: skillsExplanation,
      relevantItems: skillMatch.matched.slice(0, 10),
      excludedItems: skillMatch.excluded.slice(0, 8),
      missingRequired: skillMatch.missingRequired
    },
    eligibility: {
      label: 'Eligibility',
      score: eligibilityPct,
      weight: weightPct('eligibility'),
      weightedContribution: contribution(eligibilityPct, 'eligibility'),
      matchedCriteria:
        eligMatch.matchedRequired.length > 0
          ? eligMatch.matchedRequired.join(', ')
          : eligMatch.relevant[0] || eligMatch.all[0] || 'None',
      explanation: eligibilityExplanation,
      relevantItems: eligMatch.relevant.length
        ? eligMatch.relevant
        : eligMatch.all.slice(0, 4),
      excludedItems: eligMatch.all.filter(e => !eligMatch.relevant.includes(e))
    },
    roleRelevance: {
      label: 'Role relevance',
      score: rolePct,
      weight: 0,
      weightedContribution: 0,
      matchedCriteria: rolePct >= 70 ? 'Strong' : rolePct >= 45 ? 'Partial' : 'Low',
      explanation: roleExplanation,
      relevantItems: (profile.positionTitles || []).slice(0, 6),
      excludedItems: []
    },
    trainings: {
      label: 'Job-relevant trainings',
      score: relTrain.length > 0 ? Math.min(100, relTrain.length * 25) : 0,
      weight: 0,
      weightedContribution: 0,
      matchedCriteria: `${relTrain.length} counted`,
      explanation:
        relTrain.length > 0
          ? `${relTrain.length} training/seminar${relTrain.length === 1 ? '' : 's'} on your profile are relevant to ${jobTitle}: ${relTrain.map(r => r.title).join(', ')}.${exclTrain.length ? ` ${exclTrain.length} unrelated training${exclTrain.length === 1 ? '' : 's'} excluded.` : ''}`
          : (profile.trainings || []).length > 0
            ? `You have ${profile.trainings.length} training record${profile.trainings.length === 1 ? '' : 's'}, but none matched ${jobTitle}'s field or requirements.`
            : `No training records on profile.`,
      relevantItems: relTrain.map(r => r.title),
      excludedItems: exclTrain.map(r => r.title)
    },
    certifications: {
      label: 'Job-relevant certifications',
      score: relCert.length > 0 ? Math.min(100, relCert.length * 33) : 0,
      weight: 0,
      weightedContribution: 0,
      matchedCriteria: `${relCert.length} counted`,
      explanation:
        relCert.length > 0
          ? `${relCert.length} certification${relCert.length === 1 ? '' : 's'} relevant to ${jobTitle}: ${relCert.map(r => r.title).join(', ')}.${exclCert.length ? ` ${exclCert.length} excluded as unrelated.` : ''}`
          : (profile.certifications || []).length > 0
            ? `Certifications listed but none judged relevant to ${jobTitle}.`
            : `No certifications on profile.`,
      relevantItems: relCert.map(r => r.title),
      excludedItems: exclCert.map(r => r.title)
    }
  };

  const strengths = [];
  const gaps = [];

  if (educationPct >= 70 && fieldAligns) {
    strengths.push(
      `Education: ${highest.degreeText || highest.label} aligns with ${jobTitle} (${educationPct}%)`
    );
  } else if (educationPct >= 70) {
    strengths.push(
      `Education level meets the posting tier (${highest.label}, ${educationPct}%)`
    );
  } else if (educationRecords.length && educationPct < 50) {
    gaps.push(
      `Education may be below or less related to ${jobTitle}'s requirements (${educationPct}%)`
    );
  }

  if (relevantYears >= minYears && minYears > 0) {
    strengths.push(
      `${relevantYears}y relevant experience meets the ${minYears}y requirement for ${jobTitle}`
    );
  } else if (relevantYears > 0) {
    strengths.push(
      `${relevantYears}y of experience directly related to ${jobTitle}${roleList ? `: ${roleList.split('; ')[0]}` : ''}`
    );
  } else if (totalYears > 0 && experiencePct < 50) {
    gaps.push(
      `Work history (${totalYears}y) does not clearly match ${jobTitle}'s domain`
    );
  } else if (totalYears <= 0) {
    gaps.push('Add dated work experience on your PDS/resume');
  }

  if (skillMatch.matched.length >= 3) {
    strengths.push(
      `Skills match: ${skillMatch.matched.slice(0, 5).join(', ')} (${skillsPct}%)`
    );
  } else if (skillMatch.missingRequired.length) {
    gaps.push(
      `Missing posted skills: ${skillMatch.missingRequired.slice(0, 4).join(', ')}`
    );
  } else if ((profile.skills || []).length && skillsPct < 45) {
    gaps.push(`Skills on profile do not align with ${jobTitle}'s field`);
  }

  if (eligMatch.matchedRequired.length) {
    strengths.push(
      `Eligibility match: ${eligMatch.matchedRequired.join(', ')}`
    );
  } else if (eligMatch.missingRequired.length) {
    gaps.push(
      `Posting requires eligibility you have not listed: ${eligMatch.missingRequired.join(', ')}`
    );
  }

  if (relCert.length) {
    strengths.push(
      `Relevant certification${relCert.length === 1 ? '' : 's'}: ${relCert.map(r => r.title).slice(0, 3).join(', ')}`
    );
  }
  if (relTrain.length) {
    strengths.push(
      `Relevant training: ${relTrain.map(r => r.title).slice(0, 2).join(', ')}`
    );
  }

  if (rolePct >= 70) {
    strengths.push(`Career titles align with ${jobTitle} (${rolePct}% role fit)`);
  } else if (rolePct < 45 && totalYears > 0) {
    gaps.push(`Past roles are in a different field from ${jobTitle}`);
  }

  const totalContribution = Math.round(
    (contribution(educationPct, 'education') +
      contribution(experiencePct, 'experience') +
      contribution(skillsPct, 'skills') +
      contribution(eligibilityPct, 'eligibility')) *
      10
  ) / 10;

  const summary =
    matchScorePct >= 80
      ? `Strong ${matchScorePct}% match for ${jobTitle}. About ${totalContribution}% of your score comes from verified education, experience, skills, and eligibility on your profile. You have a high chance of being shortlisted if your documents are complete.`
      : matchScorePct >= 65
        ? `Good ${matchScorePct}% fit for ${jobTitle}. Review the criterion breakdown below to see what is working and what to emphasize in your application.`
        : matchScorePct >= 45
          ? `Partial ${matchScorePct}% fit for ${jobTitle}. Strengthen the gaps listed below — especially skills and relevant experience — before applying.`
          : `Low ${matchScorePct}% fit for ${jobTitle}. Your profile is better suited to other openings; use the breakdown to see which criteria pulled the score down.`;

  return {
    criteriaBreakdown,
    summary,
    strengths: strengths.slice(0, 6),
    gaps: gaps.slice(0, 6),
    verifiedFacts: {
      jobTitle,
      totalYears,
      relevantYears,
      relevantRoles: relevantRoles.slice(0, 8),
      highestEducation: highest.degreeText || highest.label,
      hasComputingDegree: hasComputingRelatedEducation(profile.education || []),
      matchedSkills: skillMatch.matched.slice(0, 15),
      jobRelevantTrainings: relTrain.map(r => r.title),
      jobRelevantCertifications: relCert.map(r => r.title),
      excludedTrainings: exclTrain.map(r => r.title),
      excludedCertifications: exclCert.map(r => r.title)
    }
  };
}

const SCORING_SOURCE_LABELS = {
  default: 'System default scoring',
  'company-custom': 'Company scoring criteria',
  'job-custom': 'Job-specific scoring criteria'
};

/**
 * Build success-prediction UI payload from employer ranking PDS breakdown
 * (same criteria, weights, and explanations as admin/employer ranking).
 */
function buildBreakdownFromPdsScore(pdsBreakdown, job, options = {}) {
  const jobTitle = job?.title || 'this position';
  const criteriaBreakdown = {};
  const criteriaScores = pdsBreakdown?.criteriaScores || {};
  const maxPossible = Number(pdsBreakdown?.maxPossibleScore) || 0;

  for (const [key, c] of Object.entries(criteriaScores)) {
    if (!c || c.enabled === false) continue;
    const pct =
      c.percentage != null
        ? Math.round(c.percentage)
        : c.maxPoints > 0
          ? Math.round((c.earnedPoints / c.maxPoints) * 100)
          : 0;
    const weightedContribution =
      maxPossible > 0
        ? Math.round((Number(c.earnedPoints || 0) / maxPossible) * 1000) / 10
        : 0;

    criteriaBreakdown[key] = {
      label: c.label || key,
      score: pct,
      weight: c.weight,
      weightedContribution,
      matchedCriteria: c.matchedCriteria,
      explanation: c.explanation || c.details || '',
      relevantItems: c.relevantItems || [],
      excludedItems: c.excludedItems || []
    };
  }

  const pdsPct = Math.round(Number(pdsBreakdown?.percentage) || 0);
  const overall = options.overallScore ?? pdsPct;
  const scoringLabel =
    SCORING_SOURCE_LABELS[options.scoringSource] ||
    SCORING_SOURCE_LABELS.default;
  const comp = options.scoreComposition || {};

  let summary =
    options.aiSummary ||
    `Your ${overall}% match for ${jobTitle} uses the same ${scoringLabel.toLowerCase()} as employer ranking.`;

  if (comp.pdsPercentage != null && comp.aiScore != null && comp.aiWeight) {
    summary = `${overall}% overall for ${jobTitle} — ${comp.pdsPercentage}% from employer criteria (${Math.round((comp.pdsWeight || 0.7) * 100)}% weight) and ${comp.aiScore}% AI assessment (${Math.round((comp.aiWeight || 0.3) * 100)}% weight). Uses ${scoringLabel.toLowerCase()}.`;
  } else if (comp.pdsPercentage != null) {
    summary = `${overall}% match for ${jobTitle} based on ${scoringLabel.toLowerCase()} (${comp.pdsPercentage}% criteria score).`;
  }

  const strengths = Array.isArray(options.strengths) ? options.strengths : [];
  const gaps = Array.isArray(options.gaps) ? options.gaps : [];

  return {
    criteriaBreakdown,
    summary,
    strengths: strengths.slice(0, 6),
    gaps: gaps.slice(0, 6),
    scoringSource: options.scoringSource || 'default',
    scoringSourceLabel: scoringLabel
  };
}

function criterionPct(pdsBreakdown, key) {
  const c = pdsBreakdown?.criteriaScores?.[key];
  if (!c || c.enabled === false) return null;
  if (c.percentage != null) return Math.round(c.percentage);
  if (c.maxPoints > 0) return Math.round((c.earnedPoints / c.maxPoints) * 100);
  return 0;
}

function mapRankingScoreToMatchPayload(profile, job, rankingResult) {
  const {
    overallScore,
    pdsBreakdown,
    pdsPercentage,
    aiScore,
    scoreComposition,
    scoringSource,
    strengths = [],
    gaps = [],
    aiSummary,
    concerns = []
  } = rankingResult;

  const breakdown = buildBreakdownFromPdsScore(pdsBreakdown, job, {
    overallScore,
    scoreComposition,
    scoringSource,
    aiSummary,
    strengths,
    gaps: gaps.length ? gaps : concerns
  });

  const expMetrics = computeExperienceMetrics(
    profile.workExperience || [],
    job,
    { supplementaryExperience: profile.supplementaryExperience || [] }
  );
  const totalYears =
    profile.totalYears != null ? profile.totalYears : expMetrics.totalYears;
  const relevantYears = Math.min(expMetrics.relevantYears, totalYears);

  return {
    matchScore: overallScore,
    matchDetails: {
      educationScore: criterionPct(pdsBreakdown, 'education'),
      experienceScore: criterionPct(pdsBreakdown, 'experience'),
      skillsScore: criterionPct(pdsBreakdown, 'skills'),
      eligibilityScore: criterionPct(pdsBreakdown, 'eligibility'),
      trainingScore: criterionPct(pdsBreakdown, 'training'),
      relevantExperienceScore: criterionPct(pdsBreakdown, 'relevantExperience'),
      certificationsScore: criterionPct(pdsBreakdown, 'certifications'),
      awardsScore: criterionPct(pdsBreakdown, 'awards'),
      roleRelevance: criterionPct(pdsBreakdown, 'relevantExperience'),
      totalYears,
      relevantYears,
      relevantRoles: expMetrics.relevantRoles,
      scoringSource,
      scoringSourceLabel: breakdown.scoringSourceLabel,
      scoreComposition,
      pdsPercentage: pdsPercentage != null ? Math.round(pdsPercentage) : null,
      aiScore: aiScore != null ? Math.round(aiScore) : null,
      criteriaBreakdown: breakdown.criteriaBreakdown
    },
    analysis: {
      summary: breakdown.summary,
      strengths: breakdown.strengths,
      gaps: breakdown.gaps,
      criteriaBreakdown: breakdown.criteriaBreakdown,
      scoringSource,
      scoringSourceLabel: breakdown.scoringSourceLabel,
      scoreComposition,
      source: rankingResult.usedAI ? 'ranking-unified-ai' : 'ranking-unified'
    }
  };
}

module.exports = {
  buildSuccessPredictionBreakdown,
  buildBreakdownFromPdsScore,
  mapRankingScoreToMatchPayload,
  matchSkillsToJob
};
