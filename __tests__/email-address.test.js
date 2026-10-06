const {
  normalizeEmailAddress,
  gmailCanonical,
  emailLookupCandidates
} = require('../src/utils/emailAddress');

describe('emailAddress helpers', () => {
  test('normalizeEmailAddress lowercases and trims', () => {
    expect(normalizeEmailAddress('  Foo.Bar@Gmail.COM ')).toBe(
      'foo.bar@gmail.com'
    );
  });

  test('gmailCanonical strips dots and plus tags', () => {
    expect(gmailCanonical('foo.bar+test@gmail.com')).toBe('foobar@gmail.com');
    expect(gmailCanonical('foo.bar@googlemail.com')).toBe('foobar@gmail.com');
    expect(gmailCanonical('user.name@outlook.com')).toBe(
      'user.name@outlook.com'
    );
  });

  test('emailLookupCandidates includes typed and canonical forms', () => {
    expect(emailLookupCandidates('foo.bar@gmail.com')).toEqual([
      'foo.bar@gmail.com',
      'foobar@gmail.com'
    ]);
  });
});
