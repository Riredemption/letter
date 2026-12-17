import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import type { AuthService } from '../services/auth.service.ts';

export function createGetMeController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const user = await authService.getProfile(principal.userId);
    return { status: 200, body: { data: user } };
  };
}

/** 注销账号：进入冷静期，客户端应提示「15 天内重新登录可撤销」 */
export function createDeleteMeController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const result = await authService.requestDeletion(principal.userId);
    return { status: 202, body: { data: result } };
  };
}
