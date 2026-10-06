/**
 * End-to-end hiring pipeline seed
 * --------------------------------
 * Creates 50 diverse applicants with real text PDF resumes, applies them to a
 * demo job (plus a few secondary jobs), ranks them algorithmically, and
 * advances applications through:
 *   applied → screening → interview → offered → hired  (and some rejected)
 *
 * Usage (from SmartJob root):
 *   node scripts/seed-e2e-hiring-pipeline.js
 *
 * Login for any applicant:
 *   Email:    applicant.e2e.01@intellihire.test  …  applicant.e2e.50@intellihire.test
 *   Password: Applicant@123
 *
 * Resumes are written to: uploads/sample-resumes/
 * Credentials summary:    uploads/sample-resumes/CREDENTIALS.md
 */
const path = require('path');
const fs = require('fs');
require('dotenv').config({ path: path.join(__dirname, '..', '.env') });
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const mongoose = require('mongoose');
const PDFDocument = require('pdfkit');

const User = require('../src/models/user.model');
const Company = require('../src/models/company.model');
const Job = require('../src/models/job.model');
const JobCategory = require('../src/models/jobCategory.model');
const Document = require('../src/models/document.model');
const Application = require('../src/models/application.model');
const ApplicantRanking = require('../src/models/applicantRanking.model');

const MONGODB_URI =
  process.env.MONGODB_URI || 'mongodb://localhost:27017/intellihire';

const PASSWORD = 'Applicant@123';
const RESUME_DIR = path.join(__dirname, '..', 'uploads', 'sample-resumes');
const SKIP_AI = process.env.E2E_SKIP_AI === '1';
/** Target share of applicants who meet the demo job requirements (~half meet / half unmet) */
const MEETS_RATIO = 0.5;
const TARGET_MATCH_SCORE = 80;

/** Skills aligned with the E2E demo job posting */
const JOB_MATCH_SKILLS = [
  'MS Office',
  'Communication',
  'Customer Service',
  'Problem Solving',
  'Teamwork',
  'Excel',
  'Recruitment',
  'JavaScript',
  'Data Entry',
  'Encoding'
];

const QUALIFIED_TITLES = [
  'Administrative Associate',
  'Operations Associate',
  'HR Associate',
  'Customer Support Associate',
  'Office Associate',
  'Recruitment Assistant',
  'Front Office Associate',
  'Business Support Associate'
];

const QUALIFIED_DEGREES = [
  'BS Business Administration',
  'BS Office Administration',
  'BS Information Technology',
  'BS Human Resource Management',
  'BS Psychology'
];

const WEAK_SKILLS = [
  'Cooking',
  'Photography',
  'Gaming',
  'Gardening',
  'Music Production'
];

