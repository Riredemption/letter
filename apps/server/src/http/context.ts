import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../config/index.ts';
import type { SessionIdentity } from '../domain/session.ts';
import type { Logger } from '../utils/logger.ts';

/** 已登录身份；公开接口为 null */
export type Principal = SessionIdentity;

/** 每次请求的上下文，控制器只依赖它，便于单测与替换框架 */
export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  path: string;
  /** 路由参数，例如 /api/games/:id 的 id */
  params: Record<string, string>;
  query: URLSearchParams;
  requestId: string;
  config: AppConfig;
  logger: Logger;
  principal: Principal | null;
  /** 客户端 IP（仅在 TRUST_PROXY=true 时读取 X-Forwarded-For） */
  clientIp: string | null;
}

export interface ApiResult {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export type RouteHandler = (ctx: RequestContext) => Promise<ApiResult> | ApiResult;
