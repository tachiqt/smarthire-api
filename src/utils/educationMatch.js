/**
 * Shared education / degree helpers for matching, ranking, and career paths.
 * Treats BSIT / Information Technology / CIS / etc. as CS-related degrees.
 */

function cleanPart(value) {
  if (value == null) return '';
  return String(value).trim();
}

/** Flatten any education entry (resume ATS, PDS, user profile) into readable text. */
function getEducationDegreeText(edu = {}) {
  return [
    edu.degree,
    edu.basicEducationDegreeCourse,
    edu.basic_education_degree_course,
    edu.course,
    edu.fieldOfStudy,
    edu.field,
    edu.program,
    edu.major,
    edu.level,
    edu.honors,
    edu.scholarshipAcademicHonorsReceived,
    edu.scholarship_academic_honors
  ]
    .map(cleanPart)
    .filter(Boolean)
    .join(' ');
}

function getEducationSchoolText(edu = {}) {
  return cleanPart(
    edu.school ||
      edu.institution ||
      edu.nameOfSchool ||
      edu.school_name ||
      edu.schoolName ||
      ''
  );
}

/**
 * BSIT, BSCS, Information Systems, Software Engineering, etc.
 * should satisfy "Computer Science or related field".
 */
function isComputingRelatedDegree(text) {
  const t = String(text || '').toLowerCase();
  if (!t) return false;
  return /(information\s*technology|\bbsit\b|\bit\b(?!\s*officer)|computer\s*science|\bbscs\b|computer\s*engineering|information\s*systems|\bbsis\b|software\s*engineering|informatics|computing|\bcis\b|data\s*science|cyber\s*security|cybersecurity|computer\s*programming)/i.test(
    t
  );
}

function hasComputingRelatedEducation(educationList = []) {
  return (educationList || []).some(edu =>
    isComputingRelatedDegree(getEducationDegreeText(edu))
  );
}

function hasBachelorOrHigher(educationList = []) {
  return (educationList || []).some(edu => {
    const t = `${getEducationDegreeText(edu)} ${edu.level || ''}`.toLowerCase();
    return /(bachelor|college|university|\bbs\b|\bb\.?s\.?\b|master|doctor|phd|graduate)/i.test(
      t
    );
  });
}

/**
 * Whether applicant education satisfies a job/career prerequisite string.
 * Handles "Computer Science or related field" vs BS Information Technology.
 */
function educationMatchesPrerequisite(educationList = [], prerequisite = '') {
  const req = String(prerequisite || '').toLowerCase();
  if (!req) return false;

  const degrees = (educationList || []).map(getEducationDegreeText);
  const blob = degrees.join(' ').toLowerCase();

  // Explicit computing / IT related requirement
  if (
    /(computer science|information technology|related field|software engineering|it or|computing)/i.test(
      req
    )
  ) {
    if (hasComputingRelatedEducation(educationList)) return true;
  }

  // Direct substring either direction
  if (
    degrees.some(d => {
      const dd = d.toLowerCase();
      if (!dd) return false;
      return req.includes(dd) || dd.includes(req) || tokenOverlap(req, dd);
    })
  ) {
    return true;
  }

  // Bachelor requirement with any bachelor+ computing degree
  if (/bachelor|college|degree/.test(req) && hasBachelorOrHigher(educationList)) {
    if (
      /computer|information technology|it |software|related/.test(req) &&
      hasComputingRelatedEducation(educationList)
    ) {
      return true;
    }
    if (!/computer|nursing|account|education|engineering|medical/.test(req)) {
      return hasBachelorOrHigher(educationList);
    }
  }

  return false;
}

function tokenOverlap(a, b) {
  const stop = new Set([
    'of',
    'in',
    'the',
    'and',
    'or',
    'a',
    'an',
    'degree',
    'bachelor',
    'science',
    'related',
    'field',
    'years'
  ]);
  const ta = a
    .split(/[^a-z0-9]+/)
    .filter(t => t.length > 2 && !stop.has(t));
  const tb = new Set(
    b
      .split(/[^a-z0-9]+/)
      .filter(t => t.length > 2 && !stop.has(t))
  );
  const hits = ta.filter(t => tb.has(t));
  return hits.length >= 2;
}