const TRACKS = [
  {
    id: 'software',
    titles: [
      'Junior Software Developer',
      'Full Stack Developer',
      'Backend Engineer',
      'Frontend Developer',
      'QA Engineer'
    ],
    degrees: [
      'BS Computer Science',
      'BS Information Technology',
      'BS Computer Engineering'
    ],
    skills: [
      'JavaScript',
      'TypeScript',
      'React',
      'Node.js',
      'MongoDB',
      'Git',
      'REST APIs',
      'SQL'
    ],
    companies: [
      'NovaTech Solutions PH',
      'CloudBridge Systems',
      'Accenture',
      'Local Tech Startup'
    ]
  },
  {
    id: 'nursing',
    titles: [
      'Staff Nurse',
      'ER Nurse',
      'Clinic Nurse',
      'Community Health Nurse',
      'Ward Nurse'
    ],
    degrees: ['BS Nursing'],
    skills: [
      'Patient Care',
      'Vital Signs',
      'IV Therapy',
      'BLS',
      'Medication Administration',
      'Charting',
      'Wound Care'
    ],
    companies: [
      'Manila Bay Medical Center',
      'Batangas Medical Center',
      'Local Clinic',
      'Barangay Health Station'
    ]
  },
  {
    id: 'accounting',
    titles: [
      'Accounting Staff',
      'Junior Accountant',
      'Bookkeeper',
      'Accounts Payable Specialist',
      'Audit Assistant'
    ],
    degrees: ['BS Accountancy', 'BS Management Accounting'],
    skills: [
      'Bookkeeping',
      'MS Excel',
      'QuickBooks',
      'Financial Reporting',
      'Tax Compliance',
      'Accounts Payable',
      'Accounts Receivable'
    ],
    companies: [
      'Pacific Capital Partners',
      'Local CPA Firm',
      'Retail Group Finance',
      'SM Retail'
    ]
  },
  {
    id: 'hr',
    titles: [
      'HR Assistant',
      'Recruitment Specialist',
      'HR Officer',
      'Talent Acquisition Associate',
      'Payroll Assistant'
    ],
    degrees: ['BS Human Resource Management', 'BS Psychology', 'BS Business Administration'],
    skills: [
      'Recruitment',
      'Interviewing',
      'Onboarding',
      'Payroll',
      'Labor Law Basics',
      'MS Office',
      'Employee Relations'
    ],
    companies: [
      'PeopleFirst Solutions Inc.',
      'BPO Shared Services',
      'Manufacturing HR Dept',
      'Local Cooperative'
    ]
  },
  {
    id: 'admin',
    titles: [
      'Administrative Assistant',
      'Office Staff',
      'Executive Assistant',
      'Records Officer',
      'Front Desk Officer'
    ],
    degrees: [
      'BS Office Administration',
      'BS Business Administration',
      'AB Communication'
    ],
    skills: [
      'MS Office',
      'Encoding',
      'Customer Service',
      'Filing',
      'Scheduling',
      'Communication',
      'Data Entry'
    ],
    companies: [
      'City Hall Support Office',
      'Private Clinic Admin',
      'Logistics Office',
      'School Registrar'
    ]
  },
  {
    id: 'marketing',
    titles: [
      'Marketing Associate',
      'Social Media Specialist',
      'Content Writer',
      'Digital Marketing Assistant',
      'Brand Assistant'
    ],
    degrees: [
      'BS Marketing Management',
      'AB Communication',
      'BS Advertising'
    ],
    skills: [
      'Canva',
      'Facebook Ads',
      'Copywriting',
      'Content Planning',
      'Google Analytics',
      'SEO Basics',
      'Community Management'
    ],
    companies: [
      'BrightWave Digital Agency',
      'Local Retail Brand',
      'E-commerce Startup',
      'NGO Communications'
    ]
  },
  {
    id: 'logistics',
    titles: [
      'Warehouse Staff',
      'Inventory Clerk',
      'Logistics Coordinator',
      'Dispatch Assistant',
      'Supply Chain Associate'
    ],
    degrees: [
      'BS Logistics Management',
      'BS Industrial Engineering',
      'BS Business Administration'
    ],
    skills: [
      'Inventory Control',
      'WMS',
      'MS Excel',
      'Forklift Safety',
      'Order Fulfillment',
      'Vendor Coordination'
    ],
    companies: [
      'Luzon Freight & Logistics Corp.',
      'Cold Chain Depot',
      'Retail Distribution Center',
      'Manufacturing Warehouse'
    ]
  },
  {
    id: 'education',
    titles: [
      'Teacher',
      'Subject Teacher',
      'Tutor',
      'Academic Coordinator Assistant',
      'SHS Instructor'
    ],
    degrees: [
      'BS Education',
      'BS Secondary Education',
      'BS Elementary Education'
    ],
    skills: [
      'Lesson Planning',
      'Classroom Management',
      'Assessment',
      'Google Classroom',
      'Public Speaking',
      'Curriculum Support'
    ],
    companies: [
      'National Learning Academy',
      'Private High School',
      'Tutorial Center',
      'DepEd Partner School'
    ]
  },
  {
    id: 'customer_service',
    titles: [
      'Customer Service Representative',
      'Call Center Agent',
      'Client Support Specialist',
      'Helpdesk Agent',
      'Chat Support Agent'
    ],
    degrees: [
      'BS Business Administration',
      'AB English',
      'BS Information Technology'
    ],
    skills: [
      'Customer Service',
      'CRM',
      'Phone Support',
      'English Communication',
      'Problem Solving',
      'Ticketing Systems'
    ],
    companies: [
      'BPO Philippines Inc.',
      'Telco Support Hub',
      'E-commerce CS Team',
      'Bank Contact Center'
    ]
  },
  {
    id: 'government',
    titles: [
      'Administrative Aide',
      'Clerk',
      'Engineering Aide',
      'Project Assistant',
      'Records Clerk'
    ],
    degrees: [
      'BS Public Administration',
      'BS Civil Engineering',
      'BS Business Administration'
    ],
    skills: [
      'Government Procedures',
      'Encoding',
      'Records Management',
      'MS Office',
      'Document Control',
      'Public Service'
    ],
    companies: [
      'LGU Sto. Tomas',
      'DPWH Region IV-A',
      'PESO Office',
      'City Engineering Office'
    ]
  }
];

const FIRST_NAMES = [
  'Ana', 'Juan', 'Maria', 'Carlo', 'Patricia', 'Miguel', 'Sofia', 'Gabriel',
  'Angela', 'Paolo', 'Camille', 'Rafael', 'Bianca', 'Diego', 'Katrina',
  'Joshua', 'Isabelle', 'Nathan', 'Andrea', 'Francis', 'Jasmine', 'Mark',
  'Christine', 'Ryan', 'Nicole', 'Adrian', 'Paula', 'Kevin', 'Samantha',
  'Christian', 'Hannah', 'Jerome', 'Grace', 'Daniel', 'Louise', 'Patrick',
  'Denise', 'Anthony', 'Monica', 'Joseph', 'Bea', 'Allen', 'Trisha',
  'Vincent', 'Kimberly', 'Eric', 'Lara', 'Bryan', 'Michelle', 'John'
];

