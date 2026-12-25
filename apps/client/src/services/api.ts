import type {
  AskPayload,
  AskResponse,
  AuthResponse,
  CreateGamePayload,
  FinishPayload,
  FinishResponse,
  GameBundle,
  GameSummary,
  QuotaInfo,
  ThemePreset,
  UserProfile,
  WechatLoginPayload
} from '@/content'
import { getDeviceId, getDeviceName } from '@/store/device'
import { getGameProgress } from '@/store/progress'

import { isApiConfigured, refreshSession, request } from './http'
import * as mock from './mock'
import {
  mapAskResponse,
  mapAuthResponse,
  mapFinishResponse,
  mapGameDetail,
  mapGameSummary,
  mapProgressView,
  mapQuota,
  mapThemesPayload,
  mapUser,
  type ServerProgressState,
  type ServerProgressView
} from './serverAdapter'

export type { AskPayload, CreateGamePayload, FinishPayload, WechatLoginPayload } from '@/content'
export { isApiConfigured, refreshSession }

/**
 * 接口门面：配置了 TARO_APP_API_BASE 走真实 HTTP，否则走本地 Mock。
 * 真实接口统一在此解包 {data} 并映射为页面使用的结构。
 */
export async function apiLoginWechat(payload: WechatLoginPayload): Promise<AuthResponse> {
  if (!isApiConfigured()) return mock.login(payload)
  const raw = await request<unknown>('/api/auth/wechat', {
    method: 'POST',
    data: {
      ...payload,
      deviceId: payload.deviceId ?? getDeviceId(),
      deviceName: payload.deviceName ?? getDeviceName()
    },
    auth: false
  })
  return mapAuthResponse(raw)
}

/**
 * 开发/演示登录：
 * - 已配置后端时走服务端微信 mock 驱动（code: mock:demo-h5），便于桌面 H5 联调；
 * - 未配置后端时走本地 Mock 账号。
 */
export async function apiLoginDemo(): Promise<AuthResponse> {
  if (!isApiConfigured()) return mock.login({ code: 'mock-demo', platform: 'h5' })
  const raw = await request<unknown>('/api/auth/wechat', {
    method: 'POST',
    data: {
      code: 'mock:demo-h5',
      platform: 'h5',
      deviceId: getDeviceId(),
      deviceName: 'H5 Demo',
      nickname: '演示侦探'
    },
    auth: false
  })
  return mapAuthResponse(raw)
}

export async function apiFetchMe(): Promise<UserProfile> {
  if (!isApiConfigured()) return mock.getMe()
  const raw = await request<unknown>('/api/me')
  return mapUser(raw)
}

export async function apiFetchThemes(): Promise<ThemePreset[]> {
  if (!isApiConfigured()) return mock.getThemes()
  const raw = await request<unknown>('/api/themes')
  return mapThemesPayload(raw)
}

export async function apiCreateGame(payload: CreateGamePayload): Promise<GameBundle> {
  if (!isApiConfigured()) return mock.createGame(payload)
  const raw = await request<unknown>('/api/games', {
    method: 'POST',
    data: {
      // 服务端字段 theme 必须是题材 id；themeId 一并携带，服务端会忽略未知字段
      theme: payload.themeId ?? payload.theme,
      themeId: payload.themeId,
      style: payload.style
    }
  })
  return mapGameDetail(raw)
}

export async function apiFetchGame(gameId: string): Promise<GameBundle> {
  if (!isApiConfigured()) return mock.getGame(gameId)
  const raw = await request<unknown>(`/api/games/${encodeURIComponent(gameId)}`)
  return mapGameDetail(raw, getGameProgress(gameId))
}

export async function apiAskGame(gameId: string, payload: AskPayload): Promise<AskResponse> {
  if (!isApiConfigured()) return mock.ask(gameId, payload)
  const raw = await request<unknown>(`/api/games/${encodeURIComponent(gameId)}/ask`, {
    method: 'POST',
    data: { question: payload.question, actId: payload.actId }
  })
  return mapAskResponse(raw)
}

export async function apiFinishGame(gameId: string, payload: FinishPayload): Promise<FinishResponse> {
  if (!isApiConfigured()) return mock.finishGame(gameId, payload)
  const raw = await request<unknown>(`/api/games/${encodeURIComponent(gameId)}/finish`, {
    method: 'POST',
    data: { culpritId: payload.culpritId, reasoning: payload.reasoning }
  })
  return mapFinishResponse(raw, getGameProgress(gameId))
}

/** 服务端返回 { total, limit, offset, retentionDays, items }，这里只取 items 并容错 */
export async function apiFetchGames(): Promise<GameSummary[]> {
  if (!isApiConfigured()) return mock.getGames()
  const raw = await request<unknown>('/api/games')
  const items = Array.isArray(raw)
    ? raw
    : raw && typeof raw === 'object' && Array.isArray((raw as { items?: unknown }).items)
      ? ((raw as { items: unknown[] }).items)
      : []
  return items.map(item => {
    const id = item && typeof item === 'object' ? (item as { id?: unknown }).id : ''
    return mapGameSummary(item, typeof id === 'string' ? getGameProgress(id) : null)
  })
}

export async function apiFetchQuota(): Promise<QuotaInfo> {
  if (!isApiConfigured()) return mock.getQuota()
  const raw = await request<unknown>('/api/quota')
  return mapQuota(raw)
}

export async function apiFetchProgress(): Promise<ServerProgressView> {
  if (!isApiConfigured()) {
    return { owner: 'user', ownerId: 'mock', revision: 0, state: null, updatedAt: null }
  }
  const raw = await request<unknown>('/api/progress')
  return mapProgressView(raw)
}

export async function apiSaveProgress(
  state: ServerProgressState,
  baseRevision?: number
): Promise<ServerProgressView> {
  if (!isApiConfigured()) {
    return { owner: 'user', ownerId: 'mock', revision: 0, state, updatedAt: new Date().toISOString() }
  }
  const raw = await request<unknown>('/api/progress', {
    method: 'PUT',
    data: { state, baseRevision }
  })
  return mapProgressView(raw)
}

/** 登录后把本机匿名进度合并到账号（幂等，可能返回 already-merged） */
export async function apiMergeProgress(deviceId: string): Promise<{ merged: boolean; revision: number; reason?: string }> {
  if (!isApiConfigured()) return { merged: false, revision: 0, reason: 'mock' }
  const raw = await request<unknown>('/api/progress/merge', {
    method: 'POST',
    data: { deviceId }
  })
  const view = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  return {
    merged: view.merged === true,
    revision: typeof view.revision === 'number' ? view.revision : 0,
    reason: typeof view.reason === 'string' ? view.reason : undefined
  }
}
