/**
 * Update Gmail SMTP secrets in Secret Manager, then optionally redeploy API.
 *
 * Usage (PowerShell):
 *   $env:NEW_EMAIL_PASS = "xxxx xxxx xxxx xxxx"
 *   node scripts/update-email-secrets.js
 *
 * Optional:
 *   $env:NEW_EMAIL_USER = "your@gmail.com"
 *   $env:NEW_EMAIL_FROM = "SmartHire Hub <your@gmail.com>"
 *   $env:REDEPLOY_API = "1"
 */
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT = process.env.GCLOUD_PROJECT || 'project-0c52cd6b-9a55-42dd-a1c';
const REGION = process.env._REGION || 'asia-southeast1';

function run(cmd) {
  console.log('>', cmd);
  execSync(cmd, { stdio: 'inherit', shell: true });
}

function writeSecret(name, value) {
  const tmp = path.join(os.tmpdir(), `smarthire-${name}-${Date.now()}.txt`);
  fs.writeFileSync(tmp, String(value).trim(), 'utf8');
  try {
    run(
      `gcloud secrets versions add ${name} --data-file="${tmp}" --project=${PROJECT}`
    );
  } finally {
    fs.unlinkSync(tmp);
  }
}

function main() {
  const passRaw = process.env.NEW_EMAIL_PASS;
  if (!passRaw) {
    console.error(
      'Set NEW_EMAIL_PASS to a fresh Gmail App Password (16 chars; spaces OK).'
    );
    console.error(
      'Create one at: https://myaccount.google.com/apppasswords (2FA required)'
    );
    process.exit(1);
  }

  const pass = String(passRaw).replace(/\s+/g, '').trim();
  if (pass.length !== 16) {
    console.warn(
      `Warning: Gmail App Passwords are usually 16 characters (got ${pass.length}). Continuing anyway.`
    );
  }

  if (process.env.NEW_EMAIL_USER) {
    writeSecret('EMAIL_USER', process.env.NEW_EMAIL_USER);
  }
  if (process.env.NEW_EMAIL_FROM) {
    writeSecret('EMAIL_FROM', process.env.NEW_EMAIL_FROM);
  }
  writeSecret('EMAIL_PASS', pass);

  console.log('\n✅ EMAIL_PASS secret updated.');

  if (process.env.REDEPLOY_API === '1') {
    console.log('\nRedeploying Cloud Run API so it picks up the new secrets...');
    // Quote for PowerShell — commas in --update-secrets must stay intact
    run(
      `gcloud run services update smarthire-api --region=${REGION} --project=${PROJECT} --update-secrets="EMAIL_USER=EMAIL_USER:latest,EMAIL_FROM=EMAIL_FROM:latest,EMAIL_PASS=EMAIL_PASS:latest"`
    );
  } else {
    console.log(
      '\nNext: redeploy or restart the API so it loads EMAIL_*:latest'
    );
    console.log(
      `  gcloud run services update smarthire-api --region=${REGION} --project=${PROJECT} --update-secrets="EMAIL_USER=EMAIL_USER:latest,EMAIL_FROM=EMAIL_FROM:latest,EMAIL_PASS=EMAIL_PASS:latest"`
    );
  }
}

main();
