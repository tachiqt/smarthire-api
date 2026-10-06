const {
  formatEducationForPrompt,
  detectHighestEducationLevel,
  hasComputingRelatedEducation,
  getEducationDegreeText
} = require('./educationMatch');
const {
  filterRelevantItems,
  normalizeItemTitle
} = require('./jobRelevanceMatch');
const { parseTrainingDuration } = require('./trainingDuration');

function normalizeList(items, limit = 20) {
  return (Array.isArray(items) ? items : [])
    .map(item =>
      typeof item === 'string'
        ? item.trim()
        : normalizeItemTitle(item)
    )
    .filter(Boolean)
    .slice(0, limit);
}

function mapWorkExperience(workExperience = [], limit = 10) {
  return workExperience.slice(0, limit).map(w => ({
    title: w.positionTitle || w.title || w.position || '',
    company: w.companyName || w.company || '',
    from: w.startDate || w.from || '',
    to: w.endDate || w.to || '',
    summary: String(w.duties || w.description || w.responsibilities || '')
      .slice(0, 280)
  }));
}

/**
 * Build a verified facts document (RAG context) from parsed profile + rule-based scores.
 * The AI must ONLY reference data in this object.
 */
function buildRankingVerifiedFacts(applicant, job, pdsBreakdown) {
  const educationRecords = formatEducationForPrompt(applicant.education || [], 10);
  const highestEducation = detectHighestEducationLevel(applicant.education || []);

  const allTrainings = normalizeList(
    applicant.training || applicant.trainingSeminars || []
  );
  const allCertifications = normalizeList(applicant.certifications || []);
  const { relevant: relTrain, irrelevant: exclTrain } = filterRelevantItems(
    applicant.training || applicant.trainingSeminars || [],
    job
  );
  const { relevant: relCert, irrelevant: exclCert } = filterRelevantItems(
    applicant.certifications || [],
    job
  );

  const criteriaFacts = {};
  for (const [key, c] of Object.entries(pdsBreakdown?.criteriaScores || {})) {
    if (!c || c.enabled === false) continue;
    criteriaFacts[key] = {
      label: c.label,
      earnedPoints: c.earnedPoints,
      maxPoints: c.maxPoints,
      weight: c.weight,
      matchedCriteria: c.matchedCriteria,
      explanation: c.explanation || c.details || '',
      relevantItems: c.relevantItems || [],
      excludedItems: c.excludedItems || []
    };
  }

  const totalYears = Number(applicant.totalYears) || 0;
  const relevantYears = Math.min(
    Number(applicant.relevantYears) || 0,
    totalYears
  );
  const relevantRoles = (applicant.relevantRoles || []).map(r => ({
    title: r.title,
    company: r.company,
    years: r.years,
    from: r.from,
    to: r.to
  }));

  const relevantTrainingsDetailed = relTrain.map(r => {
    const duration = parseTrainingDuration(r.item);
    return { title: r.title, duration: duration.label, days: duration.days };
  });

  return {
    source: 'verified_profile_and_rule_based_scores',
    applicant: {
      fullName: applicant.fullName || '',
      email: applicant.email || '',
      location: applicant.location || '',
      totalYearsExperience: totalYears,
      relevantYearsExperience: relevantYears,
      relevantRoles,
      skills: (applicant.skills || []).slice(0, 40),
      educationRecords,
      highestEducationLevel: highestEducation.label,
      highestEducationDegree: highestEducation.degreeText,
      hasComputingRelatedDegree: hasComputingRelatedEducation(
        applicant.education || []
      ),
      workExperience: mapWorkExperience(applicant.workExperience || []),
      allTrainingsListed: allTrainings,
      jobRelevantTrainings: relTrain.map(r => r.title),
      jobRelevantTrainingsDetailed: relevantTrainingsDetailed,
      excludedTrainings: exclTrain.map(r => r.title),
      allCertificationsListed: allCertifications,
      jobRelevantCertifications: relCert.map(r => r.title),
      excludedCertifications: exclCert.map(r => r.title),
      eligibility: normalizeList(applicant.eligibility || [], 10),
      awards: normalizeList(applicant.awards || [], 10),
      profileCompleteness: applicant.profileCompleteness || {}
    },
    job: {
      title: job?.title || '',
      department: job?.department || '',
      requiredSkills: job?.skills || [],
      educationLevel: job?.educationLevel || '',
      experienceLevel: job?.experienceLevel || '',
      experienceYearsMin: job?.experienceYearsMin || 0,
      experienceYearsMax: job?.experienceYearsMax || 0,
      location: job?.location || '',
      employmentType: job?.employmentType || ''
    },
    computedScores: {
      ruleBasedTotalScore: pdsBreakdown?.totalScore ?? null,
      ruleBasedMaxScore: pdsBreakdown?.maxPossibleScore ?? null,
      ruleBasedPercentage: pdsBreakdown?.percentage ?? null,
      criteria: criteriaFacts
    }
  };
}

