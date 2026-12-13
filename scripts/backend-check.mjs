// Phase 1 backend checks: saving requests, durable rate limits, action links and admin.
// Uses fakes only. No database, network or real email.
import assert from 'node:assert/strict';
import { createContactHandler } from '../server/contact.mjs';
import { createDb, createLimiter } from '../server/db.mjs';
import {
  createAdminHandler,
  hashAdminPassword,
  verifyAdminPassword,
} from '../server/admin.mjs';
import { createActionToken, readActionToken } from '../server/requestActions.mjs';
import { config as adminConfig } from '../netlify/functions/admin.mjs';
import { fakeDb } from './fakeDb.mjs';
import { createVehicleHandler } from '../server/vehicles.mjs';
import { config as vehiclesConfig } from '../netlify/functions/vehicles.mjs';
import { createAvailabilityHandler } from '../server/availability.mjs';
import { config as availabilityConfig } from '../netlify/functions/availability.mjs';
import { validateContactRequest } from '../src/integrations/contactValidation.js';
import { addDays, centralNow, dateOpen, isWeekday, windowOpen } from '../src/content/schedule.js';

const origin = 'https://website.test';
const valid = {
  schemaVersion: 1,
  fullName: 'Test Customer',
  phone: '5045550100',
  email: 'customer@example.test',
  serviceId: 'windshield-replacement',
  requestType: 'quotation',
  vehicle: '2022 Toyota Camry',
  location: '70119',
  website: '',
};
const contactRequest = (body = valid) =>
  new Request('https://backend.test/api/contact', {
    method: 'POST',
    headers: { Origin: origin, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });

// 1. A request is saved, then the email status is recorded.
{
  const db = fakeDb();
  const handle = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' },
    db,
    send: async () => Response.json({ id: 'resend-id' }),
    sendCopy: null,
  });
  const res = await handle(contactRequest());
  assert.equal(res.status, 202);
  const body = await res.json();
  assert.equal(body.requestId, db.rows[0].id, 'Saved id is returned');
  assert.equal(db.rows[0].email_sent, true);
  assert.equal(db.rows[0].full_name, 'Test Customer');
}

// 2. If the email fails but the row is saved, the lead is kept and accepted.
{
  const db = fakeDb();
  const handle = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k' },
    db,
    send: async () => new Response('{}', { status: 500 }),
    sendCopy: null,
  });
  const res = await handle(contactRequest());
  assert.equal(res.status, 202);
  assert.equal(db.rows.length, 1);
  assert.equal(db.rows[0].email_sent, false);
}

// 3. If the database is down, the old email-only behaviour still works.
{
  const handle = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k' },
    db: fakeDb({ failInsert: true, failRate: true }),
    send: async () => Response.json({ id: 'resend-id' }),
    sendCopy: null,
  });
  const res = await handle(contactRequest());
  assert.equal(res.status, 202);
  assert.equal((await res.json()).requestId, 'resend-id');
}

// 4. The rate limit counts in the database (shared across instances) with hashed keys.
{
  const db = fakeDb();
  const instances = [1, 2].map(() =>
    createContactHandler({
      env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k' },
      db,
      send: async () => Response.json({ id: 'x' }),
      sendCopy: null,
    }),
  );
  let last;
  for (let i = 0; i < 21; i++)
    last = await instances[i % 2](
      contactRequest({ ...valid, email: `c${i}@example.test` }),
    );
  assert.equal(last.status, 429, '21st request across two instances is limited');
  for (const key of db.hits.keys()) assert.match(key, /^[0-9a-f]{64}$/);
  const fallback = createLimiter({ db: fakeDb({ failRate: true }) });
  assert.equal(await fallback.limited('k', 1), false);
  assert.equal(await fallback.limited('k', 1), true, 'Memory fallback still limits');
}

