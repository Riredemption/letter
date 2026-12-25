import type { AuthResponse, UserProfile } from '@/content'

import { readStorageValue, removeStorageValue, writeStorageValue } from './storage'

const ACCESS_TOKEN_KEY = 'scriptkill_access_token_v1'
const REFRESH_TOKEN_KEY = 'scriptkill_refresh_token_v1'
const EXPIRES_AT_KEY = 'scriptkill_access_expires_v1'
const USER_KEY = 'scriptkill_user_v1'

export interface AuthSession {
  user: UserProfile | null
  accessToken: string | null
  refreshToken: string | null
  expiresAt: number | null
}

export function readAuthSession(): AuthSession {
  const user = readStorageValue<UserProfile>(USER_KEY)
  const accessToken = readStorageValue<string>(ACCESS_TOKEN_KEY)
  const refreshToken = readStorageValue<string>(REFRESH_TOKEN_KEY)
  const expiresAt = readStorageValue<number>(EXPIRES_AT_KEY)

  return {
    user: user && typeof user === 'object' && typeof user.id === 'string' ? user : null,
    accessToken: typeof accessToken === 'string' && accessToken ? accessToken : null,
    refreshToken: typeof refreshToken === 'string' && refreshToken ? refreshToken : null,
    expiresAt: typeof expiresAt === 'number' ? expiresAt : null
  }
}

export function saveAuthSession(response: AuthResponse, fallbackUser?: UserProfile | null): AuthSession {
  const user = response.user ?? fallbackUser ?? null
  const parsedExpiresAt = response.accessExpiresAt ? Date.parse(response.accessExpiresAt) : Number.NaN
  const expiresAt = Number.isFinite(parsedExpiresAt)
    ? parsedExpiresAt
    : typeof response.expiresIn === 'number'
      ? Date.now() + Math.max(0, response.expiresIn) * 1000
      : null

  writeStorageValue(ACCESS_TOKEN_KEY, response.accessToken)
  writeStorageValue(REFRESH_TOKEN_KEY, response.refreshToken)
  writeStorageValue(EXPIRES_AT_KEY, expiresAt)
  if (user) writeStorageValue(USER_KEY, user)

  return { user, accessToken: response.accessToken, refreshToken: response.refreshToken, expiresAt }
}

export function clearAuthSession(): void {
  removeStorageValue(ACCESS_TOKEN_KEY)
  removeStorageValue(REFRESH_TOKEN_KEY)
  removeStorageValue(EXPIRES_AT_KEY)
  removeStorageValue(USER_KEY)
}

export function getAccessToken(): string | null {
  return readAuthSession().accessToken
}

export function getRefreshToken(): string | null {
  return readAuthSession().refreshToken
}

export function getAccessExpiresAt(): number | null {
  return readAuthSession().expiresAt
}

export function getStoredUser(): UserProfile | null {
  return readAuthSession().user
}

export function isAccessTokenExpiring(skewMs = 60_000): boolean {
  const session = readAuthSession()
  if (!session.accessToken) return true
  if (!session.expiresAt) return false
  return session.expiresAt - Date.now() <= skewMs
}
