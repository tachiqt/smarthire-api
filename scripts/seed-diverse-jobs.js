/**
 * Seed diverse job postings across industries (skips duplicates by title + company).
 * Usage: node scripts/seed-diverse-jobs.js
 */
require('dotenv').config();
process.env.USE_FIRESTORE = process.env.USE_FIRESTORE || '1';
const { connectDatabase, disconnectDatabase } = require('./lib/connect-database');
const mongoose = require('mongoose');
const Job = require('../src/models/job.model');
const Company = require('../src/models/company.model');
const JobCategory = require('../src/models/jobCategory.model');
const User = require('../src/models/user.model');

const EXPIRY_DAYS = 120;

function expiryDate() {
  const d = new Date();
  d.setDate(d.getDate() + EXPIRY_DAYS);
  return d;
}

const COMPANY_SEEDS = [
  {
    name: 'Manila Bay Medical Center',
    industry: 'Healthcare',
    description:
      'Private tertiary hospital serving Metro Manila and CALABARZON with outpatient, emergency, and specialty care.',
    website: 'https://example.com/manila-bay-medical',
    contactEmail: 'careers@manilabaymed.example',
    address: { city: 'Pasay City', province: 'Metro Manila' }
  },
  {
    name: 'National Learning Academy',
    industry: 'Education',
    description:
      'K–12 and senior high school institution focused on STEM, humanities, and teacher development programs.',
    website: 'https://example.com/national-learning',
    contactEmail: 'hr@nla-edu.example',
    address: { city: 'Quezon City', province: 'Metro Manila' }
  },
  {
    name: 'Pacific Capital Partners',
    industry: 'Finance & Banking',
    description:
      'Regional financial services firm providing corporate banking, treasury, and investment advisory.',
    website: 'https://example.com/pacific-capital',
    contactEmail: 'talent@pacificcapital.example',
    address: { city: 'Makati City', province: 'Metro Manila' }
  },
  {
    name: 'BrightWave Digital Agency',
    industry: 'Marketing & Advertising',
    description:
      'Full-service digital marketing agency for FMCG, retail, and government awareness campaigns.',
    website: 'https://example.com/brightwave',
    contactEmail: 'jobs@brightwave.example',
    address: { city: 'Taguig City', province: 'Metro Manila' }
  },
  {
    name: 'PeopleFirst Solutions Inc.',
    industry: 'Human Resources',
    description:
      'HR outsourcing and talent acquisition partner for mid-market companies across the Philippines.',
    website: 'https://example.com/peoplefirst',
    contactEmail: 'recruitment@peoplefirst.example',
    address: { city: 'Mandaluyong City', province: 'Metro Manila' }
  },
  {
    name: 'Luzon Freight & Logistics Corp.',
    industry: 'Transportation & Logistics',
    description:
      'Integrated logistics provider for warehousing, cold chain, and last-mile delivery in Luzon.',
    website: 'https://example.com/luzon-freight',
    contactEmail: 'careers@luzonfreight.example',
    address: { city: 'Calamba', province: 'Laguna' }
  },
  {
    name: 'DPWH Region IV-A Engineering Office',
    industry: 'Government & Public Sector',
    description:
      'Regional engineering office implementing infrastructure and public works projects.',
    website: 'https://example.com/dpwh-r4a',
    contactEmail: 'hr@dpwh-r4a.example',
    address: { city: 'Lucena City', province: 'Quezon' },
    isGovernment: true
  },
  {
    name: 'GreenHarvest Agri Cooperative',
    industry: 'Agriculture',
    description:
      'Farmer-owned cooperative producing rice, vegetables, and agri-supply services in Southern Tagalog.',
    website: 'https://example.com/greenharvest',
    contactEmail: 'jobs@greenharvest.example',
    address: { city: 'San Pablo City', province: 'Laguna' }
  },
  {
    name: 'Sunrise Hospitality Group',
    industry: 'Hospitality & Tourism',
    description:
      'Hotel and resort operator with properties in Batangas, Laguna, and Metro Manila.',
    website: 'https://example.com/sunrise-hospitality',
    contactEmail: 'hr@sunrisehotels.example',
    address: { city: 'Lipa City', province: 'Batangas' }
  },
  {
    name: 'BuildRight Construction & Development',
    industry: 'Construction & Real Estate',
    description:
      'General contractor for commercial buildings, roads, and residential subdivisions.',
    website: 'https://example.com/buildright',
    contactEmail: 'careers@buildright.example',
    address: { city: 'Batangas City', province: 'Batangas' }
  }
];

