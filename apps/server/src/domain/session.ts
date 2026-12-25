import type { UserRole } from './user.ts';

/** 微信登录平台：小程序或 H5 */
export type LoginPlatform = 'miniapp' | 'h5';

export const LOGIN_PLATFORMS: LoginPlatform[] = ['miniapp', 'h5'];

/** 入参允许的取值：weapp 为 miniapp 的等价别名（落库统一为 miniapp） */
export const LOGIN_PLATFORM_INPUTS = ['miniapp', 'h5', 'weapp'] as const;

export function isLoginPlatform(value: unknown): value is LoginPlatform {
  return value === 'miniapp' || value === 'h5';
}

/** 归一化客户端传入的 platform；非法值返回 null，由调用方给出带可选值的报错 */
export function normalizeLoginPlatform(value: unknown): LoginPlatform | null {
  if (value === 'weapp') return 'miniapp';
  return isLoginPlatform(value) ? value : null;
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
