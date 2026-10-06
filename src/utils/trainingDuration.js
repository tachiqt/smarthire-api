const { normalizeItemTitle } = require('./jobRelevanceMatch');
const { parseFlexibleDate } = require('./experienceRelevance');

function parseHoursFromString(raw) {
  const s = String(raw || '').toLowerCase().trim();
  if (!s) return 0;

  const perYear = s.match(/(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)\s*(?:\/|per)\s*year/);
  if (perYear) return Number(perYear[1]);

  const daysMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:days?|d\b)/);
  if (daysMatch) return Number(daysMatch[1]) * 8;

  const weeksMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:weeks?|wks?)/);
  if (weeksMatch) return Number(weeksMatch[1]) * 40;

  const hoursMatch = s.match(/(\d+(?:\.\d+)?)\s*(?:hrs?|hours?)/);
  if (hoursMatch) return Number(hoursMatch[1]);

  const numOnly = s.match(/^(\d+(?:\.\d+)?)$/);
  if (numOnly) return Number(numOnly[1]);

  return 0;
}

/**
 * Parse training/seminar duration into day-equivalents and hours.
 */
function parseTrainingDuration(item) {
  if (!item) {
    return {
      days: 0.5,
      hours: 4,
      source: 'default',
      label: '~0.5 day (estimated)'
    };
  }

  const hoursRaw =
    item.numberOfHours ||
    item.number_of_hours ||
    item.hours ||
    item.duration ||
    item.numberOfDays ||
    item.number_of_days ||
    '';

  let hours = parseHoursFromString(hoursRaw);
  if (hours > 0) {
    const days = Number((hours / 8).toFixed(2));
    return {
      days,
      hours,
      source: 'recorded',
      label: `${hours} hour${hours === 1 ? '' : 's'} (~${days} day${days === 1 ? '' : 's'})`
    };
  }

  const from = parseFlexibleDate(item.from || item.startDate, {
    endOfYear: false
  });
  const to = parseFlexibleDate(item.to || item.endDate, { endOfYear: true });
  if (from && to && to >= from) {
    const fromYear = String(item.from || item.startDate || '').trim();
    const toYear = String(item.to || item.endDate || '').trim();
    const sameYearOnly =
      /^\d{4}$/.test(fromYear) &&
      /^\d{4}$/.test(toYear) &&
      fromYear === toYear;

    if (!sameYearOnly) {
      const calendarDays = Math.max(
        1,
        Math.ceil((to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24)) + 1
      );
      if (calendarDays > 1) {
        return {
          days: calendarDays,
          hours: calendarDays * 8,
          source: 'dates',
          label: `${calendarDays} day${calendarDays === 1 ? '' : 's'} (from schedule)`
        };
      }
    }
  }

  const title = normalizeItemTitle(item).toLowerCase();
  if (/bootcamp|intensive|(\d+)\s*week|week-long/.test(title)) {
    const weekMatch = title.match(/(\d+)\s*week/);
    const weeks = weekMatch ? Number(weekMatch[1]) : 1;
    const days = weeks * 5;
    return {
      days,
      hours: days * 8,
      source: 'title-estimate',
      label: `~${days} days (${weeks}-week program)`
    };
  }
  if (/(\d+)\s*day/.test(title)) {
    const m = title.match(/(\d+)\s*day/);
    const days = m ? Number(m[1]) : 1;
    return {
      days,
      hours: days * 8,
      source: 'title-estimate',
      label: `${days} day${days === 1 ? '' : 's'} (from title)`
    };
  }
  if (/webinar|seminar|symposium|1-day|one day|workshop/.test(title)) {
    return {
      days: 1,
      hours: 8,
      source: 'title-estimate',
      label: '1 day (seminar/workshop)'
    };
  }
  if (
    /essential training|fundamentals|introduction|course|certification prep/.test(
      title
    )
  ) {
    return {
      days: 2,
      hours: 16,
      source: 'title-estimate',
      label: '~2 days (multi-module course)'
    };
  }

  return {
    days: 0.5,
    hours: 4,
    source: 'default',
    label: '~0.5 day (short online module)'
  };
}

/**
 * Score relevant trainings by weighted duration (1-day ≠ 5-day).
 */
function scoreTrainingsByDuration(relevantEntries, maxPoints) {
  if (!relevantEntries.length) {
    return {
      points: 0,
      totalDays: 0,
      breakdown: [],
      matchedCriteria: 'No relevant training'
    };
  }

  const breakdown = relevantEntries.map(r => {
    const duration = r.duration || parseTrainingDuration(r.item);
    let weight = 1;
    if (duration.days <= 1) weight = 1;
    else if (duration.days <= 3) weight = 2;
    else if (duration.days <= 5) weight = 4;
    else weight = Math.min(8, 4 + (duration.days - 5) * 0.6);

    return {
      title: r.title,
      days: duration.days,
      hours: duration.hours,
      durationLabel: duration.label,
      weight: Number(weight.toFixed(1))
    };
  });

  const totalDays = breakdown.reduce((s, b) => s + b.days, 0);
  const rawScore = breakdown.reduce((s, b) => s + b.weight, 0);

  let points = 0;
  if (rawScore <= 0) points = 0;
  else if (rawScore < 3) points = 2 + rawScore * 0.5;
  else if (rawScore < 8) points = 4 + (rawScore - 2) * 0.7;
  else if (rawScore < 15) points = 7 + (rawScore - 7) * 0.35;
  else points = maxPoints;

  points = Math.min(maxPoints, Math.round(points));

  let matchedCriteria;
  if (totalDays >= 30) matchedCriteria = 'Extensive (30+ day-equivalents)';
  else if (totalDays >= 15) matchedCriteria = 'Substantial (15–29 days)';
  else if (totalDays >= 5) matchedCriteria = 'Moderate (5–14 days)';
  else if (totalDays >= 2) matchedCriteria = 'Basic (2–4 days)';
  else matchedCriteria = 'Short (under 2 days)';

  return {
    points,
    totalDays: Number(totalDays.toFixed(1)),
    breakdown,
    matchedCriteria
  };
}

module.exports = {
  parseHoursFromString,
  parseTrainingDuration,
  scoreTrainingsByDuration
};
