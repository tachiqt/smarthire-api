/**
 * Map AI-extracted resume JSON into User profile fields
 * (experience, education, certification, summary).
 */

function clean(value) {
  if (value == null) return '';
  return String(value).trim();
}

function mapParsedResumeToProfile(extracted = {}) {
  const experience = (extracted.work_experience || [])
    .map(exp => ({
      title: clean(exp.position || exp.title),
      company: clean(exp.company),
      location: clean(exp.location),
      type: clean(exp.employment_type) || 'Full Time',
      start: clean(exp.start_date || exp.startDate),
      end: clean(exp.end_date || exp.endDate) || 'Present'
    }))
    .filter(exp => exp.title || exp.company);

  const education = (extracted.education || [])
    .map(edu => ({
      degree: clean(edu.degree),
      school: clean(edu.institution || edu.school),
      start: clean(edu.start_date || edu.startYear || ''),
      end: clean(
        edu.end_date ||
          edu.graduation_year ||
          edu.graduationYear ||
          edu.endYear ||
          ''
      )
    }))
    .filter(edu => edu.degree || edu.school);

  const certification = (extracted.certifications || [])
    .map(cert => ({
      name: clean(cert.name),
      issuer: clean(cert.issuer),
      date: clean(cert.date_obtained || cert.dateObtained || cert.date)
    }))
    .filter(cert => cert.name);

  const summary = clean(extracted.professional_summary || extracted.summary);

  return { experience, education, certification, summary };
}

function mapAtsResumeToProfile(ats = {}) {
  const experience = (ats.workExperience || [])
    .map(exp => ({
      title: clean(exp.position || exp.title),
      company: clean(exp.company),
      location: clean(exp.location),
      type: 'Full Time',
      start: clean(exp.startDate),
      end: clean(exp.endDate) || 'Present'
    }))
    .filter(exp => exp.title || exp.company);

  const education = (ats.education || [])
    .map(edu => ({
      degree: clean(edu.degree),
      school: clean(edu.institution || edu.school),
      start: '',
      end: clean(edu.graduationYear || edu.endDate)
    }))
    .filter(edu => edu.degree || edu.school);

  const certification = (ats.certifications || [])
    .map(cert => ({
      name: clean(cert.name),
      issuer: clean(cert.issuer),
      date: clean(cert.dateObtained || cert.date)
    }))
    .filter(cert => cert.name);

  const summary = clean(ats.professionalSummary);

  return { experience, education, certification, summary };
}

function chooseBestProfileFields(extracted, ats) {
  const fromParsed = mapParsedResumeToProfile(extracted || {});
  const fromAts = mapAtsResumeToProfile(ats || {});

  return {
    experience:
      fromParsed.experience.length > 0
        ? fromParsed.experience
        : fromAts.experience,
    education:
      fromParsed.education.length > 0
        ? fromParsed.education
        : fromAts.education,
    certification:
      fromParsed.certification.length > 0
        ? fromParsed.certification
        : fromAts.certification,
    summary: fromParsed.summary || fromAts.summary || ''
  };
}

module.exports = {
  mapParsedResumeToProfile,
  mapAtsResumeToProfile,
  chooseBestProfileFields
};
