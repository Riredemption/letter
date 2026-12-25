import Taro from '@tarojs/taro'

import { getDeviceId } from '@/store/device'
import {
  clearAuthSession,
  getAccessToken,
  getAccessExpiresAt,
  getRefreshToken,
  readAuthSession,
  saveAuthSession
} from '@/store/auth'

import { mapAuthResponse } from './serverAdapter'

/** 接口基地址：留空即本地 Mock 模式，不发任何网络请求 */
const API_BASE_URL = (process.env.TARO_APP_API_BASE || '').trim().replace(/\/+$/, '')

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface RequestOptions {
  method?: HttpMethod
  data?: unknown
  auth?: boolean
  timeout?: number
}

interface ErrorPayload {
  code?: string
  message: string
  details?: unknown
  requestId?: string
  retryAfter?: number
  resetAt?: string
}

/** 统一业务错误：携带服务端 error.code / error.message / details */
export class ApiError extends Error {
  statusCode: number
  code: string
  details?: unknown
  requestId?: string

  constructor(message: string, statusCode = 0, code = 'UNKNOWN', details?: unknown) {
    super(message)
    this.name = 'ApiError'
    this.statusCode = statusCode
    this.code = code
    this.details = details
  }
}

/** 401：登录失效或未登录 */
export class ApiAuthError extends ApiError {
  constructor(message = '登录状态已失效，请重新登录', code = 'UNAUTHORIZED', details?: unknown) {
    super(message, 401, code, details)
    this.name = 'ApiAuthError'
  }
}

/** 403：身份不允许（游客越权、账号封禁、来源限制） */
export class ApiForbiddenError extends ApiError {
  constructor(message = '当前身份无权进行此操作', code = 'FORBIDDEN', details?: unknown) {
    super(message, 403, code, details)
    this.name = 'ApiForbiddenError'
  }
}

/** 429：每日额度或单局提问次数受限 */
export class ApiRateLimitError extends ApiError {
  retryAfter?: number
  resetAt?: string

  constructor(message = '今日额度已用完，请稍后再试', retryAfter?: number, resetAt?: string, code = 'RATE_LIMITED') {
    super(message, 429, code)
    this.name = 'ApiRateLimitError'
    this.retryAfter = retryAfter
    this.resetAt = resetAt
  }
}

/** 网络不可用：页面应切本地缓存 */
export class ApiNetworkError extends ApiError {
  constructor(message = '网络连接失败，请检查网络后重试') {
    super(message, 0, 'NETWORK_ERROR')
    this.name = 'ApiNetworkError'
  }
}

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

function parseErrorPayload(data: unknown, header: Record<string, string> = {}): ErrorPayload {
  const body = data && typeof data === 'object' ? (data as Record<string, unknown>) : {}
  const error = body.error && typeof body.error === 'object' ? (body.error as Record<string, unknown>) : {}
  const details = error.details ?? body.details
  const detailsRecord = details && typeof details === 'object' ? (details as Record<string, unknown>) : {}
  const headerRetry = header['retry-after'] ?? header['Retry-After']
  const retryFromHeader = headerRetry ? Number(headerRetry) : Number.NaN
  const retryFromDetails = typeof detailsRecord.retryAfter === 'number' ? detailsRecord.retryAfter : undefined
  const resetAt =
    typeof detailsRecord.resetAt === 'string'
      ? detailsRecord.resetAt
      : typeof body.resetAt === 'string'
        ? body.resetAt
        : undefined

  return {
    code: typeof error.code === 'string' ? error.code : typeof body.code === 'string' ? body.code : undefined,
    message:
      (typeof error.message === 'string' && error.message) ||
      (typeof body.message === 'string' && body.message) ||
      '请求失败，请稍后再试',
    details,
    requestId:
      typeof error.requestId === 'string'
        ? error.requestId
        : typeof body.requestId === 'string'
          ? body.requestId
          : undefined,
    retryAfter: Number.isFinite(retryFromHeader) ? retryFromHeader : retryFromDetails,
    resetAt
  }
}

function normalizeHeader(header: unknown): Record<string, string> {
  if (!header || typeof header !== 'object') return {}
  const result: Record<string, string> = {}
  Object.entries(header as Record<string, unknown>).forEach(([key, value]) => {
    if (typeof value === 'string') result[key.toLowerCase()] = value
  })
  return result
}

function unwrapEnvelope<T>(payload: unknown): T {
  if (payload && typeof payload === 'object' && 'data' in (payload as Record<string, unknown>)) {
    return (payload as { data: T }).data
  }
  return payload as T
}

