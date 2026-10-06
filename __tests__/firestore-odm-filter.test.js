/**
 * Firestore ODM filter normalization — guards against $in/_id bugs.
 */
const mongoose = require('../src/db/mongoose');
const { __test } = mongoose;
const { matchCondition, normalizeFilter } = __test;
const ObjectId = mongoose.Types.ObjectId;

describe('Firestore ODM normalizeFilter + $in', () => {
  test('preserves _id $in operator objects (does not stringify to [object Object])', () => {
    const filter = {
      _id: { $in: ['eb29a75715de0830178b3846'] },
      userId: 'e729b85d7ec0a0d79b8a82c9'
    };
    const normalized = normalizeFilter(filter);
    expect(normalized._id).toEqual({ $in: ['eb29a75715de0830178b3846'] });
    expect(normalized._id).not.toBe('[object Object]');
  });

  test('document ownership query matches with $in + userId', () => {
    const doc = {
      _id: 'eb29a75715de0830178b3846',
      userId: 'e729b85d7ec0a0d79b8a82c9'
    };
    const filter = normalizeFilter({
      _id: { $in: ['eb29a75715de0830178b3846'] },
      userId: 'e729b85d7ec0a0d79b8a82c9'
    });
    expect(matchCondition(doc, filter)).toBe(true);
  });

  test('plain _id strings are still coerced', () => {
    const oid = new ObjectId('eb29a75715de0830178b3846');
    expect(normalizeFilter({ _id: oid })).toEqual({
      _id: 'eb29a75715de0830178b3846'
    });
  });

  test('$in matches ObjectId instances via looseEqual', () => {
    const jobId = '2e54a4aa30e6d7225430396b';
    const apps = [
      { jobId },
      { jobId: new ObjectId(jobId) },
      { jobId: 'other' }
    ];
    const matched = apps.filter(a =>
      matchCondition(a, { jobId: { $in: [new ObjectId(jobId)] } })
    );
    expect(matched).toHaveLength(2);
  });
});
