import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import {
  limits,
  normalizedPayload,
  validateContactRequest,
} from '../src/integrations/contactValidation.js';
import { findService } from '../src/content/services.js';
import { buildCustomerCopyEmail, buildRequestEmail } from './requestEmail.mjs';
import { createGmailCopySender, withCopyTimeout } from './customerCopy.mjs';
import {
  ACTION_COOLDOWN_MS,
  actionResponse,
  createActionToken,
  readActionToken,
  REQUEST_ACTION_PATH,
  requestActions,
} from './requestActions.mjs';
import { completeLead } from './leads.mjs';
import { createDb, createLimiter } from './db.mjs';
import { loadSchedule } from './schedule.mjs';
import { readPhotos, storePhotos } from './photos.mjs';
import { loadPriceBook } from './pricing.mjs';
import { estimateFor } from '../src/content/pricing.js';
import { readParts } from '../src/content/damage.js';

// Up to 4 compressed photos travel with the request; everything else stays under 16 KB.
const MAX_BODY = 1_700_000;
const MAX_FIELDS = 16384;

/** Where new requests and team notices go. */
export const TEAM_TO = ['quotes@totalmobileglass.com', 'amartin@totalmobileglass.com'];

export const RESEND_FROM =
  'Total Mobile Install <amartin@totalmobileinstall.com>';

