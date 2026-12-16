import { useCallback, useEffect, useRef, useState } from 'react'

import type { Chapter } from '@/content'
import { fetchRemoteProgress, saveRemoteProgress } from '@/services/progress'

import {
  createInitialProgress,
  getHintCount,
  normalizeProgress,
  PROGRESS_VERSION,
  type ProgressState
} from './progress'
import { clearStoredProgress, readStoredProgress, writeStoredProgress } from './storage'

export interface ProgressActions {
  solveChapter: (chapterId: number) => void
  revealHint: (chapterId: number, maxHints: number) => void
  focusChapter: (chapterId: number) => void
  finishLetter: () => void
  resetProgress: () => void
}

export interface UseProgressResult extends ProgressActions {
  progress: ProgressState
}

function isNewer(candidate: ProgressState, current: ProgressState): boolean {
  const candidateTime = Date.parse(candidate.updatedAt)
  const currentTime = Date.parse(current.updatedAt)
  if (!Number.isFinite(candidateTime)) return false
  return !Number.isFinite(currentTime) || candidateTime > currentTime
}

/**
 * 进度状态：本地优先（同步可用），远端只做后台同步。
 * 进入页面时如果远端进度更新，则覆盖本地并回写存档。
 */
export function useProgress(chapters: Chapter[]): UseProgressResult {
  const [progress, setProgress] = useState<ProgressState>(() => normalizeProgress(readStoredProgress(), chapters))
  const stateRef = useRef(progress)
  const chaptersRef = useRef(chapters)

  useEffect(() => {
    chaptersRef.current = chapters
  }, [chapters])

  useEffect(() => {
    stateRef.current = progress
  }, [progress])

  useEffect(() => {
    let active = true
    void fetchRemoteProgress().then(remote => {
      if (!active || !remote) return
      const remoteProgress = normalizeProgress(remote, chaptersRef.current)
      if (!isNewer(remoteProgress, stateRef.current)) return
      stateRef.current = remoteProgress
      setProgress(remoteProgress)
      writeStoredProgress(remoteProgress)
    })
    return () => {
      active = false
    }
  }, [])

  const commit = useCallback((updater: (current: ProgressState) => ProgressState) => {
    const next: ProgressState = {
      ...updater(stateRef.current),
      version: PROGRESS_VERSION,
      updatedAt: new Date().toISOString()
    }
    stateRef.current = next
    setProgress(next)
    writeStoredProgress(next)
    void saveRemoteProgress(next)
  }, [])

  const solveChapter = useCallback(
    (chapterId: number) => {
      if (stateRef.current.solved.includes(chapterId)) return
      commit(current => ({
        ...current,
        solved: [...current.solved, chapterId].sort((a, b) => a - b),
        currentChapterId: chapterId
      }))
    },
    [commit]
  )

  const revealHint = useCallback(
    (chapterId: number, maxHints: number) => {
      const used = getHintCount(stateRef.current, chapterId)
      if (maxHints <= 0 || used >= maxHints) return
      commit(current => ({
        ...current,
        hints: { ...current.hints, [String(chapterId)]: Math.min(used + 1, maxHints) }
      }))
    },
    [commit]
  )

  const focusChapter = useCallback(
    (chapterId: number) => {
      if (stateRef.current.currentChapterId === chapterId) return
      commit(current => ({ ...current, currentChapterId: chapterId }))
    },
    [commit]
  )

  const finishLetter = useCallback(() => {
    if (stateRef.current.finished) return
    commit(current => ({ ...current, finished: true }))
  }, [commit])

  const resetProgress = useCallback(() => {
    clearStoredProgress()
    const fresh = createInitialProgress(chaptersRef.current)
    stateRef.current = fresh
    setProgress(fresh)
    void saveRemoteProgress(fresh)
  }, [])

  return { progress, solveChapter, revealHint, focusChapter, finishLetter, resetProgress }
}
