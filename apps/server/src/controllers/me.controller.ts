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

export function createDeleteMeController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    await authService.deleteAccount(principal.userId);
    return { status: 204, body: undefined };
  };
}
