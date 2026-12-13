import { createAdminHandler } from '../../server/admin.mjs';

export const config = { path: ['/admin', '/admin/*', '/api/admin/*'] };

export function createNetlifyAdminHandler(options) {
  const handle = createAdminHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyAdminHandler();