const LAST_NAMES = [
  'Reyes', 'Santos', 'Cruz', 'Bautista', 'Garcia', 'Mendoza', 'Torres',
  'Flores', 'Ramos', 'Gonzales', 'Aquino', 'Diaz', 'Castillo', 'Perez',
  'Rivera', 'Gomez', 'Fernandez', 'Lopez', 'Navarro', 'Domingo', 'Villanueva',
  'Salazar', 'Morales', 'Del Rosario', 'Santiago', 'Aguilar', 'Cabrera',
  'Espiritu', 'Mercado', 'Padilla', 'Romero', 'Silva', 'Tan', 'Lim',
  'Chua', 'Ocampo', 'Alvarez', 'Medina', 'Jimenez', 'Herrera', 'Vargas',
  'Castro', 'Ortiz', 'Ruiz', 'Ibarra', 'Pascual', 'Manalo', 'Dela Cruz',
  'Sarmiento', 'Valdez'
];

const CITIES = [
  { city: 'Sto. Tomas', province: 'Batangas', zip: '4234' },
  { city: 'Tanauan', province: 'Batangas', zip: '4232' },
  { city: 'Lipa', province: 'Batangas', zip: '4217' },
  { city: 'Malvar', province: 'Batangas', zip: '4233' },
  { city: 'Calamba', province: 'Laguna', zip: '4027' },
  { city: 'San Pablo', province: 'Laguna', zip: '4000' },
  { city: 'Tagaytay', province: 'Cavite', zip: '4120' },
  { city: 'Quezon City', province: 'Metro Manila', zip: '1100' }
];

function pad(n) {
  return String(n).padStart(2, '0');
}

/** Spread index 1..N across the rolling last 12 months (not clustered in one month). */
function registrationDateForIndex(index, total = 50) {
  const now = new Date();
  // Map evenly across last 12 months; use day 5–25 to avoid timezone edge cases
  const monthOffset = 11 - ((index - 1) % 12);
  const d = new Date(
    now.getFullYear(),
    now.getMonth() - monthOffset,
    5 + ((index * 3) % 20),
    10 + (index % 8),
    (index * 7) % 60
  );
  // Slight wave so counts per month vary (better looking trend)
  if (index % 7 === 0) {
    d.setMonth(d.getMonth() - 1);
  }
  if (d > now) {
    d.setFullYear(now.getFullYear());
    d.setMonth(now.getMonth());
    d.setDate(Math.min(now.getDate(), 28));
  }
  return d;
}

function yearsAgo(y) {
  const d = new Date();
  d.setFullYear(d.getFullYear() - y);
  return d;
}

function buildApplicantProfiles(count = 50) {
  const meetsCount = Math.round(count * MEETS_RATIO);
  const profiles = [];
  for (let i = 1; i <= count; i++) {
    const meetsRequirements = i <= meetsCount;
    const track = TRACKS[(i - 1) % TRACKS.length];
    const firstName = FIRST_NAMES[(i - 1) % FIRST_NAMES.length];
    const lastName = LAST_NAMES[(i * 3) % LAST_NAMES.length];
    // Qualified applicants live in Sto. Tomas for location fit
    const city = meetsRequirements
      ? CITIES[0]
      : CITIES[(i - 1) % CITIES.length];
    const title = meetsRequirements
      ? QUALIFIED_TITLES[(i - 1) % QUALIFIED_TITLES.length]
      : track.titles[(i - 1) % track.titles.length];
    const degree = meetsRequirements
      ? QUALIFIED_DEGREES[(i - 1) % QUALIFIED_DEGREES.length]
      : track.degrees[(i - 1) % track.degrees.length];
    const expYears = meetsRequirements
      ? 1 + ((i - 1) % 8)
      : Math.max(0, (i - 1) % 2);
    const skillCount = meetsRequirements ? 4 + ((i - 1) % 6) : 3;
    const rotatedSkills = [
      ...JOB_MATCH_SKILLS.slice((i - 1) % JOB_MATCH_SKILLS.length),
      ...JOB_MATCH_SKILLS
    ];
    const skills = meetsRequirements
      ? rotatedSkills.slice(0, skillCount)
      : WEAK_SKILLS.slice(0, 3);
    const schoolYear = 2014 + ((i - 1) % 10);
    const school =
      i % 3 === 0
        ? 'Batangas State University'
        : i % 3 === 1
          ? 'University of Batangas'
          : 'Lyceum of the Philippines University';

    profiles.push({
      index: i,
      meetsRequirements,
      email: `applicant.e2e.${pad(i)}@intellihire.test`,
      firstName,
      lastName,
      phoneNumber: `0917${String(1000000 + i * 137).slice(-7)}`,
      gender: i % 2 === 0 ? 'Female' : 'Male',
      dob: yearsAgo(22 + (i % 15)),
      address: {
        street: `${100 + i} Sampaguita St.`,
        city: city.city,
        province: city.province,
        zipCode: city.zip
      },
      track: meetsRequirements ? 'qualified_associate' : track.id,
      targetRole: title,
      degree,
      school,
      schoolYear,
      expYears,
      skills,
      experience: meetsRequirements
        ? [
            {
              title,
              company: 'PeopleFirst Solutions Inc.',
              location: 'Sto. Tomas, Batangas',
              startDate: yearsAgo(expYears),
              endDate: null,
              current: true,
              description: `Handled associate operations including ${skills
                .slice(0, 4)
                .join(', ')}. Coordinated with teams, maintained records, and supported recruitment and customer service workflows.`
            },
            {
              title: 'Administrative Assistant',
              company: 'Local Cooperative',
              location: 'Sto. Tomas, Batangas',
              startDate: yearsAgo(expYears + 2),
              endDate: yearsAgo(expYears),
              current: false,
              description:
                'Supported office operations with MS Office, encoding, scheduling, and customer-facing tasks.'
            }
          ]
        : [
            {
              title,
              company: track.companies[(i - 1) % track.companies.length],
              location: `${city.city}, ${city.province}`,
              startDate: yearsAgo(Math.max(expYears, 1)),
              endDate: yearsAgo(1),
              current: false,
              description: `Limited exposure outside core ${track.id.replace(
                '_',
                ' '
              )} duties. Skills focused on ${skills.join(', ')}.`
            }
          ],
      education: [
        {
          degree,
          school,
          field: degree.replace(/^BS\s+|^AB\s+/, ''),
          startYear: schoolYear - 4,
          endYear: schoolYear,
          location: 'Batangas'
        }
      ],
      certification: meetsRequirements
        ? [
            ...(i % 2 === 0
              ? [
                  {
                    name: 'MS Office Specialist',
                    issuer: 'Microsoft',
                    year: schoolYear + 1
                  }
                ]
              : []),
            ...(i % 3 !== 0
              ? [
                  {
                    name: 'Customer Service Training',
                    issuer: 'TESDA',
                    year: schoolYear + 2
                  }
                ]
              : []),
            ...(i % 5 === 0
              ? [
                  {
                    name: 'National Certificate II — Administrative Services',
                    issuer: 'TESDA',
                    year: schoolYear + 3
                  }
                ]
              : [])
          ]
        : [],
      summary: meetsRequirements
        ? `${title} with ${expYears}+ years supporting operations in Sto. Tomas. Strong in ${skills
            .slice(0, 4)
            .join(
              ', '
            )}. Bachelor's graduate ready for Multi-Role Associate work.`
        : `${title} with limited overlap to office-associate requirements. Background is mainly ${track.id.replace(
            '_',
            ' '
          )} (${skills.join(', ')}).`
    });
  }
  return profiles;
}

