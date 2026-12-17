import type { LoginPlatform } from '../domain/session.ts';

export interface SessionRecord {
  id: string;
  userId: string;
  /** access token 的 SHA-256，明文只在登录/刷新响应里出现一次 */
  accessHash: string;
  /** refresh token 的 SHA-256 */
  refreshHash: string;
  /** 上一次轮换前的 refresh 哈希，用于识别 refresh 重放 */
  previousRefreshHash: string | null;
  /** 轮换族：同一设备连续 refresh 共享，用于重用检测 */
  familyId: string;
  deviceId: string;
  deviceName: string | null;
  platform: LoginPlatform;
  createdAt: string;
  lastUsedAt: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  rotatedAt: string | null;
  revokedAt: string | null;
}

export interface CreateSessionInput {
  id: string;
  userId: string;
  accessHash: string;
  refreshHash: string;
  familyId: string;
  deviceId: string;
  deviceName: string | null;
  platform: LoginPlatform;
  createdAt: string;
  lastUsedAt: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
}

export interface RotateSessionInput {
  /** 旧 refresh 哈希，作为并发 CAS 条件 */
  currentRefreshHash: string;
  accessHash: string;
  refreshHash: string;
  accessExpiresAt: string;
  refreshExpiresAt: string;
  rotatedAt: string;
}

export interface SessionRepository {
  /**
   * 创建设备会话，并保证同一用户活跃会话不超过 maxActive。
   * 超出时吊销最久未使用的会话，返回被吊销的会话 ID。
   */
  createWithLimit(input: CreateSessionInput, maxActive: number): Promise<{ evictedSessionIds: string[] }>;
  findByAccessHash(accessHash: string): Promise<SessionRecord | null>;
  findByRefreshHash(refreshHash: string): Promise<SessionRecord | null>;
  /** 原子轮换 refresh；旧 refresh 已被换掉时返回 false */
  rotate(input: RotateSessionInput): Promise<boolean>;
  /** 节流更新最后使用时间 */
  touch(id: string, lastUsedAt: string): Promise<void>;
  revoke(id: string, at: string): Promise<void>;
  revokeAllByUserId(userId: string, at: string): Promise<void>;
  /** 同一轮换族全部吊销（refresh 重用检测） */
  revokeFamily(familyId: string, at: string): Promise<void>;
  listActiveByUserId(userId: string, nowIso: string): Promise<SessionRecord[]>;
  deleteByUserId(userId: string): Promise<void>;
}
