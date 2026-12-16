import type { ProgressState } from '@/store/progress'

import { isApiConfigured, request } from './http'

/**
 * 进度接口：GET /api/progress 读取，PUT /api/progress 全量覆盖。
 * 后端未就绪时直接返回 null / false，由本地存档兜底，不打断阅读流程。
 */
export async function fetchRemoteProgress(): Promise<unknown | null> {
  if (!isApiConfigured()) return null

  try {
    return await request<unknown>('/api/progress')
  } catch (error) {
    console.warn('[progress] 读取远端进度失败，使用本地存档', error)
    return null
  }
}

export async function saveRemoteProgress(progress: ProgressState): Promise<boolean> {
  if (!isApiConfigured()) return false

  try {
    await request('/api/progress', { method: 'PUT', data: progress })
    return true
  } catch (error) {
    console.warn('[progress] 同步远端进度失败，已保留本地存档', error)
    return false
  }
}
