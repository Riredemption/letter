import { AppError } from '../errors/app-error.ts';
import { readDeviceId } from '../http/auth.ts';
import type { ApiResult, RequestContext, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import { readJsonObject } from '../http/json.ts';
import type { ProgressOwner } from '../repositories/progress.repository.ts';
import type { ProgressService } from '../services/progress.service.ts';

/**
 * 进度归属：登录用户优先用 user_id，未登录必须带 X-Device-Id 匿名存档。
 * 同一个接口同时服务登录与匿名，客户端无需切换路径。
 */
function resolveOwner(ctx: RequestContext): ProgressOwner {
  if (ctx.principal) return { kind: 'user', id: ctx.principal.userId };
  const deviceId = readDeviceId(ctx.req);
  if (!deviceId) {
    throw AppError.unauthorized('请先登录，或提供 X-Device-Id 以使用匿名进度');
  }
  return { kind: 'device', id: deviceId };
}

export function createGetProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const view = await service.read(resolveOwner(ctx));
    return { status: 200, body: { data: view } };
  };
}

export function createPutProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const owner = resolveOwner(ctx);
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const view = await service.write({ owner, state: body.state, baseRevision: body.baseRevision });

    ctx.logger.info('progress_saved', {
      owner: owner.kind,
      ownerId: owner.kind === 'user' ? owner.id : undefined,
      revision: view.revision,
    });
    return { status: 200, body: { data: view } };
  };
}

/** 登录后手动把匿名设备进度合并到账号（登录接口带 deviceId 时会自动合并） */
export function createMergeProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const deviceId = readDeviceId(ctx.req);
    // 请求体可选：允许只靠 X-Device-Id 头调用
    const hasBody = typeof ctx.req.headers['content-type'] === 'string';
    const body = hasBody ? await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes) : {};
    const fromBody = typeof body.deviceId === 'string' ? body.deviceId.trim() : '';
    const finalDeviceId = fromBody !== '' ? fromBody : deviceId;

    if (!finalDeviceId || finalDeviceId.length > 128) {
      throw AppError.badRequest('VALIDATION_FAILED', '需要 deviceId（请求体或 X-Device-Id 头）', {
        field: 'deviceId',
      });
    }

    const result = await service.mergeDeviceIntoUser(principal.userId, finalDeviceId);
    return { status: 200, body: { data: { ...result, deviceId: finalDeviceId } } };
  };
}
