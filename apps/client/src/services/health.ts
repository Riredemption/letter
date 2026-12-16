import { isApiConfigured, request } from './http'

export interface HealthPayload {
  status: string
  version?: string
  time?: string
}

/**
 * GET /api/health 供运维探活或发布前自检使用。
 * 前端主流程不依赖它：后端不可用时内容与进度都会自动走本地兜底。
 */
export async function fetchHealth(): Promise<HealthPayload | null> {
  if (!isApiConfigured()) return null

  try {
    return await request<HealthPayload>('/api/health', { timeout: 2000 })
  } catch (error) {
    console.warn('[health] 后端健康检查失败', error)
    return null
  }
}