const JOB_SEEDS = [
  {
    companyName: 'Manila Bay Medical Center',
    categoryName: 'Healthcare',
    title: 'Registered Nurse – Emergency Department',
    location: 'Pasay City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 2,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Patient Assessment',
      'Triage',
      'BLS',
      'ACLS',
      'Electronic Medical Records',
      'Team Collaboration'
    ],
    description:
      'Provide safe, evidence-based nursing care in a high-volume emergency department. Coordinate with physicians and allied health staff during trauma and medical emergencies.',
    responsibilities:
      'Conduct patient triage and monitoring; administer medications; document care in EMR; support infection control protocols; mentor nursing aides.',
    requirements:
      'BSN graduate; valid PRC nursing license; at least 2 years ER or acute care experience; BLS and ACLS certification preferred.',
    benefits:
      'HMO, night differential, continuing education allowance, hospital meal subsidy.'
  },
  {
    companyName: 'National Learning Academy',
    categoryName: 'Education',
    title: 'Senior High School Teacher – Mathematics',
    location: 'Quezon City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Junior',
    experienceYearsMin: 1,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Lesson Planning',
      'Classroom Management',
      'STEM Instruction',
      'Student Assessment',
      'Parent Communication'
    ],
    description:
      'Deliver engaging SHS Mathematics instruction aligned with DepEd K–12 standards and prepare learners for college and technical tracks.',
    responsibilities:
      'Prepare daily lesson plans; administer formative and summative assessments; maintain grade records; join faculty development activities.',
    requirements:
      "Bachelor's degree in Mathematics or Education major in Math; LET passer preferred; experience teaching Grades 11–12 an advantage.",
    benefits:
      'Academic year bonus, tuition discount for dependents, professional development fund.'
  },
  {
    companyName: 'Pacific Capital Partners',
    categoryName: 'Finance',
    title: 'Financial Analyst – Corporate Banking',
    location: 'Makati City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 3,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Financial Modeling',
      'Excel',
      'Credit Analysis',
      'Risk Assessment',
      'Financial Reporting'
    ],
    description:
      'Support relationship managers with credit memos, financial spreads, and portfolio monitoring for corporate clients.',
    responsibilities:
      'Build financial models; analyze borrower statements; prepare credit recommendations; track covenant compliance; present findings to credit committee.',
    requirements:
      "Bachelor's in Finance, Accounting, or related field; 3+ years banking or audit experience; strong Excel and analytical skills.",
    benefits:
      'Performance bonus, health insurance, hybrid work options after probation.'
  },
  {
    companyName: 'BrightWave Digital Agency',
    categoryName: 'Marketing',
    title: 'Digital Marketing Specialist',
    location: 'Taguig City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Junior',
    experienceYearsMin: 2,
    educationLevel: 'Bachelor',
    allowsRemote: true,
    skills: [
      'Meta Ads',
      'Google Ads',
      'SEO',
      'Content Strategy',
      'Analytics',
      'Canva'
    ],
    description:
      'Plan and execute multi-channel digital campaigns for regional brands with measurable ROI targets.',
    responsibilities:
      'Manage paid social and search campaigns; optimize landing pages; report weekly KPIs; collaborate with creative team on ad assets.',
    requirements:
      '2+ years agency or in-house digital marketing experience; Meta Blueprint or Google Ads certification a plus; portfolio of campaign results.',
    benefits:
      'Remote-friendly Fridays, learning budget, team outings.'
  },
  {
    companyName: 'PeopleFirst Solutions Inc.',
    categoryName: 'Human Resources',
    title: 'HR Generalist',
    location: 'Mandaluyong City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 3,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Recruitment',
      'Employee Relations',
      'Payroll Coordination',
      'HRIS',
      'Labor Law Compliance'
    ],
    description:
      'Handle end-to-end HR operations for assigned client accounts including recruitment support and employee lifecycle administration.',
    responsibilities:
      'Post jobs and screen candidates; coordinate onboarding; assist with disciplinary inquiries; maintain HR records; support payroll cutoffs.',
    requirements:
      "Bachelor's in HRDM, Psychology, or related field; 3+ years HR generalist experience; knowledge of Philippine labor standards.",
    benefits:
      'HMO, 15 days annual leave, skills certification reimbursement.'
  },
  {
    companyName: 'Luzon Freight & Logistics Corp.',
    categoryName: 'Operations',
    title: 'Logistics Coordinator',
    location: 'Calamba, Laguna',
    employmentType: 'Full-time',
    experienceLevel: 'Junior',
    experienceYearsMin: 1,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Route Planning',
      'Inventory Control',
      'WMS',
      'Vendor Coordination',
      'MS Excel'
    ],
    description:
      'Coordinate inbound and outbound shipments, warehouse schedules, and delivery performance for Luzon distribution clients.',
    responsibilities:
      'Schedule truck dispatches; track shipment status; reconcile delivery receipts; escalate delays; update inventory dashboards.',
    requirements:
      "Bachelor's degree in Logistics, Business, or Industrial Engineering; 1+ year logistics or supply chain experience preferred.",
    benefits:
      'Transport allowance, overtime pay, annual safety bonus.'
  },
  {
    companyName: 'DPWH Region IV-A Engineering Office',
    categoryName: 'Government',
    title: 'Administrative Officer II – Infrastructure Programs',
    location: 'Lucena City, Quezon',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 2,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Administrative Management',
      'Procurement Support',
      'Technical Writing',
      'Records Management',
      'Stakeholder Coordination'
    ],
    eligibility: ['Career Service Professional'],
    description:
      'Provide administrative support for regional infrastructure program planning, documentation, and inter-agency coordination.',
    responsibilities:
      'Prepare office correspondence; maintain project files; assist procurement activities; coordinate meeting schedules; monitor document routing.',
    requirements:
      "Bachelor's degree; Career Service Professional eligibility; 2+ years government or LGU administrative experience preferred.",
    benefits:
      'Government benefits, GSIS, leave credits, training opportunities.'
  },
  {
    companyName: 'GreenHarvest Agri Cooperative',
    categoryName: 'General Employment',
    title: 'Farm Operations Supervisor',
    location: 'San Pablo City, Laguna',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 3,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Crop Management',
      'Irrigation Systems',
      'Team Supervision',
      'Quality Control',
      'Farm Safety'
    ],
    description:
      'Supervise daily farm operations for vegetable and rice production areas including planting schedules, harvest quality, and worker safety.',
    responsibilities:
      'Lead field teams; monitor crop health; coordinate harvest and post-harvest handling; enforce safety protocols; report yields to management.',
    requirements:
      "Bachelor's in Agriculture or Agribusiness; 3+ years farm supervisory experience; willing to work on-site in Laguna.",
    benefits:
      'Housing allowance option, harvest incentive, cooperative profit share.'
  },
  {
    companyName: 'Sunrise Hospitality Group',
    categoryName: 'General Employment',
    title: 'Front Office Manager',
    location: 'Lipa City, Batangas',
    employmentType: 'Full-time',
    experienceLevel: 'Senior',
    experienceYearsMin: 5,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Guest Relations',
      'PMS Opera',
      'Revenue Management Basics',
      'Team Leadership',
      'Conflict Resolution'
    ],
    description:
      'Lead front desk, reservations, and concierge teams at a 120-room business hotel in Lipa City.',
    responsibilities:
      'Oversee check-in/out standards; manage room inventory; handle VIP and complaint cases; train front office staff; meet guest satisfaction KPIs.',
    requirements:
      "Bachelor's in Hospitality Management or related field; 5+ years front office experience with 2 years in supervisory role; Opera PMS knowledge.",
    benefits:
      'Service charge share, hotel stay discounts, leadership training program.'
  },
  {
    companyName: 'BuildRight Construction & Development',
    categoryName: 'Operations',
    title: 'Civil Engineer – Site Engineer',
    location: 'Batangas City, Batangas',
    employmentType: 'Full-time',
    experienceLevel: 'Junior',
    experienceYearsMin: 1,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'AutoCAD',
      'Quantity Surveying',
      'Construction Supervision',
      'Quality Assurance',
      'Safety Compliance'
    ],
    description:
      'Monitor civil works on commercial building projects including structural, plumbing, and roadworks packages.',
    responsibilities:
      'Review shop drawings; conduct site inspections; prepare progress reports; coordinate subcontractors; ensure compliance with specs and safety rules.',
    requirements:
      'BS Civil Engineering; PRC license preferred; 1+ year site engineering experience; willing to be based in Batangas project sites.',
    benefits:
      'Site allowance, PPE provided, board exam review support for new graduates.'
  },
  {
    companyName: 'IntelliHire Test Company',
    categoryName: 'Software Engineering',
    title: 'QA Automation Engineer',
    location: 'Remote (Philippines)',
    employmentType: 'Full-time',
    experienceLevel: 'Mid-Level',
    experienceYearsMin: 2,
    educationLevel: 'Bachelor',
    allowsRemote: true,
    skills: [
      'Selenium',
      'Playwright',
      'JavaScript',
      'API Testing',
      'CI/CD',
      'Test Planning'
    ],
    description:
      'Design and maintain automated test suites for a cloud-based HR and recruitment platform.',
    responsibilities:
      'Build regression automation; integrate tests in CI pipelines; document test cases; collaborate with developers on defect triage.',
    requirements:
      '2+ years QA automation experience; strong JavaScript or Python; experience with web and API testing tools.',
    benefits:
      'Fully remote, equipment allowance, flexible hours.'
  },
  {
    companyName: 'Manila Bay Medical Center',
    categoryName: 'Healthcare',
    title: 'Medical Technologist – Clinical Laboratory',
    location: 'Pasay City, Metro Manila',
    employmentType: 'Full-time',
    experienceLevel: 'Junior',
    experienceYearsMin: 0,
    educationLevel: 'Bachelor',
    allowsRemote: false,
    skills: [
      'Clinical Chemistry',
      'Hematology',
      'Microbiology',
      'Laboratory Safety',
      'Quality Control'
    ],
    description:
      'Perform routine and STAT laboratory analyses and ensure quality standards in a busy hospital lab.',
    responsibilities:
      'Run diagnostic tests; calibrate equipment; validate results; maintain specimen chain of custody; follow biosafety procedures.',
    requirements:
      'BS Medical Technology; PRC license required; fresh graduates with internship in tertiary hospital welcome.',
    benefits:
      'Shift differential, laboratory certification support, hospital discounts.'
  }
];

