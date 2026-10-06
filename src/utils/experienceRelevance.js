/**
 * Shared experience relevance, flexible date parsing, and domain matching
 * for applicant ranking (aligned with job-matcher domain logic).
 */

const {
  detectDomains,
  textHasKeyword,
  normalizeText,
  tokenize,
  getJobPostingText,
  isItemRelevantToJob,
  areCareerDomainsAligned,
  DOMAIN_KEYWORDS
} = require('./jobDomainMatch');

function parseFlexibleDate(raw, { endOfYear = false } = {}) {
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
    return endOfYear ? new Date(year, 11, 31) : new Date(year, 0, 1);
  }

  const mmyyyy = s.match(/^(\d{1,2})[\/\-](\d{4})$/);
  if (mmyyyy) {
    const month = Number(mmyyyy[1]) - 1;
    const year = Number(mmyyyy[2]);
    return endOfYear ? new Date(year, month + 1, 0) : new Date(year, month, 1);
  }

  const d = new Date(s);
  if (!Number.isNaN(d.getTime())) return d;
  return null;
}

function getPositionTitle(exp) {
  return (
    exp.positionTitle ||
    exp.position_title ||
    exp.title ||
    exp.position ||
    exp.jobTitle ||
    exp.role ||
    exp.positionNatureOfWork ||
    exp.position_nature_of_work ||
    ''
  );
}

function getCompanyName(exp) {
  return (
    exp.companyName ||
    exp.company ||
    exp.departmentAgencyOfficeCompany ||
    exp.department_agency_office_company ||
    exp.nameAndAddress ||
    exp.name_and_address ||
    ''
  );
}

function getExperienceDateRange(exp) {
  const startRaw =
    exp.startDate ||
    exp.from ||
    exp.inclusiveDatesFrom ||
    exp.inclusive_dates?.from ||
    exp.inclusiveDates?.from;

  const endRaw =
    exp.endDate ||
    exp.to ||
    exp.inclusiveDatesTo ||
    exp.dateTo ||
    exp.inclusive_dates?.to ||
    exp.inclusiveDates?.to;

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

  const startDate = parseFlexibleDate(startRaw, { endOfYear: false });
  const endDate = isCurrent
    ? new Date()
    : parseFlexibleDate(endRaw, { endOfYear: true }) || new Date();

  return { startDate, endDate, isCurrent };
}

function yearsBetween(startDate, endDate) {
  if (!startDate || !endDate || Number.isNaN(startDate.getTime())) return 0;
  const ms = endDate.getTime() - startDate.getTime();
  const years = ms / (1000 * 60 * 60 * 24 * 365.25);
  if (years <= 0) return 0.25;
  return years;
}

function getExperienceBlob(exp) {
  return [
    getPositionTitle(exp),
    getCompanyName(exp),
    exp.department,
    exp.duties,
    exp.description,
    exp.responsibilities
  ]
    .filter(Boolean)
    .join(' ');
}

function isExperienceRelevantToJob(exp, job) {
  const blob = getExperienceBlob(exp);
  if (!blob) return false;
  return isItemRelevantToJob(blob, job);
}

function analyzeExperienceEntry(exp, job) {
  const title = getPositionTitle(exp);
  const company = getCompanyName(exp);
  const { startDate, endDate } = getExperienceDateRange(exp);
  const years = yearsBetween(startDate, endDate);
  const relevant = isExperienceRelevantToJob(exp, job);

  return {
    title,
    company,
    from: exp.from || exp.startDate || '',
    to: exp.to || exp.endDate || '',
    years: Number(years.toFixed(2)),
    relevant,
    domains: detectDomains(normalizeText(getExperienceBlob(exp)))
  };
}

/**
 * Compute total and job-relevant experience from work history.
 */
function computeExperienceMetrics(workExperience = [], job, options = {}) {
  const supplementary = options.supplementaryExperience || [];
  const allEntries = [...workExperience, ...supplementary].filter(Boolean);

  let totalYears = 0;
  let relevantYears = 0;
  const roles = [];
  const relevantRoles = [];

  for (const exp of allEntries) {
    const entry = analyzeExperienceEntry(exp, job);
    if (!entry.title && !entry.company) continue;

    totalYears += entry.years;
    roles.push(entry);

    if (entry.relevant) {
      relevantYears += entry.years;
      relevantRoles.push({
        title: entry.title,
        company: entry.company,
        years: entry.years,
        from: entry.from,
        to: entry.to
      });
    }
  }

  // If no token match but clearly same domain (e.g. all roles align with job field)
  if (relevantYears <= 0 && totalYears > 0 && job) {
    const jobDomains = detectDomains(getJobPostingText(job));
    const profileDomains = detectDomains(
      roles.map(r => `${r.title} ${r.company || ''}`).join(' ')
    );
    if (areCareerDomainsAligned(profileDomains, jobDomains)) {
      relevantYears = totalYears;
      for (const r of roles) {
        if (!relevantRoles.some(rr => rr.title === r.title)) {
          relevantRoles.push({
            title: r.title,
            company: r.company,
            years: r.years,
            from: r.from,
            to: r.to
          });
        }
      }
    }
  }

  relevantYears = Math.min(relevantYears, totalYears);

  return {
    totalYears: Number(totalYears.toFixed(1)),
    relevantYears: Number(relevantYears.toFixed(1)),
    roles,
    relevantRoles
  };
}

module.exports = {
  parseFlexibleDate,
  getExperienceDateRange,
  yearsBetween,
  getPositionTitle,
  getCompanyName,
  detectDomains,
  isExperienceRelevantToJob,
  analyzeExperienceEntry,
  computeExperienceMetrics,
  DOMAIN_KEYWORDS
};
