// Drives the /admin page in a real browser against an in-memory database.
// Superadmin signs in, invites a viewer, the viewer accepts with an email code,
// then the superadmin deactivates them. No network, database or real email.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';
import { createAdminHandler, hashAdminPassword } from '../server/admin.mjs';
import { fakeDb } from './fakeDb.mjs';

const db = fakeDb();
await db.insertRequest({
  requestType: 'urgent',
  fullName: 'Jordan Customer',
  phone: '5045550100',
  email: 'jordan@example.test',
  serviceId: 'windshield-replacement',
  vehicle: '2021 Honda Civic',
  location: '70119',
});
const mails = [];
const handle = createAdminHandler({
  env: { SUPERADMIN_EMAIL: 'boss@example.test', ADMIN_PASSWORD_HASH: hashAdminPassword('boss password 123') },
  db,
  sendMail: async (m) => mails.push(m),
});
const server = createServer(async (req, res) => {
  const chunks = [];
  for await (const c of req) chunks.push(c);
  const url = `http://${req.headers.host}${req.url}`;
  const response = await handle(
    new Request(url, {
      method: req.method,
      headers: req.headers,
      ...(['GET', 'HEAD'].includes(req.method) ? {} : { body: Buffer.concat(chunks) }),
    }),
    '127.0.0.1',
  );
  res.writeHead(response.status, Object.fromEntries(response.headers));
  res.end(await response.text());
}).listen(0);
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch({ channel: 'msedge', headless: true });
const errors = [];
try {
  const boss = await browser.newPage();
  boss.on('pageerror', (e) => errors.push(e.message));
  boss.on('console', (m) => m.type() === 'error' && !m.text().startsWith('Failed to load resource') && errors.push(m.text()));
  await boss.goto(`${base}/admin`);
  await boss.fill('#login-email', 'boss@example.test');
  await boss.fill('#login-password', 'boss password 123');
  // The eye button reveals and hides the password.
  await boss.click('[data-reveal=login-password]');
  assert.equal(await boss.getAttribute('#login-password', 'type'), 'text');
  assert.equal(await boss.getAttribute('[data-reveal=login-password]', 'aria-label'), 'Hide password');
  await boss.click('[data-reveal=login-password]');
  assert.equal(await boss.getAttribute('#login-password', 'type'), 'password');
  await boss.check('#login-remember');
  await boss.click('#v-login button[type=submit], #v-login button:not([type])');
  await boss.waitForSelector('#attention >> text=Jordan Customer');
  assert.match(await boss.textContent('#who'), /superadmin/);

  // Refreshing keeps you signed in, on the same page, without flashing the sign-in screen.
  await boss.click('#nav-settings');
  await boss.reload();
  assert.equal(await boss.isVisible('#v-login'), false, 'No sign-in screen while the session is checked');
  await boss.waitForSelector('#v-app:not([hidden])');
  assert.equal(await boss.textContent('#page-title'), 'Settings');
  const kept = (await boss.context().cookies()).find((c) => c.name === 'tmi_admin');
  assert.ok(kept.expires - Date.now() / 1000 > 29 * 24 * 3600, 'Remember me keeps the cookie for 30 days');
  assert.equal(await boss.isVisible('#v-login'), false);
  await boss.click('#nav-overview');

  await boss.click('#tab-team');
  await boss.fill('#new-email', 'viewer@example.test');
  await boss.selectOption('#new-role', 'viewer');
  await boss.click('#invite-form button');
  await boss.waitForSelector('text=Invite sent to viewer@example.test');
  const link = mails.at(-1).text.match(/(http\S+admin#invite=[\w-]+)/)[1];

  const viewer = await browser.newPage();
  viewer.on('pageerror', (e) => errors.push(e.message));
  await viewer.goto(link);
  await viewer.waitForSelector('text=Invited: viewer@example.test as viewer');
  assert.equal(new URL(viewer.url()).hash, '', 'Invite token is removed from the address bar');
  await viewer.fill('#invite-password', 'viewer password 1');
  await viewer.fill('#invite-confirm', 'viewer password 1');
  await viewer.click('#invite-accept');
  await viewer.waitForSelector('#invite-code', { state: 'visible' });
  await viewer.fill('#invite-code', mails.at(-1).text.match(/Code: (\d{6})/)[1]);
  await viewer.click('#invite-verify');
  await viewer.waitForSelector('#attention >> text=Jordan Customer');
  assert.equal(await viewer.isHidden('#tab-team'), true, 'Viewers do not see the Team tab');
  assert.equal(await viewer.locator('#list select').count(), 0, 'Viewers cannot edit');

  await boss.click('#tab-team');
  await boss.waitForSelector('#users >> text=viewer@example.test');
  await boss.locator('#users article', { hasText: 'viewer@example.test' }).locator('button', { hasText: 'Deactivate' }).click();
  await boss.waitForSelector('#confirm[open]');
  assert.match(await boss.textContent('#confirm-title'), /Deactivate viewer@example.test/);
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#users >> text=Deactivated');

  await viewer.click('#refresh');
  await viewer.waitForSelector('#v-login', { state: 'visible' });
  assert.deepEqual(errors, [], `Browser errors: ${errors.join('; ')}`);
  // Sign-out asks for confirmation from the profile menu.
  await boss.click('#profile-btn');
  await boss.click('#logout');
  await boss.waitForSelector('#confirm[open]');
  await boss.click('#confirm-cancel');
  assert.equal(await boss.isVisible('#v-app'), true, 'Cancel keeps you signed in');
  await boss.click('#profile-btn');
  await boss.click('#logout');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#v-login', { state: 'visible' });
  console.log('Admin browser check passed: sign-in, invite, email code, role-limited view, confirmed deactivation and sign-out.');
} finally {
  await browser.close();
  server.close();
}
