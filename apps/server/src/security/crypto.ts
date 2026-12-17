import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from 'node:crypto';

/** 应用层加密与哈希所需的密钥材料，只在进程内存中使用，不落库、不进日志 */
export interface SecurityContext {
  authSecret: string;
  idKey: Buffer;
}

export function createSecurityContext(input: { authSecret: string; idEncKey: string }): SecurityContext {
  return { authSecret: input.authSecret, idKey: decodeKey(input.idEncKey, 'WECHAT_ENC_KEY') };
}

/** 接受 32 字节 base64 或 64 位 hex；长度不对直接报错，避免用错密钥加密数据 */
export function decodeKey(raw: string, field: string): Buffer {
  const value = raw.trim();
  const buffer = /^[0-9a-fA-F]{64}$/.test(value) ? Buffer.from(value, 'hex') : Buffer.from(value, 'base64');
  if (buffer.length !== 32) {
    throw new Error(`${field} 需为 32 字节密钥（base64 或 64 位 hex）`);
  }
  return buffer;
}

/** openid 哈希：HMAC-SHA256，用于唯一索引与查询，不可逆 */
export function hashOpenId(openId: string, secret: string): string {
  return createHmac('sha256', secret).update(`openid:${openId}`).digest('hex');
}

/** unionid 哈希：与 openid 使用不同前缀，避免跨字段碰撞 */
export function hashUnionId(unionId: string, secret: string): string {
  return createHmac('sha256', secret).update(`unionid:${unionId}`).digest('hex');
}

/** 客户端 IP 只以哈希形式入库，用于风控与限频 */
export function hashIp(ip: string, secret: string): string {
  return createHmac('sha256', secret).update(`ip:${ip}`).digest('hex');
}

/** 会话 token 为 32 字节随机串，直接用 SHA-256 存储即可 */
export function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function generateSessionToken(): string {
  return randomBytes(32).toString('base64url');
}

export function generateId(): string {
  return randomUUID();
}

/**
 * 敏感标识（openid / unionid）应用层加密：AES-256-GCM。
 * 存储格式版本化：v1.<iv base64>.<authTag base64>.<密文 base64>，便于将来轮换算法。
 */
export function encryptIdentifier(value: string, key: Buffer): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(value, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1.${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptIdentifier(payload: string, key: Buffer): string {
  const [version, ivPart, tagPart, dataPart] = payload.split('.');
  if (version !== 'v1' || !ivPart || !tagPart || !dataPart) {
    throw new Error('敏感标识密文格式不合法');
  }
  const decipher = createDecipheriv('aes-256-gcm', key, Buffer.from(ivPart, 'base64'));
  decipher.setAuthTag(Buffer.from(tagPart, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(dataPart, 'base64')), decipher.final()]).toString('utf8');
}

export function maskOpenId(openId: string): string {
  if (openId.length <= 6) return '****';
  return `${openId.slice(0, 4)}****${openId.slice(-4)}`;
}

export function safeEqualHex(a: string, b: string): boolean {
  const bufferA = Buffer.from(a, 'hex');
  const bufferB = Buffer.from(b, 'hex');
  if (bufferA.length !== bufferB.length || bufferA.length === 0) return false;
  return timingSafeEqual(bufferA, bufferB);
}