/** 发一次请求：统一解包 {data}，并按服务端 error.code 分类 */
async function send<T>(path: string, options: RequestOptions): Promise<T> {
  const withAuth = options.auth !== false
  const token = withAuth ? getAccessToken() : null
  const header: Record<string, string> = {
    'content-type': 'application/json',
    'X-Device-Id': getDeviceId()
  }
  if (token) header.Authorization = `Bearer ${token}`

  let response: Taro.request.SuccessCallbackResult<unknown>
  try {
    response = await Taro.request<unknown>({
      url: `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`,
      method: options.method || 'GET',
      data: options.data,
      header,
      timeout: options.timeout ?? 10000
    })
  } catch (error) {
    console.warn('[http] 网络请求失败', path, error)
    throw new ApiNetworkError()
  }

  const { statusCode } = response
  if (statusCode >= 200 && statusCode < 300) {
    if (statusCode === 204) return undefined as T
    return unwrapEnvelope<T>(response.data)
  }

  const payload = parseErrorPayload(response.data, normalizeHeader(response.header))
  const code = payload.code ?? 'UNKNOWN'
  if (statusCode === 401) {
    throw new ApiAuthError(payload.message, code, payload.details)
  }
  if (statusCode === 403) {
    throw new ApiForbiddenError(payload.message, code, payload.details)
  }
  if (statusCode === 429) {
    throw new ApiRateLimitError(payload.message, payload.retryAfter, payload.resetAt, code)
  }
  throw new ApiError(payload.message, statusCode, code, payload.details)
}

let refreshTask: Promise<void> | null = null

async function doRefresh(): Promise<void> {
  const refreshToken = getRefreshToken()
  if (!refreshToken) throw new ApiAuthError('登录状态已失效，请重新登录', 'SESSION_EXPIRED')

  try {
    const raw = await send<unknown>('/api/auth/refresh', {
      method: 'POST',
      data: { refreshToken },
      auth: false
    })
    const response = mapAuthResponse(raw, readAuthSession().user)
    saveAuthSession(response, readAuthSession().user)
  } catch (error) {
    // 只有刷新明确失败（401/403）才清登录态；断网或 5xx 保留本地会话
    if (error instanceof ApiAuthError || error instanceof ApiForbiddenError) {
      clearAuthSession()
      throw error
    }
    throw error instanceof ApiError ? error : new ApiNetworkError('刷新登录状态失败，请检查网络')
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

  const withAuth = options.auth !== false
  if (withAuth) await ensureFreshToken()

  try {
    return await send<T>(path, options)
  } catch (error) {
    if (withAuth && error instanceof ApiAuthError && getRefreshToken()) {
      await refreshSession()
      return send<T>(path, options)
    }
    // 某些网关/CORS 配置会让 401 在浏览器侧表现为网络错误：
    // 带 refresh token 时兜底尝试续期一次，成功则重放原请求。
    if (withAuth && error instanceof ApiNetworkError && getRefreshToken()) {
      try {
        await refreshSession()
        return await send<T>(path, options)
      } catch (refreshError) {
        if (refreshError instanceof ApiAuthError || refreshError instanceof ApiForbiddenError) {
          throw refreshError
        }
        throw error
      }
    }
    throw error
  }
}

function resetLabel(resetAt?: string): string {
  if (!resetAt) return ''
  const date = new Date(resetAt)
  if (Number.isNaN(date.getTime())) return ''
  const hours = String(date.getHours()).padStart(2, '0')
  const minutes = String(date.getMinutes()).padStart(2, '0')
  return `${hours}:${minutes}`
}

/** 统一给页面用的错误文案：优先服务端 message，429 补充重置时间 */
export function toErrorMessage(error: unknown): string {
  if (error instanceof ApiRateLimitError) {
    const reset = resetLabel(error.resetAt)
    if (reset) return `${error.message}（${reset} 重置）`
    if (error.retryAfter) {
      const minutes = Math.max(1, Math.ceil(error.retryAfter / 60))
      return `${error.message}（约 ${minutes} 分钟后恢复）`
    }
    return error.message
  }
  if (error instanceof ApiAuthError) return error.message
  if (error instanceof ApiForbiddenError) return error.message
  if (error instanceof ApiNetworkError) return error.message
  if (error instanceof ApiError) return error.code === 'UNKNOWN' ? error.message : `${error.message}（${error.code}）`
  if (error instanceof Error && error.message) return error.message
  return '操作失败，请稍后再试'
}
