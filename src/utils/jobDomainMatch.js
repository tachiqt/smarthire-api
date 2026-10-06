/**
 * Job-posting-aware relevance matching for ALL industries (not tech-only).
 * Used by training, certifications, experience, awards, and skills scoring.
 */

const STOP_WORDS = new Set([
  'a', 'an', 'the', 'and', 'or', 'for', 'of', 'in', 'on', 'at', 'to', 'with',
  'by', 'from', 'as', 'is', 'are', 'was', 'were', 'be', 'been', 'being',
  'have', 'has', 'had', 'do', 'does', 'did', 'will', 'would', 'should',
  'could', 'may', 'might', 'must', 'can', 'this', 'that', 'these', 'those',
  'job', 'position', 'role', 'work', 'experience', 'years', 'year',
  'required', 'preferred', 'minimum', 'maximum', 'level', 'related', 'field',
  'degree', 'graduate', 'bachelor', 'master', 'other', 'others', 'general'
]);

/** Career domains — keywords map credentials/experience to job fields. */
const DOMAIN_KEYWORDS = {
  software: [
    'programmer', 'developer', 'software', 'software engineer', 'coding', 'coder',
    'fullstack', 'full-stack', 'frontend', 'backend', 'web developer',
    'mobile developer', 'app developer', 'devops', 'computer programmer',
    'systems analyst', 'ai engineer', 'machine learning', 'python',
    'javascript', 'typescript', 'java', 'react', 'node', 'docker', 'cloud',
    'programming', 'information technology', 'it officer', 'database',
    'cybersecurity', 'network', 'cisco', 'qa engineer', 'test engineer',
    'freelance', 'intern', 'ojt', 'essentials', 'fundamentals', 'bootcamp'
  ],
  data: [
    'data analyst', 'data scientist', 'business intelligence', 'analytics',
    'data engineer', 'statistician', 'sql', 'excel', 'power bi', 'tableau',
    'data science', 'reporting'
  ],
  design: [
    'ui/ux', 'ux designer', 'ui designer', 'graphic designer', 'product designer',
    '3d modeling', 'animation', 'creative', 'illustrator', 'photoshop'
  ],
  admin: [
    'administrative', 'secretary', 'clerk', 'office staff', 'encoder',
    'receptionist', 'office management', 'records', 'documentation', 'executive assistant'
  ],
  finance: [
    'accountant', 'bookkeeper', 'finance', 'auditor', 'treasury', 'budget',
    'accounting', 'taxation', 'cpa', 'financial', 'payroll', 'billing'
  ],
  hr: [
    'human resource', 'hr officer', 'recruiter', 'talent', 'personnel',
    'recruitment', 'compensation', 'employee relations', 'labor law'
  ],
  healthcare: [
    'nurse', 'nursing', 'doctor', 'medical', 'pharmacist', 'midwife',
    'healthcare', 'clinical', 'patient care', 'hospital', 'cpr', 'bls',
    'medical technologist', 'radiology', 'dentist', 'dental'
  ],
  education: [
    'teacher', 'instructor', 'professor', 'tutor', 'educator', 'teaching',
    'pedagogy', 'classroom', 'curriculum', 'faculty', 'lecturer'
  ],
  engineering: [
    'civil engineer', 'mechanical engineer', 'electrical engineer', 'architect',
    'structural', 'autocad', 'surveying', 'construction', 'site engineer'
  ],
  legal: ['lawyer', 'legal', 'paralegal', 'attorney', 'litigation', 'notary'],
  sales: [
    'sales', 'marketing', 'account executive', 'business development',
    'merchandising', 'retail', 'promotion', 'brand'
  ],
  customer_service: [
    'customer service', 'call center', 'support agent', 'helpdesk',
    'client relations', 'customer care'
  ],
  hospitality: [
    'hotel', 'restaurant', 'barista', 'chef', 'housekeeping', 'hospitality',
    'food service', 'culinary', 'front desk'
  ],
  logistics: [
    'warehouse', 'logistics', 'supply chain', 'driver', 'delivery',
    'inventory', 'procurement', 'shipping', 'forklift', 'stock', 'dispatch'
  ],
  agriculture: [
    'agriculture', 'farming', 'livestock', 'crop', 'agribusiness', 'fisheries'
  ],
  government: [
    'government', 'civil service', 'public administration', 'peso', 'lgu',
    'barangay', 'municipal', 'government service'
  ],
  security: [
    'security guard', 'security officer', 'safety', 'fire safety',
    'occupational safety', 'osh', 'guarding'
  ]
};

