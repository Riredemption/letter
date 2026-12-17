import type { RouteHandler } from '../http/context.ts';
import type { RouteDefinition } from '../http/router.ts';
import { adminRoutes, authRoutes, meRoutes } from './auth.routes.ts';
import { progressRoutes } from './progress.routes.ts';
import { quotaRoutes } from './quota.routes.ts';

export function healthRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/health', handler }];
}

export function contentRoutes(handler: RouteHandler): RouteDefinition[] {
  return [{ method: 'GET', path: '/api/content', handler }];
}

export { adminRoutes, authRoutes, meRoutes, progressRoutes, quotaRoutes };
