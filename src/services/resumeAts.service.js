/**
 * AI-only resume → ATS pipeline (OpenAI).
 * PDF/DOCX text extraction is only for feeding the model.
 */
const Resume = require('../models/resume.model');
const Document = require('../models/document.model');
const User = require('../models/user.model');
const { extractTextFromFile } = require('../utils/localResumeParser');
const {
  generateText,
  parseJsonFromModelText
} = require('../utils/llmClient');
const { chooseBestProfileFields } = require('../utils/mapResumeToProfile');
const {
  normalizeResumeSkills,
  getAllSkills
} = require('../utils/resumeSkillsNormalizer');

const COMBINED_PROMPT = rawText => `You are an expert resume parser AND ATS optimization specialist.
Read the full resume text and return ONE JSON object with BOTH:
1) "extracted" — complete structured facts from the resume (do not invent)
2) "ats" — ATS-optimized presentation of those same facts

Rules:
- Include ALL work experience, education, certifications, skills, and projects found in the text.
- Preserve dates, job titles, companies, degrees, and skill names exactly when present.
- Do NOT invent skills that are not in the resume.
- Detect the candidate's professional field from their actual resume (e.g. Healthcare, Information Technology, Education, Finance, General).
- Build skillCategories with 2-6 groups using field-appropriate labels from the resume content only.
  Examples:
  - Healthcare: "Clinical Skills", "Medical Systems & Equipment"
  - Information Technology: "Programming Languages", "Frameworks & Libraries", "Tools & Platforms", "Databases"
  - Education: "Teaching Methods", "Subject Expertise"
  - General/other: group all skills under "Skills" — never use programming/framework/database labels for non-IT roles
- skillsSectionTitle: use "Technical Skills" only for software/IT candidates; otherwise use "Skills"
- Do NOT use programming/framework/database category names unless the candidate is clearly in software/IT.
- coreCompetencies should list high-level professional strengths (8-12 items when available).
- professionalSummary must be a clean 2-4 sentence summary (not a raw dump of the whole resume).
- ats.atsOptimization.atsScore should be 0-100 based on completeness and keyword clarity.
- ats.atsOptimization.industryKeywords should list relevant keywords actually present.
- ats.atsOptimization.suggestions must NOT claim missing Computer Science education when the resume already lists Information Technology, BSIT, Computer Science, or another computing-related degree.

Return ONLY JSON in this exact shape:
{
  "extracted": {
    "personal_information": {
      "full_name": "",
      "email": "",
      "phone": "",
      "address": "",
      "linkedin": "",
      "portfolio": "",
      "professional_title": ""
    },
    "professional_summary": "",
    "professional_field": "",
    "work_experience": [
      {
        "position": "",
        "company": "",
        "location": "",
        "start_date": "",
        "end_date": "",
        "responsibilities": [],
        "achievements": []
      }
    ],
    "education": [
      {
        "degree": "",
        "institution": "",
        "location": "",
        "graduation_year": "",
        "gpa": "",
        "honors": ""
      }
    ],
    "skill_categories": [
      { "name": "Category label from resume field", "skills": ["skill1", "skill2"] }
    ],
    "soft_skills": [],
    "certifications": [
      { "name": "", "issuer": "", "date_obtained": "", "credential_id": "" }
    ],
    "projects": [],
    "awards_honors": [],
    "volunteer_work": [],
    "references": []
  },
  "ats": {
    "personalInfo": {
      "fullName": "",
      "professionalTitle": "",
      "email": "",
      "phone": "",
      "address": "",
      "linkedin": "",
      "portfolio": ""
    },
    "professionalField": "",
    "skillsSectionTitle": "",
    "professionalSummary": "",
    "coreCompetencies": [],
    "skillCategories": [
      { "name": "Category label from resume field", "skills": ["skill1", "skill2"] }
    ],
    "workExperience": [
      {
        "position": "",
        "company": "",
        "location": "",
        "startDate": "",
        "endDate": "",
        "achievements": []
      }
    ],
    "education": [
      {
        "degree": "",
        "institution": "",
        "location": "",
        "graduationYear": "",
        "honors": ""
      }
    ],
    "certifications": [
      { "name": "", "issuer": "", "dateObtained": "", "credentialId": "" }
    ],
    "projects": [],
    "atsOptimization": {
      "atsScore": 80,
      "keywordDensity": "Optimal",
      "suggestions": [],
      "industryKeywords": []
    },
    "metadata": {
      "generatedAt": "",
      "sourceType": "openai_ai",
      "optimizationLevel": "professional",
      "keywordCount": 0
    }
  }
}

Resume text:
${rawText.slice(0, 28000)}`;

async function applyProfileFromParsed(userId, parsed, ats) {
  const fields = chooseBestProfileFields(parsed, ats);
  const user = await User.findById(userId);
  if (!user) return null;

  let changed = false;
  if (fields.summary) {
    user.summary = fields.summary;
    changed = true;
  }
  if (fields.experience?.length) {
    user.experience = fields.experience;
    changed = true;
  }
  if (fields.education?.length) {
    user.education = fields.education;
    changed = true;
  }
  if (fields.certification?.length) {
    user.certification = fields.certification;
    changed = true;
  }
  if (!changed) return null;

  user.updatedAt = new Date();
  await user.save();
  return {
    summary: user.summary || '',
    experience: user.experience || [],
    education: user.education || [],
    certification: user.certification || []
  };
}

