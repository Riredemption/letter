import type { LogLevel } from '../config/index.ts';

export type { LogLevel };

const LEVEL_WEIGHT: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 };
const REDACTED_KEYS =
  /^(authorization|token|access[-_]?token|refresh[-_]?token|tokenHash|cookie|set-cookie|api[-_]?token|api[-_]?key|password|secret|phone|phoneEnc|phoneNumber|openid|open[-_]?id|unionid|union[-_]?id|openidEnc|unionidEnc|openidHash|unionidHash|session[-_]?key|refreshToken|accessToken)$/i;

export type LogMeta = Record<string, unknown>;

export interface Logger {
  readonly level: LogLevel;
  child(bindings: LogMeta): Logger;
  debug(message: string, meta?: LogMeta): void;
  info(message: string, meta?: LogMeta): void;
  warn(message: string, meta?: LogMeta): void;
  error(message: string, meta?: LogMeta): void;
}

/** 把 Error / 循环引用等不可直接 JSON 化的值变成可读结构 */
function serialize(value: unknown, depth = 0): unknown {
  if (value instanceof Error) {
    const plain: LogMeta = { name: value.name, message: value.message };
    const extra = value as Error & { code?: unknown };
    if (extra.code !== undefined) plain.code = extra.code;
    if (value.stack) plain.stack = value.stack;
    return plain;
  }
  if (value === null || typeof value !== 'object') return value;
  if (depth >= 3) return '[depth-limit]';
  if (Array.isArray(value)) return value.map((item) => serialize(item, depth + 1));

  const result: LogMeta = {};
  for (const [key, item] of Object.entries(value as LogMeta)) {
    result[key] = REDACTED_KEYS.test(key) ? '[redacted]' : serialize(item, depth + 1);
  }
  return result;
}

function emit(level: LogLevel, bindings: LogMeta, message: string, meta?: LogMeta): void {
  const record: LogMeta = { ts: new Date().toISOString(), level, msg: message };
  Object.assign(record, bindings, serialize(meta ?? {}) as LogMeta);
  const line = `${JSON.stringify(record)}\n`;
  if (level === 'error' || level === 'warn') process.stderr.write(line);
  else process.stdout.write(line);
}

/**
 * 结构化日志（JSON Lines），零依赖。
 * 生产环境可直接被采集器按行解析；如需 pino 等实现，替换本文件即可。
 */
export function createLogger(level: LogLevel, bindings: LogMeta = {}): Logger {
  const threshold = LEVEL_WEIGHT[level];

  const log = (target: LogLevel, message: string, meta?: LogMeta): void => {
    if (LEVEL_WEIGHT[target] < threshold) return;
    emit(target, bindings, message, meta);
  };

  return {
    level,
    child: (extra: LogMeta) => createLogger(level, { ...bindings, ...extra }),
    debug: (message, meta) => log('debug', message, meta),
    info: (message, meta) => log('info', message, meta),
    warn: (message, meta) => log('warn', message, meta),
    error: (message, meta) => log('error', message, meta),
  };
}