const RELATED_TERMS = {
  developer: ['development', 'programming', 'software', 'coding'],
  software: ['developer', 'development', 'programming'],
  engineer: ['engineering'],
  nursing: ['nurse', 'healthcare', 'medical', 'clinical'],
  nurse: ['nursing', 'healthcare', 'medical', 'clinical'],
  teacher: ['teaching', 'education', 'instructor', 'pedagogy'],
  accountant: ['accounting', 'finance', 'audit', 'bookkeeping'],
  programmer: ['programming', 'software', 'developer', 'coding'],
  python: ['programming', 'software'],
  javascript: ['programming', 'software', 'web'],
  ai: ['artificial intelligence', 'machine learning', 'ml']
};

/** Title/vocabulary tokens that appear across unrelated industries (e.g. engineer, officer). */
const AMBIGUOUS_PROFESSION_TOKENS = new Set([
  'engineer',
  'developer',
  'analyst',
  'officer',
  'manager',
  'specialist',
  'coordinator',
  'assistant',
  'supervisor',
  'technician',
  'consultant',
  'associate',
  'executive',
  'director',
  'lead',
  'head',
  'staff',
  'representative'
]);

/** Domains that may match each other for career recommendations / relevance. */
const DOMAIN_RELATED = {
  software: ['software', 'data', 'design'],
  data: ['software', 'data', 'finance', 'admin'],
  design: ['software', 'design', 'sales'],
  admin: ['admin', 'finance', 'hr', 'government', 'customer_service'],
  finance: ['finance', 'admin', 'data'],
  hr: ['hr', 'admin'],
  healthcare: ['healthcare'],
  education: ['education', 'admin'],
  engineering: ['engineering', 'construction'],
  legal: ['legal', 'admin', 'government'],
  sales: ['sales', 'marketing', 'customer_service', 'design'],
  customer_service: ['customer_service', 'sales', 'admin', 'hospitality'],
  hospitality: ['hospitality', 'customer_service'],
  logistics: ['logistics', 'admin'],
  agriculture: ['agriculture'],
  government: ['government', 'admin', 'legal'],
  security: ['security', 'healthcare', 'logistics']
};

