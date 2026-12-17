import type { RouteHandler } from '../http/context.ts';
import type { RouteDefinition } from '../http/router.ts';

export function authRoutes(handlers: {
  sendCode: RouteHandler;
  verify: RouteHandler;
  logout: RouteHandler;
}): RouteDefinition[] {
  return [
    { method: 'POST', path: '/api/auth/send-code', handler: handlers.sendCode },
    { method: 'POST', path: '/api/auth/verify', handler: handlers.verify },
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
