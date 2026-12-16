import type { Chapter, ChapterKind, LetterContent } from './types'
import { letterContent } from './letter'

export * from './types'
export { letterContent }

const CHAPTER_KINDS: ChapterKind[] = ['lock', 'quiz', 'jigsaw']

/**
 * 远端内容的最小校验：字段缺失或结构不合法时回退到本地静态内容，
 * 避免后端改动导致页面白屏。
 */
export function isLetterContent(value: unknown): value is LetterContent {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<LetterContent>

  if (typeof data.version !== 'number') return false
  if (!data.meta || typeof data.meta.title !== 'string' || typeof data.meta.her !== 'string' || typeof data.meta.me !== 'string') {
    return false
  }
  if (!data.flow || !Array.isArray(data.flow.order) || !data.flow.routes || typeof data.flow.routes.stage?.route !== 'string') {
    return false
  }
  if (!data.intro || !Array.isArray(data.intro.lines) || typeof data.intro.startNew !== 'string') return false
  if (!data.ui || typeof data.ui.loading !== 'string' || typeof data.ui.archiveEntry !== 'string') return false
  if (!data.copy || !Array.isArray(data.copy.lockWrong) || !Array.isArray(data.copy.quizWrong)) return false
  if (!data.egg || typeof data.egg.text !== 'string') return false
  if (typeof data.finalLetter !== 'string') return false

  if (!Array.isArray(data.chapters) || data.chapters.length === 0) return false
  const ids = new Set<number>()
  for (const chapter of data.chapters as Chapter[]) {
    if (!chapter || typeof chapter !== 'object') return false
    if (typeof chapter.id !== 'number' || ids.has(chapter.id)) return false
    if (!CHAPTER_KINDS.includes(chapter.kind)) return false
    if (typeof chapter.name !== 'string' || typeof chapter.letter !== 'string' || !Array.isArray(chapter.hints)) {
      return false
    }
    ids.add(chapter.id)

    if (chapter.kind === 'lock' && (typeof chapter.pin !== 'string' || chapter.pin.length === 0)) return false
    if (chapter.kind === 'quiz') {
      if (!Array.isArray(chapter.questions) || chapter.questions.length === 0) return false
      const questionsValid = chapter.questions.every(question => {
        if (!question || typeof question.q !== 'string' || !Array.isArray(question.options)) return false
        if (question.options.length < 2) return false
        return (
          Number.isInteger(question.answer) && question.answer >= 0 && question.answer < question.options.length
        )
      })
      if (!questionsValid) return false
    }
  }

  return true
}
