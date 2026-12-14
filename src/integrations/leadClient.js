/** Saves the form's contact step as a "Didn't finish" lead (server/leads.mjs). Never throws. */
import { apiUrl } from './apiBase.js';

export async function saveLead(values, lead) {
  const url = apiUrl('/api/lead');
  if (!url) return lead || null;
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
      },
      credentials: 'omit',
      cache: 'no-store',
      signal: AbortSignal.timeout(8000),
      body: JSON.stringify({
        id: lead?.id,
        key: lead?.key,
        fullName: values.fullName,
        phone: values.phone,
        area: values.area,
        location: values.location,
        serviceId: values.serviceId,
        requestType: values.requestType,
        website: values.website,
      }),
    });
    const body = await response.json().catch(() => ({}));
    return body.id && body.key ? { id: body.id, key: body.key } : lead || null;
  } catch {
    return lead || null;
  }
}
