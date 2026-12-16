import { timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { AuthConfig } from '../config/index.ts';
import { AppError } from '../errors/app-error.ts';
import type { Principal } from './context.ts';

function readBearer(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

/**
 * 鉴权预留位。
 * - AUTH_MODE=off：匿名设备标识即身份，适合内测与小范围使用；
 * - AUTH_MODE=token：要求 Authorization: Bearer <API_TOKEN>。
 *
 * 后续接微信登录时，把这里替换为「code -> code2Session -> 自定义登录态（JWT/session）」
 * 即可，控制器只依赖 Principal，不需要改动。
 */
export function authenticate(req: IncomingMessage, auth: AuthConfig): Principal {
  if (auth.mode === 'off') return { type: 'anonymous', subject: 'anonymous' };

  const token = readBearer(req);
  if (!token || !auth.token) throw AppError.unauthorized();
  if (!safeEqual(token, auth.token)) throw AppError.unauthorized();
  return { type: 'token', subject: 'api-token' };
}
