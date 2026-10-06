const { generateText, parseJsonFromModelText } = require('../utils/llmClient');
const { normalizeResumeSkills } = require('../utils/resumeSkillsNormalizer');

class ResumeGeneratorService {
  constructor() {}

  async generateResumeFromPds(
    pdsData,
    targetIndustry = 'General',
    targetRole = 'Professional'
  ) {
    try {
      console.log('🎯 Starting resume generation from PDS data...');
      console.log('📊 Target industry:', targetIndustry);
      console.log('📊 Target role:', targetRole);

      const improvedResumePrompt = `You are an expert resume writer and ATS optimization specialist. Convert the following JSON data into a structured JSON resume format that can then be rendered into multiple formats (markdown, HTML, PDF, Word).

## Requirements:

### Output Format:
Return a structured JSON object with the following schema:

{
  "metadata": {
    "generatedAt": "ISO date string",
    "atsOptimized": true,
    "targetIndustry": "string",
    "keywordCount": number
  },
  "personalInfo": {
    "fullName": "string",
    "email": "string", 
    "phone": "string",
    "address": "string",
    "linkedin": "string (optional)",
    "portfolio": "string (optional)",
    "professionalTitle": "string"
  },
  "professionalSummary": "3-4 sentence summary highlighting key qualifications",
  "professionalField": "string (e.g. Healthcare, Information Technology, Education, Finance, General)",
  "skillsSectionTitle": "string (field-appropriate section title)",
  "coreCompetencies": [
    "skill 1", "skill 2", "skill 3"... (8-12 items)
  ],
  "skillCategories": [
    {
      "name": "Field-appropriate category label",
      "skills": ["skill1", "skill2"]
    }
  ],
  "workExperience": [
    {
      "position": "Job Title",
      "company": "Company Name",
      "location": "City, State/Country",
      "startDate": "MM/YYYY",
      "endDate": "MM/YYYY or Present", 
      "isCurrentRole": boolean,
      "achievements": [
        "Achievement 1 with quantifiable results",
        "Achievement 2 with metrics",
        "Achievement 3 with impact"
      ],
      "technologies": ["tech1", "tech2"],
      "keyResponsibilities": ["responsibility1", "responsibility2"]
    }
  ],
  "education": [
    {
      "degree": "Degree Name",
      "institution": "School Name", 
      "location": "City, State/Country",
      "graduationYear": "YYYY",
      "honors": "string (optional)",
      "relevantCourses": ["course1", "course2"] 
    }
  ],
  "certifications": [
    {
      "name": "Certification Name",
      "issuer": "Issuing Organization",
      "dateObtained": "MM/YYYY", 
      "expiryDate": "MM/YYYY (optional)",
      "credentialId": "string (optional)"
    }
  ],
  "projects": [
    {
      "name": "Project Name",
      "description": "Brief description",
      "technologies": ["tech1", "tech2"],
      "achievements": ["achievement1", "achievement2"],
      "url": "string (optional)"
    }
  ],
  "volunteerWork": [
    {
      "organization": "Organization Name",
      "position": "Volunteer Position",
      "startDate": "MM/YYYY",
      "endDate": "MM/YYYY or Present",
      "description": "Brief description of work",
      "achievements": ["achievement1", "achievement2"]
    }
  ],
  "awards": [
    {
      "name": "Award Name", 
      "issuer": "Issuing Organization",
      "date": "MM/YYYY",
      "description": "Brief description"
    }
  ],
  "languages": [
    {
      "language": "Language Name",
      "proficiency": "Native/Fluent/Conversational/Basic"
    }
  ],
  "atsOptimization": {
    "industryKeywords": ["keyword1", "keyword2"],
    "keywordDensity": {
      "primary": ["keyword1", "keyword2"],
      "secondary": ["keyword3", "keyword4"] 
    },
    "atsScore": number (1-100),
    "suggestions": ["suggestion1", "suggestion2"]
  }
}

### Content Enhancement Guidelines:
- Transform job descriptions into achievement-focused bullet points
- Add relevant keywords for the target industry/role  
- Quantify accomplishments with numbers, percentages, or metrics
- Use strong action verbs (managed, developed, implemented, led, optimized)
- Ensure logical flow and professional language
- Fill in reasonable assumptions for missing standard information
- Make content keyword-rich for ATS scanning while maintaining readability
- Include modern technologies and industry-standard tools when relevant to the target industry
- Build skillCategories with 2-6 groups using labels appropriate for ${targetIndustry} / ${targetRole}
- skillsSectionTitle must be "Technical Skills" only for software/IT roles; otherwise use "Skills"
- Do NOT use programming/framework/database categories unless the candidate is clearly in software/IT
- Only include skills supported by the input PDS data; do not invent credentials

### ATS Optimization:
- Include industry-relevant keywords naturally throughout
- Use standard job titles and skill names
- Ensure consistent formatting and terminology
- Add technical skills based on educational background and experience when relevant to the field
- Include certifications and continuous learning indicators

### Target Industry Context:
- Industry: ${targetIndustry}
- Target Role: ${targetRole}
- Optimize content for this specific industry and role requirements

## Input JSON Data:
${JSON.stringify(pdsData, null, 2)}

Please convert this data into the structured JSON format above, following all enhancement guidelines. Return ONLY the JSON object as output.`;

      console.log('🤖 Processing resume generation with OpenAI...');
      const { text: responseText } = await generateText(improvedResumePrompt, {
        json: true
      });
      console.log('✅ Received response from OpenAI for resume generation');

      let resumeData;
      try {
        resumeData = parseJsonFromModelText(responseText);
      } catch (parseError) {
        console.error(
          '⚠️ Failed to parse OpenAI response as JSON:',
          parseError
        );
        console.error('Raw response:', responseText);
        throw new Error('Failed to parse resume data from AI response');
      }

      console.log('✅ Successfully generated resume data');
      console.log('📊 Resume sections:', Object.keys(resumeData));

      resumeData.professionalField =
        resumeData.professionalField || targetIndustry;
      if (resumeData.metadata) {
        resumeData.metadata.targetIndustry = targetIndustry;
        resumeData.metadata.targetRole = targetRole;
      }

      return normalizeResumeSkills(resumeData);
    } catch (error) {
      console.error('❌ Error generating resume from PDS:', error);
      throw error;
    }
  }

