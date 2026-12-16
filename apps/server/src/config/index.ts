import path from 'node:path';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type AuthMode = 'off' | 'token';
export type StoreDriver = 'memory' | 'sqlite';

export interface CorsConfig {
  /** '*' 表示允许任意来源；数组为白名单 */
  origins: string[] | '*';
  allowCredentials: boolean;
  maxAgeSeconds: number;
}

export interface AuthConfig {
  mode: AuthMode;
  token: string | null;
}

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  dataDir: string;
  store: { driver: StoreDriver; file: string };
  contentFile: string | null;
  cors: CorsConfig;
  auth: AuthConfig;
  http: { bodyLimitBytes: number };
  log: { level: LogLevel };
}

export class ConfigError extends Error {
  readonly issues: string[];

  constructor(issues: string[]) {
    super(`配置不合法：\n- ${issues.join('\n- ')}`);
    this.name = 'ConfigError';
    this.issues = issues;
  }
}

const LOG_LEVELS: LogLevel[] = ['debug', 'info', 'warn', 'error'];

function readString(raw: string | undefined, fallback: string): string {
  const value = raw?.trim();
  return value ? value : fallback;
}

function readInt(
  raw: string | undefined,
  fallback: number,
  field: string,
  issues: string[],
  range: { min: number; max: number },
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isInteger(value) || value < range.min || value > range.max) {
    issues.push(`${field} 需为 ${range.min}–${range.max} 的整数，当前为 ${JSON.stringify(raw)}`);
    return fallback;
  }
  return value;
}

function readBool(raw: string | undefined, fallback: boolean, field: string, issues: string[]): boolean {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = raw.trim().toLowerCase();
  if (['1', 'true', 'yes', 'on'].includes(value)) return true;
  if (['0', 'false', 'no', 'off'].includes(value)) return false;
  issues.push(`${field} 需为 true/false，当前为 ${JSON.stringify(raw)}`);
  return fallback;
}

function readEnum<T extends string>(
  raw: string | undefined,
  fallback: T,
  allowed: readonly T[],
  field: string,
  issues: string[],
): T {
  const value = raw?.trim().toLowerCase();
  if (!value) return fallback;
  if ((allowed as readonly string[]).includes(value)) return value as T;
  issues.push(`${field} 需为 ${allowed.join(' | ')}，当前为 ${JSON.stringify(raw)}`);
  return fallback;
}

function readCorsOrigins(raw: string | undefined, issues: string[]): string[] | '*' {
  const value = raw?.trim();
  if (!value || value === '*') return '*';
  const origins = value
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  if (origins.length === 0) {
    issues.push('CORS_ORIGINS 不能为空；允许任意来源请使用 *');
    return '*';
  }
  return origins;
}

/**
 * 从环境变量读取并校验配置。
 * 只读取显式传入的 env，便于测试注入。
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const issues: string[] = [];
  const nodeEnv = readString(env.NODE_ENV, 'development');
  const cwd = process.cwd();

  const host = readString(env.HOST, '0.0.0.0');
  const port = readInt(env.PORT, 3000, 'PORT', issues, { min: 0, max: 65535 });
  const level = readEnum(env.LOG_LEVEL, 'info', LOG_LEVELS, 'LOG_LEVEL', issues);

  const dataDir = path.resolve(cwd, readString(env.DATA_DIR, 'data'));
  const driver = readEnum(env.STORE_DRIVER, 'sqlite', ['memory', 'sqlite'] as const, 'STORE_DRIVER', issues);
  const storeFile = path.resolve(cwd, readString(env.STORE_FILE, path.join(dataDir, 'progress.sqlite')));

  const contentFileRaw = env.CONTENT_FILE?.trim();
  const contentFile = contentFileRaw ? path.resolve(cwd, contentFileRaw) : null;

  const authMode = readEnum(env.AUTH_MODE, 'off', ['off', 'token'] as const, 'AUTH_MODE', issues);
  const apiToken = env.API_TOKEN?.trim() ?? '';
  if (authMode === 'token' && apiToken.length < 16) {
    issues.push('AUTH_MODE=token 时 API_TOKEN 必填且长度不少于 16 位');
  }

  const bodyLimitBytes = readInt(env.MAX_BODY_BYTES, 64 * 1024, 'MAX_BODY_BYTES', issues, {
    min: 1024,
    max: 1024 * 1024,
  });

  const corsOrigins = readCorsOrigins(env.CORS_ORIGINS, issues);
  const corsAllowCredentials = readBool(env.CORS_ALLOW_CREDENTIALS, false, 'CORS_ALLOW_CREDENTIALS', issues);
  const corsMaxAgeSeconds = readInt(env.CORS_MAX_AGE_SECONDS, 600, 'CORS_MAX_AGE_SECONDS', issues, {
    min: 0,
    max: 86400,
  });

  if (issues.length > 0) throw new ConfigError(issues);

  return {
    nodeEnv,
    host,
    port,
    dataDir,
    store: { driver, file: storeFile },
    contentFile,
    cors: { origins: corsOrigins, allowCredentials: corsAllowCredentials, maxAgeSeconds: corsMaxAgeSeconds },
    auth: { mode: authMode, token: authMode === 'token' ? apiToken : null },
    http: { bodyLimitBytes },
    log: { level },
  };
}
