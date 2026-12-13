// Vehicle lookups for the request form, proxied to NHTSA vPIC (US government,
// free, no key). Going through our own endpoint keeps customer IPs away from the
// third party, limits what can be asked, and lets the CDN cache model lists.
//   GET /api/vehicles/models?make=Honda&year=2021 -> { models: ["Accord", ...] }
//   GET /api/vehicles/vin/1HGCV1F30LA000000      -> { year, make, model, bodyClass, cameraFeatures }
import { FIRST_YEAR, displayMake, isVin, vehicleMakes } from '../src/content/vehicles.js';

const VPIC = 'https://vpic.nhtsa.dot.gov/api/vehicles';
const CACHE_MS = 24 * 60 * 60 * 1000;
const VEHICLE_TYPES = ['car', 'truck', 'multipurpose passenger vehicle (mpv)'];
const WINDOW_MS = 10 * 60 * 1000;
const PER_WINDOW = 60;

// vPIC safety fields that point to a windshield camera or sensor (ADAS calibration).
const CAMERA_FIELDS = {
  ForwardCollisionWarning: 'Forward collision warning',
  LaneDepartureWarning: 'Lane departure warning',
  LaneKeepSystem: 'Lane keeping assist',
  LaneCenteringAssistance: 'Lane centering',
  CIB: 'Automatic emergency braking',
  AdaptiveCruiseControl: 'Adaptive cruise control',
};

export function createVehicleHandler({ env = process.env, fetchImpl = fetch, now = Date.now } = {}) {
  const origins = new Set(
    [env.URL || '', ...(env.ALLOWED_ORIGINS || '').split(',')].map((s) => s.trim()).filter(Boolean),
  );
  const cache = new Map();
  const hits = new Map();

  const reply = (request, status, body, cacheControl = 'no-store', extra = {}) => {
    const headers = {
      'Content-Type': 'application/json',
      'Cache-Control': cacheControl,
      'X-Content-Type-Options': 'nosniff',
      ...extra,
    };
    const origin = request.headers.get('origin');
    if (origin && origins.has(origin)) {
      headers['Access-Control-Allow-Origin'] = origin;
      headers.Vary = 'Origin';
    }
    return new Response(JSON.stringify(body), { status, headers });
  };

  function limited(ip) {
    const t = now();
    const entry = hits.get(ip);
    if (!entry || t - entry.start > WINDOW_MS) {
      hits.set(ip, { start: t, count: 1 });
      if (hits.size > 5000) hits.clear();
      return false;
    }
    entry.count += 1;
    return entry.count > PER_WINDOW;
  }

  async function vpic(path) {
    const hit = cache.get(path);
    if (hit && now() - hit.at < CACHE_MS) return hit.data;
    const response = await fetchImpl(`${VPIC}${path}`, {
      headers: { Accept: 'application/json' },
      signal: AbortSignal.timeout(8000),
    });
    if (!response.ok) throw new Error(`vPIC ${response.status}`);
    const data = await response.json();
    if (cache.size > 2000) cache.clear();
    cache.set(path, { at: now(), data });
    return data;
  }

  return async (request, ip = 'unknown') => {
    const url = new URL(request.url);
    if (request.method === 'OPTIONS') return reply(request, 204, {}, 'no-store', { 'Access-Control-Allow-Methods': 'GET' });
    if (request.method !== 'GET') return reply(request, 405, { error: 'Method not allowed.' });
    if (limited(ip)) return reply(request, 429, { error: 'Too many lookups. Type your vehicle instead.' });

    try {
      if (url.pathname === '/api/vehicles/models') {
        const make = vehicleMakes.find((m) => m === url.searchParams.get('make'));
        const year = Number(url.searchParams.get('year'));
        if (!make || !Number.isInteger(year) || year < FIRST_YEAR || year > new Date(now()).getFullYear() + 1)
          return reply(request, 400, { error: 'Choose a listed make and year.' });
        // Cars, trucks and SUVs only (vPIC also lists motorcycles, buses and trailers).
        const lists = await Promise.all(
          VEHICLE_TYPES.map((type) =>
            vpic(
              `/GetModelsForMakeYear/make/${encodeURIComponent(make)}/modelyear/${year}/vehicletype/${encodeURIComponent(type)}?format=json`,
            ),
          ),
        );
        const rows = lists.flatMap((data) => data.Results || []);
        const models = [...new Set(rows.map((r) => String(r.Model_Name || '').trim()).filter(Boolean))].sort(
          (a, b) => a.localeCompare(b, 'en', { numeric: true }),
        );
        // Model lists rarely change: cache in browsers for a day and on the CDN for a week.
        return reply(request, 200, { models }, 'public, max-age=86400', {
          'Netlify-CDN-Cache-Control': 'public, s-maxage=604800, stale-while-revalidate=86400, durable',
        });
      }

      const vinMatch = url.pathname.match(/^\/api\/vehicles\/vin\/([^/]+)$/);
      if (vinMatch) {
        const vin = decodeURIComponent(vinMatch[1]).trim().toUpperCase();
        if (!isVin(vin)) return reply(request, 400, { error: 'A VIN has 17 letters and numbers (no I, O or Q).' });
        const data = await vpic(`/DecodeVinValues/${vin}?format=json`);
        const r = data.Results?.[0] || {};
        const year = Number(r.ModelYear) || null;
        if (!r.Make || !r.Model)
          return reply(request, 404, { error: 'We could not read this VIN. Check it, or pick your vehicle below.' }, 'private, max-age=3600');
        const cameraFeatures = Object.entries(CAMERA_FIELDS)
          .filter(([field]) => r[field] === 'Standard')
          .map(([, label]) => label);
        return reply(
          request,
          200,
          {
            year,
            make: displayMake(r.Make),
            model: String(r.Model).trim(),
            bodyClass: String(r.BodyClass || '').trim() || null,
            cameraFeatures,
          },
          'private, max-age=3600',
        );
      }

      return reply(request, 404, { error: 'Not found.' });
    } catch (error) {
      console.error('[vehicles] Lookup failed', { errorType: error?.name || 'unknown' });
      return reply(request, 502, { error: 'Vehicle lookup is unavailable. Type your vehicle instead.' });
    }
  };
}
