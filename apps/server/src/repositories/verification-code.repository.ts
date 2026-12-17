export interface VerificationCodeRecord {
  id: string;
  phoneHash: string;
  /** 验证码 HMAC，明文只在发送瞬间存在于内存 */
  codeHash: string;
  ipHash: string | null;
  attempts: number;
  maxAttempts: number;
  expiresAt: string;
  consumedAt: string | null;
  createdAt: string;
}

export interface CreateVerificationCodeInput {
  id: string;
  phoneHash: string;
  codeHash: string;
  ipHash: string | null;
  maxAttempts: number;
  expiresAt: string;
  createdAt: string;
}

export interface VerificationCodeRepository {
  create(input: CreateVerificationCodeInput): Promise<void>;
  /** 取该手机号最近一条记录（无论是否已用/过期），用于区分「过期」和「错误」 */
  findLatestByPhone(phoneHash: string): Promise<VerificationCodeRecord | null>;
  /** 原子自增，返回自增后的次数 */
  incrementAttempts(id: string): Promise<number>;
  /** 原子消费：仅在未被消费时成功 */
  consume(id: string, at: string): Promise<boolean>;
  /** 作废该手机号所有未消费验证码，保证同一时刻只有一条有效 */
  invalidateActive(phoneHash: string, at: string): Promise<void>;
  countSentSince(phoneHash: string, sinceIso: string): Promise<number>;
  countSentByIpSince(ipHash: string, sinceIso: string): Promise<number>;
  deleteByPhoneHash(phoneHash: string): Promise<void>;
}