// No browser bundle imports this file. Credentials and routing stay server-side.
export function createContactHandler({
  env = process.env,
  send = fetch,
  now = Date.now,
  sendCopy = createGmailCopySender(env),
  db = createDb(env),
} = {}) {
  const origins = new Set(
    [env.URL || '', ...(env.ALLOWED_ORIGINS || '').split(',')]
      .map((s) => s.trim())
      .filter(Boolean),
  );
  const { limited } = createLimiter({ db, now });
  // A dedicated secret encrypts action links. RESEND_API_KEY is still accepted so
  // links emailed before ACTION_TOKEN_SECRET was set keep working for their 7 days.
  const tokenSecret = env.ACTION_TOKEN_SECRET || env.RESEND_API_KEY;
  const readToken = (token) => {
    for (const secret of [env.ACTION_TOKEN_SECRET, env.RESEND_API_KEY]) {
      if (!secret) continue;
      const payload = readActionToken({ secret, token, now: now() });
      if (payload) return payload;
    }
    return null;
  };
  async function saveSafely(label, task) {
    if (!db) return null;
    try {
      return await task();
    } catch (error) {
      console.error(`[contact] ${label}`, {
        errorType: error && typeof error.name === 'string' ? error.name : 'unknown',
      });
      return null;
    }
  }
  const actionCooldowns = new Map();
  async function handleAction(request, ip) {
    const unavailable = () =>
      actionResponse(400, {
        title: 'This link is no longer available',
        message: 'Please call our team and we will help with your request.',
      });
    if (!['GET', 'POST'].includes(request.method) || !env.RESEND_API_KEY)
      return unavailable();
    if (await limited(`action:${ip}`, 40)) return unavailable();
    const token =
      request.method === 'GET'
        ? new URL(request.url).searchParams.get('t')
        : new URLSearchParams(await request.text()).get('t');
    const payload = readToken(token);
    // Links emailed before the service rename carry old IDs for up to 7 days.
    const service = findService(payload?.values.serviceId);
    if (!payload || !service) return unavailable();
    const action = requestActions[payload.action];
    const cooldownId = createHash('sha256')
      .update(`${payload.action}:${JSON.stringify(payload.values)}`)
      .digest('hex');
    const cookieName = `tmi_action_${cooldownId.slice(0, 20)}`;
    const cookieUntil = Number(
      request.headers
        .get('cookie')
        ?.match(new RegExp(`(?:^|; )${cookieName}=(\\d+)`))?.[1],
    );
    // Memory covers this server instance; the browser cookie covers other instances.
    const cooldownUntil = Math.min(
      Math.max(actionCooldowns.get(cooldownId) || 0, cookieUntil || 0),
      now() + ACTION_COOLDOWN_MS,
    );
    if (cooldownUntil > now())
      return actionResponse(200, {
        title: action.sent,
        message: action.next,
        cooldown: Math.ceil((cooldownUntil - now()) / 1000),
        token,
        again: action.again,
      });
    if (request.method === 'GET')
      return actionResponse(200, { sending: action.sending, token });
    try {
      const email = buildRequestEmail({
        values: {
          ...payload.values,
          requestType: payload.action,
          message: action.teamMessage,
        },
        service,
        receivedAt: now(),
        schedule: await loadSchedule(db),
      });
      const response = await send('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          // Other server instances cannot send a duplicate inside the same 5-minute window.
          'Idempotency-Key': `tmi-action-${cooldownId}-${Math.floor(now() / ACTION_COOLDOWN_MS)}`,
        },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: TEAM_TO,
          reply_to: payload.values.email,
          ...email,
        }),
      });
      if (!response.ok) throw new Error(`Resend status ${response.status}`);
      if (payload.requestId)
        await saveSafely('Action click could not be saved', () =>
          db.updateRequest(payload.requestId, {
            action_clicked: payload.action,
          }),
        );
      const until = now() + ACTION_COOLDOWN_MS;
      for (const [id, expires] of actionCooldowns)
        if (expires <= now()) actionCooldowns.delete(id);
      if (actionCooldowns.size < 10000) actionCooldowns.set(cooldownId, until);
      const secure =
        new URL(request.url).protocol === 'https:' ? '; Secure' : '';
      return new Response(null, {
        status: 303,
        headers: {
          Location: `${REQUEST_ACTION_PATH}?t=${encodeURIComponent(token)}`,
          'Cache-Control': 'no-store',
          'Referrer-Policy': 'no-referrer',
          'Set-Cookie': `${cookieName}=${until}; Path=${REQUEST_ACTION_PATH}; Max-Age=${ACTION_COOLDOWN_MS / 1000}; HttpOnly; SameSite=Lax${secure}`,
        },
      });
    } catch (error) {
      console.error('[contact] Request action could not be sent', {
        errorType:
          error && typeof error.name === 'string' ? error.name : 'unknown',
      });
      return actionResponse(502, {
        title: 'We could not send that',
        message: 'Please call our team so we can help right away.',
      });
    }
  }
  return async (request, ip = 'unknown') => {
    const origin = request.headers.get('origin');
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      Vary: 'Origin',
      'X-Content-Type-Options': 'nosniff',
    };
    const reply = (status, body) =>
      new Response(JSON.stringify(body), { status, headers });
    const path = new URL(request.url).pathname;
    if (path === '/health' && request.method === 'GET')
      return reply(200, { ok: true });
    if (path === REQUEST_ACTION_PATH) return handleAction(request, ip);
    if (path !== '/api/contact') return reply(404, { accepted: false });
    const requestOrigin = new URL(request.url).origin;
    if (!origin || (origin !== requestOrigin && !origins.has(origin)))
      return reply(403, { accepted: false });
    headers['Access-Control-Allow-Origin'] = origin;
    if (request.method === 'OPTIONS') {
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type, Accept';
      return new Response(null, { status: 204, headers });
    }
    if (request.method !== 'POST') {
      headers.Allow = 'POST, OPTIONS';
      return reply(405, { accepted: false });
    }
    if (await limited(`ip:${ip}`, 20)) {
      headers['Retry-After'] = '900';
      return reply(429, { accepted: false });
    }
    if (!request.headers.get('content-type')?.startsWith('application/json'))
      return reply(415, { accepted: false });
    let payload;
    try {
      const text = await request.text();
      if (Buffer.byteLength(text) > MAX_BODY)
        return reply(413, { accepted: false });
      payload = JSON.parse(text);
    } catch {
      return reply(400, { accepted: false });
    }
    if (
      !payload ||
      Array.isArray(payload) ||
      payload.schemaVersion !== 1 ||
      Object.keys(limits).some(
        (key) => payload[key] != null && typeof payload[key] !== 'string',
      )
    )
      return reply(400, { accepted: false });
    if (payload.website) return reply(422, { accepted: false });
    const { photos: rawPhotos, ...fields } = payload;
    if (Buffer.byteLength(JSON.stringify(fields)) > MAX_FIELDS)
      return reply(413, { accepted: false });
    const photos = readPhotos(rawPhotos);
    if (photos.error)
      return reply(422, { accepted: false, fieldErrors: { photos: photos.error } });
    const values = normalizedPayload(payload);
    // The owner's current booking schedule (admin Settings), or the defaults.
    const schedule = await loadSchedule(db);
    const fieldErrors = validateContactRequest(values, now(), schedule);
    if (values.preferredDate) {
      const today = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'America/Chicago',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date(now()));
      const date = new Date(`${values.preferredDate}T12:00:00Z`);
      if (
        !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== values.preferredDate ||
        values.preferredDate < today
      )
        fieldErrors.preferredDate = 'Choose today or a valid future date.';
    }
    if (Object.keys(fieldErrors).length)
      return reply(422, { accepted: false, fieldErrors });
    if (!env.RESEND_API_KEY) return reply(503, { accepted: false });
    if (
      await limited(
        `email:${createHash('sha256').update(values.email.toLowerCase()).digest('hex')}`,
        5,
      )
    )
      return reply(429, { accepted: false });
    const service = findService(values.serviceId);
    // The same estimate the customer saw (from the owner's price book), kept with the request.
    const estimate = estimateFor(await loadPriceBook(db), {
      serviceId: values.serviceId,
      parts: readParts(values.damagedParts),
      make: values.vehicleMake,
    });
    // Save first: if the email fails, the lead is still in the database for the team.
    // Saving also holds the time window; the database refuses a window already held.
    let savedId = null;
    if (db) {
      try {
        savedId = await db.insertRequest(values, estimate ? { estimate } : {});
      } catch (error) {
        if (error?.status === 409 && values.preferredWindow)
          return reply(409, {
            accepted: false,
            fieldErrors: {
              preferredWindow:
                'Someone just requested that time. Choose another window.',
            },
          });
        console.error('[contact] Request could not be saved', {
          errorType:
            error && typeof error.name === 'string' ? error.name : 'unknown',
        });
      }
    }
    // The customer finished: their "Didn't finish" lead is no longer needed.
    if (savedId) await completeLead(db, payload.lead, savedId);
    // Photos go to private storage once the request has its id.
    if (savedId && photos.list.length) {
      const paths = await storePhotos(db, savedId, photos.list);
      if (paths.length)
        await saveSafely('Photo list could not be saved', () =>
          db.updateRequest(savedId, { photos: paths }),
        );
    }
    const savedReply = () =>
      reply(202, { accepted: true, requestId: savedId, copySent: false });
    const email = buildRequestEmail({
      values,
      service,
      receivedAt: now(),
      schedule,
      photoCount: photos.list.length,
      estimate,
      // Straight to the request in admin, when it was saved.
      adminUrl: savedId ? `${String(env.ADMIN_BASE_URL || requestOrigin).replace(/\/+$/, '')}/admin/request/${savedId}` : '',
    });
    // Stable for identical submissions within a 15-minute window; provider deduplicates retries.
    const idempotencyKey = createHash('sha256')
      .update(JSON.stringify(values) + Math.floor(now() / 900000))
      .digest('hex');
    try {
      const response = await send('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': `tmi-${idempotencyKey}`,
        },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: TEAM_TO,
          reply_to: values.email,
          ...email,
          // The customer's photos, so the team can see the damage from the email.
          ...(photos.list.length
            ? {
                attachments: photos.list.map((photo, i) => ({
                  filename: `photo-${i + 1}.${photo.ext}`,
                  content: photo.bytes.toString('base64'),
                })),
              }
            : {}),
        }),
      });
      const result = await response.json().catch(() => null);
      if (!response.ok) {
        console.error('[contact] Resend rejected the email request', {
          status: response.status,
          errorType:
            typeof result?.name === 'string'
              ? result.name
              : typeof result?.code === 'string'
                ? result.code
                : 'unknown',
        });
        return savedId ? savedReply() : reply(502, { accepted: false });
      }
      if (typeof result?.id !== 'string' || !result.id) {
        console.error('[contact] Resend returned no email ID', {
          status: response.status,
        });
        return savedId ? savedReply() : reply(502, { accepted: false });
      }
      if (savedId)
        await saveSafely('Email status could not be saved', () =>
          db.updateRequest(savedId, { email_sent: true }),
        );
      // The team already has the request, so a failed customer copy never fails the booking.
      let copySent = false;
      if (sendCopy && !(await limited(`copy:${idempotencyKey}`, 1))) {
        try {
          await withCopyTimeout(
            Promise.resolve(
              sendCopy({
                to: values.email,
                ...buildCustomerCopyEmail({
                  values,
                  service,
                  schedule,
                  estimate,
                  actionLinks: Object.fromEntries(
                    Object.keys(requestActions).map((action) => [
                      action,
                      `${env.ACTION_BASE_URL || requestOrigin}${REQUEST_ACTION_PATH}?t=${createActionToken(
                        {
                          secret: tokenSecret,
                          action,
                          values,
                          now: now(),
                          requestId: savedId,
                        },
                      )}`,
                    ]),
                  ),
                }),
              }),
            ),
          );
          copySent = true;
        } catch (error) {
          console.error('[contact] Customer copy could not be sent', {
            errorType:
              error && typeof error.code === 'string' ? error.code : 'unknown',
          });
        }
      }
      return reply(202, {
        accepted: true,
        requestId: savedId || result.id,
        copySent,
      });
    } catch (error) {
      console.error('[contact] Resend request could not be completed', {
        errorType:
          error && typeof error.name === 'string' ? error.name : 'unknown',
      });
      return savedId ? savedReply() : reply(502, { accepted: false });
    }
  };
}

