export type UserRole = 'member' | 'admin';

export function isUserRole(value: unknown): value is UserRole {
  return value === 'member' || value === 'admin';
}

/** 对外暴露的用户结构：绝不包含手机号密文与哈希 */
export interface PublicUser {
  id: string;
  nickname: string | null;
  role: UserRole;
  /** 手机号掩码，例如 138****0001 */
  phoneMasked: string;
  createdAt: string;
  lastLoginAt: string | null;
}

export interface AdminUserList {
  total: number;
  limit: number;
  offset: number;
  items: PublicUser[];
}
