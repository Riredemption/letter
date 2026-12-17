import { AppError } from '../errors/app-error.ts';
import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireUser } from '../http/guards.ts';
import { readJsonObject } from '../http/json.ts';
import type { GameService } from '../services/game.service.ts';

export function createThemesController(gameService: GameService): RouteHandler {
  return (): ApiResult => ({
    status: 200,
    body: {
      data: {
        themes: gameService.themes(),
        stylesHint: '每个题材的 styles 即该题材可选风格，需与 theme 一起提交',
      },
    },
  });
}

export function createCreateGameController(gameService: GameService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const game = await gameService.create(principal, { theme: body.theme, style: body.style });
    return { status: 201, body: { data: game } };
  };
}

export function createGetGameController(gameService: GameService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const game = await gameService.detail(principal, ctx.params.id ?? '');
    return { status: 200, body: { data: game } };
  };
}

export function createAskGameController(gameService: GameService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await gameService.ask(principal, ctx.params.id ?? '', {
      question: body.question,
      actId: body.actId,
    });
    return { status: 200, body: { data: result } };
  };
}

export function createFinishGameController(gameService: GameService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const body = await readJsonObject(ctx.req, ctx.config.http.bodyLimitBytes);
    const result = await gameService.finish(principal, ctx.params.id ?? '', {
      culpritId: body.culpritId,
      reasoning: body.reasoning,
    });
    return { status: 200, body: { data: result } };
  };
}

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

export function createListGamesController(gameService: GameService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    const principal = requireUser(ctx);
    const limit = readInt(ctx.query.get('limit'), DEFAULT_LIMIT, 'limit', MAX_LIMIT) || DEFAULT_LIMIT;
    const offset = readInt(ctx.query.get('offset'), 0, 'offset', 100_000);
    const result = await gameService.list(principal, { limit, offset });
    return { status: 200, body: { data: result } };
  };
}

function readInt(raw: string | null, fallback: number, field: string, max: number): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 需为 0–${max} 的整数`, { field });
  }
  return value;
}
