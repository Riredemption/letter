import type { IncomingMessage, ServerResponse } from 'node:http';
import type { AppConfig } from '../config/index.ts';
import type { Logger } from '../utils/logger.ts';

export interface Principal {
  /** anonymous：仅凭匿名设备标识；token：已通过服务端令牌校验 */
  type: 'anonymous' | 'token';
  subject: string;
}

/** 每次请求的上下文，控制器只依赖它，便于单测与替换框架 */
export interface RequestContext {
  req: IncomingMessage;
  res: ServerResponse;
  method: string;
  path: string;
  query: URLSearchParams;
  requestId: string;
  config: AppConfig;
  logger: Logger;
  principal: Principal;
}

export interface ApiResult {
  status: number;
  body: unknown;
  headers?: Record<string, string>;
}

export type RouteHandler = (ctx: RequestContext) => Promise<ApiResult> | ApiResult;