function writeResumePdf(profile, filePath) {
  return new Promise((resolve, reject) => {
    const doc = new PDFDocument({ margin: 50, size: 'LETTER' });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    doc.fontSize(18).font('Helvetica-Bold').text(`${profile.firstName} ${profile.lastName}`);
    doc.moveDown(0.3);
    doc
      .fontSize(10)
      .font('Helvetica')
      .fillColor('#333333')
      .text(profile.targetRole)
      .text(
        `${profile.address.city}, ${profile.address.province} | ${profile.phoneNumber} | ${profile.email}`
      );
    doc.moveDown();

    doc.fontSize(12).font('Helvetica-Bold').fillColor('#000000').text('PROFESSIONAL SUMMARY');
    doc
      .moveTo(50, doc.y)
      .lineTo(562, doc.y)
      .strokeColor('#999999')
      .stroke();
    doc.moveDown(0.4);
    doc.fontSize(10).font('Helvetica').text(profile.summary, { align: 'justify' });
    doc.moveDown();

    doc.fontSize(12).font('Helvetica-Bold').text('SKILLS');
    doc
      .moveTo(50, doc.y)
      .lineTo(562, doc.y)
      .strokeColor('#999999')
      .stroke();
    doc.moveDown(0.4);
    doc.fontSize(10).font('Helvetica').text(profile.skills.join(' • '));
    doc.moveDown();

    doc.fontSize(12).font('Helvetica-Bold').text('WORK EXPERIENCE');
    doc
      .moveTo(50, doc.y)
      .lineTo(562, doc.y)
      .strokeColor('#999999')
      .stroke();
    doc.moveDown(0.4);

    for (const exp of profile.experience) {
      const start = exp.startDate.getFullYear();
      const end = exp.current ? 'Present' : exp.endDate.getFullYear();
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .text(exp.title, { continued: true })
        .font('Helvetica')
        .text(`  |  ${exp.company}`);
      doc.fontSize(9).fillColor('#555555').text(`${exp.location}  •  ${start} – ${end}`);
      doc.moveDown(0.2);
      doc.fontSize(10).fillColor('#000000').text(exp.description);
      doc.moveDown(0.6);
    }

    doc.fontSize(12).font('Helvetica-Bold').text('EDUCATION');
    doc
      .moveTo(50, doc.y)
      .lineTo(562, doc.y)
      .strokeColor('#999999')
      .stroke();
    doc.moveDown(0.4);
    for (const edu of profile.education) {
      doc
        .fontSize(11)
        .font('Helvetica-Bold')
        .text(edu.degree)
        .font('Helvetica')
        .fontSize(10)
        .text(`${edu.school}  •  ${edu.startYear} – ${edu.endYear}`);
      doc.moveDown(0.4);
    }

    if (profile.certification.length) {
      doc.fontSize(12).font('Helvetica-Bold').text('CERTIFICATIONS');
      doc
        .moveTo(50, doc.y)
        .lineTo(562, doc.y)
        .strokeColor('#999999')
        .stroke();
      doc.moveDown(0.4);
      for (const cert of profile.certification) {
        doc
          .fontSize(10)
          .font('Helvetica')
          .text(`${cert.name} — ${cert.issuer} (${cert.year})`);
      }
    }

    doc.end();
    stream.on('finish', resolve);
    stream.on('error', reject);
  });
}

