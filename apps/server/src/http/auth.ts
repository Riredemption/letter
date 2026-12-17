import type { IncomingMessage } from 'node:http';
import { AppError } from '../errors/app-error.ts';
import type { AuthService } from '../services/auth.service.ts';
import type { Principal } from './context.ts';

export function readBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

/**
 * 解析会话身份。鉴权实现集中在 AuthService.resolveSession，
 * 将来换成 JWT 自校验或网关注入身份，只改这里与 AuthService。
 */
export async function resolvePrincipal(req: IncomingMessage, authService: AuthService): Promise<Principal> {
  const token = readBearerToken(req);
  if (!token) throw AppError.unauthorized('请先登录');
  return authService.resolveSession(token);
}
