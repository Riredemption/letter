import path from 'node:path';
import { decodeKey } from '../security/crypto.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type StoreDriver = 'memory' | 'sqlite' | 'postgres';
export type WechatDriver = 'mock' | 'real';
export type AiDriver = 'mock' | 'openai';
export type AiPreset = 'deepseek' | 'qwen' | 'local' | 'custom';

export interface CorsConfig {
  /** '*' 表示允许任意来源；数组为白名单 */
  origins: string[] | '*';
  allowCredentials: boolean;
  maxAgeSeconds: number;
}

export interface AppConfig {
  nodeEnv: string;
  host: string;
  port: number;
  dataDir: string;
  store: { driver: StoreDriver; file: string; databaseUrl: string | null };
  contentFile: string | null;
  cors: CorsConfig;
  http: { bodyLimitBytes: number; trustProxy: boolean };
  log: { level: LogLevel };
  security: { authSecret: string; idEncKey: string };
  session: {
    accessTtlSeconds: number;
    refreshTtlSeconds: number;
    touchIntervalSeconds: number;
    maxDevices: number;
  };
  wechat: {
    driver: WechatDriver;
    appId: string;
    appSecret: string;
    apiBaseUrl: string;
    timeoutMs: number;
    /** 开发模式强制返回的固定 openid；为空时由 code 派生 */
    mockFixedOpenId: string | null;
  };
  ai: {
    driver: AiDriver;
    preset: AiPreset;
    baseUrl: string;
    apiKey: string;
    model: string;
    timeoutMs: number;
    maxTokens: number;
    temperature: number;
  };
  quota: { dailyLimit: number; adminUnlimited: boolean };
  auth: { adminOpenIds: string[] };
  game: { maxAskPerGame: number; retentionDays: number };
  account: { deletionCoolingDays: number };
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
const STORE_DRIVERS: StoreDriver[] = ['memory', 'sqlite', 'postgres'];
const WECHAT_DRIVERS: WechatDriver[] = ['mock', 'real'];
const AI_DRIVERS: AiDriver[] = ['mock', 'openai'];
const AI_PRESETS: AiPreset[] = ['deepseek', 'qwen', 'local', 'custom'];
const WEAK_SECRET = /change[-_ ]?me|please[-_ ]?change|your[-_ ]?secret|example|placeholder/i;

const AI_PRESET_DEFAULTS: Record<Exclude<AiPreset, 'custom'>, { baseUrl: string; model: string }> = {
  deepseek: { baseUrl: 'https://api.deepseek.com/v1', model: 'deepseek-chat' },
  qwen: { baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1', model: 'qwen-plus' },
  local: { baseUrl: 'http://127.0.0.1:8000/v1', model: 'local-model' },
};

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

function readFloat(
  raw: string | undefined,
  fallback: number,
  field: string,
  issues: string[],
  range: { min: number; max: number },
): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value) || value < range.min || value > range.max) {
    issues.push(`${field} 需为 ${range.min}–${range.max} 的数字，当前为 ${JSON.stringify(raw)}`);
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

function readAdminOpenIds(raw: string | undefined, issues: string[]): string[] {
  const value = raw?.trim();
  if (!value) return [];
  const openIds: string[] = [];
  for (const item of value.split(',')) {
    const candidate = item.trim();
    if (!candidate) continue;
    if (!/^[A-Za-z0-9_-]{3,64}$/.test(candidate)) {
      issues.push('ADMIN_OPENIDS 含非法 openid（仅允许字母、数字、下划线与短横线）');
      continue;
    }
    openIds.push(candidate);
  }
  return [...new Set(openIds)];
}

function readSecrets(env: NodeJS.ProcessEnv, issues: string[]): AppConfig['security'] {
  const authSecret = env.AUTH_SECRET?.trim() ?? '';
  if (!authSecret) {
    issues.push('缺少 AUTH_SECRET（用于 openid/unionid 与令牌的 HMAC），可运行 npm run gen:secrets 生成');
  } else if (authSecret.length < 32) {
    issues.push('AUTH_SECRET 长度需不少于 32 个字符');
  } else if (WEAK_SECRET.test(authSecret)) {
    issues.push('AUTH_SECRET 仍是示例占位值，请更换为随机密钥');
  }

  const idEncKey = env.WECHAT_ENC_KEY?.trim() ?? '';
  if (!idEncKey) {
    issues.push('缺少 WECHAT_ENC_KEY（openid/unionid AES-256-GCM 密钥），可运行 npm run gen:secrets 生成');
  } else {
    try {
      decodeKey(idEncKey, 'WECHAT_ENC_KEY');
    } catch (error) {
      issues.push((error as Error).message);
    }
  }

  return { authSecret, idEncKey };
}

function readAiConfig(env: NodeJS.ProcessEnv, nodeEnv: string, issues: string[]): AppConfig['ai'] {
  const driver = readEnum(env.AI_DRIVER, 'mock', AI_DRIVERS, 'AI_DRIVER', issues);
  const preset = readEnum(env.AI_PRESET, 'deepseek', AI_PRESETS, 'AI_PRESET', issues);
  const allowMock = readBool(env.ALLOW_MOCK_AI_IN_PRODUCTION, false, 'ALLOW_MOCK_AI_IN_PRODUCTION', issues);
  if (nodeEnv === 'production' && driver === 'mock' && !allowMock) {
    issues.push('生产环境禁止 AI_DRIVER=mock；请配置 OpenAI 兼容服务，或显式设置 ALLOW_MOCK_AI_IN_PRODUCTION=true');
  }

  const defaults = preset === 'custom' ? { baseUrl: '', model: '' } : AI_PRESET_DEFAULTS[preset];
  const baseUrl = readString(env.AI_BASE_URL, defaults.baseUrl);
  const model = readString(env.AI_MODEL, defaults.model);
  const apiKey = env.AI_API_KEY?.trim() ?? '';

  if (driver === 'openai') {
    if (!baseUrl) issues.push('AI_BASE_URL 不能为空（OpenAI 兼容服务地址）');
    if (!model) issues.push('AI_MODEL 不能为空');
    if (!apiKey && preset !== 'local') issues.push('AI_API_KEY 不能为空（本地模型可留空）');
  }

  return {
    driver,
    preset,
    baseUrl,
    apiKey,
    model,
    timeoutMs: readInt(env.AI_TIMEOUT_MS, 45_000, 'AI_TIMEOUT_MS', issues, { min: 1000, max: 180_000 }),
    maxTokens: readInt(env.AI_MAX_TOKENS, 4096, 'AI_MAX_TOKENS', issues, { min: 256, max: 32_768 }),
    temperature: readFloat(env.AI_TEMPERATURE, 0.8, 'AI_TEMPERATURE', issues, { min: 0, max: 2 }),
  };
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
  const driver = readEnum(env.STORE_DRIVER, 'sqlite', STORE_DRIVERS, 'STORE_DRIVER', issues);
  const storeFile = path.resolve(cwd, readString(env.STORE_FILE, path.join(dataDir, 'progress.sqlite')));
  const databaseUrl = env.DATABASE_URL?.trim() || null;
  if (driver === 'postgres' && !databaseUrl) {
    issues.push('STORE_DRIVER=postgres 时必须提供 DATABASE_URL');
  }

  const contentFileRaw = env.CONTENT_FILE?.trim();
  const contentFile = contentFileRaw ? path.resolve(cwd, contentFileRaw) : null;

  const security = readSecrets(env, issues);
  const adminOpenIds = readAdminOpenIds(env.ADMIN_OPENIDS, issues);

  const wechatDriver = readEnum(env.WECHAT_DRIVER, 'mock', WECHAT_DRIVERS, 'WECHAT_DRIVER', issues);
  const allowMockWechat = readBool(
    env.ALLOW_MOCK_WECHAT_IN_PRODUCTION,
    false,
    'ALLOW_MOCK_WECHAT_IN_PRODUCTION',
    issues,
  );
  if (nodeEnv === 'production' && wechatDriver === 'mock' && !allowMockWechat) {
    issues.push('生产环境禁止 WECHAT_DRIVER=mock；请配置微信 appid/secret，或显式允许 mock');
  }
  const wechatAppId = env.WECHAT_APP_ID?.trim() ?? '';
  const wechatAppSecret = env.WECHAT_APP_SECRET?.trim() ?? '';
  if (wechatDriver === 'real') {
    if (!wechatAppId) issues.push('WECHAT_DRIVER=real 时缺少 WECHAT_APP_ID');
    if (!wechatAppSecret) issues.push('WECHAT_DRIVER=real 时缺少 WECHAT_APP_SECRET');
  }

  const bodyLimitBytes = readInt(env.MAX_BODY_BYTES, 64 * 1024, 'MAX_BODY_BYTES', issues, {
    min: 1024,
    max: 1024 * 1024,
  });
  const trustProxy = readBool(env.TRUST_PROXY, false, 'TRUST_PROXY', issues);

  const corsOrigins = readCorsOrigins(env.CORS_ORIGINS, issues);
  if (nodeEnv === 'production' && corsOrigins === '*') {
    issues.push('生产环境禁止 CORS_ORIGINS=*；请配置 H5 正式域名白名单');
  }
  const corsAllowCredentials = readBool(env.CORS_ALLOW_CREDENTIALS, false, 'CORS_ALLOW_CREDENTIALS', issues);
  const corsMaxAgeSeconds = readInt(env.CORS_MAX_AGE_SECONDS, 600, 'CORS_MAX_AGE_SECONDS', issues, {
    min: 0,
    max: 86400,
  });

  const accessTtlSeconds = readInt(env.ACCESS_TOKEN_TTL_SECONDS, 2 * 3600, 'ACCESS_TOKEN_TTL_SECONDS', issues, {
    min: 60,
    max: 24 * 3600,
  });
  const refreshTtlSeconds = readInt(
    env.REFRESH_TOKEN_TTL_SECONDS,
    30 * 24 * 3600,
    'REFRESH_TOKEN_TTL_SECONDS',
    issues,
    { min: 3600, max: 365 * 24 * 3600 },
  );
  const sessionTouchIntervalSeconds = readInt(
    env.SESSION_TOUCH_INTERVAL_SECONDS,
    3600,
    'SESSION_TOUCH_INTERVAL_SECONDS',
    issues,
    { min: 60, max: 86400 },
  );
  const maxDevices = readInt(env.MAX_SESSIONS_PER_USER, 3, 'MAX_SESSIONS_PER_USER', issues, { min: 1, max: 10 });

  const dailyLimit = readInt(env.DAILY_QUOTA_LIMIT, 5, 'DAILY_QUOTA_LIMIT', issues, { min: 1, max: 1000 });
  const adminUnlimited = readBool(env.ADMIN_UNLIMITED, true, 'ADMIN_UNLIMITED', issues);

  const maxAskPerGame = readInt(env.GAME_MAX_ASKS, 20, 'GAME_MAX_ASKS', issues, { min: 1, max: 100 });
  const retentionDays = readInt(env.GAME_RETENTION_DAYS, 180, 'GAME_RETENTION_DAYS', issues, { min: 1, max: 3650 });
  const deletionCoolingDays = readInt(env.DELETION_COOLING_DAYS, 15, 'DELETION_COOLING_DAYS', issues, {
    min: 1,
    max: 90,
  });

  // AI 配置需要在抛出配置错误之前收集，否则其它字段的错误会掩盖 AI 校验
  const ai = readAiConfig(env, nodeEnv, issues);

  if (issues.length > 0) throw new ConfigError(issues);

  return {
    nodeEnv,
    host,
    port,
    dataDir,
    store: { driver, file: storeFile, databaseUrl },
    contentFile,
    cors: { origins: corsOrigins, allowCredentials: corsAllowCredentials, maxAgeSeconds: corsMaxAgeSeconds },
    http: { bodyLimitBytes, trustProxy },
    log: { level },
    security,
    session: {
      accessTtlSeconds,
      refreshTtlSeconds,
      touchIntervalSeconds: sessionTouchIntervalSeconds,
      maxDevices,
    },
    wechat: {
      driver: wechatDriver,
      appId: wechatAppId,
      appSecret: wechatAppSecret,
      apiBaseUrl: readString(env.WECHAT_API_BASE_URL, 'https://api.weixin.qq.com').replace(/\/+$/, ''),
      timeoutMs: readInt(env.WECHAT_TIMEOUT_MS, 8000, 'WECHAT_TIMEOUT_MS', issues, { min: 1000, max: 30_000 }),
      mockFixedOpenId: env.WECHAT_MOCK_FIXED_OPENID?.trim() || null,
    },
    ai,
    quota: { dailyLimit, adminUnlimited },
    auth: { adminOpenIds },
    game: { maxAskPerGame, retentionDays },
    account: { deletionCoolingDays },
  };
}
