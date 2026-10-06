/**
 * Unit tests for Firestore ODM aggregate expression resolution.
 * Does not require live Firestore — uses exported __test helpers.
 */
const { __test } = require('../src/db/mongoose');

const { resolveExpr, getPath } = __test;

describe('Firestore ODM resolveExpr', () => {
  const row = {
    createdAt: new Date(2026, 2, 15),
    postedDate: null,
    salaryMin: 32000,
    status: 'hired',
    location: 'Makati, Metro Manila',
    job: [{ title: 'Software Engineer', companyId: 'co1' }],
    experience: [1, 2, 3]
  };

  test('$year / $month from Date', () => {
    expect(resolveExpr(row, { $year: '$createdAt' })).toBe(2026);
    expect(resolveExpr(row, { $month: '$createdAt' })).toBe(3);
  });

  test('$ifNull falls back for null postedDate', () => {
    expect(
      resolveExpr(row, {
        $year: { $ifNull: ['$postedDate', '$createdAt'] }
      })
    ).toBe(2026);
  });

  test('group _id object with year/month resolves', () => {
    const id = resolveExpr(row, {
      year: { $year: { $ifNull: ['$postedDate', '$createdAt'] } },
      month: { $month: { $ifNull: ['$postedDate', '$createdAt'] } }
    });
    expect(id).toEqual({ year: 2026, month: 3 });
  });

  test('$switch salary bands', () => {
    const band = resolveExpr(row, {
      $switch: {
        branches: [
          { case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 25000] }, then: 'low' },
          { case: { $lt: [{ $ifNull: ['$salaryMin', 0] }, 40000] }, then: 'mid' }
        ],
        default: 'high'
      }
    });
    expect(band).toBe('mid');
  });

  test('$cond + $in for success count', () => {
    expect(
      resolveExpr(row, {
        $cond: [{ $in: ['$status', ['hired', 'offered']] }, 1, 0]
      })
    ).toBe(1);
    expect(
      resolveExpr(
        { ...row, status: 'applied' },
        { $cond: [{ $in: ['$status', ['hired', 'offered']] }, 1, 0] }
      )
    ).toBe(0);
  });

  test('$arrayElemAt + dotted array path for job title', () => {
    expect(
      resolveExpr(row, { $arrayElemAt: ['$job.title', 0] })
    ).toBe('Software Engineer');
  });

  test('$split + $arrayElemAt for city', () => {
    expect(
      resolveExpr(row, {
        $arrayElemAt: [{ $split: ['$location', ','] }, 0]
      })
    ).toBe('Makati');
  });

  test('$size with $ifNull', () => {
    expect(
      resolveExpr(row, { $size: { $ifNull: ['$experience', []] } })
    ).toBe(3);
  });

  test('getPath maps through arrays', () => {
    expect(getPath(row, 'job.title')).toEqual(['Software Engineer']);
    expect(getPath(row, 'job.companyId')).toEqual(['co1']);
  });

  test('$dayOfMonth from Date', () => {
    expect(resolveExpr(row, { $dayOfMonth: '$createdAt' })).toBe(15);
  });

  test('comparison operators as expressions', () => {
    expect(resolveExpr(row, { $gte: ['$salaryMin', 32000] })).toBe(true);
    expect(resolveExpr(row, { $lt: ['$salaryMin', 10000] })).toBe(false);
    expect(resolveExpr(row, { $eq: ['$status', 'hired'] })).toBe(true);
  });

  test('null date year/month return null (not objects)', () => {
    expect(resolveExpr({ createdAt: null }, { $year: '$createdAt' })).toBeNull();
    expect(resolveExpr({ createdAt: null }, { $month: '$createdAt' })).toBeNull();
  });
});
