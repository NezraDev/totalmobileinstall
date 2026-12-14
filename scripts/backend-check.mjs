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
import { addDays, centralNow, dateOpen, isOpenDay, windowOpen } from '../src/content/schedule.js';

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
  assert.deepEqual(adminConfig.path, ['/admin', '/admin/*', '/api/admin/*']);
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
  assert.deepEqual(bossMe.permissions, ['requests.view', 'requests.edit', 'requests.delete', 'team.manage', 'schedule.manage', 'jobs.own']);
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
  while (isOpenDay(saturday)) saturday = addDays(saturday, 1);
  const appt = { ...valid, requestType: 'appointment', preferredDate: day, preferredWindow: '0700-1000' };

  // Shared rules (browser and server).
  assert.deepEqual(validateContactRequest(appt), {});
  assert.ok(validateContactRequest({ ...appt, preferredWindow: '' }).preferredWindow, 'Appointments need a window');
  assert.ok(validateContactRequest({ ...appt, preferredWindow: 'night' }).preferredWindow, 'Only listed windows');
  assert.ok(validateContactRequest({ ...appt, preferredDate: saturday }).preferredWindow, 'Weekdays only');
  assert.ok(validateContactRequest({ ...appt, preferredDate: addDays(centralNow().date, 90) }).preferredWindow, 'At most 60 days ahead');
  assert.ok(validateContactRequest({ ...appt, preferredDate: '' }).preferredWindow, 'A window needs a day');
  // Quotations and urgent requests never hold a time: the customer books after agreeing to the quote.
  const { normalizedPayload } = await import('../src/integrations/contactValidation.js');
  for (const requestType of ['quotation', 'urgent']) {
    const cleaned = normalizedPayload({ ...appt, requestType });
    assert.equal(cleaned.preferredDate, '', `${requestType}: no date`);
    assert.equal(cleaned.preferredWindow, '', `${requestType}: no window`);
    assert.deepEqual(validateContactRequest({ ...appt, requestType }), {});
  }
  // Same-day windows need two hours' notice (9 AM Central on a weekday: midday is too soon, afternoon is fine).
  const nineAm = Date.parse(`${day}T15:00:00Z`);
  assert.equal(windowOpen(day, '0700-1000', nineAm), false);
  assert.equal(windowOpen(day, '1000-1300', nineAm), false);
  assert.equal(windowOpen(day, '1300-1700', nineAm), true);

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
  assert.equal(db.rows[0].preferred_window, '0700-1000');
  assert.match(sent[0].text, /Morning \(7–10 AM\)/, 'The team email names the window');
  const second = await handle(contactRequest({ ...appt, email: 'other@example.test', fullName: 'Other Person' }));
  assert.equal(second.status, 409, 'A held window is refused');
  assert.ok((await second.json()).fieldErrors.preferredWindow);
  assert.equal(sent.length, 1, 'No email for a refused booking');
  assert.equal((await handle(contactRequest({ ...appt, email: 'third@example.test', preferredWindow: '1000-1300' }))).status, 202, 'Other windows stay open');

  // Availability: dates and window names only.
  assert.deepEqual(availabilityConfig.path, ['/api/availability']);
  const availability = createAvailabilityHandler({ env: { ALLOWED_ORIGINS: origin }, db });
  const free = await availability(new Request(`https://backend.test/api/availability?from=${day}&to=${day}`), '1.2.3.4');
  const freeBody = await free.json();
  assert.deepEqual(Object.keys(freeBody.taken), [day]);
  assert.deepEqual([...freeBody.taken[day]].sort(), ['0700-1000', '1000-1300']);
  assert.doesNotMatch(JSON.stringify(freeBody), /Test Customer|example\.test|70119/, 'No personal details');
  assert.equal((await availability(new Request('https://backend.test/api/availability?from=bad'), '1.2.3.4')).status, 400);
  assert.equal((await availability(new Request('https://backend.test/api/availability', { method: 'POST' }), '1.2.3.4')).status, 405);
  const noDb = createAvailabilityHandler({ env: {}, db: null });
  const noDbBody = await (await noDb(new Request('https://backend.test/api/availability'), '1.2.3.4')).json();
  assert.deepEqual({ taken: noDbBody.taken, live: noDbBody.live }, { taken: {}, live: false });
  assert.equal(noDbBody.schedule.windows.length, 3, 'Default schedule without a database');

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
  assert.deepEqual(apptRows.map((row) => row.preferred_window), ['0700-1000', '1000-1300'], 'Held windows, in order');
  assert.equal(apptRows[0].window_label, 'Morning (7–10 AM)');
  assert.equal((await calCall(`/api/admin/appointments?from=${day}&to=${addDays(day, 60)}`, { headers: { cookie: calCookie } })).status, 400, 'At most 45 days');
  assert.equal((await calCall(`/api/admin/appointments?from=${day}&to=${day}`)).status, 401);
  const reopen = await calCall(`/api/admin/requests/${db.rows[0].id}`, { method: 'PATCH', headers: { cookie: calCookie }, body: JSON.stringify({ status: 'new' }) });
  assert.equal(reopen.status, 409, 'Cannot reopen into a window another request holds');
  assert.match((await reopen.json()).error, /holds this time window/);
}

