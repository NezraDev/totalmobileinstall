/** Where the site's own API lives: same site in production, the local email server in development. */
import { CONTACT_ENDPOINT } from './emailClient.js';

export function apiUrl(path) {
  if (CONTACT_ENDPOINT.startsWith('/')) return path;
  try {
    return new URL(path, CONTACT_ENDPOINT).href;
  } catch {
    return '';
  }
}
