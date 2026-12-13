/** The customer's quote and booking from an emailed link (server/quote.mjs). */
import { apiUrl } from './apiBase.js';

async function call(path, options = {}) {
  const url = apiUrl(path);
  if (!url) throw Object.assign(new Error('Online booking is unavailable right now. Please call us.'), { status: 0 });
  const response = await fetch(url, {
    credentials: 'omit',
    cache: 'no-store',
    signal: AbortSignal.timeout(15000),
    ...options,
    headers: { Accept: 'application/json', ...(options.body ? { 'Content-Type': 'application/json' } : {}) },
  });
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw Object.assign(new Error(body.error || 'Something went wrong. Please call us.'), { status: response.status, body });
  return body;
}

export const fetchQuote = (token) => call(`/api/quote?t=${encodeURIComponent(token)}`);
export const bookQuote = ({ token, date, window }) =>
  call('/api/quote/book', { method: 'POST', body: JSON.stringify({ t: token, date, window }) });
