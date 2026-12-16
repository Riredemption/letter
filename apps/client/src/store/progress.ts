import type { Chapter } from '@/content'

/** 与旧版 letter 的 onlyforher_v1_state 相互独立，避免两套存档互相覆盖 */
export const PROGRESS_STORAGE_KEY = 'letter_client_v1_progress'
export const PROGRESS_VERSION = 1

export interface ProgressState {
  version: number
  /** 续读位置：下次打开信匣 / 开场时从这里继续 */
  currentChapterId: number
  solved: number[]
  /** key 为章节 id，value 为已揭示的提示条数 */
  hints: Record<string, number>
  finished: boolean
  updatedAt: string
}

export function createInitialProgress(chapters: Chapter[]): ProgressState {
  return {
    version: PROGRESS_VERSION,
    currentChapterId: chapters[0]?.id ?? 1,
    solved: [],
    hints: {},
    finished: false,
    updatedAt: new Date().toISOString()
  }
}

function firstUnfinishedId(chapters: Chapter[], solved: number[]): number {
  const next = chapters.find(chapter => !solved.includes(chapter.id))
  return next?.id ?? chapters[chapters.length - 1]?.id ?? 1
}

/** 把本地存档或远端返回值归一化，损坏字段直接丢弃而不是抛错 */
export function normalizeProgress(raw: unknown, chapters: Chapter[]): ProgressState {
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {}
  const chapterIds = new Set(chapters.map(chapter => chapter.id))

  const solved = Array.isArray(record.solved)
    ? Array.from(
        new Set(record.solved.filter((value): value is number => typeof value === 'number' && chapterIds.has(value)))
      ).sort((a, b) => a - b)
    : []

  const hints: Record<string, number> = {}
  if (record.hints && typeof record.hints === 'object') {
    const rawHints = record.hints as Record<string, unknown>
    chapters.forEach(chapter => {
      const used = rawHints[String(chapter.id)]
      if (typeof used === 'number' && Number.isFinite(used)) {
        hints[String(chapter.id)] = Math.max(0, Math.min(chapter.hints.length, Math.round(used)))
      }
    })
  }

  const currentChapterId =
    typeof record.currentChapterId === 'number' && chapterIds.has(record.currentChapterId)
      ? record.currentChapterId
      : firstUnfinishedId(chapters, solved)

  return {
    version: PROGRESS_VERSION,
    currentChapterId,
    solved,
    hints,
    finished: record.finished === true,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : new Date().toISOString()
  }
}

export function isSolved(progress: ProgressState, chapterId: number): boolean {
  return progress.solved.includes(chapterId)
}

export function getHintCount(progress: ProgressState, chapterId: number): number {
  return progress.hints[String(chapterId)] ?? 0
}

export function getSolvedChapters(chapters: Chapter[], progress: ProgressState): Chapter[] {
  return chapters.filter(chapter => progress.solved.includes(chapter.id))
}

export function findNextChapter(chapters: Chapter[], chapterId: number): Chapter | null {
  const index = chapters.findIndex(chapter => chapter.id === chapterId)
  return index >= 0 ? chapters[index + 1] ?? null : null
}

export function findNextUnfinished(chapters: Chapter[], progress: ProgressState): Chapter | null {
  return chapters.find(chapter => !progress.solved.includes(chapter.id)) ?? null
}

/** 只允许顺序解锁：第一章或上一章已通关的章节可进入 */
export function isChapterReachable(chapters: Chapter[], progress: ProgressState, chapterId: number): boolean {
  const index = chapters.findIndex(chapter => chapter.id === chapterId)
  if (index < 0) return false
  if (index === 0) return true
  return progress.solved.includes(chapters[index - 1].id)
}
