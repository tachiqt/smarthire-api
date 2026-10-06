/**
 * Auth email helpers — keep stored address close to what the user typed,
 * and still find Gmail accounts when dots / +tags differ.
 */

function normalizeEmailAddress(email) {
  return String(email || '')
    .trim()
    .toLowerCase();
}

/** Gmail treats dots and +tags as the same mailbox. */
function gmailCanonical(email) {
  const normalized = normalizeEmailAddress(email);
  const at = normalized.lastIndexOf('@');
  if (at < 0) return normalized;
  const local = normalized.slice(0, at);
  const domain = normalized.slice(at + 1);
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') {
    return normalized;
  }
  const withoutTag = local.split('+')[0].replace(/\./g, '');
  return `${withoutTag}@gmail.com`;
}

function emailLookupCandidates(email) {
  const normalized = normalizeEmailAddress(email);
  const canonical = gmailCanonical(email);
  return [...new Set([normalized, canonical].filter(Boolean))];
}

async function findUserByEmail(User, email) {
  const candidates = emailLookupCandidates(email);
  for (const candidate of candidates) {
    const byEmail = await User.findOne({ email: candidate });
    if (byEmail) return byEmail;
  }

  const canonical = gmailCanonical(email);
  if (canonical) {
    const byCanonical = await User.findOne({ emailCanonical: canonical });
    if (byCanonical) return byCanonical;
  }

  return null;
}

module.exports = {
  normalizeEmailAddress,
  gmailCanonical,
  emailLookupCandidates,
  findUserByEmail
};
