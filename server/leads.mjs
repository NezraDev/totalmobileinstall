// Unfinished requests ("Didn't finish"). The request form saves the customer's
// name, phone and location as soon as they complete the contact step, so the team
// can call back if they leave before sending. Sending the full request marks the
// lead completed; the admin lists the rest (server/admin.mjs).
//
//   POST /api/lead   { id?, key?, fullName, phone, area, location, serviceId, requestType, website }
//                    -> { id, key }  (key lets the same browser update its own lead)
//
// Same protections as the request form: same-site origin only, rate limited,
// spam trap, validated, small bodies only. Leads live in request_leads, never in requests.
import { createHash, randomBytes } from 'node:crypto';
import { createDb, createLimiter } from './db.mjs';
import { findService } from '../src/content/services.js';
import { requestTypes } from '../src/integrations/contactValidation.js';

export const LEAD_SHOW_AFTER_MINUTES = 10;
export const LEAD_KEEP_DAYS = 30;
const MAX_BODY = 4096;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hashKey = (key) => createHash('sha256').update(`tmi-lead:${key}`).digest('hex');
const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);

/** Checks the contact step. Returns { errors, lead }. */
export function checkLead(raw = {}) {
  const lead = {
    full_name: clean(raw.fullName, 100),
    phone: clean(raw.phone, 30),
    location: [clean(raw.location, 200), clean(raw.area, 80)].filter(Boolean).join(', ').slice(0, 240),
    service_id: findService(clean(raw.serviceId, 80))?.id || null,
    request_type: requestTypes[raw.requestType] ? raw.requestType : null,
  };
  const errors = [];
  if (!lead.full_name) errors.push('name');
  if (lead.phone.replace(/\D/g, '').length < 10) errors.push('phone');
  return { errors, lead };
}

/** Marks a lead finished once its full request is saved. Never throws. */
export async function completeLead(db, lead, requestId) {
  if (!db || !lead || !UUID.test(String(lead.id || '')) || typeof lead.key !== 'string' || lead.key.length > 100) return;
  try {
    await db.update(
      'request_leads',
      { id: `eq.${lead.id}`, key_hash: `eq.${hashKey(lead.key)}` },
      { completed_at: new Date().toISOString(), request_id: requestId || null },
    );
  } catch (error) {
    console.error('[leads] Lead could not be completed', { errorType: error?.name || 'unknown' });
  }
}

export function createLeadHandler({ env = process.env, db = createDb(env), now = Date.now } = {}) {
  const origins = new Set(
    [env.URL || '', ...(env.ALLOWED_ORIGINS || '').split(',')].map((s) => s.trim()).filter(Boolean),
  );
  const { limited } = createLimiter({ db, now });
  return async (request, ip = 'unknown') => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', Vary: 'Origin', 'X-Content-Type-Options': 'nosniff' };
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    const url = new URL(request.url);
    if (url.pathname !== '/api/lead') return reply(404, { ok: false });
    const origin = request.headers.get('origin');
    if (!origin || (origin !== url.origin && !origins.has(origin))) return reply(403, { ok: false });
    headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept';
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') return reply(405, { ok: false });
    if (!request.headers.get('content-type')?.startsWith('application/json')) return reply(415, { ok: false });
    if (await limited(`lead:${ip}`, 30)) return reply(429, { ok: false });
    let body;
    try {
      const text = await request.text();
      if (Buffer.byteLength(text) > MAX_BODY) return reply(413, { ok: false });
      body = JSON.parse(text);
    } catch {
      return reply(400, { ok: false });
    }
    if (!body || typeof body !== 'object') return reply(400, { ok: false });
    // Spam trap: pretend it worked.
    if (clean(body.website, 200)) return reply(200, { ok: true });
    const { errors, lead } = checkLead(body);
    if (errors.length) return reply(422, { ok: false });
    if (!db) return reply(200, { ok: true });
    const stamp = new Date(now()).toISOString();
    try {
      // The same browser updates its own lead (it holds the key); anyone else starts a new one.
      if (UUID.test(String(body.id || '')) && typeof body.key === 'string' && body.key.length <= 100) {
        const [row] = await db.update(
          'request_leads',
          { id: `eq.${body.id}`, key_hash: `eq.${hashKey(body.key)}`, completed_at: 'is.null' },
          { ...lead, updated_at: stamp },
        );
        if (row) return reply(200, { ok: true, id: row.id, key: body.key });
      }
      const key = randomBytes(18).toString('base64url');
      const row = await db.insert('request_leads', { ...lead, key_hash: hashKey(key), created_at: stamp, updated_at: stamp });
      return reply(200, { ok: true, id: row?.id || null, key: row?.id ? key : null });
    } catch (error) {
      console.error('[leads] Lead could not be saved', { errorType: error?.name || 'unknown' });
      return reply(200, { ok: true });
    }
  };
}
