require('dotenv').config();
const mongoose = require('mongoose');

(async () => {
  // Inline the same rolling-month logic as getChartsPayload
  const MONTH_LABELS = [
    'Jan',
    'Feb',
    'Mar',
    'Apr',
    'May',
    'Jun',
    'Jul',
    'Aug',
    'Sep',
    'Oct',
    'Nov',
    'Dec'
  ];
  await mongoose.connect(process.env.MONGODB_URI);
  const User = require('../src/models/user.model');
  const now = new Date();
  const monthBuckets = [];
  for (let i = 11; i >= 0; i--) {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    monthBuckets.push({
      year: d.getFullYear(),
      month: d.getMonth() + 1,
      label: MONTH_LABELS[d.getMonth()]
    });
  }
  const rangeStart = new Date(
    monthBuckets[0].year,
    monthBuckets[0].month - 1,
    1
  );
  const rangeEnd = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const rows = await User.aggregate([
    {
      $match: {
        role: 'applicant',
        createdAt: { $gte: rangeStart, $lt: rangeEnd }
      }
    },
    {
      $group: {
        _id: {
          year: { $year: '$createdAt' },
          month: { $month: '$createdAt' }
        },
        count: { $sum: 1 }
      }
    }
  ]);
  const countByKey = Object.fromEntries(
    rows.map(r => [`${r._id.year}-${r._id.month}`, r.count])
  );
  const trends = monthBuckets.map(b => ({
    month: b.label,
    count: countByKey[`${b.year}-${b.month}`] || 0
  }));
  console.log(JSON.stringify(trends, null, 2));
  await mongoose.disconnect();
})().catch(e => {
  console.error(e);
  process.exit(1);
});
