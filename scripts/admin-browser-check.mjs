// Drives the /admin page in a real browser against an in-memory database.
// Superadmin signs in, invites a viewer, the viewer accepts with an email code,
// then the superadmin deactivates them. No network, database or real email.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { chromium } from '@playwright/test';
import { createAdminHandler, hashAdminPassword } from '../server/admin.mjs';
import { fakeDb } from './fakeDb.mjs';
import { addDays, centralNow, dateOpen } from '../src/content/schedule.js';

let apptDay = addDays(centralNow().date, 2);
while (!dateOpen(apptDay)) apptDay = addDays(apptDay, 1);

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
await db.insertRequest({
  requestType: 'appointment',
  fullName: 'Casey Appointment',
  phone: '5045550111',
  email: 'casey@example.test',
  serviceId: 'windshield-repair',
  vehicle: '2019 Toyota Camry',
  location: '70119',
  preferredDate: apptDay,
  preferredWindow: '1000-1300',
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

  // Calendar: the held window shows on its day; clicking it opens the request.
  await boss.click('#nav-calendar');
  if (apptDay.slice(0, 7) !== centralNow().date.slice(0, 7)) await boss.click('#cal-next');
  await boss.click(`#cal-grid button[aria-label^="${new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' }).format(new Date(apptDay + 'T12:00:00Z'))}"]`);
  await boss.waitForSelector('#agenda >> text=Casey Appointment');
  assert.match(await boss.textContent('#agenda'), /Midday/);
  assert.match(await boss.textContent('#agenda'), /Requested/);
  await boss.click('#agenda >> text=Casey Appointment');
  await boss.waitForSelector('#list >> text=Midday (10 AM–1 PM)');

  // Appointment actions in the request: confirm (emails), change time, then cancel.
  const sentBefore = mails.length;
  await boss.click('#list button:has-text("Confirm & email")');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Confirmation emailed to casey@example.test');
  assert.match(mails.at(-1).subject, /confirmed/);
  await boss.waitForSelector('#list >> text=Confirmation emailed.');
  await boss.click('#list button:has-text("Change time")');
  await boss.waitForSelector('#move[open]');
  await boss.selectOption('#move-window', '1300-1700');
  await boss.click('#move-ok');
  await boss.waitForSelector('#toasts >> text=New time emailed to casey@example.test');
  assert.match(mails.at(-1).text, /Afternoon \(1–5 PM\)/);
  await boss.waitForSelector('#list >> text=Afternoon (1–5 PM)');
  await boss.click('#list button:has-text("Cancel appointment")');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Cancellation emailed to casey@example.test');
  assert.equal(mails.length, sentBefore + 3);
  assert.equal(db.rows.find((row) => row.full_name === 'Casey Appointment').status, 'closed');

  // Booking schedule in Settings: rename a window, add Saturday, close a date, save.
  await boss.click('#nav-calendar');
  await boss.click('#cal-schedule');
  await boss.waitForSelector('#sched-windows input[type=text]');
  assert.equal(await boss.locator('#sched-windows input[type=text]').count(), 3);
  assert.match(await boss.textContent('#sched-preview'), /Mon–Fri, 7 AM to 5 PM · 3 windows/);
  await boss.locator('#sched-windows input[type=text]').first().fill('Early bird');
  await boss.click('#sched-days label[title="Saturday"]');
  await boss.fill('#sched-closed-date', '2027-01-01');
  await boss.click('#sched-closed-add');
  assert.match(await boss.textContent('#sched-closed-list'), /Jan 1, 2027/);
  // Overlapping windows are refused with a plain reason.
  await boss.click('#sched-add');
  await boss.locator('#sched-windows input[type=text]').last().fill('Overlap');
  await boss.locator('#sched-windows select').nth(6).selectOption('16:00');
  await boss.locator('#sched-windows select').nth(7).selectOption('18:00');
  await boss.click('#sched-save');
  await boss.waitForSelector('#sched-error:has-text("overlap")');
  await boss.locator('#sched-windows button[aria-label^="Remove Overlap"]').click();
  await boss.click('#sched-save');
  await boss.waitForSelector('#toasts >> text=Schedule saved');
  const savedSchedule = db.tables.site_settings[0].value;
  assert.equal(savedSchedule.windows[0].name, 'Early bird');
  assert.deepEqual(savedSchedule.days, [1, 2, 3, 4, 5, 6]);
  assert.deepEqual(savedSchedule.closedDates, ['2027-01-01']);
  assert.match(await boss.textContent('#sched-preview'), /Mon–Sat/);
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
  console.log('Admin browser check passed: sign-in, invite, email code, role-limited view, confirmed deactivation, calendar, appointment confirm/move/cancel, booking schedule settings and sign-out.');
} finally {
  await browser.close();
  server.close();
}
