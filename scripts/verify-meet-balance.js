require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  await mongoose.connect(process.env.MONGODB_URI);
  const R = require('../src/models/applicantRanking.model');
  const A = require('../src/models/application.model');
  const J = require('../src/models/job.model');
  const job = await J.findOne({ title: /E2E Pipeline Demo/ });
  const all = await R.find({ jobId: job._id }).select('overallScore status');
  const apps = await A.aggregate([
    { $match: { jobId: job._id } },
    { $group: { _id: '$status', n: { $sum: 1 } } },
    { $sort: { _id: 1 } }
  ]);
  const ge80 = all.filter(r => r.overallScore >= 80).length;
  const lt60 = all.filter(r => r.overallScore < 60).length;
  console.log(
    JSON.stringify(
      {
        total: all.length,
        meetsGe80: ge80,
        unmetLt60: lt60,
        pctMeets: Math.round((ge80 / all.length) * 100),
        byStatus: apps
      },
      null,
      2
    )
  );
  await mongoose.disconnect();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
