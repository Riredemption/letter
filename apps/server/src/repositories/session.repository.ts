export interface SessionRecord {
  id: string;
  userId: string;
  /** 会话 token 的 SHA-256，明文 token 只在登录响应里出现一次 */
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  tokenHash: string;
  createdAt: string;
  lastUsedAt: string;
  expiresAt: string;
}

export interface SessionRepository {
  create(input: CreateSessionInput): Promise<void>;
  findByTokenHash(tokenHash: string): Promise<SessionRecord | null>;
  /** 滑动续期：更新最后使用时间与过期时间 */
  touch(id: string, lastUsedAt: string, expiresAt: string): Promise<void>;
  revoke(id: string, at: string): Promise<void>;
  deleteByUserId(userId: string): Promise<void>;
}
