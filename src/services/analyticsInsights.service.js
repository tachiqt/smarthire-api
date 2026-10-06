const { generateText, parseJsonFromModelText, canCallAI } = require('../utils/llmClient');

function topEntry(rows, labelKey, valueKey) {
  if (!rows?.length) return null;
  return [...rows].sort(
    (a, b) => Number(b[valueKey] || 0) - Number(a[valueKey] || 0)
  )[0];
}

function trendDirection(rows) {
  if (!rows || rows.length < 2) return 'stable';
  const mid = Math.ceil(rows.length / 2);
  const avg = list =>
    list.reduce((sum, row) => sum + (row.count || 0), 0) /
    Math.max(list.length, 1);
  const delta = avg(rows.slice(mid)) - avg(rows.slice(0, mid));
  if (delta > 0.5) return 'up';
  if (delta < -0.5) return 'down';
  return 'stable';
}

function hasPositiveCounts(rows, keys = ['count', 'value']) {
  if (!Array.isArray(rows) || !rows.length) return false;
  return rows.some(row =>
    keys.some(key => Number(row?.[key] || 0) > 0)
  );
}

function insightClaimsMissingData(text) {
  if (!text || typeof text !== 'string') return true;
  return /not included|not provided|does not specify|not detailed|not available|no data|dataset does not|information is not|does not provide|are not detailed|is not provided/i.test(
    text
  );
}

function buildRuleBasedInsights(breakdown) {
  const { overview, jobStats, applicationStats, trends, reports } = breakdown;
  const hireRate =
    overview.totalApplications > 0
      ? Math.round(
          (overview.approvedApplications / overview.totalApplications) * 100
        )
      : 0;

  const topCategory = topEntry(jobStats.byCategory, 'category', 'count');
  const topLocation = topEntry(jobStats.byLocation, 'location', 'count');
  const topStatus = topEntry(applicationStats.byStatus, 'status', 'count');
  const topJob = topEntry(applicationStats.byJob, 'jobTitle', 'count');
  const topEmployment = topEntry(jobStats.byEmploymentType, 'type', 'count');
  const topSalary = topEntry(jobStats.bySalaryRange, 'range', 'count');
  const topEducation = topEntry(reports?.byEducation, 'level', 'count');
  const topExperience = topEntry(reports?.byExperience, 'range', 'count');

  const appTrend = trendDirection(applicationStats.byMonth);
  const jobTrend = trendDirection(trends.jobPostings);
  const regTrend = trendDirection(trends.userRegistrations);

  return {
    overview: `Platform health: ${overview.totalApplications} applications across ${overview.activeJobs} active jobs, ${hireRate}% hired/offered rate, and ${overview.pendingApplications} still in the pipeline.`,
    applicationStatus: topStatus
      ? `${topStatus.status} leads at ${topStatus.percentage}% (${topStatus.count} applications). Watch pending stages if screening backlog grows.`
      : 'No application status data yet.',
    applicationsTrend:
      appTrend === 'up'
        ? `Application volume is rising across recent months, peaking at ${Math.max(...applicationStats.byMonth.map(m => m.count), 0)} in the busiest month.`
        : appTrend === 'down'
          ? 'Application volume is cooling compared with earlier months in the chart.'
          : 'Application volume is relatively steady month to month.',
    topJobs: topJob
      ? `"${topJob.jobTitle}" leads with ${topJob.count} applications—prioritize ranking and review for this role.`
      : 'No leading jobs yet.',
    jobCategory: topCategory
      ? `${topCategory.category} is the largest job category at ${topCategory.percentage}% of listings (${topCategory.count} jobs).`
      : 'Job categories are evenly distributed or not yet populated.',
    jobLocation: topLocation
      ? `${topLocation.location} leads hiring locations at ${topLocation.percentage}% of active postings (${topLocation.count} jobs).`
      : 'Job locations are spread without a single dominant market.',
    employmentType: topEmployment
      ? `${topEmployment.type} roles make up ${topEmployment.percentage}% of openings (${topEmployment.count} jobs).`
      : 'Employment type distribution is balanced.',
    salaryRange: topSalary
      ? `The ${topSalary.range} band is most common at ${topSalary.percentage}% of jobs (${topSalary.count} listings).`
      : 'Salary range data is limited; encourage employers to publish salary bands.',
    jobPostingsTrend:
      jobTrend === 'up'
        ? 'Employers are posting more jobs in recent months—supply-side growth looks healthy.'
        : jobTrend === 'down'
          ? 'New job postings have slowed in recent months.'
          : 'Job posting activity is stable across the last six months.',
    applicationsVolumeTrend:
      appTrend === 'up'
        ? 'Application inflow is increasing in parallel with marketplace activity.'
        : appTrend === 'down'
          ? 'Application inflow is declining; review job visibility and featured placement.'
          : 'Application inflow is holding steady across recent months.',
    userRegistrationsTrend:
      regTrend === 'up'
        ? `Applicant registrations are climbing${overview.newApplicantsThisMonth ? `, including ${overview.newApplicantsThisMonth} new this month` : ''}.`
        : regTrend === 'down'
          ? 'New applicant sign-ups are slowing compared with earlier months.'
          : 'Applicant registration volume is holding steady.',
    applicantEducation: topEducation
      ? `${topEducation.level} is the most common education background (${topEducation.count} applicants)—align job requirements with this pool.`
      : 'Education distribution will appear as more applicants complete profiles.',
    applicantExperience: topExperience
      ? `Most applicants fall in the ${topExperience.range} experience band (${topExperience.count} profiles).`
      : 'Experience band analytics need more applicant résumé data.'
  };
}