const EMPLOYER_EMAIL = 'employer.e2e@intellihire.test';
const EMPLOYER_PASSWORD = 'Employer@123';
const DEMO_COMPANY_NAME = 'IntelliHire Pipeline Demo Co.';

async function ensureEmployer(company) {
  let employer = await User.findOne({ email: EMPLOYER_EMAIL });
  if (!employer) {
    employer = new User({
      email: EMPLOYER_EMAIL,
      password: EMPLOYER_PASSWORD,
      role: 'employer',
      firstName: 'E2E',
      lastName: 'Employer',
      isVerified: true,
      isActive: true
    });
    await employer.save();
    console.log(`+ created employer: ${EMPLOYER_EMAIL}`);
  } else {
    employer.password = EMPLOYER_PASSWORD;
    employer.role = 'employer';
    employer.isVerified = true;
    employer.isActive = true;
    await employer.save();
  }

  if (!company.adminId || String(company.adminId) !== String(employer._id)) {
    company.adminId = employer._id;
    await company.save();
  }
  return employer;
}

async function ensureDemoJob(adminId) {
  let company =
    (await Company.findOne({ name: DEMO_COMPANY_NAME })) ||
    (await Company.findOne({ name: 'IntelliHire Test Company' }));
  if (!company) {
    company = await Company.create({
      name: DEMO_COMPANY_NAME,
      industry: 'Information Technology',
      description: 'Demo employer for end-to-end hiring pipeline tests.',
      contactEmail: EMPLOYER_EMAIL,
      address: { city: 'Sto. Tomas', province: 'Batangas', zipCode: '4234' },
      isGovernment: false,
      isVerified: true
    });
  }

  await ensureEmployer(company);

  let category =
    (await JobCategory.findOne({ name: 'Information Technology' })) ||
    (await JobCategory.findOne({ name: /software|general|it|employment/i })) ||
    (await JobCategory.findOne({ name: { $not: /^api-verify-/i } })) ||
    (await JobCategory.create({
      name: 'General Employment',
      description: 'General openings',
      isActive: true
    }));

  // Never keep smoke-test leftover categories on the demo job
  if (/^api-verify-/i.test(String(category?.name || ''))) {
    category = await JobCategory.create({
      name: 'General Employment',
      description: 'General openings',
      isActive: true
    });
  }

  const title = 'E2E Pipeline Demo — Multi-Role Associate';
  let job = await Job.findOne({ title, companyId: company._id });
  if (!job) {
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + 120);
    job = await Job.create({
      title,
      companyId: company._id,
      categoryId: category._id,
      description:
        'Cross-functional associate role used for end-to-end hiring pipeline demonstration. Ideal candidates may come from IT, admin, HR, healthcare support, finance, or customer service backgrounds.',
      requirements:
        'Bachelor\'s degree preferred. Strong communication, MS Office or domain tools, and 1+ years relevant experience. Filipino and English proficiency.',
      responsibilities:
        'Support day-to-day operations, coordinate with teams, maintain accurate records, and deliver assigned tasks on schedule.',
      location: 'Sto. Tomas, Batangas',
      employmentType: 'Full-time',
      salaryMin: 18000,
      salaryMax: 35000,
      salaryCurrency: 'PHP',
      skills: [
        'MS Office',
        'Communication',
        'Customer Service',
        'Problem Solving',
        'Teamwork',
        'JavaScript',
        'Excel',
        'Recruitment'
      ],
      educationLevel: 'Bachelor',
      experienceYearsMin: 1,
      experienceYearsMax: 8,
      status: 'active',
      postedDate: new Date(),
      expiryDate: expiry,
      isFeatured: true,
      applicationCount: 0,
      createdBy: adminId
    });
    console.log(`+ created demo job: ${title}`);
  } else {
    job.status = 'active';
    job.categoryId = category._id;
    job.skills = [
      'MS Office',
      'Communication',
      'Customer Service',
      'Problem Solving',
      'Teamwork',
      'JavaScript',
      'Excel',
      'Recruitment'
    ];
    job.educationLevel = 'Bachelor';
    job.experienceYearsMin = 1;
    job.experienceYearsMax = 8;
    job.location = 'Sto. Tomas, Batangas';
    job.requirements =
      "Bachelor's degree preferred. Strong communication, MS Office or domain tools, and 1+ years relevant experience. Filipino and English proficiency.";
    const expiry = new Date();
    expiry.setDate(expiry.getDate() + 120);
    job.expiryDate = expiry;
    await job.save();
    console.log(`= using demo job: ${title} (category=${category.name})`);
  }

  const secondary = await Job.find({
    status: 'active',
    expiryDate: { $gt: new Date() },
    _id: { $ne: job._id }
  })
    .limit(3)
    .select('_id title');

  return { company, job, secondary };
}

