// Quotations: the team sends a price breakdown from admin; the email has a
// private "Book your appointment" link. Opening it shows the quote and the
// booking calendar (src/pages/BookAppointment); picking a time holds it and
// turns the request into an appointment for the team to confirm.
//
//   GET  /api/quote?t=TOKEN        -> the quote and whether it can still be booked
//   POST /api/quote/book {t, date, window}
//
// The link is signed with ACTION_TOKEN_SECRET and lasts 30 days. Sending an
// updated quote replaces the link, so only the newest email can book.
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { createDb } from './db.mjs';
import { loadSchedule } from './schedule.mjs';
import { RESEND_FROM, TEAM_TO } from './contact.mjs';
import { findService } from '../src/content/services.js';
import { isRealDate, windowOpen, windowText, HOLDING_STATUSES } from '../src/content/schedule.js';
import { buildTimeHeldEmail, emailShell, facts, longDay, button, receipt, usd, UNAVAILABLE_REASONS } from './appointmentEmail.mjs';

export const QUOTE_LINK_DAYS = 30;
export const QUOTE_LIMITS = Object.freeze({ items: 20, label: 120, note: 1000, maxCents: 10_000_000 });
const DAY_MS = 86_400_000;

const b64 = (value) => Buffer.from(value).toString('base64url');
const sign = (secret, body) => createHmac('sha256', secret).update(body).digest('base64url');

/** A new version for each sent quote; the link names it, so resending replaces old links. */
export const newQuoteVersion = () => randomBytes(9).toString('base64url');

/** kind 'q' books from a quote; 'r' picks a new time after we had to move an appointment. */
export function createQuoteToken({ secret, id, version, kind = 'q', now = Date.now() }) {
  const body = b64(JSON.stringify({ i: id, v: version, e: now + QUOTE_LINK_DAYS * DAY_MS, ...(kind === 'r' ? { k: 'r' } : {}) }));
  return `${body}.${sign(secret, body)}`;
}

/** { id, version, expired } or null when the token isn't ours. */
export function readQuoteToken({ secret, token, now = Date.now() }) {
  if (!secret || typeof token !== 'string' || token.length > 600) return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = Buffer.from(sign(secret, body));
  const given = Buffer.from(mac);
  if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
  try {
    const { i, v, e, k } = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (typeof i !== 'string' || typeof v !== 'string' || !Number.isFinite(e)) return null;
    return { id: i, version: v, kind: k === 'r' ? 'rebook' : 'quote', expired: now > e };
  } catch {
    return null;
  }
}

export const money = (cents) =>
  new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);

/**
 * Checks a quote from the admin page: items [{ label, amount }] with amount in
 * dollars (a negative amount is a discount). Returns { errors, quote }.
 */
export function checkQuote(raw) {
  const errors = [];
  const input = raw && typeof raw === 'object' ? raw : {};
  const list = Array.isArray(input.items) ? input.items : [];
  if (!list.length) errors.push('Add at least one line to the quote.');
  if (list.length > QUOTE_LIMITS.items) errors.push(`Keep the quote to ${QUOTE_LIMITS.items} lines or fewer.`);
  const items = list.map((item, i) => {
    const label = String(item?.label ?? '').replace(/\s+/g, ' ').trim();
    const amount = Number(String(item?.amount ?? '').replace(/[$,\s]/g, ''));
    const cents = Math.round(amount * 100);
    if (!label) errors.push(`Line ${i + 1}: describe the item.`);
    else if (label.length > QUOTE_LIMITS.label) errors.push(`Line ${i + 1}: keep the description to ${QUOTE_LIMITS.label} characters.`);
    if (String(item?.amount ?? '').trim() === '' || !Number.isFinite(amount) || Math.abs(cents) > QUOTE_LIMITS.maxCents)
      errors.push(`Line ${i + 1}: enter a price, like 350 or 89.99.`);
    return { label, cents: Number.isFinite(cents) ? cents : 0 };
  });
  const totalCents = items.reduce((sum, item) => sum + item.cents, 0);
  if (!errors.length && totalCents < 0) errors.push('The total can’t be below $0.');
  const note = String(input.note ?? '').trim();
  if (note.length > QUOTE_LIMITS.note) errors.push(`Keep the note to ${QUOTE_LIMITS.note} characters.`);
  return { errors, quote: { items, note, total_cents: totalCents } };
}

