/** Held appointment windows from /api/availability (server/availability.mjs). */
import { apiUrl } from './apiBase.js';

export async function fetchTaken({ from, to, signal } = {}) {
  const base = apiUrl('/api/availability');
  if (!base) return {};
  const query = new URLSearchParams({ ...(from ? { from } : {}), ...(to ? { to } : {}) });
  const response = await fetch(`${base}?${query}`, {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(10000),
  });
  if (!response.ok) throw new Error('Availability is unavailable.');
  const body = await response.json();
  return body.taken && typeof body.taken === 'object' ? body.taken : {};
}