function buildCompactPayload(breakdown) {
  return {
    overview: breakdown.overview,
    applicationStatus: (breakdown.applicationStats?.byStatus || []).slice(0, 7),
    applicationsByMonth: (breakdown.applicationStats?.byMonth || []).slice(-12),
    topJobs: (breakdown.applicationStats?.byJob || []).slice(0, 10),
    jobCategories: (breakdown.jobStats?.byCategory || []).slice(0, 8),
    jobLocations: (breakdown.jobStats?.byLocation || []).slice(0, 8),
    employmentTypes: (breakdown.jobStats?.byEmploymentType || []).slice(0, 6),
    salaryRanges: (breakdown.jobStats?.bySalaryRange || []).slice(0, 6),
    trends: breakdown.trends,
    applicantEducation: (breakdown.reports?.byEducation || []).slice(0, 8),
    applicantExperience: (breakdown.reports?.byExperience || []).slice(0, 6),
    newApplicantsThisMonth: breakdown.overview?.newApplicantsThisMonth
  };
}

function mergeInsights(fallback, aiInsights, breakdown) {
  const merged = { ...fallback };
  const dataPresence = {
    jobLocation: hasPositiveCounts(breakdown.jobStats?.byLocation),
    employmentType: hasPositiveCounts(breakdown.jobStats?.byEmploymentType),
    salaryRange: hasPositiveCounts(breakdown.jobStats?.bySalaryRange),
    applicantEducation: hasPositiveCounts(breakdown.reports?.byEducation),
    applicantExperience: hasPositiveCounts(breakdown.reports?.byExperience)
  };

  for (const [key, value] of Object.entries(aiInsights || {})) {
    if (typeof value !== 'string' || !value.trim()) continue;
    if (dataPresence[key] && insightClaimsMissingData(value)) {
      merged[key] = fallback[key];
      continue;
    }
    merged[key] = value;
  }

  return merged;
}

async function generateAnalyticsInsights(breakdown) {
  const fallback = buildRuleBasedInsights(breakdown);

  if (!canCallAI()) {
    return { insights: fallback, source: 'rules' };
  }

  try {
    const compact = buildCompactPayload(breakdown);

    const prompt = `You are an HR analytics advisor for SmartHire Hub (Philippines job portal).
Analyze the recruitment JSON below and return ONLY valid JSON mapping these exact keys to one concise insight sentence each (max 220 chars):
overview, applicationStatus, applicationsTrend, topJobs, jobCategory, jobLocation, employmentType, salaryRange, jobPostingsTrend, applicationsVolumeTrend, userRegistrationsTrend, applicantEducation, applicantExperience.

Rules:
- Use the provided arrays (jobLocations, employmentTypes, salaryRanges, applicantEducation, applicantExperience) when present.
- Do NOT say data is "not included", "not provided", or "not specified" when the JSON contains rows with count > 0.
- Reference concrete labels from the data (city names, employment types, salary bands, degree names, experience ranges).
- If an array is empty or all counts are zero, briefly note that and suggest an action.

Data:
${JSON.stringify(compact)}`;

    const { text } = await generateText(prompt, {
      json: true,
      temperature: 0.3
    });

    const parsed = parseJsonFromModelText(text);
    if (parsed && typeof parsed === 'object') {
      return {
        insights: mergeInsights(fallback, parsed, breakdown),
        source: 'openai'
      };
    }
  } catch (err) {
    console.warn('[analytics-insights] AI fallback:', err.message);
  }

  return { insights: fallback, source: 'rules' };
}

module.exports = { generateAnalyticsInsights, buildRuleBasedInsights };
