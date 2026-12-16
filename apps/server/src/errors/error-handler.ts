import { AppError } from '../errors/app-error.ts';

export interface ErrorResponseBody {
  error: {
    code: string;
    message: string;
    requestId: string;
    details?: unknown;
  };
}

export interface MappedError {
  status: number;
  body: ErrorResponseBody;
  headers: Record<string, string>;
}

interface MinimalLogger {
  error(message: string, meta?: Record<string, unknown>): void;
}

/**
 * 统一错误出口：可预期错误按原样返回，未知错误收敛为 500 并只记录日志。
 */
export function mapError(error: unknown, requestId: string, logger: MinimalLogger): MappedError {
  if (error instanceof AppError) {
    const body: ErrorResponseBody = {
      error: { code: error.code, message: error.message, requestId },
    };
    if (error.details !== undefined) body.error.details = error.details;
    if (error.status >= 500) {
      logger.error('app_error', { code: error.code, message: error.message, error });
    }
    return { status: error.status, body, headers: error.headers ?? {} };
  }

  logger.error('unhandled_error', { error });
  return {
    status: 500,
    body: { error: { code: 'INTERNAL_ERROR', message: '服务内部错误', requestId } },
    headers: {},
  };
}