// 10. The owner's booking schedule (admin Settings) drives the form, the checks and the calendar.
{
  const db = fakeDb();
  const env = { SUPERADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'owner password 123', ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' };
  const admin = createAdminHandler({ env, db, sendMail: async () => {} });
  const call = (path, init = {}) =>
    admin(new Request(`https://own.test${path}`, { ...init, headers: { Origin: 'https://own.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.9.9.9');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const cookie = login.headers.get('set-cookie').split(';')[0];
  const authed = { cookie };

  // Defaults until the owner saves.
  const first = await (await call('/api/admin/schedule', { headers: authed })).json();
  assert.deepEqual(first.schedule.windows.map((w) => w.name), ['Morning', 'Midday', 'Afternoon']);
  assert.equal((await call('/api/admin/schedule')).status, 401);

  // Bad settings are refused with owner-friendly reasons.
  const bad = await call('/api/admin/schedule', {
    method: 'PUT',
    headers: authed,
    body: JSON.stringify({ schedule: { windows: [{ name: 'Early', start: '08:00', end: '11:00' }, { name: 'Late', start: '10:00', end: '12:00' }], days: [], daysAhead: 500, leadHours: 1, closedDates: [] } }),
  });
  assert.equal(bad.status, 400);
  const badBody = await bad.json();
  assert.ok(badBody.errors.some((e) => /overlap/.test(e)));
  assert.ok(badBody.errors.some((e) => /working day/.test(e)));
  assert.ok(badBody.errors.some((e) => /180 days/.test(e)));

  // Saturday-only test schedule with two windows and one closed Saturday.
  let saturday = addDays(centralNow().date, 2);
  while (new Date(`${saturday}T12:00:00Z`).getUTCDay() !== 6) saturday = addDays(saturday, 1);
  const closed = addDays(saturday, 7);
  const owner = {
    windows: [{ name: 'Late', start: '12:30', end: '15:00' }, { name: 'Early', start: '08:00', end: '10:30' }],
    days: [6],
    daysAhead: 30,
    leadHours: 4,
    closedDates: [closed],
  };
  const saved = await call('/api/admin/schedule', { method: 'PUT', headers: authed, body: JSON.stringify({ schedule: owner }) });
  assert.equal(saved.status, 200);
  assert.deepEqual((await saved.json()).schedule.windows.map((w) => w.name), ['Early', 'Late'], 'Windows are kept in time order');
  assert.equal(db.tables.site_settings.length, 1);

  // A viewer can see it but not change it.
  const { ROLE_PRESETS } = await import('../server/admin.mjs');
  assert.ok(!ROLE_PRESETS.viewer.includes('schedule.manage') && ROLE_PRESETS.manager.includes('schedule.manage'));

  // The website gets the new schedule with availability.
  const availability = createAvailabilityHandler({ env, db });
  const avail = await (await availability(new Request('https://own.test/api/availability'), '1.1.1.1')).json();
  assert.deepEqual(avail.schedule.days, [6]);
  assert.deepEqual(avail.schedule.windows.map((w) => `${w.start}-${w.end}`), ['08:00-10:30', '12:30-15:00']);

  // The request form's server checks follow it.
  const sent = [];
  const contact = createContactHandler({
    env,
    db,
    send: async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ id: 'resend-id' });
    },
    sendCopy: null,
  });
  const appt = { ...valid, requestType: 'appointment', preferredDate: saturday, preferredWindow: '0800-1030' };
  assert.equal((await contact(contactRequest({ ...appt, preferredWindow: '0700-1000' }))).status, 422, 'Old windows are refused');
  let weekday = addDays(saturday, 2);
  assert.equal((await contact(contactRequest({ ...appt, preferredDate: weekday }))).status, 422, 'Days the owner turned off are refused');
  assert.equal((await contact(contactRequest({ ...appt, preferredDate: closed }))).status, 422, 'Closed dates are refused');
  const ok = await contact(contactRequest(appt));
  assert.equal(ok.status, 202);
  assert.match(sent[0].text, /Early \(8–10:30 AM\)/, 'The email uses the owner\'s window name');

  // The admin calendar names it; once removed it still shows its times.
  const cal = async () => (await (await call(`/api/admin/appointments?from=${saturday}&to=${saturday}`, { headers: authed })).json()).rows[0];
  assert.equal((await cal()).window_name, 'Early');
  await call('/api/admin/schedule', { method: 'PUT', headers: authed, body: JSON.stringify({ schedule: { ...owner, windows: [owner.windows[0]] } }) });
  const later = await cal();
  assert.equal(later.window_name, 'Earlier window');
  assert.equal(later.window_time, '8–10:30 AM');
}

// 11. Appointment emails: confirm, change time, cancel, reminders, and the rebuild for opening hours.
{
  const { sendReminders } = await import('../server/reminders.mjs');
  const { config: reminderConfig } = await import('../netlify/functions/send-reminders.mjs');
  const { openingHours } = await import('../src/content/schedule.js');
  const { business } = await import('../src/content/business.js');
  assert.equal(reminderConfig.schedule, '0 16 * * *');
  assert.deepEqual(business.hours, [{ days: 'Monday to Friday', time: '7 AM to 5 PM' }]);
  assert.equal(openingHours({ windows: [{ name: 'A', start: '08:30', end: '18:00' }], days: [1, 2, 3, 5, 6], daysAhead: 9, leadHours: 1, closedDates: [] }).dayText, 'Monday to Wednesday, Friday and Saturday');

  const db = fakeDb();
  const mails = [];
  const hooks = [];
  const env = { SUPERADMIN_EMAIL: 'appt@example.test', ADMIN_PASSWORD: 'appointments 1234', NETLIFY_BUILD_HOOK_URL: 'https://api.netlify.com/build_hooks/test' };
  const admin = createAdminHandler({
    env,
    db,
    sendMail: async (message) => mails.push(message),
    buildHook: async (url) => {
      hooks.push(url);
      return new Response(null, { status: 200 });
    },
  });
  const call = (path, init = {}) =>
    admin(new Request(`https://ap.test${path}`, { ...init, headers: { Origin: 'https://ap.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.7.7.7');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const post = (path, body) => call(path, { method: 'POST', headers, body: JSON.stringify(body) });
  const patch = (id, body) => call(`/api/admin/requests/${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) });

  const today = centralNow().date;
  let tomorrow = addDays(today, 1);
  let later = addDays(today, 3);
  while (!dateOpen(later)) later = addDays(later, 1);
  const id = await db.insertRequest({ requestType: 'appointment', fullName: 'Robin Park', phone: '5045550123', email: 'robin@example.test', serviceId: 'windshield-repair', vehicle: '2020 Honda Civic', location: '70119', preferredDate: later, preferredWindow: '0700-1000' });
  const other = await db.insertRequest({ requestType: 'appointment', fullName: 'Kai Lee', phone: '5045550124', email: 'kai@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: '70119', preferredDate: later, preferredWindow: '1000-1300' });

  // A technician is required before confirming.
  const noTech = await patch(id, { status: 'booked' });
  assert.equal(noTech.status, 400);
  assert.match((await noTech.json()).error, /Assign a technician/);
  assert.equal(mails.length, 0, 'No confirmation without a technician');
  await db.updateRequest(id, { technician_ids: ['kentrell-foster'] });
  await db.updateRequest(other, { technician_ids: ['kentrell-foster'] });

  // Marking Booked confirms it, once per time.
  const confirmed = await (await patch(id, { status: 'booked' })).json();
  assert.equal(confirmed.emailed, 'sent');
  assert.equal(mails.length, 1);
  assert.equal(mails[0].to, 'robin@example.test');
  assert.match(mails[0].subject, /confirmed/);
  assert.match(mails[0].text, /Morning \(7–10 AM\)/);
  assert.match(mails[0].html, /Your appointment is confirmed/);
  assert.equal(confirmed.row.confirmed_slot, `${later}|0700-1000`);
  await patch(id, { status: 'contacted' });
  assert.equal((await (await patch(id, { status: 'booked' })).json()).emailed, null, 'No second confirmation for the same time');
  assert.equal(mails.length, 1);

  // Changing the time: refused for a held window or a bad window, emailed when confirmed.
  assert.equal((await post(`/api/admin/requests/${id}/reschedule`, { date: later, window: '1000-1300' })).status, 409);
  assert.equal((await post(`/api/admin/requests/${id}/reschedule`, { date: later, window: '0900-1100' })).status, 400);
  assert.equal((await post(`/api/admin/requests/${id}/reschedule`, { date: addDays(today, -1), window: '1300-1700' })).status, 400);
  const moved = await (await post(`/api/admin/requests/${id}/reschedule`, { date: tomorrow, window: '1300-1700' })).json();
  assert.equal(moved.emailed, 'sent');
  assert.equal(moved.row.preferred_date, tomorrow);
  assert.match(mails[1].subject, /changed/);
  assert.match(mails[1].text, /Afternoon \(1–5 PM\)/);
  // An unconfirmed request moves quietly.
  assert.equal((await (await post(`/api/admin/requests/${other}/reschedule`, { date: later, window: '0700-1000' })).json()).emailed, null);
  assert.equal(mails.length, 2);

  // Reminders: booked appointments tomorrow, once each.
  const first = await sendReminders({ db, sendMail: async (m) => mails.push(m) });
  assert.deepEqual(first, { day: tomorrow, sent: 1, failed: 0 });
  assert.match(mails[2].subject, /tomorrow/);
  const again = await (await post('/api/admin/reminders', {})).json();
  assert.deepEqual({ day: again.day, sent: again.sent, failed: again.failed }, { day: tomorrow, sent: 0, failed: 0 }, 'Never twice');

  // Cancel: closes it, frees the window, emails the customer.
  const cancelled = await (await post(`/api/admin/requests/${id}/cancel`, {})).json();
  assert.equal(cancelled.row.status, 'closed');
  assert.equal(cancelled.emailed, 'sent');
  assert.match(mails[3].subject, /cancelled/);
  assert.match(mails[3].text, /Book again/);
  assert.equal((await post(`/api/admin/requests/${id}/cancel`, {})).status, 400, 'Already closed');
  assert.equal((await post(`/api/admin/requests/${other}/reschedule`, { date: tomorrow, window: '1300-1700' })).status, 200, 'Cancelled window is free again');

  // Email failures never undo the change.
  const failing = createAdminHandler({ env, db, sendMail: async () => { throw new Error('down'); }, buildHook: async () => new Response(null) });
  const failCall = (path, init) => failing(new Request(`https://ap.test${path}`, { ...init, headers: { Origin: 'https://ap.test', 'Content-Type': 'application/json', ...headers } }), '10.7.7.8');
  const failed = await (await failCall(`/api/admin/requests/${other}`, { method: 'PATCH', body: JSON.stringify({ status: 'booked' }) })).json();
  assert.equal(failed.emailed, 'failed');
  assert.equal(failed.row.status, 'booked');
  assert.equal(failed.row.confirmed_slot ?? null, null, 'Not marked as emailed');

  // Saving the schedule rebuilds the site only when the opening hours change.
  const put = (schedule) => call('/api/admin/schedule', { method: 'PUT', headers, body: JSON.stringify({ schedule }) });
  const base = { windows: [{ name: 'Morning', start: '07:00', end: '10:00' }, { name: 'Midday', start: '10:00', end: '13:00' }, { name: 'Afternoon', start: '13:00', end: '17:00' }], days: [1, 2, 3, 4, 5], daysAhead: 60, leadHours: 2, closedDates: [] };
  assert.equal((await (await put({ ...base, closedDates: ['2027-01-01'] })).json()).rebuild, 'not needed');
  assert.equal((await (await put({ ...base, days: [1, 2, 3, 4, 5, 6] })).json()).rebuild, 'started');
  assert.deepEqual(hooks, ['https://api.netlify.com/build_hooks/test']);
}

// 12. "How did you hear about us?" and technicians.
{
  const { heardText } = await import('../src/integrations/contactValidation.js');
  const { mergeTechnicians, DEFAULT_TECHNICIANS } = await import('../server/technicians.mjs');
  const { buildAppointmentEmail } = await import('../server/appointmentEmail.mjs');

  // The form question: optional, Other needs a detail, unknown answers refused.
  assert.deepEqual(validateContactRequest({ ...valid, heardFrom: 'facebook' }), {});
  assert.deepEqual(validateContactRequest({ ...valid, heardFrom: 'referral' }), {}, 'Referral name is optional');
  assert.ok(validateContactRequest({ ...valid, heardFrom: 'other' }).heardFromDetail);
  assert.ok(validateContactRequest({ ...valid, heardFrom: 'tv' }).heardFrom);
  assert.equal(heardText('referral', 'Jane Doe'), 'Referral: Jane Doe');
  assert.equal(heardText('facebook', 'ignored'), 'Facebook page');

  const db = fakeDb();
  const sent = [];
  const contact = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' },
    db,
    send: async (_url, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ id: 'resend-id' });
    },
    sendCopy: null,
  });
  assert.equal((await contact(contactRequest({ ...valid, email: 'heard@example.test', heardFrom: 'referral', heardFromDetail: 'Jane Doe' }))).status, 202);
  assert.equal(db.rows[0].heard_from, 'referral');
  assert.equal(db.rows[0].heard_from_detail, 'Jane Doe');
  assert.match(sent[0].text, /Heard about us: Referral: Jane Doe/);
  assert.equal((await contact(contactRequest({ ...valid, email: 'other@example.test', heardFrom: 'other' }))).status, 422);

  // The team list: starts with Calvin and Kentrell; removing keeps them as inactive; re-adding restores them.
  assert.deepEqual(DEFAULT_TECHNICIANS.map((t) => t.name), ['Calvin Washington', 'Kentrell Foster']);
  const added = mergeTechnicians(DEFAULT_TECHNICIANS, [{ id: 'calvin-washington', name: 'Calvin Washington' }, { name: 'Dana Smith' }]);
  assert.deepEqual(added.errors, []);
  assert.deepEqual(added.list.map((t) => [t.id, t.active]), [['calvin-washington', true], ['dana-smith', true], ['kentrell-foster', false]]);
  const back = mergeTechnicians(added.list, [{ name: 'kentrell foster' }]);
  assert.equal(back.list.find((t) => t.id === 'kentrell-foster').active, true, 'Same person comes back with the same id');
  assert.ok(mergeTechnicians(DEFAULT_TECHNICIANS, [{ name: 'A' }, { name: 'a' }]).errors[0].includes('twice'));
  assert.ok(mergeTechnicians(DEFAULT_TECHNICIANS, []).errors.length, 'At least one technician');

  // Admin: list, save, assign one or several, and the emails name them.
  const mails = [];
  const env = { SUPERADMIN_EMAIL: 'tech@example.test', ADMIN_PASSWORD: 'technicians 1234' };
  const admin = createAdminHandler({ env, db, sendMail: async (m) => mails.push(m) });
  const call = (path, init = {}) =>
    admin(new Request(`https://tech.test${path}`, { ...init, headers: { Origin: 'https://tech.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.6.6.6');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const list = await (await call('/api/admin/technicians', { headers })).json();
  assert.equal(list.technicians.length, 2);
  const saved = await (await call('/api/admin/technicians', { method: 'PUT', headers, body: JSON.stringify({ technicians: [...list.technicians, { name: 'Dana Smith' }] }) })).json();
  assert.deepEqual(saved.technicians.map((t) => t.name), ['Calvin Washington', 'Kentrell Foster', 'Dana Smith']);

  let day = addDays(centralNow().date, 4);
  while (!dateOpen(day)) day = addDays(day, 1);
  const id = await db.insertRequest({ requestType: 'appointment', fullName: 'Lee Tech', phone: '5045550199', email: 'lee@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: '70119', preferredDate: day, preferredWindow: '1300-1700' });
  const patch = (body) => call(`/api/admin/requests/${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) });
  assert.equal((await patch({ technicians: ['nobody'] })).status, 400);
  const two = await (await patch({ technicians: ['calvin-washington', 'kentrell-foster'] })).json();
  assert.deepEqual(two.row.technician_names, ['Calvin Washington', 'Kentrell Foster']);
  const one = await (await patch({ technicians: ['calvin-washington'] })).json();
  assert.deepEqual(one.row.technician_names, ['Calvin Washington']);
  await patch({ status: 'booked' });
  assert.match(mails.at(-1).text, /Your technician: Calvin Washington/);

  // Calvin leaves the team: he stays on this job, but can't be put on new ones.
  await call('/api/admin/technicians', { method: 'PUT', headers, body: JSON.stringify({ technicians: [{ id: 'kentrell-foster', name: 'Kentrell Foster' }] }) });
  const keep = await (await patch({ notes: 'still Calvin' })).json();
  assert.deepEqual(keep.row.technician_names, ['Calvin Washington']);
  assert.equal((await patch({ technicians: ['calvin-washington', 'kentrell-foster'] })).status, 200, 'Existing assignment can stay');
  const other = await db.insertRequest({ requestType: 'quotation', fullName: 'New Job', phone: '5045550198', email: 'new@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: '70119' });
  assert.equal((await call(`/api/admin/requests/${other}`, { method: 'PATCH', headers, body: JSON.stringify({ technicians: ['calvin-washington'] }) })).status, 400);

  const several = buildAppointmentEmail({ kind: 'reminder', row: { ...db.rows.find((r) => r.id === id) }, technicians: ['A One', 'B Two'] });
  assert.match(several.text, /Your technicians: A One, B Two/);
  assert.doesNotMatch(buildAppointmentEmail({ kind: 'cancelled', row: db.rows.find((r) => r.id === id), technicians: ['A One'] }).text, /technician/i);
}

// 13. Quotations: send from admin, customer opens the link and books a held time.
{
  const { createQuoteHandler, readQuoteToken, checkQuote } = await import('../server/quote.mjs');
  const { config: quoteConfig } = await import('../netlify/functions/quote.mjs');
  assert.deepEqual(quoteConfig.path, ['/api/quote', '/api/quote/book']);
  assert.ok(checkQuote({ items: [] }).errors.length);
  assert.ok(checkQuote({ items: [{ label: '', amount: '5' }] }).errors[0].includes('describe'));
  assert.ok(checkQuote({ items: [{ label: 'A', amount: 'abc' }] }).errors[0].includes('price'));
  assert.ok(checkQuote({ items: [{ label: 'A', amount: '10' }, { label: 'Discount', amount: '-20' }] }).errors[0].includes('below'));
  assert.equal(checkQuote({ items: [{ label: 'Glass', amount: '$1,250.50' }, { label: 'Discount', amount: '-50' }] }).quote.total_cents, 120050);

  const db = fakeDb();
  const mails = [];
  const team = [];
  let clock = Date.now();
  const env = { SUPERADMIN_EMAIL: 'quote@example.test', ADMIN_PASSWORD: 'quotations 12345', ACTION_TOKEN_SECRET: 'quote-secret', RESEND_API_KEY: 'k' };
  const admin = createAdminHandler({ env, db, now: () => clock, sendMail: async (m) => mails.push(m) });
  const call = (path, init = {}) =>
    admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.5.5.5');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const sendQuote = (id, body) => call(`/api/admin/requests/${id}/quote`, { method: 'POST', headers, body: JSON.stringify(body) });

  const id = await db.insertRequest({ requestType: 'quotation', fullName: 'Quinn Ortiz', phone: '5045550150', email: 'quinn@example.test', serviceId: 'windshield-replacement', vehicle: '2022 Toyota RAV4', location: 'Kenner' });
  const appt = await db.insertRequest({ requestType: 'appointment', fullName: 'Not Quote', phone: '5045550151', email: 'nq@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x' });
  assert.equal((await sendQuote(appt, { items: [{ label: 'A', amount: '1' }] })).status, 400, 'Quotation requests only');
  assert.equal((await sendQuote(id, { items: [] })).status, 400);

  const first = await (await sendQuote(id, { items: [{ label: 'Windshield replacement', amount: '389' }, { label: 'ADAS calibration', amount: '150' }], note: 'Includes mobile visit.' })).json();
  assert.equal(first.emailed, 'sent');
  assert.equal(first.row.status, 'contacted', 'Sending a quote marks it Contacted');
  assert.equal(first.row.quote.total_cents, 53900);
  assert.match(mails[0].subject, /\$539\.00/);
  assert.match(mails[0].text, /Windshield replacement: \$389\.00/);
  assert.match(mails[0].text, /Book your appointment here: https:\/\/site\.test\/book-appointment\?t=/);
  assert.match(mails[0].html, /Book your appointment/);
  assert.match(mails[0].html, /Button not working\? Copy this link[\s\S]*book-appointment\?t=/, 'Plain link under the button');
  const link1 = first.link;
  const t1 = new URL(link1).searchParams.get('t');
  assert.ok(readQuoteToken({ secret: 'quote-secret', token: t1 }));
  assert.equal(readQuoteToken({ secret: 'other', token: t1 }), null, 'Signed');

  // The public page: the quote, nothing private.
  const quote = createQuoteHandler({ env, db, now: () => clock, send: async (_u, o) => { team.push(JSON.parse(o.body)); return new Response('{}'); } });
  const get = async (t) => (await quote(new Request(`https://site.test/api/quote?t=${encodeURIComponent(t)}`), '1.1.1.1')).json();
  const book = (t, date, window) => quote(new Request('https://site.test/api/quote/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, date, window }) }), '1.1.1.1');
  const open1 = await get(t1);
  assert.equal(open1.status, 'open');
  assert.equal(open1.firstName, 'Quinn');
  assert.equal(open1.total, '$539.00');
  assert.doesNotMatch(JSON.stringify(open1), /quinn@example|5045550150|Kenner/, 'No email, phone or address');
  assert.equal((await quote(new Request('https://site.test/api/quote?t=bad'), '1.1.1.1')).status, 404);

  // An updated quote replaces the old link.
  const second = await (await sendQuote(id, { items: [{ label: 'Windshield replacement', amount: '369' }] })).json();
  const t2 = new URL(second.link).searchParams.get('t');
  assert.equal((await get(t1)).status, 'replaced');
  assert.equal((await book(t1, '2030-01-01', '0700-1000')).status, 409);

  // Booking: only open windows; the time is held and the request becomes an appointment in New.
  let day = addDays(centralNow(clock).date, 3);
  while (!dateOpen(day, clock)) day = addDays(day, 1);
  assert.equal((await book(t2, day, '0900-1100')).status, 422);
  const other = await db.insertRequest({ requestType: 'appointment', fullName: 'Holder', phone: '5045550152', email: 'h@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x', preferredDate: day, preferredWindow: '0700-1000' });
  assert.ok(other);
  assert.equal((await book(t2, day, '0700-1000')).status, 409, 'Taken window');
  const done = await book(t2, day, '1000-1300');
  assert.equal(done.status, 200);
  const doneBody = await done.json();
  assert.equal(doneBody.status, 'booked');
  assert.match(doneBody.booked.text, /Midday \(10 AM–1 PM\)/);
  const row = db.rows.find((x) => x.id === id);
  assert.equal(row.request_type, 'appointment');
  assert.equal(row.status, 'new');
  assert.equal(row.preferred_window, '1000-1300');
  assert.ok(row.quote_accepted_at);
  assert.match(team[0].subject, /Quote accepted: Quinn Ortiz/);
  assert.equal((await book(t2, day, '1300-1700')).status, 409, 'Only once');
  assert.equal((await get(t2)).status, 'booked');
  assert.equal((await sendQuote(id, { items: [{ label: 'A', amount: '1' }] })).status, 409, 'No new quote after booking');

  // Locally the website runs on another port: QUOTE_BASE_URL points links at it.
  const localAdmin = createAdminHandler({ env: { ...env, QUOTE_BASE_URL: 'http://localhost:5173' }, db, now: () => clock, sendMail: async () => {} });
  const idLocal = await db.insertRequest({ requestType: 'quotation', fullName: 'Local Lou', phone: '5045550154', email: 'lou@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x' });
  const localRes = await (await localAdmin(new Request(`http://localhost:3001/api/admin/requests/${idLocal}/quote`, { method: 'POST', headers: { Origin: 'http://localhost:3001', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ items: [{ label: 'A', amount: '10' }] }) }), '10.5.5.7')).json();
  assert.match(localRes.link, /^http:\/\/localhost:5173\/book-appointment\?t=/);

  // Links expire after 30 days.
  const id2 = await db.insertRequest({ requestType: 'quotation', fullName: 'Late Lee', phone: '5045550153', email: 'late@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x' });
  const late = await (await sendQuote(id2, { items: [{ label: 'Chip repair', amount: '89' }] })).json();
  // Without the secret, quotes can't be sent.
  const noSecret = createAdminHandler({ env: { ...env, ACTION_TOKEN_SECRET: '' }, db, now: () => clock, sendMail: async () => {} });
  const res = await noSecret(new Request(`https://site.test/api/admin/requests/${id2}/quote`, { method: 'POST', headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...headers }, body: JSON.stringify({ items: [{ label: 'A', amount: '1' }] }) }), '10.5.5.6');
  assert.equal(res.status, 503);
  clock += 31 * 86400000;
  assert.equal((await get(new URL(late.link).searchParams.get('t'))).status, 'expired');

}

// 14. Review request after a job, declined quotes, quote follow-ups, request links, Overview numbers.
{
  const { sendQuoteFollowUps } = await import('../server/reminders.mjs');
  const db = fakeDb();
  const mails = [];
  let clock = Date.now();
  const env = { SUPERADMIN_EMAIL: 'flow@example.test', ADMIN_PASSWORD: 'the whole flow 1', ACTION_TOKEN_SECRET: 'flow-secret' };
  const admin = createAdminHandler({ env, db, now: () => clock, sendMail: async (m) => mails.push(m) });
  const call = (path, init = {}) =>
    admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.4.4.4');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const patch = (id, body) => call(`/api/admin/requests/${id}`, { method: 'PATCH', headers, body: JSON.stringify(body) });

  // Every admin address is the same page; a request opens by its own link.
  for (const path of ['/admin', '/admin/board', '/admin/requests/new', '/admin/request/00000000-0000-4000-8000-000000000001'])
    assert.equal((await call(path)).status, 200, path);
  const { config: adminConfig } = await import('../netlify/functions/admin.mjs');
  assert.ok(adminConfig.path.includes('/admin/*'));

  let day = addDays(centralNow(clock).date, 2);
  while (!dateOpen(day, clock)) day = addDays(day, 1);
  const job = await db.insertRequest({ requestType: 'appointment', fullName: 'Rae Review', phone: '5045550160', email: 'rae@example.test', serviceId: 'windshield-repair', vehicle: '2018 Honda Fit', location: 'Gretna', preferredDate: day, preferredWindow: '0700-1000', heardFrom: 'facebook' });
  assert.equal((await (await call(`/api/admin/requests/${job}`, { headers })).json()).row.full_name, 'Rae Review');
  assert.equal((await call('/api/admin/requests/00000000-0000-4000-8000-00000000ffff', { headers })).status, 404);

  // Booked, then Done: thank-you with the Google review link, once.
  await patch(job, { technicians: ['calvin-washington'] });
  await patch(job, { status: 'booked' });
  const done = await (await patch(job, { status: 'closed' })).json();
  assert.equal(done.reviewed, 'sent');
  assert.match(mails.at(-1).subject, /Thank you/);
  assert.match(mails.at(-1).text, /Calvin Washington took good care of you/);
  assert.match(mails.at(-1).html, /Review us on Google[\s\S]*Review us on Facebook/);
  assert.ok(mails.at(-1).html.includes('href="https://g.page/r/CWRXjofGbfR6EBM/review"'));
  assert.ok(mails.at(-1).html.includes('href="https://www.facebook.com/totalmobileinstall/"'));
  assert.ok(mails.at(-1).text.includes('Google: https://g.page/r/CWRXjofGbfR6EBM/review'));
  await patch(job, { status: 'booked' });
  assert.equal((await (await patch(job, { status: 'closed' })).json()).reviewed, null, 'Only once');
  const notJob = await db.insertRequest({ requestType: 'quotation', fullName: 'No Job', phone: '5045550161', email: 'nojob@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x', heardFrom: 'referral' });
  assert.equal((await (await patch(notJob, { status: 'closed' })).json()).reviewed, null, 'Not booked: no review request');

  // Quotes: one follow-up after 3 days, none for declined or booked quotes; resending allows another.
  const sendQuote = (id) => call(`/api/admin/requests/${id}/quote`, { method: 'POST', headers, body: JSON.stringify({ items: [{ label: 'Windshield', amount: '300' }] }) });
  const waiting = await db.insertRequest({ requestType: 'quotation', fullName: 'Wes Waiting', phone: '5045550162', email: 'wes@example.test', serviceId: 'windshield-replacement', vehicle: '2019 Kia Soul', location: 'x' });
  const declining = await db.insertRequest({ requestType: 'quotation', fullName: 'Dee Decline', phone: '5045550163', email: 'dee@example.test', serviceId: 'windshield-replacement', vehicle: 'x', location: 'x' });
  await sendQuote(waiting);
  await sendQuote(declining);
  const declined = await (await call(`/api/admin/requests/${declining}/quote/decline`, { method: 'POST', headers, body: '{}' })).json();
  assert.equal(declined.row.status, 'closed');
  assert.ok(declined.row.quote_declined_at);
  assert.equal((await call(`/api/admin/requests/${job}/quote/decline`, { method: 'POST', headers, body: '{}' })).status, 400);
  const before = mails.length;
  const early = await sendQuoteFollowUps({ db, sendMail: async (m) => mails.push(m), now: clock + 86400000, secret: 'flow-secret', base: 'https://site.test' });
  assert.equal(early.sent, 0, 'Not before 3 days');
  clock += 4 * 86400000;
  // Four days on, sign in again (sessions last 12 hours).
  const relogin = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  headers.cookie = relogin.headers.get('set-cookie').split(';')[0];
  const nudge = await (await call('/api/admin/reminders', { method: 'POST', headers, body: '{}' })).json();
  assert.equal(nudge.followUps.sent, 1, 'Only the waiting quote');
  const followUp = mails.at(-1);
  assert.equal(followUp.to, 'wes@example.test');
  assert.match(followUp.text, /Just checking in on your windshield replacement quote \(\$300\.00\)/);
  assert.match(followUp.text, /https:\/\/site\.test\/book-appointment\?t=/);
  assert.equal(mails.length, before + 1);
  assert.equal((await sendQuoteFollowUps({ db, sendMail: async (m) => mails.push(m), now: clock, secret: 'flow-secret', base: 'https://site.test' })).sent, 0, 'Once');
  await sendQuote(waiting);
  assert.equal(db.rows.find((r) => r.id === waiting).quote_followup_at, null, 'Resending allows another follow-up');

  // Overview numbers.
  const stats = await (await call('/api/admin/stats', { headers })).json();
  assert.deepEqual({ sent: stats.quotes.sent, declined: stats.quotes.declined, waiting: stats.quotes.waiting }, { sent: 2, declined: 1, waiting: 1 });
  assert.equal(stats.quotes.sentValue, 60000);
  assert.deepEqual(stats.sources, { website: 0, facebook: 1, referral: 1, other: 0 });
}

// 15. Damage photos and Technician accounts.
{
  const { readPhotos } = await import('../server/photos.mjs');
  const { hashAdminPassword } = await import('../server/admin.mjs');
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(2000, 7)]);
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBP'), Buffer.alloc(3000, 9)]);
  const url = (type, bytes) => `data:image/${type};base64,${bytes.toString('base64')}`;
  assert.equal(readPhotos([url('jpeg', jpeg), url('webp', webp)]).list.length, 2);
  assert.ok(readPhotos([url('png', jpeg)]).error, 'Only WebP or JPEG');
  assert.ok(readPhotos([url('webp', jpeg)]).error, 'Bytes must match the type');
  assert.ok(readPhotos(Array(5).fill(url('jpeg', jpeg))).error, 'At most 4');
  assert.ok(readPhotos([url('jpeg', Buffer.concat([jpeg, Buffer.alloc(420 * 1024)]))]).error, 'At most 400 KB each');

  const db = fakeDb();
  const sent = [];
  const contact = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' },
    db,
    send: async (_u, options) => {
      sent.push(JSON.parse(options.body));
      return Response.json({ id: 'resend-id' });
    },
    sendCopy: null,
  });
  const withPhotos = await contact(contactRequest({ ...valid, email: 'pics@example.test', photos: [url('jpeg', jpeg), url('webp', webp)] }));
  assert.equal(withPhotos.status, 202);
  const saved = db.rows[0];
  assert.deepEqual(saved.photos, [`${saved.id}/1.jpg`, `${saved.id}/2.webp`]);
  assert.equal(db.files.get(`${saved.id}/2.webp`).type, 'image/webp');
  assert.equal(sent[0].attachments.length, 2, 'Photos attached to the team email');
  assert.equal(sent[0].attachments[0].filename, 'photo-1.jpg');
  assert.match(sent[0].text, /Photos: 2 attached/);
  const bad = await contact(contactRequest({ ...valid, email: 'bad@example.test', photos: ['data:image/jpeg;base64,AAAA'] }));
  assert.equal(bad.status, 422);
  assert.ok((await bad.json()).fieldErrors.photos);
  assert.equal((await contact(contactRequest({ ...valid, email: 'big@example.test', message: 'x'.repeat(2000), location: 'y'.repeat(150), photos: [], website: '', extra: 'z'.repeat(20000) }))).status, 413, 'Text fields stay under 16 KB');

  // Technician account: Kentrell, linked by his sign-in email.
  const env = { SUPERADMIN_EMAIL: 'owner@example.test', ADMIN_PASSWORD: 'owner password 12' };
  const admin = createAdminHandler({ env, db, sendMail: async () => {} });
  const call = (path, init = {}, ip = '10.3.3.3') =>
    admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), ip);
  const signIn = async (email, password, ip) => {
    const res = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email, password }) }, ip);
    return { cookie: res.headers.get('set-cookie').split(';')[0] };
  };
  const owner = await signIn(env.SUPERADMIN_EMAIL, env.ADMIN_PASSWORD);
  assert.equal((await (await call('/api/admin/me', { headers: owner })).json()).technicianId, 'calvin-washington', 'The owner is Calvin');
  await db.insert('admin_users', { email: 'kentrell@example.test', password_hash: hashAdminPassword('kentrell password 1'), role: 'technician', permissions: ['jobs.own'] });
  await call('/api/admin/technicians', { method: 'PUT', headers: owner, body: JSON.stringify({ technicians: [{ id: 'calvin-washington', name: 'Calvin Washington', owner: true }, { id: 'kentrell-foster', name: 'Kentrell Foster', email: 'Kentrell@example.test' }] }) });
  const kent = await signIn('kentrell@example.test', 'kentrell password 1', '10.3.3.4');
  const kentMe = await (await call('/api/admin/me', { headers: kent })).json();
  assert.deepEqual(kentMe.permissions, ['jobs.own']);
  assert.equal(kentMe.technicianId, 'kentrell-foster');

  let day = addDays(centralNow().date, 2);
  while (!dateOpen(day)) day = addDays(day, 1);
  const mine = await db.insertRequest({ requestType: 'appointment', fullName: 'Kent Job', phone: '5045550170', email: 'kj@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'Metairie', preferredDate: day, preferredWindow: '0700-1000', heardFrom: 'facebook' });
  await db.updateRequest(mine, { technician_ids: ['kentrell-foster'], status: 'booked', photos: [`${saved.id}/1.jpg`], quote: { items: [], total_cents: 9900 } });
  const theirs = await db.insertRequest({ requestType: 'appointment', fullName: 'Calvin Job', phone: '5045550171', email: 'cj@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x', preferredDate: day, preferredWindow: '1000-1300' });
  await db.updateRequest(theirs, { technician_ids: ['calvin-washington'] });
  const urgent = await db.insertRequest({ requestType: 'urgent', fullName: 'Rush Job', phone: '5045550172', email: 'rj@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x' });
  await db.updateRequest(urgent, { technician_ids: ['kentrell-foster'] });

  const myDay = await (await call(`/api/admin/jobs?date=${day}&tech=calvin-washington`, { headers: kent })).json();
  assert.deepEqual(myDay.rows.map((r) => r.full_name), ['Kent Job'], 'Only his own, whatever he asks for');
  assert.deepEqual(myDay.asap.map((r) => r.full_name), ['Rush Job'], 'Urgent jobs with no time');
  assert.equal(myDay.rows[0].quote, undefined, 'No prices for technicians');
  assert.equal(myDay.rows[0].heard_from, undefined);
  const ownerDay = await (await call(`/api/admin/jobs?date=${day}&tech=calvin-washington`, { headers: owner })).json();
  assert.deepEqual(ownerDay.rows.map((r) => r.full_name), ['Calvin Job']);
  assert.equal((await call(`/api/admin/requests/${theirs}`, { headers: kent })).status, 404, 'Not his job');
  assert.equal((await call(`/api/admin/requests/${mine}`, { headers: kent })).status, 200);
  assert.equal((await call('/api/admin/stats', { headers: kent })).status, 403);
  assert.equal((await call('/api/admin/requests', { headers: kent })).status, 403);
  const photo = await call(`/api/admin/requests/${mine}/photos/1`, { headers: kent });
  assert.equal(photo.status, 200);
  assert.equal(photo.headers.get('content-type'), 'image/jpeg');
  assert.equal((await call(`/api/admin/requests/${mine}/photos/2`, { headers: kent })).status, 404);
  assert.equal((await call(`/api/admin/requests/${theirs}/photos/1`, { headers: kent })).status, 404);
  const kPatch = (id, body) => call(`/api/admin/requests/${id}`, { method: 'PATCH', headers: kent, body: JSON.stringify(body) });
  assert.equal((await kPatch(mine, { technicians: ['calvin-washington'] })).status, 403);
  assert.equal((await kPatch(mine, { status: 'new' })).status, 403);
  assert.equal((await kPatch(theirs, { notes: 'x' })).status, 404);
  assert.equal((await kPatch(mine, { notes: 'Arrived 7:20' })).status, 200);
  const finished = await (await kPatch(mine, { status: 'closed' })).json();
  assert.equal(finished.row.status, 'closed', 'He can mark his booked job done');
  assert.equal((await call('/api/admin/team/invites', { method: 'POST', headers: owner, body: JSON.stringify({ email: 'newtech@example.test', role: 'technician' }) })).status, 201, 'Technician is an invitable role');
}

// 16. Damage picker, price book and estimates.
{
  const { createEstimateHandler } = await import('../server/estimate.mjs');
  const { config: estimateConfig } = await import('../netlify/functions/estimate.mjs');
  const { normalizedPayload } = await import('../src/integrations/contactValidation.js');
  assert.deepEqual(estimateConfig.path, ['/api/estimate']);
  const glass = { ...valid, serviceId: 'windshield-replacement', vehicleMake: 'Honda', damagedParts: 'windshield,driver_front', damageType: 'crack', damageSize: 'medium' };
  assert.deepEqual(validateContactRequest(glass), {});
  assert.ok(validateContactRequest({ ...glass, damagedParts: 'roof' }).damagedParts);
  assert.ok(validateContactRequest({ ...glass, damageType: 'dent' }).damageType);
  assert.equal(normalizedPayload({ ...glass, serviceId: 'mobile-detailing' }).damagedParts, '', 'Only for glass services');
  assert.equal(normalizedPayload({ ...glass, damageType: 'shattered' }).damageSize, '', 'No size for shattered glass');

  const db = fakeDb();
  const estimate = createEstimateHandler({ env: { ALLOWED_ORIGINS: origin }, db });
  const ask = async (body) => (await (await estimate(new Request('https://site.test/api/estimate', { method: 'POST', body: JSON.stringify(body) }), '9.9.9.9')).json()).estimate;
  assert.equal(await ask({ serviceId: 'windshield-replacement', damagedParts: 'windshield' }), null, 'No prices yet: no estimate');

  // The owner sets prices in admin.
  const env = { SUPERADMIN_EMAIL: 'price@example.test', ADMIN_PASSWORD: 'price book 12345' };
  const admin = createAdminHandler({ env, db, sendMail: async () => {} });
  const call = (path, init = {}) =>
    admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.2.2.2');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const put = (book) => call('/api/admin/price-book', { method: 'PUT', headers, body: JSON.stringify({ book }) });
  const bad = await (await put({ taxRate: 50, rows: [{ serviceId: 'nope', label: '', low: 'x' }] })).json();
  assert.ok(bad.errors.length >= 3);
  const saved = await put({
    taxRate: '9.45',
    mobileFee: '0',
    rows: [
      { serviceId: 'windshield-replacement', part: 'windshield', label: 'Windshield, OEM-equivalent', low: '260', high: '340' },
      { serviceId: 'windshield-replacement', part: 'windshield', make: 'Tesla', label: 'Windshield (Tesla)', low: '900', high: '1200' },
      { serviceId: 'windshield-replacement', part: 'driver_front', label: 'Door glass', low: '180', high: '' },
    ],
  });
  assert.equal(saved.status, 200);
  const book = (await (await call('/api/admin/price-book', { headers })).json()).book;
  assert.equal(book.rows[0].low, 26000);
  assert.equal(book.rows[2].high, 18000, 'Empty high = same as low');

  const est = await ask({ serviceId: 'windshield-replacement', damagedParts: 'windshield,driver_front', vehicleMake: 'Honda' });
  assert.deepEqual(est.lines.map((l) => l.label), ['Windshield, OEM-equivalent (Windshield)', 'Door glass (Driver front window)']);
  assert.deepEqual(est.total, { low: 26000 + 18000 + Math.round(44000 * 0.0945), high: 34000 + 18000 + Math.round(52000 * 0.0945) });
  assert.equal((await ask({ serviceId: 'windshield-replacement', damagedParts: 'windshield', vehicleMake: 'TESLA' })).lines[0].low, 90000, 'Make-specific line wins');
  assert.equal(await ask({ serviceId: 'windshield-replacement', damagedParts: 'windshield,sunroof' }), null, 'Every part must be priced');

  // A request keeps its damage and the estimate shown; the team email lists both.
  const sent = [];
  const contact = createContactHandler({
    env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' },
    db,
    send: async (_u, o) => {
      sent.push(JSON.parse(o.body));
      return Response.json({ id: 'resend-id' });
    },
    sendCopy: null,
  });
  assert.equal((await contact(contactRequest({ ...glass, email: 'glass@example.test' }))).status, 202);
  const row = db.rows.find((x) => x.email === 'glass@example.test');
  assert.deepEqual(row.damaged_parts, ['windshield', 'driver_front']);
  assert.equal(row.damage_type, 'crack');
  assert.equal(row.vehicle_make, 'Honda');
  assert.equal(row.estimate.total.low, est.total.low);
  assert.match(sent[0].text, /Damage: Windshield, Driver front window · Crack · Smaller than a dollar bill/);
  assert.match(sent[0].text, /Estimate: \$.*estimate shown on the form/);

  // Admin: the damage reads clearly; the quote fills from the price book.
  const shaped = (await (await call(`/api/admin/requests/${row.id}`, { headers })).json()).row;
  assert.equal(shaped.damage_text, 'Windshield, Driver front window · Crack · Smaller than a dollar bill');
  const fill = (await (await call(`/api/admin/requests/${row.id}/estimate`, { headers })).json()).estimate;
  assert.equal(fill.lines.length, 2);
}

// 17. Statuses change by themselves.
{
  const { updateStatuses } = await import('../server/reminders.mjs');
  const db = fakeDb();
  const mails = [];
  const today = centralNow().date;
  const yesterday = addDays(today, -1);
  const add = async (fields, patch) => {
    const id = await db.insertRequest({ requestType: 'appointment', fullName: 'Auto Test', phone: '5045550180', email: 'auto@example.test', serviceId: 'windshield-repair', vehicle: 'x', location: 'x', ...fields });
    await db.updateRequest(id, patch);
    return id;
  };
  const finished = await add({ preferredDate: yesterday, preferredWindow: '0700-1000' }, { status: 'booked', technician_ids: ['calvin-washington'] });
  const missed = await add({ preferredDate: yesterday, preferredWindow: '1000-1300' }, { status: 'contacted' });
  const upcoming = await add({ preferredDate: addDays(today, 3), preferredWindow: '0700-1000' }, { status: 'booked' });
  const oldQuote = await add({ requestType: 'quotation' }, { status: 'contacted', quote_sent_at: new Date(Date.now() - 31 * 864e5).toISOString(), quote: { total_cents: 100 } });
  const freshQuote = await add({ requestType: 'quotation' }, { status: 'contacted', quote_sent_at: new Date(Date.now() - 5 * 864e5).toISOString(), quote: { total_cents: 100 } });
  const result = await updateStatuses({ db, sendMail: async (m) => mails.push(m) });
  assert.deepEqual(result, { done: 1, missed: 1, expired: 1, reviews: 1 });
  const get = (id) => db.rows.find((r) => r.id === id);
  assert.equal(get(finished).status, 'closed');
  assert.ok(get(finished).review_sent_at, 'Review email sent for the finished job');
  assert.match(mails[0].text, /Calvin Washington/);
  assert.match(get(finished).notes, /\[Auto .*\] Marked Done/);
  assert.equal(get(missed).status, 'closed');
  assert.match(get(missed).notes, /without a confirmation/);
  assert.equal(get(upcoming).status, 'booked', 'Future appointments untouched');
  assert.equal(get(oldQuote).status, 'closed');
  assert.equal(get(freshQuote).status, 'contacted', 'Recent quotes untouched');
  assert.deepEqual(await updateStatuses({ db, sendMail: async (m) => mails.push(m) }), { done: 0, missed: 0, expired: 0, reviews: 0 }, 'Runs safely twice');

  // Assigning a technician to a New request moves it to Contacted.
  const env = { SUPERADMIN_EMAIL: 'auto@example.test', ADMIN_PASSWORD: 'automatic status 1' };
  const admin = createAdminHandler({ env, db, sendMail: async () => {} });
  const call = (path, init = {}) => admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.1.1.1');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  const fresh = await add({}, {});
  const assigned = await (await call(`/api/admin/requests/${fresh}`, { method: 'PATCH', headers, body: JSON.stringify({ technicians: ['kentrell-foster'] }) })).json();
  assert.equal(assigned.row.status, 'contacted');
}

// 18. Time no longer available: free it, apologise, customer picks a new time.
{
  const { createQuoteHandler } = await import('../server/quote.mjs');
  const db = fakeDb();
  const mails = [];
  const env = { SUPERADMIN_EMAIL: 'rebook@example.test', ADMIN_PASSWORD: 'rebook password 1', ACTION_TOKEN_SECRET: 'rebook-secret' };
  const admin = createAdminHandler({ env, db, sendMail: async (m) => mails.push(m) });
  const call = (path, init = {}) => admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.2.2.2');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  let day = addDays(centralNow().date, 3);
  while (!dateOpen(day)) day = addDays(day, 1);
  const id = await db.insertRequest({ requestType: 'appointment', fullName: 'Remy Hale', phone: '5045550170', email: 'remy@example.test', serviceId: 'windshield-repair', vehicle: '2019 Ford F-150', location: 'Metairie', preferredDate: day, preferredWindow: '0700-1000' });
  await db.updateRequest(id, { status: 'booked', technician_ids: ['kentrell-foster'], confirmed_slot: `${day}|0700-1000` });
  const post = (body) => call(`/api/admin/requests/${id}/unavailable`, { method: 'POST', headers, body: JSON.stringify(body) });
  assert.equal((await post({ reason: 'nonsense' })).status, 400, 'Known reasons only');
  assert.equal((await post({ reason: 'other' })).status, 400, 'Other needs a written reason');
  const res = await (await post({ reason: 'emergency', note: 'We will prioritize your new time.' })).json();
  assert.equal(res.emailed, 'sent');
  assert.equal(res.row.preferred_window, null, 'The window is freed');
  assert.equal(res.row.status, 'contacted');
  assert.match(mails[0].subject, /move your appointment/);
  assert.match(mails[0].text, /urgent job came up.*We will prioritize your new time\./);
  assert.match(mails[0].html, /Choose a new time/);
  const t = new URL(res.link).searchParams.get('t');

  const quoteApi = createQuoteHandler({ env, db, send: async () => new Response('{}') });
  const q = (path, init) => quoteApi(new Request(`https://site.test${path}`, init));
  const shown = await (await q(`/api/quote?t=${encodeURIComponent(t)}`)).json();
  assert.equal(shown.status, 'open');
  assert.equal(shown.kind, 'rebook');
  assert.match(shown.reason, /urgent job/);
  const booked = await q('/api/quote/book', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t, date: day, window: '1300-1700' }) });
  assert.equal(booked.status, 200);
  const row = db.rows.find((r) => r.id === id);
  assert.equal(row.preferred_window, '1300-1700');
  assert.equal(row.status, 'contacted', 'The team confirms the new time');
  assert.equal((await (await q(`/api/quote?t=${encodeURIComponent(t)}`)).json()).status, 'booked', 'One use');
}

