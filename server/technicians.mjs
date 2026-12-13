// Technicians the team can assign to a request, edited in admin Settings and
// saved in site_settings (key "technicians"). Removing someone keeps them as
// inactive, so their name still shows on jobs they were assigned to.
export const DEFAULT_TECHNICIANS = Object.freeze([
  { id: 'calvin-washington', name: 'Calvin Washington', active: true },
  { id: 'kentrell-foster', name: 'Kentrell Foster', active: true },
]);
export const TECHNICIAN_LIMITS = Object.freeze({ active: 30, name: 60, perRequest: 10 });

const KEY = 'technicians';
const ID = /^[a-z0-9-]{1,64}$/;
const valid = (list) =>
  Array.isArray(list) &&
  list.every((t) => t && ID.test(t.id) && typeof t.name === 'string' && t.name.trim() && typeof t.active === 'boolean');
const slug = (name) =>
  name.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 48) || 'technician';

/** Saved technicians, or the starting two when nothing is saved yet. */
export async function loadTechnicians(db) {
  if (!db) return DEFAULT_TECHNICIANS;
  try {
    const [row] = await db.select('site_settings', { key: `eq.${KEY}` }, { limit: 1 });
    return valid(row?.value) ? row.value : DEFAULT_TECHNICIANS;
  } catch (error) {
    console.error('[technicians] Could not read technicians; using the defaults', { errorType: error?.name || 'unknown' });
    return DEFAULT_TECHNICIANS;
  }
}

export async function saveTechnicians(db, list, userId) {
  await db.insert(
    'site_settings',
    { key: KEY, value: list, updated_at: new Date().toISOString(), updated_by: userId || null },
    { upsertOn: 'key' },
  );
}

/**
 * The admin sends the active list as [{ id?, name }]. Known ids keep their id;
 * a new name that matches someone removed earlier brings them back; anyone left
 * out becomes inactive. Returns { errors, list }.
 */
export function mergeTechnicians(previous, incoming) {
  const errors = [];
  if (!Array.isArray(incoming)) return { errors: ['Send a list of technicians.'], list: previous };
  if (incoming.length > TECHNICIAN_LIMITS.active) errors.push(`Keep the team to ${TECHNICIAN_LIMITS.active} technicians or fewer.`);
  const seen = new Set();
  const taken = new Set(previous.map((t) => t.id));
  const active = [];
  for (const [i, entry] of incoming.entries()) {
    const name = String(entry?.name ?? '').replace(/\s+/g, ' ').trim();
    if (!name) {
      errors.push(`Technician ${i + 1}: enter a name.`);
      continue;
    }
    if (name.length > TECHNICIAN_LIMITS.name) errors.push(`${name.slice(0, 20)}…: keep names to ${TECHNICIAN_LIMITS.name} characters.`);
    const lower = name.toLowerCase();
    if (seen.has(lower)) {
      errors.push(`${name} is listed twice.`);
      continue;
    }
    seen.add(lower);
    let id = previous.find((t) => t.id === entry?.id)?.id || previous.find((t) => !t.active && t.name.toLowerCase() === lower)?.id;
    if (!id) {
      const base = slug(name);
      id = base;
      for (let n = 2; taken.has(id); n += 1) id = `${base}-${n}`;
      taken.add(id);
    }
    active.push({ id, name, active: true });
  }
  if (!active.length && !errors.length) errors.push('Keep at least one technician.');
  const activeIds = new Set(active.map((t) => t.id));
  const removed = previous.filter((t) => !activeIds.has(t.id)).map((t) => ({ ...t, active: false }));
  return { errors, list: [...active, ...removed] };
}

/** Names for a request's technician ids, in the order they were assigned. */
export const technicianNames = (ids, list) =>
  (Array.isArray(ids) ? ids : []).map((id) => list.find((t) => t.id === id)?.name).filter(Boolean);
