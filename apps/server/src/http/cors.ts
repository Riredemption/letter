import type { IncomingMessage } from 'node:http';
import type { CorsConfig } from '../config/index.ts';
import { AppError } from '../errors/app-error.ts';

export const ALLOWED_METHODS = 'GET, PUT, POST, DELETE, OPTIONS';
export const ALLOWED_HEADERS = 'Content-Type, Authorization, X-Device-Id, X-Request-Id';
const EXPOSED_HEADERS = 'X-Request-Id';

function readOrigin(req: IncomingMessage): string | null {
  const origin = req.headers.origin;
  if (typeof origin === 'string' && origin.trim() !== '') return origin.trim();
  return null;
}

/**
 * 为响应计算 CORS 头。
 * - 小程序 / 服务端调用通常不带 Origin，直接放行且不加 CORS 头；
 * - 白名单外来源直接 403，避免前端拿到「疑似网络错误」的模糊现象。
 */
export function corsHeadersFor(req: IncomingMessage, cors: CorsConfig): Record<string, string> {
  const origin = readOrigin(req);
  if (origin === null) return {};

  if (cors.origins === '*') {
    if (!cors.allowCredentials) return { 'Access-Control-Allow-Origin': '*' };
    // 携带凭证时不能回显 *，改为回显具体来源
    return {
      'Access-Control-Allow-Origin': origin,
      'Access-Control-Allow-Credentials': 'true',
      Vary: 'Origin',
    };
  }

  if (!cors.origins.includes(origin)) {
    throw new AppError('FORBIDDEN_ORIGIN', `来源不在 CORS 白名单内：${origin}`, {
      status: 403,
      code: 'FORBIDDEN_ORIGIN',
    });
  }

  const headers: Record<string, string> = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' };
  if (cors.allowCredentials) headers['Access-Control-Allow-Credentials'] = 'true';
  return headers;
}

export function preflightHeaders(cors: CorsConfig): Record<string, string> {
  return {
    'Access-Control-Allow-Methods': ALLOWED_METHODS,
    'Access-Control-Allow-Headers': ALLOWED_HEADERS,
    'Access-Control-Expose-Headers': EXPOSED_HEADERS,
    'Access-Control-Max-Age': String(cors.maxAgeSeconds),
  };
}