  async generateResumeVariants(
    pdsData,
    industries = ['Technology', 'Healthcare', 'Finance', 'Education']
  ) {
    try {
      console.log('🎯 Generating resume variants for multiple industries...');

      const variants = {};

      for (const industry of industries) {
        try {
          console.log(`📝 Generating resume for ${industry} industry...`);
          const resume = await this.generateResumeFromPds(
            pdsData,
            industry,
            'Professional'
          );
          variants[industry] = resume;
          console.log(`✅ Generated resume for ${industry}`);
        } catch (error) {
          console.error(`❌ Failed to generate resume for ${industry}:`, error);
          variants[industry] = { error: error.message };
        }
      }

      return variants;
    } catch (error) {
      console.error('❌ Error generating resume variants:', error);
      throw error;
    }
  }

  async optimizeResumeForJob(
    resumeData,
    jobDescription,
    jobTitle,
    companyName
  ) {
    try {
      console.log('🎯 Optimizing resume for specific job...');
      console.log('📊 Job title:', jobTitle);
      console.log('📊 Company:', companyName);

      const optimizationPrompt = `You are an expert resume optimization specialist. Optimize the following resume data for a specific job application.

## Job Details:
- Job Title: ${jobTitle}
- Company: ${companyName}
- Job Description: ${jobDescription}

## Current Resume Data:
${JSON.stringify(resumeData, null, 2)}

## Optimization Requirements:
1. Extract key skills and requirements from the job description
2. Reorder and emphasize relevant experience
3. Add job-specific keywords naturally
4. Quantify achievements where possible
5. Highlight transferable skills
6. Optimize professional summary for this specific role
7. Ensure ATS compatibility

## Output:
Return the optimized resume in the same JSON format, with enhanced content tailored for this specific job application.

Return ONLY the JSON object as output.`;

      console.log('🤖 Processing optimization with OpenAI...');
      const { text: responseText } = await generateText(optimizationPrompt, {
        json: true
      });
      console.log('✅ Received optimization response from OpenAI');

      let optimizedResume;
      try {
        optimizedResume = parseJsonFromModelText(responseText);
      } catch (parseError) {
        console.error(
          '⚠️ Failed to parse optimization response as JSON:',
          parseError
        );
        throw new Error(
          'Failed to parse optimized resume data from AI response'
        );
      }

      console.log('✅ Successfully optimized resume for job application');

      return normalizeResumeSkills(optimizedResume);
    } catch (error) {
      console.error('❌ Error optimizing resume for job:', error);
      throw error;
    }
  }
}

// Create service instance
const resumeService = new ResumeGeneratorService();

// Export standalone functions for direct use
async function generateResumeFromPds(
  pdsData,
  targetIndustry = 'General',
  targetRole = 'Professional'
) {
  return await resumeService.generateResumeFromPds(
    pdsData,
    targetIndustry,
    targetRole
  );
}

async function generateResumeVariants(
  pdsData,
  industries = ['Technology', 'Healthcare', 'Finance', 'Education']
) {
  return await resumeService.generateResumeVariants(pdsData, industries);
}

async function optimizeResumeForJob(
  resumeData,
  jobDescription,
  jobTitle,
  companyName
) {
  return await resumeService.optimizeResumeForJob(
    resumeData,
    jobDescription,
    jobTitle,
    companyName
  );
}

module.exports = {
  default: resumeService,
  generateResumeFromPds,
  generateResumeVariants,
  optimizeResumeForJob
};
