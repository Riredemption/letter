export type UserRole = 'member' | 'admin';
export type UserStatus = 'active' | 'pending_deletion' | 'banned';

export function isUserRole(value: unknown): value is UserRole {
  return value === 'member' || value === 'admin';
}

/** 对外暴露的用户结构：绝不包含 openid/unionid 明文、密文或哈希 */
export interface PublicUser {
  id: string;
  nickname: string | null;
  avatarUrl: string | null;
  role: UserRole;
  status: UserStatus;
  /** openid 掩码，例如 mock****dmin，仅用于排障展示 */
  openidMasked: string;
  createdAt: string;
  lastLoginAt: string | null;
  /** 注销冷静期到期时间；非 pending_deletion 时为 null */
  deletionScheduledAt: string | null;
}

export interface AdminUserList {
  total: number;
  limit: number;
  offset: number;
  items: PublicUser[];
}
