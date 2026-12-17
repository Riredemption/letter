export type AppErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'UNAUTHORIZED'
  | 'SESSION_EXPIRED'
  | 'FORBIDDEN'
  | 'USER_NOT_FOUND'
  | 'RATE_LIMITED'
  | 'DAILY_LIMIT_REACHED'
  | 'FORBIDDEN_ORIGIN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'PROGRESS_CONFLICT'
  | 'CONTENT_INVALID'
  | 'WECHAT_CODE_INVALID'
  | 'WECHAT_UNAVAILABLE'
  | 'GAME_NOT_FOUND'
  | 'GAME_FINISHED'
  | 'ASK_LIMIT_REACHED'
  | 'CONTENT_BLOCKED'
  | 'SCRIPT_INVALID'
  | 'SCRIPT_GENERATION_FAILED'
  | 'AI_UNAVAILABLE'
  | 'INTERNAL_ERROR';

export interface AppErrorInit {
  status: number;
  code: AppErrorCode;
  details?: unknown;
  headers?: Record<string, string>;
}

/**
 * 业务可预期错误：status/code 会原样返回给客户端。
 * 未被包装的异常一律按 500 INTERNAL_ERROR 处理，不泄露堆栈。
 * 注意：message 会返回给客户端，禁止拼接 openid、令牌明文或供应商报文。
 */
export class AppError extends Error {
  readonly status: number;
  readonly code: AppErrorCode;
  readonly details: unknown;
  readonly headers: Record<string, string> | undefined;

  constructor(code: AppErrorCode, message: string, init: AppErrorInit) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.status = init.status;
    this.details = init.details;
    this.headers = init.headers;
  }

  static badRequest(code: AppErrorCode, message: string, details?: unknown): AppError {
    return new AppError(code, message, { status: 400, code, details });
  }

  static unauthorized(message = '请先登录'): AppError {
    return new AppError('UNAUTHORIZED', message, {
      status: 401,
      code: 'UNAUTHORIZED',
      headers: { 'WWW-Authenticate': 'Bearer' },
    });
  }

  static sessionExpired(): AppError {
    return new AppError('SESSION_EXPIRED', '登录已过期，请重新登录', {
      status: 401,
      code: 'SESSION_EXPIRED',
      headers: { 'WWW-Authenticate': 'Bearer' },
    });
  }

  static forbidden(message = '无权访问该资源'): AppError {
    return new AppError('FORBIDDEN', message, { status: 403, code: 'FORBIDDEN' });
  }

  static notFound(message = '接口不存在'): AppError {
    return new AppError('NOT_FOUND', message, { status: 404, code: 'NOT_FOUND' });
  }

  static internal(message = '服务内部错误'): AppError {
    return new AppError('INTERNAL_ERROR', message, { status: 500, code: 'INTERNAL_ERROR' });
  }
}