/**
 * Drop AI/heuristic concerns that incorrectly deny a computing degree.
 */
function filterFalseEducationGaps(messages = [], educationList = []) {
  if (!hasComputingRelatedEducation(educationList)) return messages || [];
  return (messages || []).filter(msg => {
    const m = String(msg || '').toLowerCase();
    const deniesDegree =
      /no formal degree|lacks? (a )?degree|missing (a )?degree|does not have .{0,40}degree|without .{0,40}degree|no (bachelor|college|cs |it )/i.test(
        m
      ) &&
      /computer science|related field|formal education|degree in/i.test(m);
    return !deniesDegree;
  });
}

function formatEducationForPrompt(educationList = [], limit = 8) {
  return (educationList || []).slice(0, limit).map(e => ({
    degree: getEducationDegreeText(e),
    school: getEducationSchoolText(e),
    yearGraduated:
      e.yearGraduated ||
      e.graduationYear ||
      e.graduation_year ||
      e.end ||
      e.to ||
      '',
    honors:
      e.honors ||
      e.scholarshipAcademicHonorsReceived ||
      e.scholarship_academic_honors ||
      ''
  }));
}

const EDUCATION_LEVEL_RANKS = [
  {
    rank: 5,
    key: 'doctorate',
    label: 'Doctorate',
    test: t =>
      /\b(phd|ph\.d|doctorate|doctoral|doctor of)\b/i.test(t)
  },
  {
    rank: 4,
    key: 'master',
    label: "Master's Degree",
    test: t =>
      /\b(master'?s?|m\.?\s*s\.?|m\.?\s*a\.?|mba|graduate degree)\b/i.test(
        t
      ) && !/\b(bachelor|undergraduate|bsit|bscs|bs\s|ba\s)\b/i.test(t)
  },
  {
    rank: 3,
    key: 'bachelor',
    label: "Bachelor's Degree",
    test: t =>
      /\b(bachelor|college graduate|undergraduate|\bbs\b|\bba\b|\babe\b)\b/i.test(
        t
      ) || isComputingRelatedDegree(t)
  },
  {
    rank: 2,
    key: 'vocational',
    label: 'Vocational/Technical',
    test: t => /\b(vocational|technical|diploma|associate)\b/i.test(t)
  },
  {
    rank: 1,
    key: 'high_school',
    label: 'High School',
    test: t => /\b(high school|secondary|senior high)\b/i.test(t)
  }
];

/**
 * Detect highest education using word-boundary matching (avoids "ma" in "Information").
 */
function detectHighestEducationLevel(educationList = []) {
  let best = {
    rank: 0,
    key: 'unknown',
    label: 'Not specified',
    degreeText: ''
  };

  for (const edu of educationList || []) {
    const text = getEducationDegreeText(edu);
    if (!text) continue;
    const lower = text.toLowerCase();

    for (const level of EDUCATION_LEVEL_RANKS) {
      if (level.test(lower) && level.rank > best.rank) {
        best = {
          rank: level.rank,
          key: level.key,
          label: level.label,
          degreeText: text
        };
      }
    }
  }

  if (best.rank === 0 && hasBachelorOrHigher(educationList)) {
    const deg =
      getEducationDegreeText(
        (educationList || []).find(e => getEducationDegreeText(e)) || {}
      ) || 'College degree';
    best = {
      rank: 3,
      key: 'bachelor',
      label: "Bachelor's Degree",
      degreeText: deg
    };
  }

  return best;
}

module.exports = {
  getEducationDegreeText,
  getEducationSchoolText,
  isComputingRelatedDegree,
  hasComputingRelatedEducation,
  hasBachelorOrHigher,
  educationMatchesPrerequisite,
  filterFalseEducationGaps,
  formatEducationForPrompt,
  detectHighestEducationLevel
};
