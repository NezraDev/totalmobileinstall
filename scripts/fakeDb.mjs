// In-memory stand-in for server/db.mjs, used by tests. Supports eq. and is.null filters.
import { HOLDING_STATUSES } from '../src/content/schedule.js';

let clock = 0;
// Mirrors the requests_window_held_idx unique index in supabase/schema.sql.
const holds = (r) => r.preferred_window && HOLDING_STATUSES.includes(r.status);
const conflict = () => Object.assign(new Error('Supabase status 409'), { status: 409 });
export function fakeDb({ failInsert = false, failRate = false } = {}) {
  const tables = {};
  const hits = new Map();
  const table = (name) => (tables[name] ||= []);
  const defaults = {
    requests: { status: 'new', email_sent: false },
    admin_users: { role: 'viewer', permissions: [], active: true },
    admin_invites: { revoked: false, used_at: null },
    admin_otps: { attempts: 0, used_at: null, payload: {} },
  };
  // and=(col.gte.x,col.lte.y): only gte/lte/gt/lt, as the app uses them.
  const rangeOk = (row, list) =>
    list.slice(1, -1).split(',').every((part) => {
      const [col, op, ...rest] = part.split('.');
      const value = rest.join('.'), have = row[col];
      if (have == null) return false;
      return { gte: have >= value, lte: have <= value, gt: have > value, lt: have < value }[op] ?? false;
    });
  const matches = (row, filters) =>
    Object.entries(filters).every(([col, rule]) =>
      col === 'and'
        ? rangeOk(row, rule)
        : rule === 'is.null'
        ? row[col] == null
        : rule === 'not.is.null'
          ? row[col] != null
          : rule.startsWith('cs.{')
            ? Array.isArray(row[col]) && rule.slice(4, -1).split(',').every((v) => row[col].includes(v))
            : rule.startsWith('lt.')
            ? row[col] != null && String(row[col]) < rule.slice(3)
            : rule.startsWith('neq.')
          ? String(row[col]) !== rule.slice(4)
          : String(row[col]) === rule.slice(3),
    );
  const files = new Map();
  const db = {
    tables,
    files,
    async uploadPhoto(path, bytes, type) {
      files.set(path, { bytes: Buffer.from(bytes), type });
    },
    async downloadPhoto(path) {
      return files.get(path) || null;
    },
    hits,
    get rows() {
      return table('requests');
    },
    async select(name, filters = {}, { order, limit } = {}) {
      let rows = table(name).filter((r) => matches(r, filters));
      if (order) {
        const [col, dir] = order.split('.');
        rows = [...rows].sort((a, b) => (a[col] > b[col] ? 1 : -1) * (dir === 'desc' ? -1 : 1));
      }
      return structuredClone(limit ? rows.slice(0, limit) : rows);
    },
    async insert(name, row, { upsertOn } = {}) {
      const existing = upsertOn && table(name).find((r) => r[upsertOn] === row[upsertOn]);
      if (existing) return structuredClone(Object.assign(existing, row));
      if (name === 'admin_users' && table(name).some((r) => r.email === row.email))
        throw new Error('duplicate');
      const n = ++clock;
      const created = {
        id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        created_at: new Date(Date.now() + n).toISOString(),
        ...structuredClone(defaults[name] || {}),
        ...structuredClone(row),
      };
      if (name === 'requests' && holds(created) && table(name).some((r) => holds(r) && r.preferred_date === created.preferred_date && r.preferred_window === created.preferred_window))
        throw conflict();
      table(name).push(created);
      return structuredClone(created);
    },
    async update(name, filters, patch) {
      const rows = table(name).filter((r) => matches(r, filters));
      if (name === 'requests')
        for (const r of rows) {
          const next = { ...r, ...patch };
          if (holds(next) && table(name).some((o) => o !== r && holds(o) && o.preferred_date === next.preferred_date && o.preferred_window === next.preferred_window))
            throw conflict();
        }
      rows.forEach((r) => Object.assign(r, structuredClone(patch)));
      return structuredClone(rows);
    },
    async remove(name, filters) {
      const removed = table(name).filter((r) => matches(r, filters));
      tables[name] = table(name).filter((r) => !removed.includes(r));
      return removed;
    },
    async insertRequest(values, extra = {}) {
      if (failInsert) throw new Error('down');
      return (
        await db.insert('requests', {
          request_type: values.requestType,
          full_name: values.fullName,
          phone: values.phone,
          email: values.email,
          service_id: values.serviceId,
          vehicle: values.vehicle,
          location: values.location,
          preferred_date: values.preferredDate || null,
          preferred_window: values.preferredWindow || null,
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
        })
      ).id;
    },
    async updateRequest(id, patch) {
      return (await db.update('requests', { id: `eq.${id}` }, patch))[0] || null;
    },
    async listRequests({ status, search }) {
      const term = String(search || '').toLowerCase();
      const rows = (await db.select('requests', status ? { status: `eq.${status}` } : {}, { order: 'created_at.desc' })).filter(
        (r) => !term || ['full_name', 'email', 'phone', 'vehicle', 'location'].some((c) => String(r[c] || '').toLowerCase().includes(term)),
      );
      return { rows, total: rows.length };
    },
    async listAppointments({ from, to }) {
      return structuredClone(
        table('requests')
          .filter((r) => holds(r) && r.preferred_date >= from && r.preferred_date <= to)
          .sort((a, b) => (a.preferred_date + a.preferred_window > b.preferred_date + b.preferred_window ? 1 : -1)),
      );
    },
    async count(name, filters = {}) {
      return (await db.select(name, filters)).length;
    },
    async hitRate(key) {
      if (failRate) throw new Error('down');
      hits.set(key, (hits.get(key) || 0) + 1);
      return hits.get(key);
    },
  };
  return db;
}
