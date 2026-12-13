import { createAvailabilityHandler } from '../../server/availability.mjs';

export const config = { path: ['/api/availability'] };

export function createNetlifyAvailabilityHandler(options) {
  const handle = createAvailabilityHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyAvailabilityHandler();
