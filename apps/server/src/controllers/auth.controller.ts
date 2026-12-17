import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import { readJsonObject } from '../http/json.ts';
import type { AuthService } from '../services/auth.service.ts';

export function createWechatLoginController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await authService.wechatLogin({
      code: body.code,
      platform: body.platform,
      deviceId: body.deviceId,
      deviceName: body.deviceName,
      nickname: body.nickname,
      avatarUrl: body.avatarUrl,
    });
    return { status: 200, body: { data: result } };
  };
}

export function createRefreshController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await authService.refresh(body.refreshToken);
    return { status: 200, body: { data: result } };
  };
}

export function createLogoutController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    await authService.logout(principal.sessionId);
    return { status: 204, body: undefined };
  };
}
