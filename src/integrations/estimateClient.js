/** The price estimate from the owner's price book (server/estimate.mjs). */
import { apiUrl } from './apiBase.js';

export async function fetchEstimate({ serviceId, damagedParts, vehicleMake, signal }) {
  const url = apiUrl('/api/estimate');
  if (!url || !serviceId) return null;
  const response = await fetch(url, {
    method: 'POST',
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    credentials: 'omit',
    cache: 'no-store',
    signal: signal || AbortSignal.timeout(8000),
    body: JSON.stringify({ serviceId, damagedParts, vehicleMake }),
  });
  if (!response.ok) return null;
  const body = await response.json().catch(() => ({}));
  return body.estimate || null;
}
