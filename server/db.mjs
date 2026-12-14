import { createHash } from 'node:crypto';
import { HOLDING_STATUSES } from '../src/content/schedule.js';

/**
 * Tiny Supabase (PostgREST) client for server code only. Uses the service role key,
 * which must never reach the browser. Returns null when Supabase is not configured,
 * so local development and the tests keep working without a database.
 */
export const SEARCH_COLUMNS = ['full_name', 'email', 'phone', 'vehicle', 'location'];
/** Keeps only safe characters for a PostgREST ilike search (no commas, quotes or brackets). */
export const cleanSearch = (value) =>
  String(value || '')
    .replace(/[^\p{L}\p{N} @.+\-]/gu, '')
    .trim()
    .slice(0, 60);
export const REQUEST_STATUSES = ['new', 'contacted', 'booked', 'closed', 'spam'];

export function createDb(env = process.env, request = fetch) {
  const url = (env.SUPABASE_URL || '').trim().replace(/\/+$/, '');
  const key = (env.SUPABASE_SERVICE_ROLE_KEY || '').trim();
  if (!url || !key) return null;

  async function call(path, { method = 'GET', body, prefer, query } = {}) {
    const target = new URL(`${url}/rest/v1/${path}`);
    for (const [name, value] of Object.entries(query || {}))
      target.searchParams.set(name, value);
    const response = await request(target.href, {
      method,
      signal: AbortSignal.timeout(5000),
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
        ...(prefer ? { Prefer: prefer } : {}),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    });
    if (!response.ok) {
      const error = new Error(`Supabase status ${response.status}`);
      // 409 = a unique rule refused the row (for example a time window already held).
      error.status = response.status;
      throw error;
    }
    const text = await response.text();
    return {
      data: text ? JSON.parse(text) : null,
      range: response.headers.get('content-range'),
    };
  }

  // Private file storage (Supabase Storage) for request photos.
  const storageUrl = (bucket, path, read = false) =>
    `${url}/storage/v1/object/${read ? 'authenticated/' : ''}${bucket}/${path.split('/').map(encodeURIComponent).join('/')}`;

  return {
    async uploadPhoto(path, bytes, type, bucket = 'request-photos') {
      const response = await request(storageUrl(bucket, path), {
        method: 'POST',
        signal: AbortSignal.timeout(15000),
        headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': type, 'x-upsert': 'true', 'Cache-Control': '3600' },
        body: bytes,
      });
      if (!response.ok) throw Object.assign(new Error(`Supabase storage status ${response.status}`), { status: response.status });
    },
    /** { bytes, type } or null when the file isn't there. */
    async downloadPhoto(path, bucket = 'request-photos') {
      const response = await request(storageUrl(bucket, path, true), {
        signal: AbortSignal.timeout(15000),
        headers: { apikey: key, Authorization: `Bearer ${key}` },
      });
      if (response.status === 404 || response.status === 400) return null;
      if (!response.ok) throw Object.assign(new Error(`Supabase storage status ${response.status}`), { status: response.status });
      return { bytes: Buffer.from(await response.arrayBuffer()), type: response.headers.get('content-type') || 'image/webp' };
    },
    // Generic table helpers. Filters use PostgREST syntax, e.g. { email: 'eq.a@b.c' }.
    async select(table, filters = {}, { order, limit } = {}) {
      const query = { select: '*', ...filters };
      if (order) query.order = order;
      if (limit) query.limit = String(limit);
      return (await call(table, { query })).data || [];
    },
    async insert(table, row, { upsertOn } = {}) {
      const { data } = await call(table, {
        method: 'POST',
        prefer: upsertOn
          ? 'return=representation,resolution=merge-duplicates'
          : 'return=representation',
        query: upsertOn ? { on_conflict: upsertOn } : {},
        body: row,
      });
      return data?.[0] || null;
    },
    async update(table, filters, patch) {
      const { data } = await call(table, {
        method: 'PATCH',
        prefer: 'return=representation',
        query: filters,
        body: patch,
      });
      return data || [];
    },
    async remove(table, filters) {
      const { data } = await call(table, {
        method: 'DELETE',
        prefer: 'return=representation',
        query: filters,
      });
      return data || [];
    },

    /** Saves a validated request and returns its id. */
    async insertRequest(values, extra = {}) {
      const { data } = await call('requests', {
        method: 'POST',
        prefer: 'return=representation',
        query: { select: 'id' },
        body: {
          request_type: values.requestType,
          full_name: values.fullName,
          phone: values.phone,
          email: values.email,
          service_id: values.serviceId,
          vehicle: values.vehicle,
          location: values.location,
          preferred_date: values.preferredDate || null,
          preferred_window: values.preferredWindow || null,
          message: values.message || null,
          heard_from: values.heardFrom || null,
          heard_from_detail: values.heardFromDetail || null,
          damaged_parts: values.damagedParts ? values.damagedParts.split(',') : [],
          damage_type: values.damageType || null,
          damage_size: values.damageSize || null,
          vehicle_make: values.vehicleMake || null,
          vin_number: values.vinNumber || null,
          plate_number: values.plateNumber || null,
          camera_features: values.cameraFeatures || null,
          ...extra,
        },
      });
      const id = data?.[0]?.id;
      if (typeof id !== 'string') throw new Error('Supabase returned no id');
      return id;
    },

    /** Requests holding a time window between two dates (inclusive), oldest first. */
    async listAppointments({ from, to, columns = '*' }) {
      const { data } = await call('requests', {
        query: {
          select: columns,
          and: `(preferred_date.gte.${from},preferred_date.lte.${to})`,
          preferred_window: 'not.is.null',
          status: `in.(${HOLDING_STATUSES.join(',')})`,
          order: 'preferred_date.asc,preferred_window.asc',
          limit: '1000',
        },
      });
      return data || [];
    },

    async updateRequest(id, patch) {
      const { data } = await call('requests', {
        method: 'PATCH',
        prefer: 'return=representation',
        query: { id: `eq.${id}` },
        body: patch,
      });
      return data?.[0] || null;
    },

    async listRequests({ status, search, limit = 50, offset = 0 } = {}) {
      const query = {
        select: '*',
        order: 'created_at.desc',
        limit: String(limit),
        offset: String(offset),
      };
      if (status) query.status = `eq.${status}`;
      const term = cleanSearch(search);
      if (term)
        query.or = `(${SEARCH_COLUMNS.map((c) => `${c}.ilike."*${term}*"`).join(',')})`;
      const { data, range } = await call('requests', {
        query,
        prefer: 'count=exact',
      });
      const total = Number(range?.split('/')[1]);
      return {
        rows: data || [],
        total: Number.isFinite(total) ? total : null,
      };
    },

    /** Number of rows matching the filters, without fetching them. */
    async count(table, filters = {}) {
      const { range } = await call(table, {
        query: { select: 'id', limit: '1', ...filters },
        prefer: 'count=exact',
      });
      const total = Number(range?.split('/')[1]);
      return Number.isFinite(total) ? total : 0;
    },

    /** Records one hit and returns how many hits this key had inside the window. */
    async hitRate(key, windowSeconds) {
      const { data } = await call('rpc/hit_rate', {
        method: 'POST',
        body: { p_key: key, p_window_seconds: windowSeconds },
      });
      const count = Number(data);
      if (!Number.isFinite(count)) throw new Error('Bad rate count');
      return count;
    },
  };
}

/**
 * Rate limiter: counts in the database when it is available, so limits hold across
 * serverless instances and cold starts. Falls back to memory if the database is
 * missing or fails, which keeps the form working.
 */
export function createLimiter({ db, now = Date.now, windowMs = 15 * 60 * 1000 }) {
  const attempts = new Map();
  function memory(key, maximum) {
    const time = now();
    for (const [id, item] of attempts)
      if (item.until <= time) attempts.delete(id);
    if (!attempts.has(key)) {
      if (attempts.size >= 10000) return true;
      attempts.set(key, { count: 0, until: time + windowMs });
    }
    return ++attempts.get(key).count > maximum;
  }
  return {
    memory,
    async limited(key, maximum) {
      // Memory still counts, so a burst on one instance is stopped even if the database is slow.
      const local = memory(key, maximum);
      if (!db) return local;
      try {
        // Keys hold IPs and email hashes: store only a hash in the database.
        const stored = createHash('sha256').update(`tmi-rate:${key}`).digest('hex');
        return (await db.hitRate(stored, Math.round(windowMs / 1000))) > maximum;
      } catch (error) {
        console.error('[db] Rate limit fell back to memory', {
          errorType: error?.name || 'unknown',
        });
        return local;
      }
    },
  };
}
