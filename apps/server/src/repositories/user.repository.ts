import type { UserRole } from '../domain/user.ts';

export interface UserRecord {
  id: string;
  /** 手机号 HMAC-SHA256，用于唯一索引与查询 */
  phoneHash: string;
  /** 手机号 AES-256-GCM 密文，任何接口都不得原样返回 */
  phoneEnc: string;
  nickname: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface CreateUserInput {
  id: string;
  phoneHash: string;
  phoneEnc: string;
  nickname: string | null;
  role: UserRole;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface ListUsersInput {
  limit: number;
  offset: number;
}

/** 手机号唯一冲突（并发注册兜底） */
export class DuplicatePhoneError extends Error {
  constructor() {
    super('手机号已存在');
    this.name = 'DuplicatePhoneError';
  }
}

export interface UserRepository {
  findById(id: string): Promise<UserRecord | null>;
  findByPhoneHash(phoneHash: string): Promise<UserRecord | null>;
  create(input: CreateUserInput): Promise<UserRecord>;
  markLogin(id: string, at: string): Promise<void>;
  updateRole(id: string, role: UserRole): Promise<void>;
  list(input: ListUsersInput): Promise<UserRecord[]>;
  count(): Promise<number>;
  deleteById(id: string): Promise<void>;
}
