export type AppErrorCode =
  | 'BAD_REQUEST'
  | 'VALIDATION_FAILED'
  | 'INVALID_JSON'
  | 'PAYLOAD_TOO_LARGE'
  | 'UNSUPPORTED_MEDIA_TYPE'
  | 'UNAUTHORIZED'
  | 'FORBIDDEN_ORIGIN'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'PROGRESS_CONFLICT'
  | 'CONTENT_INVALID'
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

  static unauthorized(message = '缺少或无效的访问令牌'): AppError {
    return new AppError('UNAUTHORIZED', message, {
      status: 401,
      code: 'UNAUTHORIZED',
      headers: { 'WWW-Authenticate': 'Bearer' },
    });
  }

  static notFound(message = '接口不存在'): AppError {
    return new AppError('NOT_FOUND', message, { status: 404, code: 'NOT_FOUND' });
  }

  static internal(message = '服务内部错误'): AppError {
    return new AppError('INTERNAL_ERROR', message, { status: 500, code: 'INTERNAL_ERROR' });
  }
}