function buildDeterministicSummary(facts) {
  const a = facts.applicant;
  const j = facts.job;
  const parts = [];

  if (a.fullName) {
    parts.push(`${a.fullName} was evaluated for ${j.title || 'this role'}.`);
  }

  if (a.highestEducationDegree) {
    parts.push(
      `Verified highest education: ${a.highestEducationDegree} (${a.highestEducationLevel}).`
    );
  } else {
    parts.push('No verified education records were found on the profile.');
  }

  parts.push(
    `Total work experience: ${a.totalYearsExperience} year${a.totalYearsExperience === 1 ? '' : 's'}. Relevant experience for this role: ${a.relevantYearsExperience} year${a.relevantYearsExperience === 1 ? '' : 's'}.`
  );

  if (a.relevantRoles?.length) {
    parts.push(
      `Job-relevant roles: ${a.relevantRoles.map(r => `${r.title} (${r.years}y)`).join(', ')}.`
    );
  }

  if (a.skills?.length) {
    parts.push(`Skills on profile: ${a.skills.slice(0, 8).join(', ')}.`);
  }

  if (a.jobRelevantTrainingsDetailed?.length) {
    parts.push(
      `Job-relevant trainings (duration-weighted): ${a.jobRelevantTrainingsDetailed.map(t => `${t.title} [${t.duration}]`).join(', ')}.`
    );
  } else if (a.jobRelevantTrainings.length) {
    parts.push(
      `Job-relevant trainings counted: ${a.jobRelevantTrainings.join(', ')}.`
    );
  } else if (a.allTrainingsListed.length) {
    parts.push(
      `No job-relevant trainings were found among ${a.allTrainingsListed.length} listed.`
    );
  } else {
    parts.push('No training records on profile.');
  }

  if (a.jobRelevantCertifications.length) {
    parts.push(
      `Job-relevant certifications counted: ${a.jobRelevantCertifications.join(', ')}.`
    );
  } else if (a.allCertificationsListed.length) {
    parts.push(
      `No job-relevant certifications among ${a.allCertificationsListed.length} listed.`
    );
  } else {
    parts.push('No certification records on profile.');
  }

  if (facts.computedScores.ruleBasedPercentage != null) {
    parts.push(
      `Rule-based criteria score: ${Math.round(facts.computedScores.ruleBasedPercentage)}%.`
    );
  }

  return parts.join(' ').slice(0, 900);
}

function buildDeterministicStrengths(facts) {
  const a = facts.applicant;
  const strengths = [];

  if (a.highestEducationDegree) {
    strengths.push(`Verified education: ${a.highestEducationDegree}`);
  }
  if (a.hasComputingRelatedDegree && /developer|software|it|engineer/i.test(facts.job.title || '')) {
    strengths.push('Computing/IT-related degree aligns with the role');
  }
  if (a.skills?.length) {
    const matched = (facts.job.requiredSkills || []).filter(skill =>
      a.skills.some(s => s.includes(String(skill).toLowerCase()) || String(skill).toLowerCase().includes(s))
    );
    if (matched.length) {
      strengths.push(`Matched required skills: ${matched.join(', ')}`);
    }
  }
  if (a.relevantRoles?.length) {
    strengths.push(
      `Relevant experience: ${a.relevantRoles.map(r => r.title).join(', ')}`
    );
  }
  if (a.jobRelevantCertifications.length) {
    strengths.push(
      `Relevant certifications: ${a.jobRelevantCertifications.join(', ')}`
    );
  }
  if (a.jobRelevantTrainings.length) {
    strengths.push(
      `Relevant trainings: ${a.jobRelevantTrainings.join(', ')}`
    );
  }

  return strengths.slice(0, 6);
}