// 5. Action links use ACTION_TOKEN_SECRET, still accept old links, and record the click.
{
  const db = fakeDb();
  const env = { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'resend-key', ACTION_TOKEN_SECRET: 'action-secret' };
  const copies = [];
  const handle = createContactHandler({
    env,
    db,
    send: async () => Response.json({ id: 'x' }),
    sendCopy: async (copy) => copies.push(copy),
  });
  await handle(contactRequest());
  const link = copies[0].html.match(/href="([^"]*\/api\/request-action\?t=[^"]*)"/)[1];
  const token = new URL(link).searchParams.get('t');
  const now = Date.now();
  assert.equal(readActionToken({ secret: 'resend-key', token, now }), null, 'New links do not use the Resend key');
  assert.equal(readActionToken({ secret: 'action-secret', token, now }).requestId, db.rows[0].id);
  const post = await handle(
    new Request('https://backend.test/api/request-action', { method: 'POST', body: new URLSearchParams({ t: token }) }),
  );
  assert.equal(post.status, 303);
  assert.equal(db.rows[0].action_clicked, 'urgent');
  const oldToken = createActionToken({ secret: 'resend-key', action: 'quotation', values: valid, now });
  const oldPost = await createContactHandler({ env, db, send: async () => Response.json({ id: 'y' }) })(
    new Request('https://backend.test/api/request-action', { method: 'POST', body: new URLSearchParams({ t: oldToken }) }),
  );
  assert.equal(oldPost.status, 303, 'Links signed with the Resend key keep working');
}

// 6. Supabase client: correct REST calls with the service key, null when unconfigured.
{
  assert.equal(createDb({}), null);
  const calls = [];
  const db = createDb(
    { SUPABASE_URL: 'https://proj.supabase.co/', SUPABASE_SERVICE_ROLE_KEY: 'service' },
    async (url, options) => {
      calls.push({ url, options });
      if (url.includes('rpc/hit_rate')) return new Response('3');
      if (options.method === 'POST') return new Response(JSON.stringify([{ id: 'abc' }]), { status: 201 });
      return new Response('[]', { headers: { 'content-range': '0-0/7' } });
    },
  );
  assert.equal(await db.insertRequest(valid), 'abc');
  assert.equal(calls[0].url, 'https://proj.supabase.co/rest/v1/requests?select=id');
  assert.equal(calls[0].options.headers.Authorization, 'Bearer service');
  assert.equal(JSON.parse(calls[0].options.body).full_name, 'Test Customer');
  assert.equal(await db.hitRate('h', 900), 3);
  assert.equal((await db.listRequests({ status: 'new' })).total, 7);
  assert.match(calls[2].url, /status=eq.new/);
}

