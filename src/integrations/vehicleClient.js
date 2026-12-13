/** Vehicle lookups through our own /api/vehicles endpoint (server/vehicles.mjs). */
import { CONTACT_ENDPOINT } from './emailClient.js';

// Same host as the contact endpoint: /api/vehicles in production, the local
// email server (VITE_CONTACT_ENDPOINT) during development.
function vehicleBase() {
  if (CONTACT_ENDPOINT.startsWith('/')) return '/api/vehicles';
  try {
    return new URL('/api/vehicles', CONTACT_ENDPOINT).href;
  } catch {
    return '';
  }
}

async function getJson(path, signal) {
  const base = vehicleBase();
  if (!base) throw new Error('unavailable');
  const response = await fetch(`${base}${path}`, {
    headers: { Accept: 'application/json' },
    credentials: 'omit',
    signal: signal || AbortSignal.timeout(10000),
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(body.error || 'Vehicle lookup is unavailable.');
    error.status = response.status;
    throw error;
  }
  return body;
}

export const fetchModels = (make, year, signal) =>
  getJson(`/models?make=${encodeURIComponent(make)}&year=${encodeURIComponent(year)}`, signal).then(
    (body) => body.models || [],
  );

export const decodeVin = (vin, signal) => getJson(`/vin/${encodeURIComponent(vin)}`, signal);
