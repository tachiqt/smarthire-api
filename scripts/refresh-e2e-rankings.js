/**
 * Refresh E2E demo job rankings with differentiated scores + AI estimates.
 *
 * Usage (from SmartJob root):
 *   node scripts/refresh-e2e-rankings.js
 *
 * Optional:
 *   E2E_SKIP_AI=1          Skip OpenAI (still uses profile-based AI estimates)
 *   OPENAI_API_KEY=...     Enables real OpenAI scoring when not skipped
 */
require('dotenv').config();
const mongoose = require('mongoose');

const Job = require('../src/models/job.model');
const Company = require('../src/models/company.model');
const User = require('../src/models/user.model');
const Document = require('../src/models/document.model');
const ApplicantRanking = require('../src/models/applicantRanking.model');

const DEMO_JOB_TITLE = 'E2E Pipeline Demo — Multi-Role Associate';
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

function pad(n) {
  return String(n).padStart(2, '0');
}

function skillsForIndex(index) {
  const skillCount = 4 + ((index - 1) % 6);
  const rotated = [
    ...JOB_MATCH_SKILLS.slice((index - 1) % JOB_MATCH_SKILLS.length),
    ...JOB_MATCH_SKILLS
  ];
  return rotated.slice(0, skillCount);
}

async function refreshApplicantDocuments() {
  const users = await User.find({
    email: /^applicant\.e2e\.\d+@intellihire\.test$/i
  }).sort({ email: 1 });

  let updated = 0;
  for (const user of users) {
    const match = String(user.email).match(/applicant\.e2e\.(\d+)@/i);
    if (!match) continue;
    const index = Number(match[1]);
    const skills = skillsForIndex(index);
    const expYears = 1 + ((index - 1) % 8);

    user.summary =
      user.summary ||
      `${user.firstName} ${user.lastName} — associate professional with varied skill mix.`;
    await user.save();

    const docs = await Document.find({
      userId: user._id,
      type: { $in: ['resume', 'cv'] }
    });
    for (const doc of docs) {
      doc.parsedData = {
        ...(doc.parsedData || {}),
        name: `${user.firstName} ${user.lastName}`,
        email: user.email,
        phone: user.phoneNumber,
        summary: user.summary,
        skills,
        experience: user.experience || doc.parsedData?.experience || [],
        education: user.education || doc.parsedData?.education || [],
        certifications: user.certification || doc.parsedData?.certifications || []
      };
      await doc.save();
      updated += 1;
    }
  }

  console.log(`Updated ${updated} resume documents with differentiated skills.`);
}

async function main() {
  await mongoose.connect(process.env.MONGODB_URI);

  const job = await Job.findOne({ title: DEMO_JOB_TITLE });
  if (!job) {
    throw new Error(`Demo job not found: ${DEMO_JOB_TITLE}`);
  }

  console.log(`Refreshing rankings for: ${job.title} (${job._id})`);
  await refreshApplicantDocuments();

  const useOpenAi = process.env.REFRESH_USE_OPENAI === '1';

  console.log(
    useOpenAi
      ? 'Using OpenAI for AI scores (slower).'
      : 'Using profile-based AI estimates (fast). Set REFRESH_USE_OPENAI=1 for real OpenAI.'
  );

  const Application = require('../src/models/application.model');
  const applications = await Application.find({ jobId: job._id }).populate(
    'applicantId'
  );

  const rankings = [];
  for (const application of applications) {
    const User = require('../src/models/user.model');
    const Document = require('../src/models/document.model');
    const applicant = await User.findById(application.applicantId);
    const docs = await Document.find({
      userId: application.applicantId,
      type: { $in: ['resume', 'cv', 'pds'] }
    })
      .sort({ createdAt: -1 })
      .limit(5)
      .lean();

    const profile = ApplicantRanking.buildApplicantProfileFromPdsAndResume({
      user: applicant,
      pds: null,
      resume: null,
      documents: docs
    });

    const unified = await ApplicantRanking.computeMatchScoreFromProfile(
      profile,
      job,
      { includeAI: useOpenAi }
    );

    rankings.push({
      applicantId: application.applicantId,
      jobId: job._id,
      applicationId: application._id,
      overallScore: unified.overallScore,
      algorithmicScore: unified.algorithmicScore,
      aiScore: unified.aiScore,
      pdsScoreBreakdown: unified.pdsBreakdown || null,
      scoringBreakdown: unified.scoringBreakdown || {},
      matchReasons: unified.matchReasons || [],
      concerns: unified.concerns || [],
      strengths: unified.strengths || [],
      aiSummary: unified.aiSummary || '',
      criteriaNotes: unified.criteriaNotes || [],
      scoreComposition: unified.scoreComposition
    });
  }

  rankings.sort((a, b) => b.overallScore - a.overallScore);
  rankings.forEach((ranking, index) => {
    ranking.rank = index + 1;
    ranking.totalApplicants = rankings.length;
    ranking.percentile = Math.round(
      ((rankings.length - index) / rankings.length) * 100
    );
    ranking.rankedAt = new Date();
    ranking.lastUpdated = new Date();
  });

  const savedRankings = [];
  for (const ranking of rankings) {
    const existing = await ApplicantRanking.findOne({
      applicantId: ranking.applicantId,
      jobId: ranking.jobId
    });
    if (existing) {
      Object.assign(existing, ranking);
      await existing.save();
      savedRankings.push(existing);
    } else {
      savedRankings.push(await ApplicantRanking.create(ranking));
    }
  }

  const list = savedRankings;

  console.log(`Recalculated ${list.length} rankings.`);
  console.log('\nTop 10:');
  list
    .sort((a, b) => b.overallScore - a.overallScore)
    .slice(0, 10)
    .forEach((row, idx) => {
      console.log(
        `#${idx + 1} overall=${row.overallScore}% algo=${row.algorithmicScore}% ai=${row.aiScore}% rank=${row.rank}`
      );
    });

  await mongoose.disconnect();
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
