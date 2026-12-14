import { createLeadHandler } from '../../server/leads.mjs';

export const config = { path: '/api/lead' };

export function createNetlifyLeadHandler(options) {
  const handle = createLeadHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyLeadHandler();
