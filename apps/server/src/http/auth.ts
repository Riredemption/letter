import type { IncomingMessage } from 'node:http';
import type { AuthService } from '../services/auth.service.ts';
import type { Principal } from './context.ts';

export function readBearerToken(req: IncomingMessage): string | null {
  const header = req.headers.authorization;
  if (typeof header !== 'string') return null;
  const match = /^Bearer\s+(.+)$/i.exec(header.trim());
  return match?.[1]?.trim() ?? null;
}

/**
 * 解析会话身份（可选）：没有 Bearer 时返回 null，由控制器决定是否要求登录。
 * 鉴权实现集中在 AuthService.resolveSession，将来换成 JWT 自校验只改这里。
 */
export async function resolvePrincipal(req: IncomingMessage, authService: AuthService): Promise<Principal | null> {
  const token = readBearerToken(req);
  if (!token) return null;
  return authService.resolveSession(token);
}

/** 匿名进度使用的设备标识；由客户端生成并在本地持久化（如 localStorage） */
export function readDeviceId(req: IncomingMessage): string | null {
  const header = req.headers['x-device-id'];
  const value = Array.isArray(header) ? header[0] : header;
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (trimmed === '' || trimmed.length > 128) return null;
  return trimmed;
}
