import { mergeProgress, readProgress, writeProgress, type ProgressState } from '@/store/progress'

import { apiFetchProgress, apiSaveProgress } from './api'

/**
 * 进度同步：
 * 1. 本地永远先写，保证断网可继续；
 * 2. 登录后拉远端进度，与本地按 updatedAt 合并，再整体 PUT 回后端。
 */
export async function syncProgressAfterLogin(): Promise<ProgressState> {
  const local = readProgress()

  try {
    const remote = await apiFetchProgress()
    const merged = mergeProgress(local, remote)
    writeProgress(merged)
    await apiSaveProgress(merged)
    return merged
  } catch (error) {
    console.warn('[progress] 登录后同步失败，保留本地进度', error)
    writeProgress(local)
    return local
  }
}

export async function pushProgress(progress: ProgressState): Promise<boolean> {
  try {
    await apiSaveProgress(progress)
    return true
  } catch (error) {
    console.warn('[progress] 远端进度写入失败，已保留本地进度', error)
    return false
  }
}
