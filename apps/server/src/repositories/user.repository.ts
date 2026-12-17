import type { UserRole, UserStatus } from '../domain/user.ts';

export interface UserRecord {
  id: string;
  /** openid HMAC-SHA256，用于唯一索引与查询 */
  openIdHash: string;
  /** openid AES-256-GCM 密文，任何接口都不得原样返回 */
  openIdEnc: string;
  /** unionid 哈希与密文，可为空 */
  unionIdHash: string | null;
  unionIdEnc: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  createdAt: string;
  lastLoginAt: string | null;
  deletionRequestedAt: string | null;
  deletionScheduledAt: string | null;
}

export interface CreateUserInput {
  id: string;
  openIdHash: string;
  openIdEnc: string;
  unionIdHash: string | null;
  unionIdEnc: string | null;
  nickname: string | null;
  avatarUrl: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ListUsersInput {
  limit: number;
  offset: number;
}

/** openid 唯一冲突（并发注册兜底） */
export class DuplicateOpenIdError extends Error {
  constructor() {
    super('该微信账号已存在');
    this.name = 'DuplicateOpenIdError';
  }
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByOpenIdHash(openIdHash: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  markLogin(id: string, at: string): Promise<void>;
  updateRole(id: string, role: UserRole): Promise<void>;
  list(input: ListUsersInput): Promise<UserRecord[]>;
  count(): Promise<number>;
  /** 注销冷静期：标记 pending_deletion */
  markPendingDeletion(id: string, requestedAt: string, scheduledAt: string): Promise<void>;
  /** 冷静期内登录：撤销注销 */
  restoreActive(id: string): Promise<void>;
  /** 到期应物理删除的账号 */
  findDueDeletions(nowIso: string, limit: number): Promise<UserRecord[]>;
  deleteById(id: string): Promise<void>;
}