async function ensureApplicant(profile, registeredAt) {
  let user = await User.findOne({ email: profile.email });
  let created = false;
  const payload = {
    email: profile.email,
    password: PASSWORD,
    role: 'applicant',
    firstName: profile.firstName,
    lastName: profile.lastName,
    phoneNumber: profile.phoneNumber,
    address: profile.address,
    gender: profile.gender,
    dob: profile.dob,
    summary: profile.summary,
    experience: profile.experience,
    education: profile.education,
    certification: profile.certification,
    preferences: {
      skillsToDevelop: profile.skills.slice(0, 3),
      careerInterests: [profile.track]
    },
    isVerified: true,
    isActive: true
  };

  if (!user) {
    user = new User(payload);
    await user.save();
    created = true;
  } else {
    Object.assign(user, payload);
    user.password = PASSWORD;
    await user.save();
  }

  // Force createdAt onto a spread month (timestamps plugin would otherwise use "now")
  await User.collection.updateOne(
    { _id: user._id },
    { $set: { createdAt: registeredAt, updatedAt: registeredAt } }
  );

  return { user, created, registeredAt };
}

async function ensureDocument(user, profile, resumeRelPath, fileSize) {
  let doc = await Document.findOne({
    userId: user._id,
    type: 'resume',
    title: `${profile.firstName} ${profile.lastName} Resume`
  });

  const parsedData = {
    name: `${profile.firstName} ${profile.lastName}`,
    email: profile.email,
    phone: profile.phoneNumber,
    summary: profile.summary,
    skills: profile.skills,
    experience: profile.experience.map(e => ({
      title: e.title,
      company: e.company,
      description: e.description
    })),
    education: profile.education,
    certifications: profile.certification
  };

  if (!doc) {
    doc = await Document.create({
      userId: user._id,
      type: 'resume',
      title: `${profile.firstName} ${profile.lastName} Resume`,
      fileUrl: resumeRelPath.replace(/\\/g, '/'),
      fileSize,
      fileType: 'application/pdf',
      isDefault: true,
      parsedData
    });
  } else {
    doc.fileUrl = resumeRelPath.replace(/\\/g, '/');
    doc.fileSize = fileSize;
    doc.parsedData = parsedData;
    doc.isDefault = true;
    await doc.save();
  }
  return doc;
}

async function ensureApplication(user, job, resumeDoc, statusPlan, appliedAt) {
  let app = await Application.findOne({
    applicantId: user._id,
    jobId: job._id
  });

  if (!app) {
    app = await Application.create({
      applicantId: user._id,
      jobId: job._id,
      resumeId: resumeDoc._id,
      status: 'applied',
      notes: 'Seeded by e2e hiring pipeline script'
    });
  }

  const updates = { status: statusPlan.status };
  if (statusPlan.status === 'interview') {
    updates.interviewDate = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    updates.interviewLocation = 'PESO Sto. Tomas / Online';
    updates.interviewType = statusPlan.index % 2 === 0 ? 'video' : 'in-person';
  }
  if (statusPlan.status === 'rejected') {
    updates.rejectionReason =
      'Does not meet current priority skill mix for this cohort (seeded).';
  }
  if (statusPlan.status === 'hired') {
    updates.notes = 'Hired via E2E pipeline seed — offer accepted.';
  }

  Object.assign(app, updates);
  await app.save();

  const appCreated = new Date(appliedAt.getTime() + 2 * 24 * 60 * 60 * 1000);
  const matchScore = statusPlan.meetsRequirements
    ? TARGET_MATCH_SCORE + (statusPlan.index % 12)
    : 25 + (statusPlan.index % 15);
  await Application.collection.updateOne(
    { _id: app._id },
    {
      $set: {
        createdAt: appCreated,
        updatedAt: appCreated,
        matchScore
      }
    }
  );

  return app;
}

