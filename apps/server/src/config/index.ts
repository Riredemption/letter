import path from 'node:path';
import { normalizePhone } from '../domain/phone.ts';
import { decodePhoneKey } from '../security/crypto.ts';

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';
export type StoreDriver = 'memory' | 'sqlite';
export type SmsDriver = 'dev' | 'provider';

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
  store: { driver: StoreDriver; file: string };
  contentFile: string | null;
  cors: CorsConfig;
  http: { bodyLimitBytes: number; trustProxy: boolean };
  log: { level: LogLevel };
  security: { authSecret: string; phoneEncKey: string };
  session: { ttlSeconds: number; touchIntervalSeconds: number };
  verification: {
    codeTtlSeconds: number;
    maxAttempts: number;
    sendCooldownSeconds: number;
    maxPerHour: number;
    maxPerIpPerHour: number;
  };
  quota: { dailyLimit: number; adminUnlimited: boolean };
  auth: { adminPhones: string[] };
  sms: {
    driver: SmsDriver;
    provider: { endpoint: string | null; token: string | null; signName: string | null; templateId: string | null };
  };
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
const WEAK_SECRET = /change[-_ ]?me|please[-_ ]?change|your[-_ ]?secret|example|placeholder/i;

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

function readAdminPhones(raw: string | undefined, issues: string[]): string[] {
  const value = raw?.trim();
  if (!value) return [];
  const phones: string[] = [];
  for (const item of value.split(',')) {
    const candidate = item.trim();
    if (!candidate) continue;
    try {
      phones.push(normalizePhone(candidate));
    } catch {
      issues.push(`ADMIN_PHONES 含非法手机号（已隐藏具体值），请检查`);
    }
  }
  return [...new Set(phones)];
}