export async function startContactServer(env = process.env) {
  const contact = createContactHandler({
    env: {
      ACTION_BASE_URL: `http://localhost:${env.PORT || 3001}`,
      ...env,
    },
  });
  // Local only: also serve the admin page, vehicle lookups and availability (separate Netlify Functions in production).
  // The website runs on the Vite dev server locally (npm run dev:all, port 5173),
  // so quote booking links must point there, not at this API server.
  const siteUrl = String(env.LOCAL_SITE_URL || 'http://localhost:5173').replace(/\/+$/, '');
  const { createAdminHandler } = await import('./admin.mjs');
  const admin = createAdminHandler({ env: { QUOTE_BASE_URL: siteUrl, ...env } });
  const { createVehicleHandler } = await import('./vehicles.mjs');
  const vehicles = createVehicleHandler({ env });
  const { createAvailabilityHandler } = await import('./availability.mjs');
  const availability = createAvailabilityHandler({ env });
  const { createQuoteHandler } = await import('./quote.mjs');
  const quote = createQuoteHandler({ env });
  const { createEstimateHandler } = await import('./estimate.mjs');
  const estimates = createEstimateHandler({ env });
  const { createLeadHandler } = await import('./leads.mjs');
  const leads = createLeadHandler({ env });
  const handle = (request, ip) => {
    const url = new URL(request.url);
    const path = url.pathname;
    // A booking link that points at this server: send it on to the website page.
    if (path === '/book-appointment')
      return new Response(null, { status: 302, headers: { Location: `${siteUrl}/book-appointment${url.search}` } });
    if (path.startsWith('/api/vehicles/')) return vehicles(request, ip);
    if (path === '/api/availability') return availability(request, ip);
    if (path === '/api/quote' || path === '/api/quote/book') return quote(request, ip);
    if (path === '/api/estimate') return estimates(request, ip);
    if (path === '/api/lead') return leads(request, ip);
    return path === '/admin' || path.startsWith('/admin/') || path.startsWith('/api/admin/')
      ? admin(request, ip)
      : contact(request, ip);
  };
  const server = createServer(async (req, res) => {
    // Use the address the browser used, so the admin page's same-origin check matches.
    const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
    const url = new URL(req.url, `http://${host}`);
    // Local only: the photos, icon and fonts the admin page uses (Netlify serves these in production).
    const asset = url.pathname.match(/^\/((?:images\/(?:brand|services)|fonts\/admin)\/[\w.-]+\.(webp|png|woff2))$/);
    if (asset && req.method === 'GET') {
      try {
        const file = await readFile(new URL(`../public/${asset[1]}`, import.meta.url));
        const type = { webp: 'image/webp', png: 'image/png', woff2: 'font/woff2' }[asset[2]];
        res.writeHead(200, { 'Content-Type': type, 'Cache-Control': 'no-cache' });
        res.end(file);
      } catch {
        res.writeHead(404);
        res.end();
      }
      return;
    }
    try {
      let bytes = 0;
      const chunks = [];
      for await (const chunk of req) {
        bytes += chunk.length;
        if (bytes > MAX_BODY) {
          res.writeHead(413, { 'Content-Type': 'application/json' });
          res.end('{"accepted":false}');
          return;
        }
        chunks.push(chunk);
      }
      const request = new Request(url, {
        method: req.method,
        headers: req.headers,
        ...(['GET', 'HEAD'].includes(req.method)
          ? {}
          : { body: Buffer.concat(chunks) }),
      });
      const response = await handle(request, req.socket.remoteAddress);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      // Bytes, not text: request photos are images.
      res.end(Buffer.from(await response.arrayBuffer()));
    } catch {
      res.writeHead(400, { 'Content-Type': 'application/json' });
      res.end('{"accepted":false}');
    }
  });
  server.requestTimeout = 20000;
  server.headersTimeout = 15000;
  server.listen(Number(env.PORT || 3001), '0.0.0.0');
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  startContactServer();