// 7. Admin accounts: superadmin, invites with email codes, roles, deactivation, resets.
{
  assert.deepEqual(adminConfig.path, ['/admin', '/api/admin/*']);
  const hash = hashAdminPassword('boss password 123');
  assert.equal(verifyAdminPassword('boss password 123', hash), true);
  assert.equal(verifyAdminPassword('wrong', hash), false);
  assert.equal(verifyAdminPassword('x', ''), false);

  const db = fakeDb();
  const requestId = await db.insertRequest({ ...valid, requestType: 'urgent' });
  const mails = [];
  let time = Date.now();
  const env = { SUPERADMIN_EMAIL: 'Boss@Example.test', ADMIN_PASSWORD_HASH: hash };
  const admin = createAdminHandler({ env, db, now: () => time, sendMail: async (m) => mails.push(m) });
  const site = 'https://site.test';
  let ipCounter = 0;
  const call = (path, { method = 'GET', body, cookie, from = site, ip } = {}) =>
    admin(
      new Request(`${site}${path}`, {
        method,
        headers: { Origin: from, 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      ip || `10.0.0.${++ipCounter}`,
    );
  const cookieOf = (res) => res.headers.get('set-cookie')?.split(';')[0];
  const lastCode = () => mails.at(-1).text.match(/Code: (\d{6})/)[1];
  const lastInvite = () => mails.at(-1).text.match(/admin#invite=([\w-]+)/)[1];
  const login = async (email, password) => {
    const res = await call('/api/admin/login', { method: 'POST', body: { email, password } });
    return { status: res.status, cookie: cookieOf(res), body: await res.json() };
  };
  async function onboard(email, role, permissions) {
    const res = await call('/api/admin/team/invites', { method: 'POST', cookie: boss, body: { email, role, permissions } });
    assert.equal(res.status, 201, `invite ${email}`);
    const token = lastInvite();
    assert.equal((await call('/api/admin/invite/accept', { method: 'POST', body: { token, password: 'member password 1' } })).status, 200);
    const done = await call('/api/admin/invite/verify', { method: 'POST', body: { token, code: lastCode() } });
    assert.equal(done.status, 200);
    return { cookie: cookieOf(done), id: db.tables.admin_users.find((u) => u.email === email).id, token };
  }

  // Page and setup.
  const page = await call('/admin');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await createAdminHandler({ env: {}, db: null })(new Request(`${site}/api/admin/me`))).status, 503);

  // Superadmin sign-in.
  assert.equal((await call('/api/admin/me')).status, 401);
  assert.equal((await login('boss@example.test', 'nope')).status, 401);
  assert.equal(
    (await call('/api/admin/login', { method: 'POST', body: { email: 'boss@example.test', password: 'boss password 123' }, from: 'https://evil.test' })).status,
    403,
  );
  const bossLogin = await login(' BOSS@example.test ', 'boss password 123');
  assert.equal(bossLogin.status, 200);
  const boss = bossLogin.cookie;
  const bossMe = await (await call('/api/admin/me', { cookie: boss })).json();
  assert.equal(bossMe.role, 'superadmin');
  assert.deepEqual(bossMe.permissions, ['requests.view', 'requests.edit', 'requests.delete', 'team.manage']);
  const bossId = db.tables.admin_users[0].id;
  assert.equal(db.tables.admin_sessions[0].token_hash.length, 64, 'Only a hash of the session token is stored');

  // Invite flow with an email code.
  const inviteRes = await call('/api/admin/team/invites', { method: 'POST', cookie: boss, body: { email: 'Viewer@example.test', role: 'viewer' } });
  assert.equal(inviteRes.status, 201);
  assert.equal((await inviteRes.json()).emailed, true);
  assert.equal(mails.at(-1).to, 'viewer@example.test');
  const token = lastInvite();
  assert.ok(!JSON.stringify(db.tables.admin_invites).includes(token), 'Invite token is stored hashed');
  assert.equal((await (await call('/api/admin/invite/check', { method: 'POST', body: { token } })).json()).email, 'viewer@example.test');
  assert.equal((await call('/api/admin/invite/check', { method: 'POST', body: { token: 'forged' } })).status, 400);
  assert.equal((await call('/api/admin/invite/accept', { method: 'POST', body: { token, password: 'short' } })).status, 400);
  assert.equal((await call('/api/admin/invite/accept', { method: 'POST', body: { token, password: 'viewer password 1' } })).status, 200);
  const code = lastCode();
  assert.ok(!JSON.stringify(db.tables.admin_otps).includes(`"${code}"`), 'Codes are stored hashed');
  const wrongCode = code === '000000' ? '111111' : '000000';
  assert.equal((await call('/api/admin/invite/verify', { method: 'POST', body: { token, code: wrongCode } })).status, 400);
  assert.equal(db.tables.admin_otps.at(-1).attempts, 1);
  const verified = await call('/api/admin/invite/verify', { method: 'POST', body: { token, code } });
  assert.equal(verified.status, 200);
  const viewer = cookieOf(verified);
  const viewerId = db.tables.admin_users.find((u) => u.email === 'viewer@example.test').id;
  assert.equal((await call('/api/admin/invite/verify', { method: 'POST', body: { token, code } })).status, 400, 'Invite links work once');
  assert.equal((await login('viewer@example.test', 'viewer password 1')).status, 200);

  // Viewer permissions.
  assert.equal((await call('/api/admin/requests', { cookie: viewer })).status, 200);
  assert.equal((await call(`/api/admin/requests/${requestId}`, { method: 'PATCH', cookie: viewer, body: { status: 'booked' } })).status, 403);
  assert.equal((await call(`/api/admin/requests/${requestId}`, { method: 'DELETE', cookie: viewer })).status, 403);
  assert.equal((await call('/api/admin/team', { cookie: viewer })).status, 403);

  // Superadmin changes roles; custom permissions take effect at once.
  assert.equal((await call(`/api/admin/team/users/${viewerId}`, { method: 'PATCH', cookie: boss, body: { role: 'editor' } })).status, 200);
  assert.equal((await call(`/api/admin/requests/${requestId}`, { method: 'PATCH', cookie: viewer, body: { status: 'booked', notes: 'Tue' } })).status, 200);
  assert.equal(db.rows[0].status, 'booked');
  assert.equal((await call(`/api/admin/team/users/${viewerId}`, { method: 'PATCH', cookie: boss, body: { role: 'custom', permissions: ['requests.view', 'requests.delete', 'bogus'] } })).status, 200);
  assert.deepEqual(db.tables.admin_users.find((u) => u.id === viewerId).permissions, ['requests.view', 'requests.delete']);
  assert.equal((await call(`/api/admin/requests/${requestId}`, { method: 'PATCH', cookie: viewer, body: { status: 'new' } })).status, 403);
  assert.equal((await call('/api/admin/team/users/' + bossId, { method: 'PATCH', cookie: boss, body: { active: false } })).status, 403, 'Superadmin cannot be changed');
  assert.equal((await call('/api/admin/team/invites', { method: 'POST', cookie: boss, body: { email: 'x@example.test', role: 'superadmin' } })).status, 400);
  assert.equal((await call('/api/admin/team/invites', { method: 'POST', cookie: boss, body: { email: 'boss@example.test', role: 'viewer' } })).status, 409);

  // Managers can invite, but cannot change themselves, the superadmin or other managers.
  const managerA = await onboard('manager-a@example.test', 'manager');
  const managerB = await onboard('manager-b@example.test', 'manager');
  assert.equal((await call('/api/admin/team', { cookie: managerA.cookie })).status, 200);
  assert.equal((await call(`/api/admin/team/users/${managerA.id}`, { method: 'PATCH', cookie: managerA.cookie, body: { active: false } })).status, 403);
  assert.equal((await call(`/api/admin/team/users/${managerB.id}`, { method: 'PATCH', cookie: managerA.cookie, body: { active: false } })).status, 403);
  assert.equal((await call(`/api/admin/team/users/${bossId}`, { method: 'PATCH', cookie: managerA.cookie, body: { active: false } })).status, 403);
  const editor = await onboard('editor@example.test', 'editor');
  assert.equal((await call('/api/admin/team/invites', { method: 'POST', cookie: editor.cookie, body: { email: 'y@example.test', role: 'viewer' } })).status, 403);
  assert.equal((await call(`/api/admin/team/users/${editor.id}`, { method: 'PATCH', cookie: managerA.cookie, body: { role: 'viewer' } })).status, 200);

  // Deactivation signs the account out immediately and blocks sign-in.
  assert.equal((await call(`/api/admin/team/users/${viewerId}`, { method: 'PATCH', cookie: boss, body: { active: false } })).status, 200);
  assert.equal((await call('/api/admin/requests', { cookie: viewer })).status, 401);
  assert.equal((await login('viewer@example.test', 'viewer password 1')).status, 403);
  assert.equal((await call(`/api/admin/team/users/${viewerId}`, { method: 'PATCH', cookie: boss, body: { active: true } })).status, 200);
  assert.equal((await login('viewer@example.test', 'viewer password 1')).status, 200);

  // Dashboard numbers and search.
  const stats = await (await call('/api/admin/stats', { cookie: boss })).json();
  assert.equal(stats.total, 1);
  assert.equal(Object.values(stats.counts).reduce((x, y) => x + y, 0), 1);
  assert.deepEqual(Object.keys(stats.counts).sort(), ['booked', 'closed', 'contacted', 'new', 'spam']);
  assert.equal((await call('/api/admin/stats')).status, 401);
  const found = await (await call('/api/admin/requests?q=' + encodeURIComponent(valid.fullName.split(' ')[0]), { cookie: boss })).json();
  assert.equal(found.total, 1, 'Search finds by name');
  const missing = await (await call('/api/admin/requests?q=zzzz-no-match', { cookie: boss })).json();
  assert.equal(missing.total, 0, 'Search filters out non-matches');
  const odd = await call('/api/admin/requests?q=' + encodeURIComponent('a,b)(or=*'), { cookie: boss });
  assert.equal(odd.status, 200, 'Search strips filter syntax');

  // Delete permission.
  assert.equal((await call(`/api/admin/requests/${requestId}`, { method: 'DELETE', cookie: boss })).status, 200);
  assert.equal(db.rows.length, 0);

  // Forgot password: same answer for unknown emails; reset signs out old sessions.
  const mailCount = mails.length;
  assert.equal((await call('/api/admin/password/forgot', { method: 'POST', body: { email: 'nobody@example.test' } })).status, 200);
  assert.equal(mails.length, mailCount, 'No email for unknown accounts');
  assert.equal((await call('/api/admin/password/forgot', { method: 'POST', body: { email: 'boss@example.test' } })).status, 200);
  assert.equal(mails.length, mailCount, 'Superadmin password is reset in Netlify, not by email');
  assert.equal((await call('/api/admin/password/forgot', { method: 'POST', body: { email: 'editor@example.test' } })).status, 200);
  assert.equal((await call('/api/admin/password/reset', { method: 'POST', body: { email: 'editor@example.test', code: lastCode(), password: 'brand new password' } })).status, 200);
  assert.equal((await call('/api/admin/me', { cookie: editor.cookie })).status, 401, 'Reset signs out old sessions');
  assert.equal((await login('editor@example.test', 'member password 1')).status, 401);
  assert.equal((await login('editor@example.test', 'brand new password')).status, 200);

  // Changing your own password needs the current one and signs out your other sessions.
  const editorHere = (await login('editor@example.test', 'brand new password')).cookie;
  const editorThere = (await login('editor@example.test', 'brand new password')).cookie;
  assert.equal((await call('/api/admin/password/change', { method: 'POST', cookie: editorHere, body: { current: 'wrong password 12', password: 'changed password 1' } })).status, 400);
  assert.equal((await call('/api/admin/password/change', { method: 'POST', cookie: editorHere, body: { current: 'brand new password', password: 'short' } })).status, 400);
  assert.equal((await call('/api/admin/password/change', { method: 'POST', cookie: editorHere, body: { current: 'brand new password', password: 'changed password 1' } })).status, 200);
  assert.equal((await call('/api/admin/me', { cookie: editorHere })).status, 200, 'Stays signed in here');
  assert.equal((await call('/api/admin/me', { cookie: editorThere })).status, 401, 'Other sessions end');
  assert.equal((await login('editor@example.test', 'changed password 1')).status, 200);
  assert.equal((await call('/api/admin/password/change', { method: 'POST', cookie: boss, body: { current: 'boss password 123', password: 'changed password 1' } })).status, 400, 'Superadmin password lives in Netlify');

  // Sign out other devices.
  const deviceB = (await login('editor@example.test', 'changed password 1')).cookie;
  const revoked = await (await call('/api/admin/sessions/others', { method: 'DELETE', cookie: editorHere })).json();
  assert.ok(revoked.ok && revoked.signedOut >= 1);
  assert.equal((await call('/api/admin/me', { cookie: deviceB })).status, 401);
  assert.equal((await call('/api/admin/me', { cookie: editorHere })).status, 200);

  // A plain ADMIN_PASSWORD works instead of a hash and wins over one; a short one is refused.
  {
    const plainDb = fakeDb();
    const plain = createAdminHandler({ env: { SUPERADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'plain owner password', ADMIN_PASSWORD_HASH: hash }, db: plainDb, now: () => time, sendMail: async () => {} });
    const signIn = (handler, password) => handler(new Request(`${site}/api/admin/login`, { method: 'POST', headers: { Origin: site, 'Content-Type': 'application/json' }, body: JSON.stringify({ email: 'owner@example.test', password }) }), '10.9.9.9');
    assert.equal((await signIn(plain, 'plain owner password')).status, 200);
    assert.equal((await signIn(plain, 'boss password 123')).status, 401, 'ADMIN_PASSWORD wins over the hash');
    const short = createAdminHandler({ env: { SUPERADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'short' }, db: fakeDb(), now: () => time, sendMail: async () => {} });
    const refused = await signIn(short, 'short');
    assert.equal(refused.status, 503);
    assert.match((await refused.json()).error, /at least 12/);
  }

  // Codes lock after five wrong tries.
  await call('/api/admin/password/forgot', { method: 'POST', body: { email: 'manager-a@example.test' } });
  const lockedCode = lastCode();
  const other = lockedCode === '000000' ? '111111' : '000000';
  for (let i = 0; i < 5; i++)
    await call('/api/admin/password/reset', { method: 'POST', body: { email: 'manager-a@example.test', code: other, password: 'another password 1' } });
  assert.equal((await call('/api/admin/password/reset', { method: 'POST', body: { email: 'manager-a@example.test', code: lockedCode, password: 'another password 1' } })).status, 400);

  // Sign-in guessing is limited per IP.
  let status;
  for (let i = 0; i < 11; i++)
    status = (await call('/api/admin/login', { method: 'POST', body: { email: `g${i}@example.test`, password: 'x' }, ip: '9.9.9.9' })).status;
  assert.equal(status, 429);

  // Without Remember me: a browser-session cookie and a 12-hour session.
  const plainLogin = await call('/api/admin/login', { method: 'POST', body: { email: 'boss@example.test', password: 'boss password 123' } });
  assert.doesNotMatch(plainLogin.headers.get('set-cookie'), /Max-Age/, 'Ends when the browser closes');
  // Remember me: a 30-day cookie and session, then sign in again.
  const remembered = await call('/api/admin/login', { method: 'POST', body: { email: 'boss@example.test', password: 'boss password 123', remember: true } });
  assert.match(remembered.headers.get('set-cookie'), /Max-Age=2592000;/);
  const rememberedCookie = cookieOf(remembered);
  time += 29 * 24 * 3600 * 1000;
  assert.equal((await call('/api/admin/me', { cookie: rememberedCookie })).status, 200, 'Still signed in on day 29');
  time += 2 * 24 * 3600 * 1000;
  assert.equal((await call('/api/admin/me', { cookie: rememberedCookie })).status, 401, 'Signed out after 30 days');
  time -= 31 * 24 * 3600 * 1000;

  // Sessions expire after 12 hours; logout ends a session.
  time += 13 * 3600 * 1000;
  assert.equal((await call('/api/admin/me', { cookie: boss })).status, 401);
  time -= 13 * 3600 * 1000;
  assert.equal((await call('/api/admin/logout', { method: 'POST', cookie: managerB.cookie })).status, 200);
  assert.equal((await call('/api/admin/me', { cookie: managerB.cookie })).status, 401);

  // Without a working mailer the inviter gets the link to send another way.
  const noMail = createAdminHandler({ env, db, now: () => time, sendMail: null });
  const res = await noMail(
    new Request(`${site}/api/admin/team/invites`, {
      method: 'POST',
      headers: { Origin: site, 'Content-Type': 'application/json', cookie: (await login('boss@example.test', 'boss password 123')).cookie },
      body: JSON.stringify({ email: 'late@example.test', role: 'viewer' }),
    }),
  );
  const noMailBody = await res.json();
  assert.equal(res.status, 201);
  assert.equal(noMailBody.emailed, false);
  assert.match(noMailBody.link, /\/admin#invite=/);
}

// 8. Vehicle lookups (NHTSA vPIC) with a fake upstream: no network.
{
  assert.deepEqual(vehiclesConfig.path, ['/api/vehicles/*']);
  const asked = [];
  let upstreamDown = false;
  const fetchImpl = async (url) => {
    asked.push(url);
    if (upstreamDown) return new Response('down', { status: 503 });
    if (url.includes('/DecodeVinValues/1HGCV1F34MA000000'))
      return Response.json({ Results: [{ ModelYear: '2021', Make: 'HONDA', Model: 'Accord', BodyClass: 'Sedan/Saloon', LaneDepartureWarning: 'Standard', ForwardCollisionWarning: 'Optional' }] });
    if (url.includes('/DecodeVinValues/')) return Response.json({ Results: [{ Make: '', Model: '', ErrorCode: '11' }] });
    if (url.includes('/vehicletype/car')) return Response.json({ Results: [{ Model_Name: 'Civic' }, { Model_Name: 'Accord' }] });
    if (url.includes('/vehicletype/truck')) return Response.json({ Results: [{ Model_Name: 'Ridgeline' }, { Model_Name: 'Civic' }] });
    return Response.json({ Results: [] });
  };
  const vehicles = createVehicleHandler({ env: { ALLOWED_ORIGINS: 'https://site.test' }, fetchImpl });
  const get = (path, { ip = '1.1.1.1', origin } = {}) =>
    vehicles(new Request(`https://site.test${path}`, { headers: origin ? { Origin: origin } : {} }), ip);

  const models = await get('/api/vehicles/models?make=Honda&year=2021');
  assert.equal(models.status, 200);
  assert.deepEqual((await models.json()).models, ['Accord', 'Civic', 'Ridgeline'], 'Merged, unique and sorted');
  assert.match(models.headers.get('cache-control'), /public, max-age=86400/);
  assert.equal(asked.filter((u) => u.includes('/vehicletype/')).length, 3, 'Cars, trucks and SUVs only');
  await get('/api/vehicles/models?make=Honda&year=2021');
  assert.equal(asked.length, 3, 'Model lists are cached');

  assert.equal((await get('/api/vehicles/models?make=Hacker&year=2021')).status, 400, 'Only listed makes');
  assert.equal((await get('/api/vehicles/models?make=Honda&year=1800')).status, 400);
  assert.equal((await get('/api/vehicles/models?make=Honda&year=abc')).status, 400);

  const vin = await get('/api/vehicles/vin/1HGCV1F34MA000000');
  assert.deepEqual(await vin.json(), { year: 2021, make: 'Honda', model: 'Accord', bodyClass: 'Sedan/Saloon', cameraFeatures: ['Lane departure warning'] });
  assert.match(vin.headers.get('cache-control'), /^private/, 'VIN answers are not cached publicly');
  assert.equal((await get('/api/vehicles/vin/1HGCV1F34MA00000I')).status, 400, 'I, O and Q are not VIN letters');
  assert.equal((await get('/api/vehicles/vin/SHORT')).status, 400);
  assert.equal((await get('/api/vehicles/vin/2HGCV1F34MA000000')).status, 404, 'Unreadable VIN');
  assert.equal((await vehicles(new Request('https://site.test/api/vehicles/models', { method: 'POST' }), '1.1.1.1')).status, 405);

  assert.equal((await get('/api/vehicles/vin/1HGCV1F34MA000000', { origin: 'https://site.test' })).headers.get('access-control-allow-origin'), 'https://site.test');
  assert.equal((await get('/api/vehicles/vin/1HGCV1F34MA000000', { origin: 'https://evil.test' })).headers.get('access-control-allow-origin'), null);

  upstreamDown = true;
  const down = await get('/api/vehicles/models?make=Toyota&year=2020');
  assert.equal(down.status, 502, 'NHTSA down: the form falls back to typing');

  let last;
  for (let i = 0; i < 61; i++) last = await get('/api/vehicles/vin/1HGCV1F34MA000000', { ip: '7.7.7.7' });
  assert.equal(last.status, 429, 'Lookups are limited per IP');
}

// 9. Appointment windows: rules, one booking per window, availability and the admin calendar.
{
  let day = addDays(centralNow().date, 3);
  while (!dateOpen(day)) day = addDays(day, 1);
  let saturday = day;
  while (isWeekday(saturday)) saturday = addDays(saturday, 1);
  const appt = { ...valid, requestType: 'appointment', preferredDate: day, preferredWindow: 'morning' };

  // Shared rules (browser and server).
  assert.deepEqual(validateContactRequest(appt), {});
  assert.ok(validateContactRequest({ ...appt, preferredWindow: '' }).preferredWindow, 'Appointments need a window');
  assert.ok(validateContactRequest({ ...appt, preferredWindow: 'night' }).preferredWindow, 'Only listed windows');
  assert.ok(validateContactRequest({ ...appt, preferredDate: saturday }).preferredWindow, 'Weekdays only');
  assert.ok(validateContactRequest({ ...appt, preferredDate: addDays(centralNow().date, 90) }).preferredWindow, 'At most 60 days ahead');
  assert.ok(validateContactRequest({ ...valid, preferredWindow: 'morning' }).preferredWindow, 'A window needs a day');
  assert.deepEqual(validateContactRequest({ ...valid, preferredDate: day }), {}, 'A quotation may give a day only');
  // Same-day windows need two hours' notice (9 AM Central on a weekday: midday is too soon, afternoon is fine).
  const nineAm = Date.parse(`${day}T15:00:00Z`);
  assert.equal(windowOpen(day, 'morning', nineAm), false);
  assert.equal(windowOpen(day, 'midday', nineAm), false);
  assert.equal(windowOpen(day, 'afternoon', nineAm), true);

  const db = fakeDb();
  const sent = [];
  const handle = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' },
    db,
    send: async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ id: 'resend-id' });
    },
    sendCopy: null,
  });
  const first = await handle(contactRequest(appt));
  assert.equal(first.status, 202);
  assert.equal(db.rows[0].preferred_window, 'morning');
  assert.match(sent[0].text, /Morning \(7–10 AM\)/, 'The team email names the window');
  const second = await handle(contactRequest({ ...appt, email: 'other@example.test', fullName: 'Other Person' }));
  assert.equal(second.status, 409, 'A held window is refused');
  assert.ok((await second.json()).fieldErrors.preferredWindow);
  assert.equal(sent.length, 1, 'No email for a refused booking');
  assert.equal((await handle(contactRequest({ ...appt, email: 'third@example.test', preferredWindow: 'midday' }))).status, 202, 'Other windows stay open');

  // Availability: dates and window names only.
  assert.deepEqual(availabilityConfig.path, ['/api/availability']);
  const availability = createAvailabilityHandler({ env: { ALLOWED_ORIGINS: origin }, db });
  const free = await availability(new Request(`https://backend.test/api/availability?from=${day}&to=${day}`), '1.2.3.4');
  const freeBody = await free.json();
  assert.deepEqual(Object.keys(freeBody.taken), [day]);
  assert.deepEqual([...freeBody.taken[day]].sort(), ['midday', 'morning']);
  assert.doesNotMatch(JSON.stringify(freeBody), /Test Customer|example\.test|70119/, 'No personal details');
  assert.equal((await availability(new Request('https://backend.test/api/availability?from=bad'), '1.2.3.4')).status, 400);
  assert.equal((await availability(new Request('https://backend.test/api/availability', { method: 'POST' }), '1.2.3.4')).status, 405);
  const noDb = createAvailabilityHandler({ env: {}, db: null });
  assert.deepEqual(await (await noDb(new Request('https://backend.test/api/availability'), '1.2.3.4')).json(), { taken: {}, live: false });

  // Closing a request frees its window.
  await db.updateRequest(db.rows[0].id, { status: 'closed' });
  assert.equal((await handle(contactRequest({ ...appt, email: 'fourth@example.test' }))).status, 202, 'Freed window can be booked');

  // Admin calendar, and reopening a request whose window is now held.
  const adminDb = db;
  const calAdmin = createAdminHandler({ env: { SUPERADMIN_EMAIL: 'cal@example.test', ADMIN_PASSWORD: 'calendar password' }, db: adminDb, sendMail: async () => {} });
  const calCall = (path, init = {}) =>
    calAdmin(new Request(`https://cal.test${path}`, { ...init, headers: { Origin: 'https://cal.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.8.8.8');
  const signIn = await calCall('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: 'cal@example.test', password: 'calendar password' }) });
  const calCookie = signIn.headers.get('set-cookie').split(';')[0];
  const apptRes = await calCall(`/api/admin/appointments?from=${day}&to=${day}`, { headers: { cookie: calCookie } });
  const apptRows = (await apptRes.json()).rows;
  assert.deepEqual(apptRows.map((row) => row.preferred_window), ['morning', 'midday'], 'Held windows, in order');
  assert.equal(apptRows[0].window_label, 'Morning (7–10 AM)');
  assert.equal((await calCall(`/api/admin/appointments?from=${day}&to=${addDays(day, 60)}`, { headers: { cookie: calCookie } })).status, 400, 'At most 45 days');
  assert.equal((await calCall(`/api/admin/appointments?from=${day}&to=${day}`)).status, 401);
  const reopen = await calCall(`/api/admin/requests/${db.rows[0].id}`, { method: 'PATCH', headers: { cookie: calCookie }, body: JSON.stringify({ status: 'new' }) });
  assert.equal(reopen.status, 409, 'Cannot reopen into a window another request holds');
  assert.match((await reopen.json()).error, /holds this time window/);
}

console.log('Backend checks passed: saving requests, durable rate limits, action links, Supabase client, admin accounts, invites, roles, resets, dashboard numbers, search, password changes, vehicle lookups and appointment windows.');
