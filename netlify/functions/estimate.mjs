import { createEstimateHandler } from '../../server/estimate.mjs';

export const config = { path: ['/api/estimate'] };

export function createNetlifyEstimateHandler(options) {
  const handle = createEstimateHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyEstimateHandler();
