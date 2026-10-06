/**
 * Normalize resume skill data for any profession (not IT-only buckets).
 */

const LEGACY_TECH_LABELS = {
  programmingLanguages: 'Programming Languages',
  frameworksLibraries: 'Frameworks & Libraries',
  frameworks: 'Frameworks & Libraries',
  toolsPlatforms: 'Tools & Platforms',
  tools: 'Tools',
  platforms: 'Platforms',
  databases: 'Databases',
  other: 'Other Skills'
};

const HEALTHCARE_HINTS =
  /\b(nurse|nursing|rn|lpn|medical|clinical|healthcare|hospital|patient|physician|doctor|midwife|pharmac|therapist|caregiver|bsn|bs nursing)\b/i;

const IT_HINTS =
  /\b(software|developer|engineer|programmer|devops|full.?stack|frontend|backend|information technology|bsit|computer science|data scientist|cybersecurity|web developer)\b/i;

const EDUCATION_HINTS =
  /\b(teacher|professor|educator|instructor|faculty|teaching|education|pedagogy|school|university lecturer)\b/i;

const FINANCE_HINTS =
  /\b(accountant|finance|financial|auditor|bookkeeper|banking|investment|cpa)\b/i;

function uniqueStrings(items) {
  const seen = new Set();
  const out = [];
  for (const item of items || []) {
    const text = String(item || '').trim();
    if (!text) continue;
    const key = text.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(text);
  }
  return out;
}

function collectText(resumeData) {
  const parts = [
    resumeData?.personalInfo?.professionalTitle,
    resumeData?.professionalSummary,
    ...(resumeData?.coreCompetencies || []),
    ...(resumeData?.workExperience || []).map(w => `${w.position} ${w.company}`),
    ...(resumeData?.education || []).map(e => `${e.degree} ${e.institution}`)
  ];
  return parts.filter(Boolean).join(' ');
}

function inferProfessionalField(resumeData, explicitField) {
  if (explicitField && String(explicitField).trim()) {
    return String(explicitField).trim();
  }

  const blob = collectText(resumeData);
  if (HEALTHCARE_HINTS.test(blob)) return 'Healthcare';
  if (IT_HINTS.test(blob)) return 'Information Technology';
  if (EDUCATION_HINTS.test(blob)) return 'Education';
  if (FINANCE_HINTS.test(blob)) return 'Finance';
  return 'General';
}

function defaultSkillsSectionTitle(field) {
  if (field === 'Information Technology') return 'Technical Skills';
  return 'Skills';
}

function defaultToolsCategoryName(field) {
  switch (field) {
    case 'Healthcare':
      return 'Medical Systems & Equipment';
    case 'Information Technology':
      return 'Tools & Platforms';
    case 'Education':
      return 'Teaching Tools & Platforms';
    case 'Finance':
      return 'Finance Tools & Systems';
    default:
      return 'Tools & Platforms';
  }
}

function flattenLegacyTechnicalSkills(technicalSkills, field) {
  if (!technicalSkills || typeof technicalSkills !== 'object') return [];

  if (field !== 'Information Technology') {
    const allSkills = uniqueStrings(
      Object.values(technicalSkills).flatMap(skills =>
        Array.isArray(skills) ? skills : []
      )
    );
    if (!allSkills.length) return [];
    return [{ name: 'Skills', skills: allSkills }];
  }

  const categories = [];
  for (const [key, skills] of Object.entries(technicalSkills)) {
    const list = uniqueStrings(Array.isArray(skills) ? skills : []);
    if (!list.length) continue;
    categories.push({
      name: LEGACY_TECH_LABELS[key] || key.replace(/([A-Z])/g, ' $1').trim(),
      skills: list
    });
  }
  return categories;
}

const IT_CATEGORY_PATTERN =
  /programming|language|framework|library|database|tool|platform|technical/i;

function finalizeCategories(categories, field) {
  const filtered = categories.filter(cat => cat.name && cat.skills.length);
  if (field === 'Information Technology') return filtered;

  const allSkills = uniqueStrings(filtered.flatMap(cat => cat.skills));
  if (!allSkills.length) return [];

  const hasMeaningfulGroups = filtered.some(
    cat => cat.name !== 'Skills' && !IT_CATEGORY_PATTERN.test(cat.name)
  );
  if (hasMeaningfulGroups && filtered.length > 1) {
    return filtered.map(cat => ({
      name: IT_CATEGORY_PATTERN.test(cat.name) ? 'Skills' : cat.name,
      skills: cat.skills
    }));
  }

  return [{ name: 'Skills', skills: allSkills }];
}

