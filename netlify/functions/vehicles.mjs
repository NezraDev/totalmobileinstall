import { createVehicleHandler } from '../../server/vehicles.mjs';

export const config = { path: ['/api/vehicles/*'] };

export function createNetlifyVehicleHandler(options) {
  const handle = createVehicleHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyVehicleHandler();
