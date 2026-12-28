// Uploads a zip to the Chrome Web Store and submits it for review.
// Usage: node scripts/publish-chrome.mjs <zip>
//        node scripts/publish-chrome.mjs --check   (only reads the item's status)
// API: https://developer.chrome.com/docs/webstore/using-api
import { createSign } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as sleep } from 'node:timers/promises';

const EXTENSION_ID = 'feaadcblkpfmlgioenakfbpeompkabfd';
const API = 'https://chromewebstore.googleapis.com';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const POLL_MS = 5_000;
const MAX_POLLS = 60;

const requiredEnv = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set. See "Releasing" in extension/README.md.`);
  return value;
};

const request = async (url, options) => {
  const response = await fetch(url, options);
  const text = await response.text();
  if (!response.ok) throw new Error(`${new URL(url).pathname} returned ${response.status}: ${text}`);
  return JSON.parse(text);
};

const getAccessToken = async ({ client_email, private_key }) => {
  const now = Math.floor(Date.now() / 1000);
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
    iss: client_email,
    scope: 'https://www.googleapis.com/auth/chromewebstore',
    aud: TOKEN_URL,
    iat: now,
    exp: now + 3600,
  })}`;
  const signature = createSign('RSA-SHA256').update(unsigned).sign(private_key, 'base64url');
  const { access_token } = await request(TOKEN_URL, {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: `${unsigned}.${signature}`,
    }),
  });
  return access_token;
};

const [zipPath] = process.argv.slice(2);
if (!zipPath) throw new Error('Usage: node scripts/publish-chrome.mjs <zip> | --check');
const isCheck = zipPath === '--check';
const zip = isCheck ? null : readFileSync(zipPath);
const publisherId = requiredEnv('CHROME_PUBLISHER_ID');
const serviceAccount = JSON.parse(requiredEnv('CHROME_SERVICE_ACCOUNT_KEY'));

const headers = { authorization: `Bearer ${await getAccessToken(serviceAccount)}` };
const item = `v2/publishers/${publisherId}/items/${EXTENSION_ID}`;

const fetchStatus = () => request(`${API}/${item}:fetchStatus`, { headers });

if (isCheck) {
  const { publishedItemRevisionStatus, submittedItemRevisionStatus } = await fetchStatus();
  console.log('Signed in and found the item.');
  console.log('Published:', JSON.stringify(publishedItemRevisionStatus));
  console.log('Submitted:', JSON.stringify(submittedItemRevisionStatus));
  process.exit();
}

let latest = await request(`${API}/upload/${item}:upload`, { method: 'POST', headers, body: zip });
let uploadState = latest.uploadState;
for (let poll = 0; uploadState?.endsWith('IN_PROGRESS') && poll < MAX_POLLS; poll += 1) {
  await sleep(POLL_MS);
  latest = await fetchStatus();
  uploadState = latest.lastAsyncUploadState;
}
if (uploadState !== 'SUCCEEDED') throw new Error(`Upload ended as ${uploadState}: ${JSON.stringify(latest)}`);
console.log(`Uploaded ${zipPath}`);

const published = await request(`${API}/${item}:publish`, { method: 'POST', headers });
for (const { reason, description } of published.warningInfo?.warnings ?? []) console.log(`Warning: ${reason} ${description}`);
if (!['PENDING_REVIEW', 'PUBLISHED'].includes(published.state)) {
  throw new Error(`Publish ended as ${published.state}: ${JSON.stringify(published)}`);
}
console.log(`Submitted to the Chrome Web Store: ${published.state}`);
