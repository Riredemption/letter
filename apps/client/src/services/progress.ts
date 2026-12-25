import { getDeviceId } from '@/store/device'
import { readStorageValue, writeStorageValue } from '@/store/storage'
import {
  getLastPlayable,
  readProgress,
  writeProgress,
  type GameProgress,
  type ProgressState
} from '@/store/progress'

import {
  apiFetchProgress,
  apiMergeProgress,
  apiSaveProgress,
  isApiConfigured
} from './api'
import { ApiError } from './http'
import type { ServerProgressState, ServerProgressView } from './serverAdapter'

const REVISION_KEY = 'scriptkill_progress_revision_v1'

function readRevision(): number {
  const value = readStorageValue<number>(REVISION_KEY)
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : 0
}

function writeRevision(revision: number): void {
  writeStorageValue(REVISION_KEY, Math.max(0, Math.round(revision)))
}

function latestGame(progress: ProgressState): GameProgress | null {
  const playable = getLastPlayable(progress)
  if (playable) return playable
  if (progress.lastGameId && progress.games[progress.lastGameId]) {
    return progress.games[progress.lastGameId]
  }
  return (
    Object.values(progress.games).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))[0] ?? null
  )
}

/**
 * 本地对局 → 服务端进度 state。
 * 服务端进度是 letter 章节模型：chapter 1-5、solved 为已完成章节。
 * 这里把「当前幕」映射为 chapter，把已完成的幕映射为 solved。
 */
export function toServerProgressState(progress: ProgressState): ServerProgressState | null {
  const game = latestGame(progress)
  if (!game) return null

  const actIndex = Math.max(0, Math.min(4, game.actIndex))
  const chapter = game.status === 'finished' ? 5 : actIndex + 1
  const solvedCount = game.status === 'finished' ? 5 : actIndex
  const solved = Array.from({ length: solvedCount }, (_, index) => index + 1)

  return {
    chapter,
    solved,
    jigsaw: null,
    jigsawChapter: 0,
    muted: false
  }
}

/** 服务端进度只恢复「更靠后的幕」，不覆盖本地已有线索与问答 */
export function applyServerProgress(progress: ProgressState, state: ServerProgressState | null): ProgressState {
  if (!state) return progress
  const game = latestGame(progress)
  if (!game) return progress

  const remoteChapter = Math.max(1, Math.min(5, Math.round(state.chapter)))
  if (remoteChapter <= game.actIndex + 1) return progress

  const games = {
    ...progress.games,
    [game.gameId]: { ...game, actIndex: remoteChapter - 1, updatedAt: new Date().toISOString() }
  }
  return writeProgress({ ...progress, lastGameId: game.gameId, games })
}

/**
 * 登录后同步：
 * 1. POST /api/progress/merge 把本机匿名进度并入账号（幂等）；
 * 2. GET /api/progress 读取合并后的 revision/state；
 * 3. 把本地对局映射成服务端 state，带 baseRevision 写回。
 */
export async function syncProgressAfterLogin(): Promise<ProgressState> {
  const local = readProgress()
  if (!isApiConfigured()) return local

  const deviceId = getDeviceId()

  try {
    await apiMergeProgress(deviceId).catch(error => {
      console.warn('[progress] /api/progress/merge 失败，继续读远端进度', error)
    })

    const remote = await apiFetchProgress()
    writeRevision(remote.revision)

    if (!toServerProgressState(local)) {
      // 本机没有对局可同步，保留服务端进度 revision 即可
      return local
    }

    const advanced = applyServerProgress(local, remote.state)
    const state = toServerProgressState(advanced)
    if (!state) return advanced

    const saved = await apiSaveProgress(state, remote.revision)
    writeRevision(saved.revision)
    return advanced
  } catch (error) {
    console.warn('[progress] 登录后同步失败，保留本地进度', error)
    return local
  }
}

async function saveState(state: ServerProgressState, baseRevision: number): Promise<ServerProgressView> {
  const saved = await apiSaveProgress(state, baseRevision)
  writeRevision(saved.revision)
  return saved
}

/** 进度写回：本地永远先写；远端失败只记日志，不阻断推理 */
export async function pushProgress(progress: ProgressState): Promise<boolean> {
  if (!isApiConfigured()) return false
  const state = toServerProgressState(progress)
  if (!state) return false

  try {
    await saveState(state, readRevision())
    return true
  } catch (error) {
    if (error instanceof ApiError && error.code === 'PROGRESS_CONFLICT') {
      try {
        const remote = await apiFetchProgress()
        writeRevision(remote.revision)
        const merged = applyServerProgress(progress, remote.state)
        writeProgress(merged)
        const retryState = toServerProgressState(merged) ?? state
        await saveState(retryState, remote.revision)
        return true
      } catch (retryError) {
        console.warn('[progress] 进度冲突重试失败', retryError)
        return false
      }
    }
    console.warn('[progress] 远端进度写入失败，已保留本地进度', error)
    return false
  }
}

/** 游客额度说明：服务端 /api/quota 仅账号可用，游客按本机试玩局数展示 */
export function guestQuotaFallback(): {
  date: string
  limit: number
  used: number
  remaining: number
  resetAt: string
  scope: 'guest'
} {
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  const used = Object.values(readProgress().games).filter(game => game.updatedAt.slice(0, 10) === today).length
  const reset = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)
  return {
    date: today,
    limit: 1,
    used: Math.min(1, used),
    remaining: used > 0 ? 0 : 1,
    resetAt: reset.toISOString(),
    scope: 'guest'
  }
}
