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
  env: { SUPERADMIN_EMAIL: 'boss@example.test', ADMIN_PASSWORD_HASH: hashAdminPassword('boss password 123'), ACTION_TOKEN_SECRET: 'browser-test-secret' },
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
  // Clicking it opens the request in the side panel, staying on the Calendar.
  await boss.click('#agenda >> text=Casey Appointment');
  await boss.waitForSelector('#drawer[open] >> text=Midday (10 AM–1 PM)');
  assert.equal(await boss.textContent('#drawer-title'), 'Casey Appointment');
  assert.equal(await boss.isVisible('#p-calendar'), true, 'Still on the Calendar underneath');
  for (const heading of ['Details', 'Status', 'Technicians (required to confirm)', 'Activity']) await boss.locator(`#drawer h3:text-is("${heading}")`).waitFor();

  // Appointment actions in the request: confirm (emails), change time, then cancel.
  const sentBefore = mails.length;
  // A technician is required first.
  await boss.click('#drawer button:has-text("Confirm & email")');
  await boss.waitForSelector('#drawer [role=alert] >> text=Assign a technician before confirming the appointment.');
  assert.equal(await boss.isVisible('#confirm[open]'), false, 'No confirmation without a technician');
  await boss.click('#drawer label:has-text("Kentrell Foster")');
  await boss.waitForSelector('#toasts >> text=Assigned Kentrell Foster to Casey Appointment');
  await boss.click('#drawer button:has-text("Confirm & email")');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Confirmation emailed to casey@example.test');
  assert.match(mails.at(-1).subject, /confirmed/);
  await boss.waitForSelector('#drawer >> text=Confirmation emailed.');
  await boss.click('#drawer button:has-text("Change time")');
  await boss.waitForSelector('#move[open]');
  await boss.selectOption('#move-window', '1300-1700');
  await boss.click('#move-ok');
  await boss.waitForSelector('#toasts >> text=New time emailed to casey@example.test');
  assert.match(mails.at(-1).text, /Afternoon \(1–5 PM\)/);
  await boss.waitForSelector('#drawer >> text=Afternoon (1–5 PM)');
  await boss.click('#drawer button:has-text("Cancel appointment")');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Cancellation emailed to casey@example.test');
  assert.equal(mails.length, sentBefore + 3);
  assert.equal(db.rows.find((row) => row.full_name === 'Casey Appointment').status, 'closed');
  await boss.click('#drawer-close');
  await boss.waitForSelector('#drawer', { state: 'hidden' });

  // Board: drag a card with the mouse, then use Move to.
  const boardId = await db.insertRequest({ requestType: 'quotation', fullName: 'Drew Board', phone: '5045550177', email: 'drew@example.test', serviceId: 'windshield-repair', vehicle: '2018 Ford F-150', location: 'Kenner' });
  // Spam is gone from the admin; the calendar icon in the top bar opens the Calendar.
  assert.equal(await boss.locator('#nav-status-spam').count(), 0, 'No Spam in the sidebar');
  await boss.click('#cal-btn');
  await boss.waitForSelector('#p-calendar:not([hidden])');
  assert.equal(await boss.textContent('#page-title'), 'Calendar');
  await boss.click('#nav-board');
  assert.deepEqual(await boss.locator('#board [data-col]').evaluateAll((cols) => cols.map((c) => c.dataset.col)), ['new', 'contacted', 'booked', 'closed']);
  const drewCard = boss.locator(`#board [data-id="${boardId}"]`);
  await drewCard.waitFor();
  assert.equal(await boss.locator('#board [data-col="new"]').locator(`[data-id="${boardId}"]`).count(), 1);
  const from = await drewCard.boundingBox();
  const target = await boss.locator('#board [data-col="contacted"]').boundingBox();
  await boss.mouse.move(from.x + 40, from.y + 20);
  await boss.mouse.down();
  await boss.mouse.move(from.x + 60, from.y + 30, { steps: 3 });
  await boss.mouse.move(target.x + target.width / 2, target.y + 120, { steps: 12 });
  await boss.mouse.up();
  await boss.waitForSelector('#toasts >> text=Drew Board moved to Contacted');
  assert.equal(db.rows.find((row) => row.id === boardId).status, 'contacted');
  assert.equal(await boss.locator('#board [data-col="contacted"]').locator(`[data-id="${boardId}"]`).count(), 1);
  await boss.locator(`#board [data-id="${boardId}"] select`).selectOption('closed');
  await boss.waitForSelector('#toasts >> text=Drew Board moved to Done');
  assert.equal(db.rows.find((row) => row.id === boardId).status, 'closed');
  assert.equal(await boss.textContent('#board [data-col="closed"] h2'), 'Done', 'Closed shows as Done');
  assert.equal(await boss.textContent('#nav-status-closed span:nth-child(2)'), 'Done');
  await boss.fill('#board-q', 'f-150');
  assert.equal(await boss.locator('#board article').count(), 1, 'Filter narrows the cards');
  await boss.fill('#board-q', '');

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

  // Technicians: starts with Calvin and Kentrell; add one; assign two people to a request.
  assert.deepEqual(await boss.locator('#tech-list input[aria-label$=" name"]').evaluateAll((els) => els.map((e) => e.value)), ['Calvin Washington', 'Kentrell Foster']);
  await boss.fill('#tech-new', 'Dana Smith');
  await boss.click('#tech-add');
  await boss.click('#tech-save');
  await boss.waitForSelector('#toasts >> text=Technicians saved');
  assert.deepEqual(db.tables.site_settings.find((row) => row.key === 'technicians').value.map((t) => t.name), ['Calvin Washington', 'Kentrell Foster', 'Dana Smith']);
  const techJob = await db.insertRequest({ requestType: 'urgent', fullName: 'Tess Tech', phone: '5045550188', email: 'tess@example.test', serviceId: 'windshield-repair', vehicle: '2017 Jeep Wrangler', location: 'Gretna' });
  await boss.click('#nav-requests');
  await boss.click(`#list article[data-id="${techJob}"] > button`);
  // Status saves as soon as it changes.
  await boss.selectOption('#drawer-status', 'contacted');
  await boss.waitForSelector('#toasts >> text=Tess Tech moved to Contacted');
  assert.equal(db.rows.find((row) => row.id === techJob).status, 'contacted');
  await boss.fill('#drawer textarea[aria-label^="Team notes"]', 'Prefers mornings');
  await boss.click('#drawer button:has-text("Save notes")');
  await boss.waitForSelector('#drawer >> text=Saved');
  assert.equal(db.rows.find((row) => row.id === techJob).notes, 'Prefers mornings');
  await boss.click(`#drawer label:has-text("Calvin Washington")`);
  await boss.waitForSelector('#toasts >> text=Assigned Calvin Washington to Tess Tech');
  await boss.click(`#drawer label:has-text("Kentrell Foster")`);
  await boss.waitForSelector('#toasts >> text=Assigned Calvin Washington, Kentrell Foster to Tess Tech');
  assert.deepEqual(db.rows.find((row) => row.id === techJob).technician_ids, ['calvin-washington', 'kentrell-foster']);
  await boss.keyboard.press('Escape');
  await boss.waitForSelector('#drawer', { state: 'hidden' });
  await boss.click('#nav-board');
  await boss.waitForSelector(`#board [data-id="${techJob}"] [aria-label="Technicians: Calvin Washington, Kentrell Foster"]`);

  // Quotation: build the breakdown in the request and send it with a booking link.
  const quoteJob = await db.insertRequest({ requestType: 'quotation', fullName: 'Quinn Quote', phone: '5045550189', email: 'quinn@example.test', serviceId: 'windshield-replacement', vehicle: '2022 Toyota RAV4', location: 'Kenner' });
  await boss.click('#nav-requests');
  await boss.click(`#list article[data-id="${quoteJob}"] > button`);
  const quoteItem = boss.locator('#drawer');
  await quoteItem.locator('input[aria-label="Line 1 price in dollars"]').fill('389');
  await quoteItem.locator('button:has-text("+ Add line")').click();
  await quoteItem.locator('input[aria-label="Line 2 description"]').fill('ADAS calibration');
  await quoteItem.locator('input[aria-label="Line 2 price in dollars"]').fill('150');
  assert.match(await quoteItem.innerText(), /Total\s*\$539\.00/);
  await quoteItem.locator('button:has-text("Send quotation")').click();
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Quote emailed to quinn@example.test');
  assert.match(mails.at(-1).text, /Windshield Replacement: \$389\.00/);
  assert.match(mails.at(-1).text, /book-appointment\?t=/);
  assert.equal(db.rows.find((row) => row.id === quoteJob).status, 'contacted');
  await boss.locator('#drawer button:has-text("Update & resend")').waitFor();
  // The customer said no.
  await boss.click('#drawer button:has-text("Customer declined")');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Quote marked declined');
  assert.ok(db.rows.find((row) => row.id === quoteJob).quote_declined_at);
  assert.equal(db.rows.find((row) => row.id === quoteJob).status, 'closed');

  // Addresses have no #: each page and each request has its own.
  const path = () => new URL(boss.url()).pathname + new URL(boss.url()).hash;
  assert.equal(path(), `/admin/request/${quoteJob}`);
  await boss.click('#drawer-close');
  assert.equal(path(), '/admin/requests');
  await boss.click('#nav-board');
  assert.equal(path(), '/admin/board');

  // A booked job with a technician: the Jobs page shows it; marking it Done asks for a review.
  const jobId = await db.insertRequest({ requestType: 'appointment', fullName: 'Jo Jobs', phone: '5045550191', email: 'jo@example.test', serviceId: 'windshield-repair', vehicle: '2020 Ford Escape', location: 'Harvey', preferredDate: apptDay, preferredWindow: '0700-1000' });
  await db.updateRequest(jobId, { status: 'booked', technician_ids: ['kentrell-foster'] });
  await boss.click('#nav-jobs');
  assert.equal(path(), '/admin/jobs');
  await boss.selectOption('#jobs-tech', 'kentrell-foster');
  while (!(await boss.locator('#jobs-list >> text=Jo Jobs').count())) {
    await boss.click('#jobs-next');
    await boss.waitForTimeout(150);
  }
  assert.match(await boss.textContent('#jobs-list'), /Harvey[\s\S]*Kentrell Foster/);
  await boss.selectOption('#jobs-tech', 'calvin-washington');
  await boss.waitForSelector('#jobs-list >> text=No jobs');
  await boss.selectOption('#jobs-tech', 'kentrell-foster');
  await boss.click('#jobs-list >> text=Jo Jobs');
  assert.equal(path(), `/admin/request/${jobId}`);

  // Reload on the request's own address: it opens again. Back closes it.
  await boss.reload();
  await boss.waitForSelector('#drawer[open] >> text=Jo Jobs');
  assert.equal(path(), `/admin/request/${jobId}`);
  await boss.goBack();
  await boss.waitForSelector('#drawer', { state: 'hidden' });
  assert.equal(path(), '/admin/requests', 'After a reload, Back goes to All requests');
  await boss.goForward();
  await boss.waitForSelector('#drawer[open] >> text=Jo Jobs');
  await boss.selectOption('#drawer-status', 'closed');
  await boss.waitForSelector('#confirm[open] >> text=review you on Google and Facebook');
  await boss.click('#confirm-ok');
  await boss.waitForSelector('#toasts >> text=Review request emailed to jo@example.test');
  assert.match(mails.at(-1).subject, /Thank you/);
  await boss.keyboard.press('Escape');
  await boss.click('#nav-overview');
  await boss.waitForSelector('#quote-stats >> text=Declined');
  assert.match(await boss.textContent('#quote-value'), /quoted/);

  // Technician account: link Kentrell's sign-in in Settings; he sees only his jobs and can finish them.
  await boss.goto(`${base}/admin/settings`);
  await boss.waitForSelector('#tech-list input[type=email]');
  assert.equal(await boss.locator('#tech-list input[type=email]').first().isDisabled(), true, 'Calvin signs in as the owner');
  await boss.locator('#tech-list input[aria-label="Sign-in email for Kentrell Foster"]').fill('kentrell@example.test');
  await boss.click('#tech-save');
  await boss.waitForSelector('#toasts >> text=Technicians saved');
  // Price book: one line, then a quotation fills its quote from it.
  await boss.waitForSelector('#price-rows >> text=No prices yet');
  await boss.fill('#price-tax', '9.45');
  await boss.click('#price-add');
  await boss.selectOption('#price-rows select[aria-label="Line 1 service"]', 'windshield-replacement');
  await boss.selectOption('#price-rows select[aria-label="Line 1 glass part"]', 'windshield');
  await boss.fill('#price-rows input[aria-label="Line 1 description"]', 'Windshield, OEM-equivalent');
  await boss.fill('#price-rows input[aria-label="Line 1 low price"]', '260');
  await boss.fill('#price-rows input[aria-label="Line 1 high price"]', '340');
  await boss.click('#price-save');
  await boss.waitForSelector('#toasts >> text=Prices saved');
  const priced = db.tables.site_settings.find((row) => row.key === 'price_book').value;
  assert.deepEqual([priced.taxRate, priced.rows[0].low, priced.rows[0].high], [9.45, 26000, 34000]);
  const pricedJob = await db.insertRequest({ requestType: 'quotation', fullName: 'Paige Price', phone: '5045550193', email: 'paige@example.test', serviceId: 'windshield-replacement', vehicle: '2020 Mazda 3', location: 'Algiers', damagedParts: 'windshield', damageType: 'crack', damageSize: 'large' });
  await boss.goto(`${base}/admin/request/${pricedJob}`);
  await boss.waitForSelector('#drawer[open] >> text=Windshield · Crack · Larger than a dollar bill');
  await boss.click('#drawer button:has-text("Fill from price book")');
  await boss.waitForSelector('#toasts >> text=Filled from the price book');
  assert.equal(await boss.inputValue('#drawer input[aria-label="Line 1 description"]'), 'Windshield, OEM-equivalent');
  assert.equal(await boss.inputValue('#drawer input[aria-label="Line 1 price in dollars"]'), '340.00');
  assert.equal(await boss.inputValue('#drawer input[aria-label="Line 2 description"]'), 'Tax (9.45%)');
  await boss.keyboard.press('Escape');
  await boss.goto(`${base}/admin/settings`);
  await boss.waitForSelector('#tech-list input');

  await db.insert('admin_users', { email: 'kentrell@example.test', password_hash: hashAdminPassword('kentrell password 1'), role: 'technician', permissions: ['jobs.own'] });
  const kentJob = await db.insertRequest({ requestType: 'appointment', fullName: 'Kay Kentrell', phone: '5045550192', email: 'kay@example.test', serviceId: 'windshield-repair', vehicle: '2016 Nissan Altima', location: 'Marrero', preferredDate: apptDay, preferredWindow: '1300-1700' });
  db.files.set(`${kentJob}/1.webp`, { bytes: Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(64)]), type: 'image/webp' });
  await db.updateRequest(kentJob, { status: 'booked', technician_ids: ['kentrell-foster'], photos: [`${kentJob}/1.webp`] });
  const tech = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await tech.goto(`${base}/admin`);
  await tech.fill('#login-email', 'kentrell@example.test');
  await tech.fill('#login-password', 'kentrell password 1');
  await tech.click('#v-login [type=submit]');
  await tech.waitForSelector('#p-jobs:not([hidden])');
  assert.equal(new URL(tech.url()).pathname, '/admin/jobs');
  for (const hidden of ['#nav-overview', '#nav-board', '#nav-requests', '#nav-calendar', '#inbox-btn'])
    assert.equal(await tech.isHidden(hidden), true, `${hidden} hidden for technicians`);
  assert.equal(await tech.isHidden('#jobs-tech'), true, 'No technician picker');
  while (!(await tech.locator('#jobs-list >> text=Kay Kentrell').count())) {
    await tech.click('#jobs-next');
    await tech.waitForTimeout(150);
  }
  assert.equal(await tech.locator('#jobs-list >> text=Jo Jobs').count(), 0, 'Not other technicians’ jobs');
  await tech.click('#jobs-list >> text=Kay Kentrell');
  await tech.waitForSelector('#drawer[open] img[alt^="Damage photo 1"]');
  assert.equal(await tech.locator('#drawer button:has-text("Confirm & email")').count(), 0, 'No office actions');
  assert.equal(await tech.locator('#drawer-status').count(), 0);
  await tech.fill('#drawer textarea[aria-label^="Team notes"]', 'Done, customer happy');
  await tech.click('#drawer button:has-text("Save notes")');
  await tech.waitForSelector('#drawer >> text=Saved');
  await tech.click('#drawer button:has-text("Mark job done")');
  await tech.click('#confirm-ok');
  await tech.waitForSelector('#toasts >> text=Review request emailed to kay@example.test');
  assert.equal(db.rows.find((row) => row.id === kentJob).status, 'closed');
  await tech.close();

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
  console.log('Admin browser check passed: sign-in, invite, email code, role-limited view, confirmed deactivation, board drag and drop, no Spam, top-bar calendar button, calendar, request side panel, appointment confirm/move/cancel, booking schedule settings, technicians, quotations, declined quotes, addresses without #, Jobs page, review request, technician accounts, price book and sign-out.');
} finally {
  await browser.close();
  server.close();
}