function convertLegacyToSkillCategories(resumeData, field) {
  const tech = resumeData?.technicalSkills || {};
  const isIt = field === 'Information Technology';

  if (!isIt) {
    const allSkills = uniqueStrings([
      ...(tech.programmingLanguages || []),
      ...(tech.frameworksLibraries || tech.frameworks || []),
      ...(tech.databases || []),
      ...(tech.toolsPlatforms || []),
      ...(tech.tools || []),
      ...(tech.platforms || []),
      ...(tech.other || [])
    ]);
    if (!allSkills.length) return [];
    return [{ name: 'Skills', skills: allSkills }];
  }

  const categories = [];
  const programming = uniqueStrings(tech.programmingLanguages);
  const frameworks = uniqueStrings(
    tech.frameworksLibraries || tech.frameworks
  );
  const databases = uniqueStrings(tech.databases);
  const tools = uniqueStrings([
    ...(tech.toolsPlatforms || []),
    ...(tech.tools || []),
    ...(tech.platforms || [])
  ]);
  const other = uniqueStrings(tech.other);

  if (programming.length) {
    categories.push({ name: 'Programming Languages', skills: programming });
  }
  if (frameworks.length) {
    categories.push({ name: 'Frameworks & Libraries', skills: frameworks });
  }
  if (databases.length) {
    categories.push({ name: 'Databases', skills: databases });
  }
  if (tools.length) {
    categories.push({ name: 'Tools & Platforms', skills: tools });
  }
  if (other.length) {
    categories.push({ name: 'Other Technical Skills', skills: other });
  }

  return categories;
}

function normalizeSkillCategories(rawCategories) {
  if (!Array.isArray(rawCategories)) return [];

  return rawCategories
    .map(cat => ({
      name: String(cat?.name || cat?.category || '').trim(),
      skills: uniqueStrings(cat?.skills || cat?.items || [])
    }))
    .filter(cat => cat.name && cat.skills.length);
}

function buildTechnicalSkillsFromCategories(categories) {
  const technicalSkills = {
    programmingLanguages: [],
    frameworksLibraries: [],
    toolsPlatforms: [],
    databases: [],
    other: []
  };

  for (const cat of categories) {
    const name = cat.name.toLowerCase();
    if (/programming|language/.test(name)) {
      technicalSkills.programmingLanguages.push(...cat.skills);
    } else if (/framework|library/.test(name)) {
      technicalSkills.frameworksLibraries.push(...cat.skills);
    } else if (/database|data store/.test(name)) {
      technicalSkills.databases.push(...cat.skills);
    } else if (/tool|platform|system|equipment|software|medical/.test(name)) {
      technicalSkills.toolsPlatforms.push(...cat.skills);
    } else {
      technicalSkills.other.push(...cat.skills);
    }
  }

  for (const key of Object.keys(technicalSkills)) {
    technicalSkills[key] = uniqueStrings(technicalSkills[key]);
  }

  return technicalSkills;
}

function getAllSkills(resumeData) {
  const normalized = normalizeResumeSkills(resumeData);
  const fromCategories = (normalized.skillCategories || []).flatMap(
    cat => cat.skills
  );
  const fromCompetencies = normalized.coreCompetencies || [];
  return uniqueStrings([...fromCategories, ...fromCompetencies]);
}

function normalizeResumeSkills(resumeData) {
  if (!resumeData || typeof resumeData !== 'object') {
    return resumeData;
  }

  const copy = { ...resumeData };
  const field = inferProfessionalField(
    copy,
    copy.professionalField || copy.metadata?.targetIndustry
  );

  let categories = normalizeSkillCategories(copy.skillCategories);

  if (!categories.length) {
    categories = convertLegacyToSkillCategories(copy, field);
  }

  if (!categories.length && copy.technicalSkills) {
    categories = flattenLegacyTechnicalSkills(copy.technicalSkills, field);
  }

  categories = finalizeCategories(categories, field);

  copy.professionalField = field;
  copy.skillsSectionTitle =
    field === 'Information Technology'
      ? copy.skillsSectionTitle?.trim() || 'Technical Skills'
      : 'Skills';
  copy.skillCategories = categories;
  copy.technicalSkills = buildTechnicalSkillsFromCategories(categories);

  return copy;
}

module.exports = {
  normalizeResumeSkills,
  getAllSkills,
  inferProfessionalField,
  defaultSkillsSectionTitle
};
