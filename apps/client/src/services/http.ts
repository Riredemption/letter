import Taro from '@tarojs/taro'

/** 接口基地址：留空即纯本地 mock 模式，不发任何网络请求 */
const API_BASE_URL = (process.env.TARO_APP_API_BASE || '').trim().replace(/\/+$/, '')

export type HttpMethod = 'GET' | 'POST' | 'PUT' | 'DELETE'

export interface RequestOptions {
  method?: HttpMethod
  data?: unknown
  /** 默认 4s，后端未就绪时不阻塞页面 */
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

export function isApiConfigured(): boolean {
  return API_BASE_URL.length > 0
}

export function getApiBaseUrl(): string {
  return API_BASE_URL
}

export async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  if (!isApiConfigured()) {
    throw new ApiError('TARO_APP_API_BASE 未配置，使用本地 mock 数据')
  }

  const response = await Taro.request<T>({
    url: `${API_BASE_URL}${path.startsWith('/') ? path : `/${path}`}`,
    method: options.method || 'GET',
    data: options.data,
    timeout: options.timeout ?? 4000,
    header: { 'content-type': 'application/json' }
  })

  if (response.statusCode < 200 || response.statusCode >= 300) {
    throw new ApiError(`请求失败（${response.statusCode}）：${path}`, response.statusCode)
  }

  return response.data
}
