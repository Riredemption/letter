import type { IncomingMessage } from 'node:http';
import { AppError } from '../errors/app-error.ts';
import { resolveDeviceId } from '../domain/device-id.ts';
import { readJsonBody } from '../http/body.ts';
import type { ApiResult, RouteHandler } from '../http/context.ts';
import type { ProgressService } from '../services/progress.service.ts';

function deviceIdFrom(req: IncomingMessage, query: URLSearchParams, bodyDeviceId?: unknown): string {
  return resolveDeviceId({
    header: req.headers['x-device-id'],
    query: query.get('deviceId'),
    body: bodyDeviceId,
  });
}

export function createGetProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const deviceId = deviceIdFrom(ctx.req, ctx.query);
    const view = await service.read(deviceId);
    return { status: 200, body: { data: view } };
  };
}

export function createPutProgressController(service: ProgressService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const raw = await readJsonBody(ctx.req, ctx.config.http.bodyLimitBytes);
    if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) {
      throw AppError.badRequest('VALIDATION_FAILED', '请求体需为 JSON 对象');
    }

    const body = raw as { deviceId?: unknown; state?: unknown; baseRevision?: unknown };
    const deviceId = deviceIdFrom(ctx.req, ctx.query, body.deviceId);
    const view = await service.write({ deviceId, state: body.state, baseRevision: body.baseRevision });

    ctx.logger.info('progress_saved', { deviceId, revision: view.revision });
    return { status: 200, body: { data: view } };
  };
}
