// The price estimate on the request form:
//   POST /api/estimate { serviceId, damagedParts: "windshield,driver_front", vehicleMake }
//   -> { estimate: { lines, subtotal, tax, total } } or { estimate: null }
// Returns only the matching lines, never the whole price book.
import { createDb } from './db.mjs';
import { loadPriceBook } from './pricing.mjs';
import { estimateFor } from '../src/content/pricing.js';
import { readParts } from '../src/content/damage.js';

export function createEstimateHandler({ env = process.env, db = createDb(env), now = Date.now } = {}) {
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
    return entry.count > 120;
  };
  return async (request, ip = 'unknown') => {
    const headers = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' };
    const origin = request.headers.get('origin');
    if (origin && origins.has(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers['Access-Control-Allow-Methods'] = 'POST, OPTIONS';
      headers['Access-Control-Allow-Headers'] = 'Content-Type';
      headers.Vary = 'Origin';
    }
    const reply = (status, body) => new Response(JSON.stringify(body), { status, headers });
    if (new URL(request.url).pathname !== '/api/estimate') return reply(404, { error: 'Not found.' });
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers });
    if (request.method !== 'POST') return reply(405, { error: 'Method not allowed.' });
    if (limited(ip)) return reply(429, { error: 'Too many requests.' });
    const text = await request.text();
    if (text.length > 2000) return reply(413, { error: 'Too large.' });
    let body;
    try {
      body = JSON.parse(text);
    } catch {
      return reply(400, { error: 'Send JSON.' });
    }
    const book = await loadPriceBook(db);
    const estimate = estimateFor(book, {
      serviceId: String(body?.serviceId || ''),
      parts: readParts(body?.damagedParts),
      make: String(body?.vehicleMake || '').slice(0, 60),
    });
    return reply(200, { estimate });
  };
}
