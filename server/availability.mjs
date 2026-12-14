// Which appointment windows are already held, for the request form's calendar.
//   GET /api/availability?from=2026-12-14&to=2027-01-31
//     -> { schedule: {...}, taken: { "2026-12-15": ["0700-1000"] } }
// The schedule is the owner's booking settings (admin Settings page).
// Returns dates and window ids only: never names, contacts or request details.
import { createDb } from './db.mjs';
import { loadSchedule } from './schedule.mjs';
import {
  addDays,
  centralNow,
  isRealDate,
} from '../src/content/schedule.js';

const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 120;

export function createAvailabilityHandler({ env = process.env, db = createDb(env), now = Date.now } = {}) {
  const origins = new Set(
    [env.URL || '', ...(env.ALLOWED_ORIGINS || '').split(',')].map((s) => s.trim()).filter(Boolean),
  );
  const hits = new Map();
  const limited = (ip) => {
    const t = now();
    const entry = hits.get(ip);
    if (!entry || t - entry.start > WINDOW_MS) {
      if (hits.size > 5000) hits.clear();
      hits.set(ip, { start: t, count: 1 });
      return false;
    }
    entry.count += 1;
    return entry.count > PER_WINDOW;
  };

  return async (request, ip = 'unknown') => {
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    };
    const origin = request.headers.get('origin');
    if (origin && origins.has(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
    }
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    const url = new URL(request.url);
    if (url.pathname !== '/api/availability') return reply(404, { error: 'Not found.' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'GET') return reply(405, { error: 'Method not allowed.' });
    if (limited(ip)) return reply(429, { error: 'Too many requests.' });

    const schedule = await loadSchedule(db);
    const today = centralNow(now()).date;
    const last = addDays(today, schedule.daysAhead);
    const from = url.searchParams.get('from') || today;
    const to = url.searchParams.get('to') || last;
    if (!isRealDate(from) || !isRealDate(to) || from > to)
      return reply(400, { error: 'Give from and to as YYYY-MM-DD.' });
    const start = from < today ? today : from;
    const end = to > last ? last : to;
    // Without a database nothing can be held, so every open window is free.
    if (!db || start > end) return reply(200, { schedule, taken: {}, live: Boolean(db) });
    try {
      const rows = await db.listAppointments({ from: start, to: end, columns: 'preferred_date,preferred_window' });
      const taken = {};
      for (const row of rows) (taken[row.preferred_date] ||= []).push(row.preferred_window);
      return reply(200, { schedule, taken, live: true });
    } catch (error) {
      console.error('[availability] Lookup failed', { errorType: error?.name || 'unknown' });
      return reply(503, { error: 'Availability is unavailable right now.' });
    }
  };
}
