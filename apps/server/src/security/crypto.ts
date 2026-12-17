import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomInt,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

/** 应用层加密与哈希所需的密钥材料，只在进程内存中使用，不落库、不进日志 */
export interface SecurityContext {
  authSecret: string;
  phoneKey: Buffer;
}

export function createSecurityContext(input: { authSecret: string; phoneEncKey: string }): SecurityContext {
  return { authSecret: input.authSecret, phoneKey: decodePhoneKey(input.phoneEncKey) };
}

/** 接受 32 字节 base64 或 64 位 hex；长度不对直接报错，避免用错密钥加密数据 */
export function decodePhoneKey(raw: string): Buffer {
  const value = raw.trim();
  const buffer = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64');
  if (buffer.length !== 32) {
    throw new Error('PHONE_ENC_KEY 需为 32 字节密钥（base64 或 64 位 hex）');
  }
  return buffer;
}

/** 手机号哈希：HMAC-SHA256，用于唯一索引与查询，不可逆 */
export function hashPhone(phone: string, secret: string): string {
  return createHmac('sha256', secret).update(`phone:${phone}`).digest('hex');
}

/** 验证码哈希：加 pepper 后再 HMAC，避免 6 位数字被离线穷举 */
export function hashCode(phoneHash: string, code: string, secret: string): string {
  return createHmac('sha256', secret).update(`code:${phoneHash}:${code}`).digest('hex');
}

/** 客户端 IP 只以哈希形式入库，用于发送限频 */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(`ip:${ip}`).digest('hex');
}

/** 会话 token 为 32 字节随机串，直接用 SHA-256 存储即可 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function generateVerificationCode(length = 6): string {
  let code = '';
  for (let index = 0; index < length; index += 1) code += String(randomInt(0, 10));
  return code;
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function generateId(): string {
  return randomUUID();
}

/**
 * 手机号应用层加密：AES-256-GCM。
 * 存储格式版本化：v1.<iv base64>.<authTag base64>.<密文 base64>，便于将来轮换算法。
 */
export function encryptPhone(phone: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(phone, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptPhone(payload: string, key: Buffer): string {
  const [version, ivPart, tagPart, dataPart] = payload.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
    throw new Error('手机号密文格式不合法');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64')), decipher.final()]).toString('utf8');
}

export function maskPhone(phone: string): string {
  if (phone.length < 7) return '****';
  return `${phone.slice(0, 3)}****${phone.slice(-4)}`;
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'hex');
  const bufferB = Buffer.from(b, 'hex');
  if (bufferA.length !== bufferB.length || bufferA.length === 0) return false;
  return timingSafeEqual(bufferA, bufferB);
}

export function toIso(timestampMs: number): string {
  return new Date(timestampMs).toISOString();
}