/** What the booking page needs: no phone, email or team notes. */
function publicQuote(row, status, schedule, kind = 'quote') {
  return {
    status,
    kind,
    ...(kind === 'rebook' ? { reason: UNAVAILABLE_REASONS[row.rebook_reason] ?? row.rebook_reason ?? '' } : {}),
    firstName: String(row.full_name || '').trim().split(/\s+/)[0] || '',
    service: findService(row.service_id)?.name || row.service_id,
    vehicle: row.vehicle,
    items: (row.quote?.items || []).map((item) => ({ label: item.label, amount: money(item.cents) })),
    total: money(row.quote?.total_cents || 0),
    note: row.quote?.note || '',
    sentAt: row.quote?.sent_at || null,
    ...(status === 'booked' && row.preferred_date
      ? { booked: { date: row.preferred_date, window: row.preferred_window, text: `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}` } }
      : {}),
  };
}

export function createQuoteHandler({ env = process.env, db = createDb(env), now = Date.now, send = fetch } = {}) {
  const origins = new Set(
    [env.URL || '', ...(env.ALLOWED_ORIGINS || '').split(',')].map((s) => s.trim()).filter(Boolean),
  );
  const hits = new Map();
  const limited = (ip) => {
    const t = now();
    const entry = hits.get(ip);
    if (!entry || t - entry.start > 600_000) {
      if (hits.size > 5000) hits.clear();
      hits.set(ip, { start: t, count: 1 });
      return false;
    }
    entry.count += 1;
    return entry.count > 60;
  };

  async function tellTeam(row, schedule, adminBase, rebook = false) {
    if (!env.RESEND_API_KEY) return;
    const when = `${longDay(row.preferred_date)}, ${windowText(row.preferred_window, schedule)}`;
    const service = findService(row.service_id)?.name || row.service_id;
    const text = [
      rebook ? `${row.full_name} picked a new time after their appointment was moved.` : `${row.full_name} accepted their quote (${money(row.quote?.total_cents || 0)}) and picked a time.`,
      `When: ${when}`,
      `Service: ${service}`,
      `Vehicle: ${row.vehicle}`,
      `Location: ${row.location}`,
      `Phone: ${row.phone}`,
      'The time is held. Confirm it in the admin page (Confirm & email) to send the customer their confirmation.',
    ].join('\n');
    try {
      const response = await send('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          from: RESEND_FROM,
          to: TEAM_TO,
          reply_to: row.email,
          subject: `${rebook ? 'New time picked' : 'Quote accepted'}: ${row.full_name}, ${when}`,
          text,
          html: emailShell({
            eyebrow: rebook ? 'New time picked' : 'Quote accepted',
            heading: rebook ? `${row.full_name} picked a new time` : `${row.full_name} booked from their quote`,
            intro: 'The time below is held. Confirm it in admin to send the customer their confirmation.',
            body: [
              facts('Appointment', [
                { label: 'When', value: when },
                { label: 'Service', value: service },
                { label: 'Vehicle', value: row.vehicle },
                { label: 'Location', value: row.location },
                { label: 'Phone', value: row.phone, href: `tel:${String(row.phone).replace(/[^\d+]/g, '')}` },
              ]),
              rebook || !row.quote ? '' : receipt({
                kind: 'Accepted quote',
                lines: (row.quote?.items || []).map((it) => ({ label: it.label, amount: usd(it.cents) })),
                total: usd(row.quote?.total_cents || 0),
              }),
            ].join('\n'),
            action: button('Open in admin', `${adminBase}/admin/request/${row.id}`),
            help: false,
            footerPlace: 'New Orleans, LA',
          }),
        }),
      });
      if (!response.ok) throw new Error(`Resend status ${response.status}`);
    } catch (error) {
      console.error('[quote] Team email failed', { errorType: error?.name || 'unknown' });
    }
  }

  // The customer's own receipt that the time is held (never blocks the booking).
  async function tellCustomer(row, schedule, rebook) {
    if (!env.RESEND_API_KEY || !row.email) return;
    try {
      const response = await send('https://api.resend.com/emails', {
        method: 'POST',
        signal: AbortSignal.timeout(10000),
        headers: { Authorization: `Bearer ${env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from: RESEND_FROM, to: [row.email], ...buildTimeHeldEmail({ row, schedule, rebook }) }),
      });
      if (!response.ok) throw new Error(`Resend status ${response.status}`);
    } catch (error) {
      console.error('[quote] Customer email failed', { errorType: error?.name || 'unknown' });
    }
  }

  return async (request, ip = 'unknown') => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'X-Robots-Tag': 'noindex' };
    const origin = request.headers.get('origin');
    if (origin && origins.has(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'GET, POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
      headers.Vary = 'Origin';
    }
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    const url = new URL(request.url);
    const path = url.pathname;
    if (path !== '/api/quote' && path !== '/api/quote/book') return reply(404, { error: 'Not found.' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (limited(ip)) return reply(429, { error: 'Too many requests. Please wait a few minutes.' });
    if (!db) return reply(503, { error: 'Online booking is unavailable right now. Please call us.' });

    let body = {};
    if (path === '/api/quote/book') {
      if (request.method !== 'POST') return reply(405, { error: 'Method not allowed.' });
      body = await request.json().catch(() => ({}));
    } else if (request.method !== 'GET') return reply(405, { error: 'Method not allowed.' });

    const token = readQuoteToken({
      secret: env.ACTION_TOKEN_SECRET,
      token: path === '/api/quote' ? url.searchParams.get('t') : body?.t,
      now: now(),
    });
    if (!token) return reply(404, { status: 'invalid', error: 'This booking link isn’t valid. Please call us.' });
    const [row] = await db.select('requests', { id: `eq.${token.id}` }, { limit: 1 });
    const rebook = token.kind === 'rebook';
    if (!row || (!rebook && !row.quote)) return reply(404, { status: 'invalid', error: 'This booking link isn’t valid. Please call us.' });
    const schedule = await loadSchedule(db);

    // Where this link stands, newest rules first.
    const status = rebook
      ? row.rebook_v !== token.version
        ? 'replaced'
        : row.preferred_window && HOLDING_STATUSES.includes(row.status)
          ? 'booked'
          : token.expired
            ? 'expired'
            : !HOLDING_STATUSES.includes(row.status)
              ? 'closed'
              : 'open'
      : row.quote_accepted_at
      ? 'booked'
      : row.quote.v !== token.version
        ? 'replaced'
        : token.expired
          ? 'expired'
          : !HOLDING_STATUSES.includes(row.status) || row.request_type !== 'quotation'
            ? 'closed'
            : 'open';
    if (path === '/api/quote') return reply(200, publicQuote(row, status, schedule, token.kind));

    const messages = {
      booked: rebook ? 'You’ve already picked a new time. Call us if you need to change it.' : 'You’ve already booked a time for this quote. Call us if you need to change it.',
      replaced: rebook ? 'This link was replaced. Please use the link in our newest email.' : 'We sent you an updated quote. Please use the link in the newest email.',
      expired: 'This booking link has expired. Please call us and we’ll set up your appointment.',
      closed: 'This quote is no longer open for booking. Please call us.',
    };
    if (status !== 'open') return reply(409, { status, error: messages[status] });
    const date = String(body.date || '');
    const windowId = String(body.window || '');
    if (!isRealDate(date) || !windowOpen(date, windowId, now(), schedule))
      return reply(422, { error: 'That time isn’t available. Choose another day or window.', fieldErrors: { preferredWindow: 'Choose an open day and time window.' } });
    let updated;
    try {
      [updated] = rebook
        ? await db.update(
            'requests',
            { id: `eq.${row.id}`, rebook_v: `eq.${token.version}`, preferred_window: 'is.null' },
            { preferred_date: date, preferred_window: windowId, status: 'contacted' },
          )
        : await db.update(
            'requests',
            { id: `eq.${row.id}`, quote_accepted_at: 'is.null' },
            {
              request_type: 'appointment',
              preferred_date: date,
              preferred_window: windowId,
              status: 'new',
              quote_accepted_at: new Date(now()).toISOString(),
            },
          );
    } catch (error) {
      if (error?.status === 409)
        return reply(409, { status: 'taken', error: 'Someone just took that time. Choose another window.', fieldErrors: { preferredWindow: 'Someone just took that time. Choose another window.' } });
      throw error;
    }
    if (!updated) return reply(409, { status: 'booked', error: messages.booked });
    await tellTeam(updated, schedule, String(env.ADMIN_BASE_URL || url.origin).replace(/\/+$/, ''), rebook);
    await tellCustomer(updated, schedule, rebook);
    return reply(200, publicQuote(updated, 'booked', schedule, token.kind));
  };
}
