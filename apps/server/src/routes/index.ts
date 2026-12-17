import type { RouteHandler } from '../http/context.ts';
import type { RouteDefinition } from '../http/router.ts';

export function healthRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/health', handler }];
}

export function contentRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/content', handler }];
}

export function authRoutes(handlers: {
  wechat: RouteHandler;
  refresh: RouteHandler;
  logout: RouteHandler;
}): RouteDefinition[] {
  return [
    { method: 'POST', path: '/api/auth/wechat', handler: handlers.wechat },
    { method: 'POST', path: '/api/auth/refresh', handler: handlers.refresh },
    { method: 'POST', path: '/api/auth/logout', handler: handlers.logout },
  ];
}

export function meRoutes(handlers: { get: RouteHandler; remove: RouteHandler }): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/me', handler: handlers.get },
    { method: 'DELETE', path: '/api/me', handler: handlers.remove },
  ];
}

export function adminRoutes(handlers: { users: RouteHandler }): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/admin/users', handler: handlers.users }];
}

export function themeRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/themes', handler }];
}

export function gameRoutes(handlers: {
  create: RouteHandler;
  list: RouteHandler;
  get: RouteHandler;
  ask: RouteHandler;
  finish: RouteHandler;
}): RouteDefinition[] {
  return [
    { method: 'POST', path: '/api/games', handler: handlers.create },
    { method: 'GET', path: '/api/games', handler: handlers.list },
    { method: 'GET', path: '/api/games/:id', handler: handlers.get },
    { method: 'POST', path: '/api/games/:id/ask', handler: handlers.ask },
    { method: 'POST', path: '/api/games/:id/finish', handler: handlers.finish },
  ];
}

export function progressRoutes(handlers: {
  get: RouteHandler;
  put: RouteHandler;
  merge: RouteHandler;
}): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/progress', handler: handlers.get },
    { method: 'PUT', path: '/api/progress', handler: handlers.put },
    { method: 'POST', path: '/api/progress/merge', handler: handlers.merge },
  ];
}

export function quotaRoutes(handlers: { status: RouteHandler; consume: RouteHandler }): RouteDefinition[] {
  return [
    { method: 'GET', path: '/api/quota', handler: handlers.status },
    { method: 'POST', path: '/api/quota/consume', handler: handlers.consume },
  ];
}
