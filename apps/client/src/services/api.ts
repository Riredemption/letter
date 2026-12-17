import type {
  AskResponse,
  AuthResponse,
  FinishResponse,
  GameBundle,
  GameSummary,
  QuotaInfo,
  ThemePreset,
  UserProfile
} from '@/content'
import type { ProgressState } from '@/store/progress'

import { isApiConfigured, refreshSession, request } from './http'
import * as mock from './mock'
import type { AskPayload, CreateGamePayload, FinishPayload, WechatLoginPayload } from './mock'

export type { AskPayload, CreateGamePayload, FinishPayload, WechatLoginPayload } from './mock'
export { isApiConfigured, refreshSession }

/**
 * 接口门面：配置了 TARO_APP_API_BASE 走真实 HTTP，否则走本地 Mock。
 * 页面只依赖这里，不关心后端是否就绪。
 */
export async function apiLoginWechat(payload: WechatLoginPayload): Promise<AuthResponse> {
  if (!isApiConfigured()) return mock.login(payload)
  return request<AuthResponse>('/api/auth/wechat', { method: 'POST', data: payload, auth: false })
}

/** 仅本地 Mock 模式可用的体验登录，用于 H5 预览完整五幕 */
export async function apiLoginDemo(): Promise<AuthResponse> {
  return mock.login({ code: 'mock-demo', platform: 'h5' })
}

export async function apiFetchMe(): Promise<UserProfile> {
  if (!isApiConfigured()) return mock.getMe()
  return request<UserProfile>('/api/me')
}

export async function apiFetchThemes(): Promise<ThemePreset[]> {
  if (!isApiConfigured()) return mock.getThemes()
  return request<ThemePreset[]>('/api/themes')
}

export async function apiCreateGame(payload: CreateGamePayload): Promise<GameBundle> {
  if (!isApiConfigured()) return mock.createGame(payload)
  return request<GameBundle>('/api/games', { method: 'POST', data: payload })
}

export async function apiFetchGame(gameId: string): Promise<GameBundle> {
  if (!isApiConfigured()) return mock.getGame(gameId)
  return request<GameBundle>(`/api/games/${encodeURIComponent(gameId)}`)
}

export async function apiAskGame(gameId: string, payload: AskPayload): Promise<AskResponse> {
  if (!isApiConfigured()) return mock.ask(gameId, payload)
  return request<AskResponse>(`/api/games/${encodeURIComponent(gameId)}/ask`, { method: 'POST', data: payload })
}

export async function apiFinishGame(gameId: string, payload: FinishPayload): Promise<FinishResponse> {
  if (!isApiConfigured()) return mock.finishGame(gameId, payload)
  return request<FinishResponse>(`/api/games/${encodeURIComponent(gameId)}/finish`, {
    method: 'POST',
    data: payload
  })
}

export async function apiFetchGames(): Promise<GameSummary[]> {
  if (!isApiConfigured()) return mock.getGames()
  return request<GameSummary[]>('/api/games')
}

export async function apiFetchQuota(): Promise<QuotaInfo> {
  if (!isApiConfigured()) return mock.getQuota()
  return request<QuotaInfo>('/api/quota')
}

export async function apiFetchProgress(): Promise<ProgressState | null> {
  if (!isApiConfigured()) return mock.getProgress()
  return request<ProgressState | null>('/api/progress')
}

export async function apiSaveProgress(progress: ProgressState): Promise<ProgressState> {
  if (!isApiConfigured()) return mock.saveProgress(progress)
  return request<ProgressState>('/api/progress', { method: 'PUT', data: progress })
}