function buildDeterministicConcerns(facts) {
  const a = facts.applicant;
  const j = facts.job;
  const concerns = [];

  if (j.experienceYearsMin > 0 && a.totalYearsExperience < j.experienceYearsMin) {
    concerns.push(
      `Total experience is ${a.totalYearsExperience} year${a.totalYearsExperience === 1 ? '' : 's'}, below the ${j.experienceYearsMin}-year minimum.`
    );
  }
  if (a.relevantYearsExperience === 0 && j.experienceYearsMin > 0) {
    concerns.push('No verified work history directly relevant to this job title.');
  }
  if (!a.allTrainingsListed.length) {
    concerns.push('No training/seminar records on profile.');
  } else if (!a.jobRelevantTrainings.length) {
    concerns.push(
      'No trainings on profile are relevant to this specific job.'
    );
  }
  if (!a.allCertificationsListed.length) {
    concerns.push('No professional certifications on profile.');
  } else if (!a.jobRelevantCertifications.length) {
    concerns.push(
      'No certifications on profile are relevant to this specific job.'
    );
  }
  if (!a.skills?.length) {
    concerns.push('No skills listed on profile.');
  }

  return concerns.slice(0, 6);
}

function textContradictsFacts(text, facts) {
  const t = String(text || '').toLowerCase();
  if (!t) return false;

  const a = facts.applicant;
  const edu = a.highestEducationLevel.toLowerCase();
  const actualDegree = (a.highestEducationDegree || '').toLowerCase();

  if (edu.includes('bachelor')) {
    if (
      /\b(master'?s?|mba|graduate degree)\b/i.test(t) &&
      !actualDegree.includes('master')
    ) {
      return true;
    }
  }
  if (
    edu.includes('master') &&
    /\bbachelor\b/i.test(t) &&
    !actualDegree.includes('bachelor')
  ) {
    return true;
  }
  if (/\b(phd|doctorate)\b/i.test(t) && !edu.includes('doctor')) {
    return true;
  }

  if (/\b\d+\s+year/i.test(t)) {
    const match = t.match(/(\d+(?:\.\d+)?)\s+year/i);
    if (match) {
      const claimed = parseFloat(match[1]);
      if (claimed > a.totalYearsExperience + 0.5) return true;
    }
  }

  if (/honors|with honors|cum laude|magna|summa/i.test(t)) {
    const hasHonors = (a.educationRecords || []).some(e =>
      /honors|laude|distinction/i.test(`${e.degree} ${e.honors}`)
    );
    if (!hasHonors) return true;
  }

  return false;
}

function sanitizeAiAssessment(aiResult, facts, pdsBreakdown) {
  const sanitized = { ...aiResult };

  sanitized.strengths = (sanitized.strengths || []).filter(
    s => !textContradictsFacts(s, facts)
  );
  sanitized.concerns = (sanitized.concerns || []).filter(
    c => !textContradictsFacts(c, facts)
  );
  sanitized.reasons = (sanitized.reasons || []).filter(
    r => !textContradictsFacts(r, facts)
  );

  if (textContradictsFacts(sanitized.summary, facts)) {
    sanitized.summary = buildDeterministicSummary(facts);
  } else if (!sanitized.summary) {
    sanitized.summary = buildDeterministicSummary(facts);
  }

  if (!sanitized.strengths?.length) {
    sanitized.strengths = buildDeterministicStrengths(facts);
  }
  if (!sanitized.concerns?.length) {
    sanitized.concerns = buildDeterministicConcerns(facts);
  }

  const criteriaFacts = facts.computedScores.criteria || {};
  const notesMap = {};
  for (const note of sanitized.criteriaNotes || []) {
    if (note?.criterion && note?.comment) {
      notesMap[note.criterion] = note.comment;
    }
  }

  sanitized.criteriaNotes = Object.entries(criteriaFacts).map(([key, c]) => {
    const aiComment = notesMap[key];
    const baseExplanation = c.explanation || '';
    const comment =
      aiComment && !textContradictsFacts(aiComment, facts)
        ? aiComment
        : baseExplanation;
    return { criterion: key, comment };
  });

  return sanitized;
}

module.exports = {
  buildRankingVerifiedFacts,
  buildDeterministicSummary,
  buildDeterministicStrengths,
  buildDeterministicConcerns,
  sanitizeAiAssessment,
  textContradictsFacts
};
