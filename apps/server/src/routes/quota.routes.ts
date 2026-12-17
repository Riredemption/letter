import type { RouteHandler } from '../http/context.ts';
import type { RouteDefinition } from '../http/router.ts';

export function quotaRoutes(handlers: { status: RouteHandler; consume: RouteHandler }): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/quota', handler: handlers.status },
    { method: 'POST', path: '/api/quota/consume', handler: handlers.consume },
  ];
}
