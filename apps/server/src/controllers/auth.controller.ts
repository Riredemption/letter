import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import { readJsonObject } from '../http/json.ts';
import type { AuthService } from '../services/auth.service.ts';

export function createSendCodeController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await authService.sendCode({ phone: body.phone, ip: ctx.clientIp });
    return { status: 200, body: { data: result } };
  };
}

export function createVerifyController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await authService.verify({ phone: body.phone, code: body.code, ip: ctx.clientIp });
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
