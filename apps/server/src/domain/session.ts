import type { UserRole } from './user.ts';

/** 微信登录平台：小程序或 H5 */
export type LoginPlatform = 'miniapp' | 'h5';

export const LOGIN_PLATFORMS: LoginPlatform[] = ['miniapp', 'h5'];

export function isLoginPlatform(value: unknown): value is LoginPlatform {
  return value === 'miniapp' || value === 'h5';
}

/** 已登录会话的身份信息，HTTP 层与业务层共用 */
export interface SessionIdentity {
  sessionId: string;
  userId: string;
  role: UserRole;
  deviceId: string;
  platform: LoginPlatform;
  /** access token 过期时间 */
  accessExpiresAt: string;
}