async function getOrCreateCategory(name) {
  let category = await JobCategory.findOne({ name });
  if (!category) {
    category = await JobCategory.create({
      name,
      description: `${name} job category`,
      isActive: true
    });
    console.log(`Created category: ${name}`);
  }
  return category;
}

async function getOrCreateCompany(seed, adminId) {
  let company = await Company.findOne({ name: seed.name });
  if (!company) {
    company = await Company.create({
      ...seed,
      isVerified: true,
      adminId
    });
    console.log(`Created company: ${seed.name} (${seed.industry})`);
  }
  return company;
}

async function seed() {
  await connectDatabase();
  console.log('Connected to database\n');

  const admin =
    (await User.findOne({ role: 'admin' })) ||
    (await User.findOne({ role: 'employer' }));

  if (!admin) {
    console.error('No admin or employer user found. Create one before seeding.');
    process.exit(1);
  }

  const companyByName = {};
  for (const seed of COMPANY_SEEDS) {
    const company = await getOrCreateCompany(seed, admin._id);
    companyByName[company.name] = company;
  }

  const existingTestCo = await Company.findOne({
    name: 'IntelliHire Test Company'
  });
  if (existingTestCo) {
    companyByName[existingTestCo.name] = existingTestCo;
  }

  let created = 0;
  let skipped = 0;

  for (const seed of JOB_SEEDS) {
    const company = companyByName[seed.companyName];
    if (!company) {
      console.warn(`Skip (no company): ${seed.title}`);
      skipped += 1;
      continue;
    }

    const duplicate = await Job.findOne({
      title: seed.title,
      companyId: company._id
    });
    if (duplicate) {
      console.log(`Skip (exists): ${seed.title} @ ${seed.companyName}`);
      skipped += 1;
      continue;
    }

    const category = await getOrCreateCategory(seed.categoryName);
    const {
      companyName: _c,
      categoryName: _cat,
      ...jobFields
    } = seed;

    await Job.create({
      ...jobFields,
      companyId: company._id,
      categoryId: category._id,
      status: 'active',
      isFeatured: created % 3 === 0,
      postedDate: new Date(),
      expiryDate: expiryDate(),
      applicationDeadline: expiryDate(),
      salaryCurrency: 'PHP',
      salaryPeriod: 'monthly',
      positionCount: 1,
      createdBy: admin._id
    });

    console.log(`Created: ${seed.title} — ${seed.companyName} [${company.industry}]`);
    created += 1;
  }

  const total = await Job.countDocuments({ status: 'active' });
  console.log(`\nDone. Created ${created}, skipped ${skipped}. Active jobs: ${total}`);

  await disconnectDatabase();
}

seed().catch(err => {
  console.error(err);
  process.exit(1);
});
