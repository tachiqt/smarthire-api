/**
 * Frontend base URL for links in emails (no trailing slash).
 */
const getClientUrl = () => {
  const url =
    process.env.FRONTEND_URL ||
    process.env.CLIENT_URL ||
    'http://localhost:3000';
  return String(url).replace(/\/$/, '');
};

module.exports = { getClientUrl };
