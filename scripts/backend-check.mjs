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

const origin = 'https://website.test';
const valid = {
  schemaVersion: 1,
  fullName: 'Test Customer',
  phone: '5045550100',
  email: 'customer@example.test',
  serviceId: 'windshield-replacement',
  requestType: 'appointment',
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

function fakeDb({ failInsert = false, failRate = false } = {}) {
  const rows = [];
  const hits = new Map();
  return {
    rows,
    hits,
    async insertRequest(values) {
      if (failInsert) throw new Error('down');
      const id = `00000000-0000-4000-8000-${String(rows.length + 1).padStart(12, '0')}`;
      rows.push({ id, created_at: new Date().toISOString(), status: 'new', email_sent: false, ...values, service_id: values.serviceId, request_type: values.requestType, full_name: values.fullName });
      return id;
    },
    async updateRequest(id, patch) {
      const row = rows.find((r) => r.id === id);
      if (!row) return null;
      Object.assign(row, patch);
      return row;
    },
    async listRequests({ status }) {
      const list = rows.filter((r) => !status || r.status === status);
      return { rows: list, total: list.length };
    },
    async hitRate(key) {
      if (failRate) throw new Error('down');
      hits.set(key, (hits.get(key) || 0) + 1);
      return hits.get(key);
    },
  };
}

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

// 7. Admin: password hashing, sign-in, listing, updating, and protection.
{
  assert.deepEqual(adminConfig.path, ['/admin', '/api/admin/*']);
  const hash = hashAdminPassword('correct horse battery');
  assert.equal(verifyAdminPassword('correct horse battery', hash), true);
  assert.equal(verifyAdminPassword('wrong', hash), false);
  assert.equal(verifyAdminPassword('x', ''), false);

  const db = fakeDb();
  await db.insertRequest({ ...valid, requestType: 'urgent' });
  const admin = createAdminHandler({ env: { ADMIN_PASSWORD_HASH: hash }, db });
  const site = 'https://site.test';
  const call = (path, { method = 'GET', body, cookie, from = site } = {}) =>
    admin(
      new Request(`${site}${path}`, {
        method,
        headers: { Origin: from, 'Content-Type': 'application/json', ...(cookie ? { cookie } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      }),
      '1.2.3.4',
    );

  const page = await call('/admin');
  assert.equal(page.status, 200);
  assert.match(page.headers.get('x-robots-tag'), /noindex/);
  assert.match(page.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  assert.equal((await call('/api/admin/requests')).status, 401);
  assert.equal((await call('/api/admin/login', { method: 'POST', body: { password: 'nope' } })).status, 401);
  assert.equal(
    (await call('/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' }, from: 'https://evil.test' })).status,
    403,
  );
  const login = await call('/api/admin/login', { method: 'POST', body: { password: 'correct horse battery' } });
  assert.equal(login.status, 200);
  const setCookie = login.headers.get('set-cookie');
  assert.match(setCookie, /HttpOnly; SameSite=Strict; Secure/);
  const cookie = setCookie.split(';')[0];

  const list = await (await call('/api/admin/requests', { cookie })).json();
  assert.equal(list.rows.length, 1);
  assert.equal(list.rows[0].service_name, 'Windshield Replacement');
  assert.match(list.rows[0].request_type_label, /Urgent/);

  const id = db.rows[0].id;
  const patch = (body, from) => call(`/api/admin/requests/${id}`, { method: 'PATCH', body, cookie, from });
  assert.equal((await patch({ status: 'booked', notes: 'Tue 9am' })).status, 200);
  assert.equal(db.rows[0].status, 'booked');
  assert.equal(db.rows[0].notes, 'Tue 9am');
  assert.equal((await patch({ status: 'deleted' })).status, 400);
  assert.equal((await patch({ status: 'closed' }, 'https://evil.test')).status, 403);
  assert.equal((await call('/api/admin/requests/not-a-uuid', { method: 'PATCH', body: { status: 'new' }, cookie })).status, 400);
  assert.equal((await call('/api/admin/requests', { cookie: 'tmi_admin=9999999999999.forged' })).status, 401);

  const expired = createAdminHandler({ env: { ADMIN_PASSWORD_HASH: hash }, db, now: () => Date.now() + 13 * 3600 * 1000 });
  assert.equal((await expired(new Request(`${site}/api/admin/requests`, { headers: { cookie } }))).status, 401, 'Sessions expire after 12 hours');

  const unset = createAdminHandler({ env: {}, db: null });
  assert.equal((await unset(new Request(`${site}/api/admin/requests`))).status, 503);

  const limitedAdmin = createAdminHandler({ env: { ADMIN_PASSWORD_HASH: hash }, db: fakeDb() });
  let status;
  for (let i = 0; i < 11; i++)
    status = (await limitedAdmin(
      new Request(`${site}/api/admin/login`, { method: 'POST', headers: { Origin: site }, body: '{"password":"x"}' }),
      '5.6.7.8',
    )).status;
  assert.equal(status, 429, 'Password guessing is rate limited');
}

console.log('Backend checks passed: saving requests, durable rate limits, action links, Supabase client and admin.');