function readSecrets(env: NodeJS.ProcessEnv, nodeEnv: string, issues: string[]): AppConfig['security'] {
  const authSecret = env.AUTH_SECRET?.trim() ?? '';
  if (!authSecret) {
    issues.push('缺少 AUTH_SECRET（用于手机号/验证码/IP 的 HMAC），可运行 npm run gen:secrets 生成');
  } else if (authSecret.length < 32) {
    issues.push('AUTH_SECRET 长度需不少于 32 个字符');
  } else if (WEAK_SECRET.test(authSecret)) {
    issues.push('AUTH_SECRET 仍是示例占位值，请更换为随机密钥');
  }

  const phoneEncKey = env.PHONE_ENC_KEY?.trim() ?? '';
  if (!phoneEncKey) {
    issues.push('缺少 PHONE_ENC_KEY（手机号 AES-256-GCM 密钥），可运行 npm run gen:secrets 生成');
  } else {
    try {
      decodePhoneKey(phoneEncKey);
    } catch (error) {
      issues.push(`PHONE_ENC_KEY 不合法：${(error as Error).message}`);
    }
  }

  if (nodeEnv === 'development' && !authSecret) {
    // 仅提示，不阻塞：开发环境允许先启动看接口，但写库前必须配置
    issues.push('开发环境也需要 AUTH_SECRET 才能加密落库');
  }

  return { authSecret, phoneEncKey };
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

  const security = readSecrets(env, nodeEnv, issues);
  const adminPhones = readAdminPhones(env.ADMIN_PHONES, issues);

  const smsDriver = readEnum(env.SMS_DRIVER, 'dev', ['dev', 'provider'] as const, 'SMS_DRIVER', issues);
  const allowDevSmsInProduction = readBool(
    env.ALLOW_DEV_SMS_IN_PRODUCTION,
    false,
    'ALLOW_DEV_SMS_IN_PRODUCTION',
    issues,
  );
  if (nodeEnv === 'production' && smsDriver === 'dev' && !allowDevSmsInProduction) {
    issues.push('生产环境禁止 SMS_DRIVER=dev；请接入 provider，或显式设置 ALLOW_DEV_SMS_IN_PRODUCTION=true');
  }

  const bodyLimitBytes = readInt(env.MAX_BODY_BYTES, 64 * 1024, 'MAX_BODY_BYTES', issues, {
    min: 1024,
    max: 1024 * 1024,
  });
  const trustProxy = readBool(env.TRUST_PROXY, false, 'TRUST_PROXY', issues);

  const corsOrigins = readCorsOrigins(env.CORS_ORIGINS, issues);
  const corsAllowCredentials = readBool(env.CORS_ALLOW_CREDENTIALS, false, 'CORS_ALLOW_CREDENTIALS', issues);
  const corsMaxAgeSeconds = readInt(env.CORS_MAX_AGE_SECONDS, 600, 'CORS_MAX_AGE_SECONDS', issues, {
    min: 0,
    max: 86400,
  });

  const sessionTtlSeconds = readInt(env.SESSION_TTL_SECONDS, 30 * 24 * 3600, 'SESSION_TTL_SECONDS', issues, {
    min: 60,
    max: 365 * 24 * 3600,
  });
  const sessionTouchIntervalSeconds = readInt(
    env.SESSION_TOUCH_INTERVAL_SECONDS,
    3600,
    'SESSION_TOUCH_INTERVAL_SECONDS',
    issues,
    { min: 60, max: 86400 },
  );

  const codeTtlSeconds = readInt(env.CODE_TTL_SECONDS, 300, 'CODE_TTL_SECONDS', issues, { min: 1, max: 1800 });
  const codeMaxAttempts = readInt(env.CODE_MAX_ATTEMPTS, 5, 'CODE_MAX_ATTEMPTS', issues, { min: 1, max: 10 });
  const sendCooldownSeconds = readInt(env.CODE_SEND_COOLDOWN_SECONDS, 60, 'CODE_SEND_COOLDOWN_SECONDS', issues, {
    min: 0,
    max: 3600,
  });
  const codeMaxPerHour = readInt(env.CODE_MAX_PER_HOUR, 5, 'CODE_MAX_PER_HOUR', issues, { min: 1, max: 100 });
  const codeMaxPerIpPerHour = readInt(env.CODE_MAX_PER_IP_PER_HOUR, 20, 'CODE_MAX_PER_IP_PER_HOUR', issues, {
    min: 1,
    max: 1000,
  });

  const dailyLimit = readInt(env.DAILY_QUOTA_LIMIT, 5, 'DAILY_QUOTA_LIMIT', issues, { min: 1, max: 1000 });
  const adminUnlimited = readBool(env.ADMIN_UNLIMITED, true, 'ADMIN_UNLIMITED', issues);

  if (issues.length > 0) throw new ConfigError(issues);

  return {
    nodeEnv,
    host,
    port,
    dataDir,
    store: { driver, file: storeFile },
    contentFile,
    cors: { origins: corsOrigins, allowCredentials: corsAllowCredentials, maxAgeSeconds: corsMaxAgeSeconds },
    http: { bodyLimitBytes, trustProxy },
    log: { level },
    security,
    session: { ttlSeconds: sessionTtlSeconds, touchIntervalSeconds: sessionTouchIntervalSeconds },
    verification: {
      codeTtlSeconds,
      maxAttempts: codeMaxAttempts,
      sendCooldownSeconds,
      maxPerHour: codeMaxPerHour,
      maxPerIpPerHour: codeMaxPerIpPerHour,
    },
    quota: { dailyLimit, adminUnlimited },
    auth: { adminPhones },
    sms: {
      driver: smsDriver,
      provider: {
        endpoint: env.SMS_PROVIDER_ENDPOINT?.trim() || null,
        token: env.SMS_PROVIDER_TOKEN?.trim() || null,
        signName: env.SMS_SIGN_NAME?.trim() || null,
        templateId: env.SMS_TEMPLATE_ID?.trim() || null,
      },
    },
  };
}