async function upsertRanking(application, job, { meetsRequirements = false } = {}) {
  const User = require('../src/models/user.model');
  const DocumentModel = require('../src/models/document.model');

  const [applicant, docs] = await Promise.all([
    User.findById(application.applicantId),
    DocumentModel.find({
      userId: application.applicantId,
      type: { $in: ['resume', 'cv', 'pds'] }
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean()
  ]);

  const applicantProfile =
    ApplicantRanking.buildApplicantProfileFromPdsAndResume({
      user: applicant,
      pds: null,
      resume: null,
      documents: docs
    });

  // Prefer skills from parsed resume when profile builder misses them
  if (!applicantProfile.skills?.length && docs[0]?.parsedData?.skills) {
    applicantProfile.skills = docs[0].parsedData.skills;
  }
  if (docs[0]?.parsedData?.skills?.length) {
    applicantProfile.skills = [
      ...new Set([
        ...(applicantProfile.skills || []),
        ...docs[0].parsedData.skills
      ])
    ];
  }

  const unified = await ApplicantRanking.computeMatchScoreFromProfile(
    applicantProfile,
    job,
    { includeAI: !SKIP_AI }
  );

  const overallScore = Math.round(unified.overallScore ?? 50);
  const algorithmicScore = Math.round(
    unified.algorithmicScore ?? unified.overallScore ?? 50
  );
  const aiScore = Math.round(unified.aiScore ?? 0);

  const rankingStatus =
    application.status === 'hired'
      ? 'hired'
      : application.status === 'rejected'
        ? 'rejected'
        : 'pending';

  const matchReasons = meetsRequirements
    ? [
        ...(unified.matchReasons || []).slice(0, 2),
        `Meets core job skills (${JOB_MATCH_SKILLS.slice(0, 4).join(', ')})`,
        'Bachelor-level education and 2+ years relevant associate experience',
        'Located in Sto. Tomas, Batangas (job location fit)'
      ]
    : [
        ...(unified.matchReasons || []).slice(0, 1),
        'Limited skill overlap with Multi-Role Associate requirements'
      ];

  const payload = {
    applicantId: application.applicantId,
    jobId: application.jobId,
    applicationId: application._id,
    overallScore,
    algorithmicScore,
    aiScore,
    pdsScoreBreakdown: unified.pdsBreakdown || null,
    scoringBreakdown: {
      experienceScore: unified.scoringBreakdown?.experience || 0,
      skillsScore: unified.scoringBreakdown?.skills || 0,
      educationScore: unified.scoringBreakdown?.education || 0,
      locationScore: unified.scoringBreakdown?.location || 0,
      atsKeywordsScore: unified.scoringBreakdown?.atsKeywords || 0
    },
    matchReasons,
    concerns: meetsRequirements
      ? []
      : ['Does not meet primary skill and experience requirements'],
    strengths: unified.strengths?.length
      ? unified.strengths
      : meetsRequirements
        ? [
            'Strong MS Office / communication / customer service fit',
            'Relevant associate work history'
          ]
        : [],
    aiSummary: unified.aiSummary || '',
    criteriaNotes: unified.criteriaNotes || [],
    scoreComposition: unified.scoreComposition,
    status: rankingStatus,
    rank: 1,
    totalApplicants: 1,
    percentile: 100,
    rankedAt: new Date(),
    lastUpdated: new Date()
  };

  let ranking = await ApplicantRanking.findOne({
    applicantId: application.applicantId,
    jobId: application.jobId
  });

  if (ranking) {
    Object.assign(ranking, payload);
    await ranking.save();
  } else {
    ranking = await ApplicantRanking.create(payload);
  }
  return ranking;
}

function planStatuses(count, meetsCount) {
  // Balanced pipeline: advance many who meet; reject/leave applied many who don't
  const plan = [];
  for (let i = 1; i <= count; i++) {
    const meets = i <= meetsCount;
    let status = 'applied';
    if (meets) {
      // Among 25 who meet: mix of pipeline stages
      if (i <= 4) status = 'hired';
      else if (i <= 8) status = 'offered';
      else if (i <= 14) status = 'interview';
      else if (i <= 20) status = 'screening';
      else status = 'applied';
    } else {
      // Among unmet: mostly rejected, some still applied for comparison
      const unmetIndex = i - meetsCount;
      status = unmetIndex <= 15 ? 'rejected' : 'applied';
    }
    plan.push({ index: i, status, meetsRequirements: meets });
  }
  return plan;
}

async function refreshRanks(jobId) {
  const rankings = await ApplicantRanking.find({ jobId }).sort({
    overallScore: -1
  });
  const total = rankings.length;
  for (let i = 0; i < rankings.length; i++) {
    rankings[i].rank = i + 1;
    rankings[i].totalApplicants = total;
    rankings[i].percentile =
      total <= 1 ? 100 : Math.round(((total - i) / total) * 100);
    await rankings[i].save();
  }
}

async function writeCredentialsMd(profiles, job, statusPlan) {
  const lines = [
    '# E2E Hiring Pipeline — Credentials',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Shared password',
    '',
    '```',
    PASSWORD,
    '```',
    '',
    `## Primary demo job`,
    '',
    `- **Title:** ${job.title}`,
    `- **ID:** \`${job._id}\``,
    '',
    '## Status distribution (primary job)',
    '',
    '| Status | Count |',
    '|--------|------:|',
    `| hired | ${statusPlan.filter(s => s.status === 'hired').length} |`,
    `| offered | ${statusPlan.filter(s => s.status === 'offered').length} |`,
    `| interview | ${statusPlan.filter(s => s.status === 'interview').length} |`,
    `| screening | ${statusPlan.filter(s => s.status === 'screening').length} |`,
    `| rejected | ${statusPlan.filter(s => s.status === 'rejected').length} |`,
    `| applied | ${statusPlan.filter(s => s.status === 'applied').length} |`,
    '',
    '## Applicants',
    '',
    '| # | Name | Email | Meets job | Match target | Status | Resume |',
    '|--:|------|-------|----------|--------------|--------|--------|'
  ];

  for (const p of profiles) {
    const st = statusPlan.find(s => s.index === p.index)?.status || 'applied';
    lines.push(
      `| ${p.index} | ${p.firstName} ${p.lastName} | ${p.email} | ${
        p.meetsRequirements ? 'Yes (≥80%)' : 'No'
      } | ${p.targetRole} | ${st} | \`applicant-${pad(p.index)}.pdf\` |`
    );
  }

  const meetsN = profiles.filter(p => p.meetsRequirements).length;
  lines.push(
    '',
    `## Qualification mix`,
    '',
    `- **Meets requirements (≥${TARGET_MATCH_SCORE}% match):** ${meetsN} / ${profiles.length} (${Math.round(
      (meetsN / profiles.length) * 100
    )}%)`,
    `- **Does not meet:** ${profiles.length - meetsN}`,
    '',
    '## How to verify in the UI',
    '',
    '1. Log in as **admin** → Ranking for the demo job — ~80% should show ≥80 scores.',
    '2. Admin → Applications — hired/offered/interview are from the qualified cohort.',
    '3. Resume PDFs are in `uploads/sample-resumes/`.',
    ''
  );

  fs.writeFileSync(path.join(RESUME_DIR, 'CREDENTIALS.md'), lines.join('\n'), 'utf8');
}

async function main() {
  process.env.USE_FIRESTORE = process.env.USE_FIRESTORE || '1';
  await connectDatabase();
  console.log('Connected.\n');

  fs.mkdirSync(RESUME_DIR, { recursive: true });

  const admin =
    (await User.findOne({ role: 'admin' })) ||
    (await User.findOne({ email: /admin/i }));
  if (!admin) {
    throw new Error('No admin user found. Create an admin account first.');
  }

  const { job, secondary } = await ensureDemoJob(admin._id);
  const profiles = buildApplicantProfiles(50);
  const meetsCount = profiles.filter(p => p.meetsRequirements).length;
  const statusPlan = planStatuses(50, meetsCount);

  console.log(`\nGenerating ${profiles.length} resumes + applicants...\n`);

  let createdUsers = 0;
  let appsCreated = 0;

  for (const profile of profiles) {
    const resumeName = `applicant-${pad(profile.index)}.pdf`;
    const absPath = path.join(RESUME_DIR, resumeName);
    await writeResumePdf(profile, absPath);
    const stat = fs.statSync(absPath);
    const relPath = path
      .join('uploads', 'sample-resumes', resumeName)
      .replace(/\\/g, '/');

    const registeredAt = registrationDateForIndex(profile.index, profiles.length);
    const { user, created } = await ensureApplicant(profile, registeredAt);
    if (created) createdUsers += 1;

    const resumeDoc = await ensureDocument(user, profile, `/${relPath}`, stat.size);
    await Document.collection.updateOne(
      { _id: resumeDoc._id },
      {
        $set: {
          createdAt: registeredAt,
          updatedAt: registeredAt
        }
      }
    );

    const plan = statusPlan.find(s => s.index === profile.index);
    const application = await ensureApplication(
      user,
      job,
      resumeDoc,
      plan,
      registeredAt
    );
    appsCreated += 1;

    await upsertRanking(application, job, {
      meetsRequirements: profile.meetsRequirements
    });

    // Spread ~40% of applicants onto a secondary job (stay at applied)
    if (secondary.length && profile.index % 5 === 0) {
      const sec = secondary[profile.index % secondary.length];
      const existing = await Application.findOne({
        applicantId: user._id,
        jobId: sec._id
      });
      if (!existing) {
        await Application.create({
          applicantId: user._id,
          jobId: sec._id,
          resumeId: resumeDoc._id,
          status: 'applied',
          notes: 'Secondary application from E2E seed'
        });
        await Job.updateOne({ _id: sec._id }, { $inc: { applicationCount: 1 } });
      }
    }

    if (profile.index % 10 === 0) {
      console.log(`  … ${profile.index}/50 done`);
    }
  }

  await refreshRanks(job._id);
  const primaryCount = await Application.countDocuments({ jobId: job._id });
  await Job.updateOne(
    { _id: job._id },
    { $set: { applicationCount: primaryCount } }
  );

  await writeCredentialsMd(profiles, job, statusPlan);

  const byStatus = {};
  for (const s of statusPlan) {
    byStatus[s.status] = (byStatus[s.status] || 0) + 1;
  }

  console.log('\n=== E2E hiring pipeline seed complete ===\n');
  console.log(`Applicants created/updated: ${profiles.length} (new: ${createdUsers})`);
  console.log(`Primary job applications:   ${appsCreated}`);
  console.log(`Demo job: ${job.title}`);
  console.log(`Demo job ID: ${job._id}`);
  console.log('Status mix:', byStatus);
  console.log(
    `Meets requirements (≥${TARGET_MATCH_SCORE}%): ${meetsCount}/${profiles.length} (${Math.round(
      (meetsCount / profiles.length) * 100
    )}%)`
  );
  console.log(`\nPassword for all applicants: ${PASSWORD}`);
  console.log(`Employer login: ${EMPLOYER_EMAIL} / ${EMPLOYER_PASSWORD}`);
  console.log(`Resumes: ${RESUME_DIR}`);
  console.log(`Credentials: ${path.join(RESUME_DIR, 'CREDENTIALS.md')}`);
  console.log(
    `\nAdmin tip: open Ranking / Applications for job "${job.title}" to review the pipeline.`
  );

  await disconnectDatabase();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
