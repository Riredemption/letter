import { AppError } from '../errors/app-error.ts';
import type { RouteHandler } from './context.ts';

export interface RouteDefinition {
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  /** 支持 :param 形式的路径参数，例如 /api/games/:id */
  path: string;
  handler: RouteHandler;
}

export interface MatchedRoute {
  handler: RouteHandler;
  params: Record<string, string>;
}

function splitPath(path: string): string[] {
  return path.split('/').filter(Boolean);
}

/**
 * 极简路由表：静态路径 + 单段参数（:id）。
 * 参数按段数逐段匹配，复杂度 O(路由数)，当前接口规模足够。
 */
export class Router {
  private readonly routes: RouteDefinition[];

  constructor(routes: RouteDefinition[]) {
    this.routes = [];
    const seen = new Set<string>();
    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      if (seen.has(key)) throw new Error(`重复注册路由：${key}`);
      seen.add(key);
      this.routes.push(route);
    }
  }

  resolve(method: string, path: string): MatchedRoute {
    const segments = splitPath(path);
    let pathMatched = false;

    for (const route of this.routes) {
      const routeSegments = splitPath(route.path);
      if (routeSegments.length !== segments.length) continue;

      const params: Record<string, string> = {};
      let matched = true;
      for (let index = 0; index < routeSegments.length; index += 1) {
        const routeSegment = routeSegments[index] ?? '';
        const actual = segments[index] ?? '';
        if (routeSegment.startsWith(':')) {
          if (actual === '') {
            matched = false;
            break;
          }
          params[routeSegment.slice(1)] = decodeURIComponent(actual);
          continue;
        }
        if (routeSegment !== actual) {
          matched = false;
          break;
        }
      }

      if (!matched) continue;
      pathMatched = true;
      if (route.method === method) return { handler: route.handler, params };
    }

    if (pathMatched) {
      const allowed = this.routes
        .filter((route) => this.matchesPath(route.path, segments))
        .map((route) => route.method);
      throw new AppError('METHOD_NOT_ALLOWED', `该路径不支持 ${method}`, {
        status: 405,
        code: 'METHOD_NOT_ALLOWED',
        headers: { Allow: `${[...new Set(allowed)].join(', ')}, OPTIONS` },
      });
    }

    throw AppError.notFound(`接口不存在：${method} ${path}`);
  }

  private matchesPath(routePath: string, segments: string[]): boolean {
    const routeSegments = splitPath(routePath);
    if (routeSegments.length !== segments.length) return false;
    return routeSegments.every((segment, index) =>
      segment.startsWith(':') ? Boolean(segments[index]) : segment === segments[index],
    );
  }
}
