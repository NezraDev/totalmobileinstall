/** The owner's booking schedule and held windows, from /api/availability (server/availability.mjs). */
import { apiUrl } from './apiBase.js';
import { DEFAULT_SCHEDULE, readSchedule } from '../content/schedule.js';

export async function fetchAvailability({ from, to, signal } = {}) {
  const base = apiUrl('/api/availability');
  if (!base) return { schedule: DEFAULT_SCHEDULE, taken: {} };
  const query = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const response = await fetch(`${base}?${query}`, {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Availability is unavailable.');
  const body = await response.json();
  return {
    schedule: readSchedule(body.schedule),
    taken: body.taken && typeof body.taken === 'object' ? body.taken : {},
  };
}
