import { AppError } from '../errors/app-error.ts';
import type { Principal, RequestContext } from './context.ts';

/** 需要登录的接口调用它；未登录直接 401 */
export function requireUser(ctx: RequestContext): Principal {
  if (!ctx.principal) throw AppError.unauthorized('请先登录');
  return ctx.principal;
}

/** 管理类接口调用它；非管理员返回 403，且不暴露资源是否存在 */
export function requireAdmin(ctx: RequestContext): Principal {
  const principal = requireUser(ctx);
  if (principal.role !== 'admin') throw AppError.forbidden('需要管理员权限');
  return principal;
}