function stripStemStrandNoise(text) {
  return String(text || '')
    .replace(
      /\bscience\s*,?\s*technology\s*,?\s*engineering\s*(and|&)\s*mathematics\b/gi,
      ' '
    )
    .replace(/\bstem\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function areCareerDomainsAligned(applicantDomains = [], jobDomains = []) {
  const applicant = [...new Set(applicantDomains)].filter(Boolean);
  const job = [...new Set(jobDomains)].filter(Boolean);
  if (!job.length) return true;
  if (!applicant.length) return false;

  for (const a of applicant) {
    for (const j of job) {
      if (a === j) return true;
      const relatedA = DOMAIN_RELATED[a] || [];
      const relatedJ = DOMAIN_RELATED[j] || [];
      if (relatedA.includes(j) || relatedJ.includes(a)) return true;
    }
  }
  return false;
}

function extractSignificantTitlePhrases(jobTitle = '') {
  const title = normalizeText(jobTitle);
  const phrases = [];
  const patterns = [
    /\b(civil engineer|site engineer|mechanical engineer|electrical engineer|software engineer|ai engineer|qa engineer|data engineer|web developer|mobile developer|computer programmer|registered nurse|medical technologist|financial analyst|digital marketing|hr generalist|logistics coordinator|farm operations|front office|civil service)\b/g
  ];
  for (const pattern of patterns) {
    const matches = title.match(pattern);
    if (matches) {
      matches.forEach(m => phrases.push(m.trim()));
    }
  }
  return [...new Set(phrases)];
}

function normalizeText(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[^a-z0-9+#.\-/ ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function tokenize(text) {
  return normalizeText(text)
    .split(/\s+/)
    .filter(t => t.length > 1 && !STOP_WORDS.has(t));
}

function textHasKeyword(text, keyword) {
  const hay = normalizeText(text);
  const needle = normalizeText(keyword);
  if (!hay || !needle) return false;
  if (needle.includes(' ')) return hay.includes(needle);
  const escaped = needle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?:[^a-z0-9]|$)`).test(hay);
}

function detectDomains(text) {
  const hits = [];
  const hay = normalizeText(text);
  for (const [domain, keywords] of Object.entries(DOMAIN_KEYWORDS)) {
    if (keywords.some(k => textHasKeyword(hay, k))) hits.push(domain);
  }
  return hits;
}

function getJobPostingText(job) {
  return [
    job?.title,
    job?.department,
    job?.description,
    job?.requirements,
    job?.responsibilities,
    job?.educationLevel,
    job?.experienceLevel,
    ...(Array.isArray(job?.skills) ? job.skills : []),
    ...(Array.isArray(job?.eligibility) ? job.eligibility : [])
  ]
    .filter(Boolean)
    .join(' ');
}

function expandTokens(tokens) {
  const expanded = new Set(tokens);
  for (const token of tokens) {
    expanded.add(token);
    const related = RELATED_TERMS[token];
    if (related) related.forEach(r => expanded.add(r));
  }
  return expanded;
}

function buildJobKeywordSet(job) {
  const rawTokens = tokenize(getJobPostingText(job));
  return expandTokens(rawTokens);
}

function normalizeItemTitle(item) {
  if (!item) return '';
  if (typeof item === 'string') return item.trim();
  return String(
    item.title ||
      item.name ||
      item.trainingTitle ||
      item.course ||
      item.conducted ||
      item.certificationName ||
      item.certification ||
      item.program ||
      item.award ||
      item.recognition ||
      ''
  ).trim();
}

function domainsOverlap(itemText, job) {
  const itemDomains = detectDomains(itemText);
  const jobDomains = detectDomains(getJobPostingText(job));
  if (!itemDomains.length || !jobDomains.length) return false;
  return itemDomains.some(d => jobDomains.includes(d));
}

function matchesJobSkills(itemText, job) {
  const normalized = normalizeText(itemText);
  const skills = Array.isArray(job?.skills) ? job.skills : [];
  for (const skill of skills) {
    const skillNorm = normalizeText(skill);
    if (!skillNorm) continue;
    if (
      normalized.includes(skillNorm) ||
      skillNorm.includes(normalized) ||
      textHasKeyword(normalized, skillNorm)
    ) {
      return true;
    }
  }
  return false;
}

function matchesJobEligibility(itemText, job) {
  const elig = Array.isArray(job?.eligibility) ? job.eligibility : [];
  if (!elig.length) return false;
  const normalized = normalizeText(itemText);
  return elig.some(e => {
    const eNorm = normalizeText(e);
    return eNorm && (normalized.includes(eNorm) || textHasKeyword(normalized, eNorm));
  });
}

function matchesJobTitleWords(itemText, job) {
  const normalized = normalizeText(stripStemStrandNoise(itemText));
  const titlePhrases = extractSignificantTitlePhrases(job?.title || '');
  for (const phrase of titlePhrases) {
    if (textHasKeyword(normalized, phrase)) return true;
  }

  const jobDomains = detectDomains(getJobPostingText(job));
  const itemDomains = detectDomains(normalized);
  const domainAligned = areCareerDomainsAligned(itemDomains, jobDomains);

  const titleTokens = tokenize(job?.title || '');
  for (const jt of titleTokens) {
    if (jt.length < 3) continue;
    if (AMBIGUOUS_PROFESSION_TOKENS.has(jt)) {
      if (!domainAligned) continue;
    }
    if (textHasKeyword(normalized, jt)) return true;
    const related = RELATED_TERMS[jt] || [];
    if (related.some(r => textHasKeyword(normalized, r))) return true;
  }
  return false;
}

function matchesPostingVocabulary(itemText, job) {
  const normalized = normalizeText(stripStemStrandNoise(itemText));
  const jobTokens = [
    ...new Set(
      tokenize(getJobPostingText(job)).filter(
        t => t.length >= 3 && !AMBIGUOUS_PROFESSION_TOKENS.has(t)
      )
    )
  ];
  if (!jobTokens.length) return false;

  let hits = 0;
  const itemTokens = tokenize(normalized);
  for (const jt of jobTokens) {
    if (itemTokens.includes(jt)) hits++;
    else if (itemTokens.some(it => textHasKeyword(it, jt) || textHasKeyword(jt, it))) hits++;
    else if (textHasKeyword(normalized, jt)) hits++;
  }

  const jobDomains = detectDomains(getJobPostingText(job));
  const itemDomains = detectDomains(normalized);
  const domainAligned = areCareerDomainsAligned(itemDomains, jobDomains);

  if (hits >= 2) return domainAligned || hits >= 3;
  if (hits >= 1 && normalized.length <= 55 && domainAligned) return true;
  return false;
}

/**
 * Returns true when a training/cert/award/skill/experience text
 * is relevant to the specific job the applicant applied for.
 */
function isItemRelevantToJob(itemText, job) {
  const normalized = normalizeText(stripStemStrandNoise(itemText));
  if (!normalized) return false;

  const jobDomains = detectDomains(getJobPostingText(job));
  const itemDomains = detectDomains(normalized);
  const domainAligned = areCareerDomainsAligned(itemDomains, jobDomains);

  if (domainsOverlap(normalized, job) && domainAligned) return true;
  if (matchesJobSkills(normalized, job) && domainAligned) return true;
  if (matchesJobEligibility(normalized, job)) return true;
  if (matchesJobTitleWords(normalized, job)) return true;
  if (matchesPostingVocabulary(normalized, job)) return true;

  const jobKeywords = buildJobKeywordSet(job);
  const itemTokens = tokenize(normalized).filter(
    t => !AMBIGUOUS_PROFESSION_TOKENS.has(t)
  );
  const directHits = itemTokens.filter(t => jobKeywords.has(t));
  if (directHits.length >= 2 && domainAligned) return true;
  if (directHits.length >= 1 && normalized.length <= 55 && domainAligned) {
    return true;
  }

  if (domainAligned) {
    const expandedItem = expandTokens(itemTokens);
    for (const token of expandedItem) {
      if (AMBIGUOUS_PROFESSION_TOKENS.has(token)) continue;
      if (jobKeywords.has(token)) return true;
    }
  }

  return false;
}

function filterRelevantItems(items, job) {
  const list = Array.isArray(items) ? items : [];
  const relevant = [];
  const irrelevant = [];

  for (const item of list) {
    const title = normalizeItemTitle(item);
    if (!title) continue;
    if (isItemRelevantToJob(title, job)) {
      relevant.push({ item, title });
    } else {
      irrelevant.push({ item, title });
    }
  }

  return { relevant, irrelevant, jobKeywords: buildJobKeywordSet(job) };
}

module.exports = {
  DOMAIN_KEYWORDS,
  DOMAIN_RELATED,
  AMBIGUOUS_PROFESSION_TOKENS,
  STOP_WORDS,
  normalizeText,
  tokenize,
  textHasKeyword,
  detectDomains,
  getJobPostingText,
  buildJobKeywordSet,
  normalizeItemTitle,
  stripStemStrandNoise,
  areCareerDomainsAligned,
  extractSignificantTitlePhrases,
  isItemRelevantToJob,
  isRelevantToJob: isItemRelevantToJob,
  filterRelevantItems,
  domainsOverlap
};
