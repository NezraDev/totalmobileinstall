import { createQuoteHandler } from '../../server/quote.mjs';

export const config = { path: ['/api/quote', '/api/quote/book'] };

export function createNetlifyQuoteHandler(options) {
  const handle = createQuoteHandler(options);
  return (request, context = {}) => handle(request, context.ip || 'unknown');
}

export default createNetlifyQuoteHandler();
