import Taro from '@tarojs/taro'

import type { AuthResponse } from '@/content'
import {
  clearAuthSession,
  getAccessToken,
  getAccessExpiresAt,
  getRefreshToken,
  readAuthSession,
  saveAuthSession
} from '@/store/auth'

/** 接口基地址：留空即本地 Mock 模式，不发任何网络请求 */
const API_BASE_URL = (process.env.TARO_APP_API_BASE || '').trim().replace(/\/+$/, '')

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface RequestOptions {
  method?: HttpMethod
  data?: unknown
  auth?: boolean
  timeout?: number
}

export class ApiError extends Error {
  statusCode: number

  constructor(message: string, statusCode = 0) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
  }
}

/** 401：登录失效或未登录 */
export class ApiAuthError extends ApiError {
  constructor(message = '登录状态已失效，请重新登录') {
    super(message, 401)
    this.name = 'ApiAuthError'
  }
}

/** 403：身份不允许（例如游客越权进入第二幕） */
export class ApiForbiddenError extends ApiError {
  constructor(message = '当前身份无权进行此操作') {
    super(message, 403)
    this.name = 'ApiForbiddenError'
  }
}

/** 429：额度或频率受限 */
export class ApiRateLimitError extends ApiError {
  retryAfter?: number

  constructor(message = '今日额度已用完，请稍后再试', retryAfter?: number) {
    super(message, 429)
    this.name = 'ApiRateLimitError'
    this.retryAfter = retryAfter
  }
}

/** 网络不可用：页面应切本地缓存 */
export class ApiNetworkError extends ApiError {
  constructor(message = '网络连接失败，请检查网络后重试') {
    super(message, 0)
    this.name = 'ApiNetworkError'
  }
}

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

function messageFromBody(data: unknown): string | null {
  if (!data || typeof data !== 'object') return null
  const body = data as { message?: unknown; error?: unknown }
  if (typeof body.message === 'string' && body.message) return body.message
  if (typeof body.error === 'string' && body.error) return body.error
  return null
}

function retryAfterFrom(data: unknown, header?: Record<string, string>): number | undefined {
  if (header) {
    const raw = header['retry-after'] ?? header['Retry-After']
    if (raw) {
      const parsed = Number(raw)
      if (Number.isFinite(parsed)) return parsed
    }
  }
  if (data && typeof data === 'object') {
    const retryAfter = (data as { retryAfter?: unknown }).retryAfter
    if (typeof retryAfter === 'number') return retryAfter
  }
  return undefined
}

async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const auth = options.auth !== false
  const token = auth ? getAccessToken() : null
  const header: Record<string, string> = { 'content-type': 'application/json' }
  if (token) header.Authorization = `Bearer ${token}`

  let response: Taro.request.SuccessCallbackResult<T>
  try {
    response = await Taro.request<T>({
      url: `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`,
      method: options.method || 'GET',
      data: options.data,
      header,
      timeout: options.timeout ?? 8000
    })
  } catch (error) {
    console.warn('[http] 网络请求失败', path, error)
    throw new ApiNetworkError()
  }

  const { statusCode } = response
  if (statusCode >= 200 && statusCode < 300) return response.data

  const message = messageFromBody(response.data)
  if (statusCode === 401) throw new ApiAuthError(message ?? undefined)
  if (statusCode === 403) throw new ApiForbiddenError(message ?? undefined)
  if (statusCode === 429) throw new ApiRateLimitError(message ?? undefined, retryAfterFrom(response.data, response.header))
  throw new ApiError(message ?? `请求失败（${statusCode}）`, statusCode)
}

let refreshTask: Promise<void> | null = null

async function doRefresh(): Promise<void> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) throw new ApiAuthError('登录状态已失效，请重新登录')

  try {
    const response = await send<AuthResponse>('/api/auth/refresh', {
      method: 'POST',
      data: { refreshToken },
      auth: false
    })
    saveAuthSession(response, readAuthSession().user)
  } catch (error) {
    clearAuthSession()
    throw error instanceof ApiAuthError ? error : new ApiAuthError('登录状态已失效，请重新登录')
  }
}

/** 单飞刷新：并发 401 只触发一次 /api/auth/refresh */
export function refreshSession(): Promise<void> {
  if (!refreshTask) {
    refreshTask = doRefresh().finally(() => {
      refreshTask = null
    })
  }
  return refreshTask
}

async function ensureFreshToken(): Promise<void> {
  if (!getAccessToken()) return
  const expiresAt = getAccessExpiresAt()
  if (expiresAt && expiresAt - Date.now() <= 60_000 && getRefreshToken()) {
    await refreshSession()
  }
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiNetworkError('未配置 TARO_APP_API_BASE，当前使用本地 Mock')
  }

  const auth = options.auth !== false
  if (auth) await ensureFreshToken()

  try {
    return await send<T>(path, options)
  } catch (error) {
    if (auth && error instanceof ApiAuthError && getRefreshToken()) {
      await refreshSession()
      return send<T>(path, options)
    }
    throw error
  }
}

/** 统一给页面用的错误文案 */
export function toErrorMessage(error: unknown): string {
  if (error instanceof ApiRateLimitError) {
    return error.retryAfter ? `${error.message}（约 ${error.retryAfter} 秒后恢复）` : error.message
  }
  if (error instanceof ApiAuthError) return error.message
  if (error instanceof ApiForbiddenError) return error.message
  if (error instanceof ApiNetworkError) return error.message
  if (error instanceof ApiError) return error.message
  if (error instanceof Error && error.message) return error.message
  return '操作失败，请稍后再试'
}