// 19. "Didn't finish" leads: saved after the contact step, completed on send, listed in admin.
{
  const { createLeadHandler } = await import('../server/leads.mjs');
  const { removeOldLeads } = await import('../server/reminders.mjs');
  const db = fakeDb();
  let clock = Date.now();
  const leads = createLeadHandler({ env: { ALLOWED_ORIGINS: origin }, db, now: () => clock });
  const post = (body, from = origin) =>
    leads(new Request('https://backend.test/api/lead', { method: 'POST', headers: { ...(from ? { Origin: from } : {}), 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), '10.9.9.9');
  const contactStep = { fullName: 'Lena Diaz', phone: '504-555-0190', area: 'Kenner', location: '70062', serviceId: 'windshield-replacement', requestType: 'appointment' };
  assert.equal((await post(contactStep, 'https://evil.test')).status, 403, 'Other sites refused');
  assert.equal((await post(contactStep, null)).status, 403, 'No origin refused');
  assert.equal((await post({ ...contactStep, phone: '123' })).status, 422, 'Needs a real phone');
  assert.equal((await post({ ...contactStep, website: 'spam' })).status, 200);
  assert.equal(db.tables.request_leads?.length || 0, 0, 'Spam trap saves nothing');
  const first = await (await post(contactStep)).json();
  assert.ok(first.id && first.key, 'Lead saved, with a key for this browser');
  const lead = () => db.tables.request_leads.find((r) => r.id === first.id);
  assert.equal(lead().location, '70062, Kenner');
  assert.ok(!('key' in lead()) && lead().key_hash, 'Only a hash of the key is stored');
  // Same browser updates its lead; a wrong key starts a new one instead of editing.
  await post({ ...contactStep, id: first.id, key: first.key, phone: '504-555-0191' });
  assert.equal(lead().phone, '504-555-0191');
  assert.equal(db.tables.request_leads.length, 1);
  const other = await (await post({ ...contactStep, id: first.id, key: 'wrong' })).json();
  assert.notEqual(other.id, first.id);
  assert.equal(lead().phone, '504-555-0191', 'A wrong key cannot edit someone else’s lead');

  // Admin: shown only after 10 minutes; dismissable; technicians can't see them.
  const env = { SUPERADMIN_EMAIL: 'leads@example.test', ADMIN_PASSWORD: 'unfinished leads 1' };
  const admin = createAdminHandler({ env, db, now: () => clock, sendMail: async () => {} });
  const call = (path, init = {}) => admin(new Request(`https://site.test${path}`, { ...init, headers: { Origin: 'https://site.test', 'Content-Type': 'application/json', ...(init.headers || {}) } }), '10.3.3.3');
  const login = await call('/api/admin/login', { method: 'POST', body: JSON.stringify({ email: env.SUPERADMIN_EMAIL, password: env.ADMIN_PASSWORD }) });
  const headers = { cookie: login.headers.get('set-cookie').split(';')[0] };
  assert.equal((await call('/api/admin/leads')).status, 401, 'Sign-in required');
  assert.equal((await (await call('/api/admin/leads', { headers })).json()).leads.length, 0, 'Still typing: not listed yet');
  clock += 11 * 60_000;
  const listed = (await (await call('/api/admin/leads', { headers })).json()).leads;
  assert.equal(listed.length, 2);
  assert.ok(!('key_hash' in listed[0]), 'Key hash never leaves the server');
  assert.equal((await call(`/api/admin/leads/${other.id}/dismiss`, { method: 'POST', headers, body: '{}' })).status, 200);
  assert.equal((await (await call('/api/admin/leads', { headers })).json()).leads.length, 1, 'Dismissed lead hidden');

  // Sending the full request completes the lead.
  const contact = createContactHandler({ env: { ALLOWED_ORIGINS: origin, RESEND_API_KEY: 'k', ACTION_TOKEN_SECRET: 'a' }, db, send: async () => Response.json({ id: 'r' }), sendCopy: null });
  assert.equal((await contact(contactRequest({ ...valid, lead: { id: first.id, key: first.key } }))).status, 202);
  assert.ok(lead().completed_at, 'Lead completed by the sent request');
  assert.equal(lead().request_id, db.rows.at(-1).id);
  assert.equal((await (await call('/api/admin/leads', { headers })).json()).leads.length, 0, 'Finished customers leave the list');

  // Leads older than 30 days are removed.
  db.tables.request_leads.push({ id: 'old', created_at: new Date(Date.now() - 31 * 86_400_000).toISOString(), full_name: 'Old', phone: '5045550000', key_hash: 'x' });
  await removeOldLeads({ db });
  assert.ok(!db.tables.request_leads.some((r) => r.id === 'old'));
}

console.log('Backend checks passed: saving requests, durable rate limits, action links, Supabase client, admin accounts, invites, roles, resets, dashboard numbers, search, password changes, vehicle lookups, appointment windows, the booking schedule settings, appointment emails, reminders, the heard-about-us question, technicians, quotations, review requests, quote follow-ups, request links, damage photos, technician accounts, the damage picker, the price book, automatic statuses, moving an appointment that cannot be kept and unfinished-request leads.');
