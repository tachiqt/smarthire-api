/** @type {import('jest').Config} */
module.exports = {
  testEnvironment: 'node',
  testTimeout: 120000,
  roots: ['<rootDir>/__tests__'],
  testMatch: ['**/*.test.js'],
  verbose: true
};
