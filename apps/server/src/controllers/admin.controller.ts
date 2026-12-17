import { AppError } from '../errors/app-error.ts';
import type { ApiResult, RouteHandler } from '../http/context.ts';
import { requireAdmin } from '../http/guards.ts';
import type { AuthService } from '../services/auth.service.ts';

const DEFAULT_LIMIT = 20;
const MAX_LIMIT = 100;

function parseNonNegativeInt(raw: string | null, fallback: number, field: string, max: number): number {
  if (raw === null || raw === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < 0 || value > max) {
    throw AppError.badRequest('VALIDATION_FAILED', `${field} 需为 0–${max} 的整数`, { field });
  }
  return value;
}

export function createListUsersController(authService: AuthService): RouteHandler {
  return async (ctx): Promise<ApiResult> => {
    requireAdmin(ctx);
    const limit = parseNonNegativeInt(ctx.query.get('limit'), DEFAULT_LIMIT, 'limit', MAX_LIMIT) || DEFAULT_LIMIT;
    const offset = parseNonNegativeInt(ctx.query.get('offset'), 0, 'offset', 100_000);
    const result = await authService.listUsers({ limit, offset });
    return { status: 200, body: { data: result } };
  };
}
