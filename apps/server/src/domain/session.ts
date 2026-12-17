import type { UserRole } from '../domain/user.ts';

/** 已登录会话的身份信息，HTTP 层与业务层共用 */
export interface SessionIdentity {
  sessionId: string;
  userId: string;
  role: UserRole;
  /** 本次请求时的会话过期时间（滑动续期后可能被延长） */
  expiresAt: string;
}
