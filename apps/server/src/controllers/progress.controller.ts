import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import { readJsonObject } from '../http/json.ts';
import type { ProgressService } from '../services/progress.service.ts';

export function createGetProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const view = await service.read(principal.userId);
    return { status: 200, body: { data: view } };
  };
}

export function createPutProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const view = await service.write({
      userId: principal.userId,
      state: body.state,
      baseRevision: body.baseRevision,
    });

    ctx.logger.info('progress_saved', { userId: principal.userId, revision: view.revision });
    return { status: 200, body: { data: view } };
  };
}
