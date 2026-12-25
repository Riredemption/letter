import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import type { QuotaService } from '../services/quota.service.ts';

/** 公开接口：未登录返回 scope=guest；带 Bearer 时返回该账号额度 */
export function createQuotaStatusController(quotaService: QuotaService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const quota = await quotaService.status(ctx.principal);
    return { status: 200, body: { data: quota } };
  };
}

export function createQuotaConsumeController(quotaService: QuotaService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const quota = await quotaService.consume(principal);
    ctx.logger.info('quota_consumed', {
      userId: principal.userId,
      used: quota.used,
      remaining: quota.remaining,
      unlimited: quota.unlimited,
    });
    return { status: 200, body: { data: quota } };
  };
}
