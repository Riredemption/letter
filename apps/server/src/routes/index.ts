import type { RouteHandler } from '../http/context.ts';
import type { RouteDefinition } from '../http/router.ts';

export function healthRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/health', handler }];
}

export function contentRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/content', handler }];
}

export function progressRoutes(handlers: { get: RouteHandler; put: RouteHandler }): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/progress', handler: handlers.get },
    { method: 'PUT', path: '/api/progress', handler: handlers.put },
  ];
}