function assertUsableAts(ats, extracted) {
  const work =
    ats?.workExperience?.length || extracted?.work_experience?.length || 0;
  const edu = ats?.education?.length || extracted?.education?.length || 0;
  const skills = getAllSkills(ats).length + (extracted?.soft_skills || []).length;
  const summary = ats?.professionalSummary || extracted?.professional_summary;

  if (!summary && !work && !edu && !skills) {
    throw new Error(
      'AI returned an empty resume structure. Please try reprocessing.'
    );
  }
}

/**
 * Process a Document (resume/cv) with OpenAI only.
 */
async function processResumeDocument(document, user, { force = false, localPath = null } = {}) {
  const rawText = await extractTextFromFile(document.fileUrl, { localPath });
  if (!rawText || rawText.trim().length < 40) {
    throw new Error(
      'Could not extract enough text from the file to send to AI. Use a text-based PDF or DOCX.'
    );
  }

  console.log(
    `🤖 Sending resume text to OpenAI (${rawText.length} chars) for AI parse + ATS...`
  );

  const { text, model } = await generateText(COMBINED_PROMPT(rawText), {
    json: true
  });
  const payload = parseJsonFromModelText(text);
  const parsed = payload.extracted || payload.parsed || payload;
  const atsResumeData = payload.ats || payload.resume || payload.atsResume;

  if (!atsResumeData?.personalInfo && !parsed?.personal_information) {
    throw new Error('AI response missing expected resume fields');
  }

  // Normalize: if only extracted returned, map to ats shape via second call is avoided —
  // build minimal ats from extracted using AI fields where possible
  let ats = atsResumeData;
  if (!ats?.personalInfo && parsed?.personal_information) {
    const pi = parsed.personal_information;
    ats = {
      personalInfo: {
        fullName: pi.full_name || '',
        professionalTitle: pi.professional_title || 'Professional',
        email: pi.email || '',
        phone: pi.phone || '',
        address: pi.address || '',
        linkedin: pi.linkedin || '',
        portfolio: pi.portfolio || ''
      },
      professionalField: parsed.professional_field || '',
      professionalSummary: parsed.professional_summary || '',
      coreCompetencies: parsed.soft_skills || [],
      skillCategories: (parsed.skill_categories || []).map(cat => ({
        name: cat.name || '',
        skills: cat.skills || []
      })),
      workExperience: (parsed.work_experience || []).map(exp => ({
        position: exp.position || '',
        company: exp.company || '',
        location: exp.location || '',
        startDate: exp.start_date || '',
        endDate: exp.end_date || '',
        achievements: [
          ...(exp.responsibilities || []),
          ...(exp.achievements || [])
        ]
      })),
      education: (parsed.education || []).map(edu => ({
        degree: edu.degree || '',
        institution: edu.institution || '',
        location: edu.location || '',
        graduationYear: edu.graduation_year || '',
        honors: edu.honors || ''
      })),
      certifications: (parsed.certifications || []).map(c => ({
        name: c.name || '',
        issuer: c.issuer || '',
        dateObtained: c.date_obtained || '',
        credentialId: c.credential_id || ''
      })),
      projects: parsed.projects || [],
      atsOptimization: {
        atsScore: 75,
        keywordDensity: 'Good',
        suggestions: ['Structured by OpenAI from your uploaded resume.'],
        industryKeywords: [
          ...(parsed.soft_skills || []),
          ...(parsed.skill_categories || []).flatMap(cat => cat.skills || [])
        ].slice(0, 20)
      },
      metadata: {
        generatedAt: new Date().toISOString(),
        sourceType: 'openai_ai',
        optimizationLevel: 'professional',
        keywordCount: 0
      }
    };
  }

  ats = normalizeResumeSkills(ats);

  assertUsableAts(ats, parsed);

  if (!ats.metadata) ats.metadata = {};
  ats.metadata.sourceType = 'openai_ai';
  ats.metadata.generatedAt = new Date().toISOString();
  ats.metadata.model = model;
  if (!ats.atsOptimization) {
    ats.atsOptimization = {
      atsScore: 70,
      keywordDensity: 'Good',
      suggestions: [],
      industryKeywords: []
    };
  }

  document.parsedData = parsed;
  await document.save();

  if (force) {
    await Resume.deleteMany({
      userId: document.userId,
      documentId: document._id
    });
  }

  let resume = await Resume.findOne({
    userId: document.userId,
    documentId: document._id
  }).sort({ createdAt: -1 });

  const metadata = {
    generatedAt: new Date(),
    atsOptimized: true,
    targetIndustry: 'General',
    targetRole: 'Professional',
    keywordCount: ats.metadata?.keywordCount || 0,
    atsScore: ats.atsOptimization?.atsScore || 0
  };

  if (resume) {
    resume.resumeData = ats;
    resume.metadata = metadata;
    resume.status = 'generated';
    await resume.save();
  } else {
    resume = await Resume.create({
      userId: document.userId,
      documentId: document._id,
      resumeData: ats,
      metadata,
      status: 'generated'
    });
  }

  const profile = await applyProfileFromParsed(document.userId, parsed, ats);

  console.log(
    `✅ AI resume ready via ${model}; ATS ${metadata.atsScore}; profileFilled=${!!profile}`
  );

  return {
    resume,
    parsed,
    atsResumeData: ats,
    profile,
    source: `openai:${model}`,
    textLength: rawText.length
  };
}

async function processResumeDocumentById(documentId, user, options) {
  const document = await Document.findOne({
    _id: documentId,
    userId: user._id
  });
  if (!document) {
    throw Object.assign(new Error('Document not found'), { status: 404 });
  }
  if (document.type !== 'resume' && document.type !== 'cv') {
    throw Object.assign(new Error('Document must be a resume/CV'), {
      status: 400
    });
  }
  return processResumeDocument(document, user, options);
}

module.exports = {
  processResumeDocument,
  processResumeDocumentById
};
