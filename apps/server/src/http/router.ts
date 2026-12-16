import { AppError } from '../errors/app-error.ts';
import type { RouteHandler } from './context.ts';

export interface RouteDefinition {
  method: 'GET' | 'PUT' | 'POST' | 'DELETE';
  path: string;
  handler: RouteHandler;
}

/**
 * 极简路由表：仅支持静态路径（当前接口足够）。
 * 未来需要路径参数（如 /api/progress/:deviceId）时，只改本文件即可，控制器不受影响。
 */
export class Router {
  private readonly routes: Map<string, RouteDefinition>;

  constructor(routes: RouteDefinition[]) {
    this.routes = new Map();
    for (const route of routes) {
      const key = `${route.method} ${route.path}`;
      if (this.routes.has(key)) throw new Error(`重复注册路由：${key}`);
      this.routes.set(key, route);
    }
  }

  resolve(method: string, path: string): RouteHandler {
    const route = this.routes.get(`${method} ${path}`);
    if (route) return route.handler;

    const allowed = [...this.routes.values()]
      .filter((item) => item.path === path)
      .map((item) => item.method);
    if (allowed.length > 0) {
      throw new AppError('METHOD_NOT_ALLOWED', `该路径不支持 ${method}`, {
        status: 405,
        code: 'METHOD_NOT_ALLOWED',
        headers: { Allow: `${allowed.join(', ')}, OPTIONS` },
      });
    }

    throw AppError.notFound(`接口不存在：${method} ${path}`);
  }
}
