import { Text } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect } from 'react'

import AppButton from '@/components/AppButton'
import HintPanel from '@/components/HintPanel'
import JigsawPuzzle from '@/components/JigsawPuzzle'
import LockPuzzle from '@/components/LockPuzzle'
import PaperCard from '@/components/PaperCard'
import QuizPuzzle from '@/components/QuizPuzzle'
import ScreenShell from '@/components/ScreenShell'
import StageHeader from '@/components/StageHeader'
import { letterContent, type LetterContent } from '@/content'
import { useLetterContent } from '@/hooks/useContent'
import {
  findNextUnfinished,
  getHintCount,
  isChapterReachable
} from '@/store/progress'
import { useProgress } from '@/store/useProgress'
import { formatText } from '@/utils/format'
import { pushScreen, replaceScreen } from '@/utils/navigation'

import './index.scss'

export default function ChapterPage() {
  const { content } = useLetterContent()
  const router = useRouter()
  const chapterId = Number(router.params.id)

  if (!content) {
    return (
      <ScreenShell>
        <Text className='chapter-page__loading'>{letterContent.ui.loading}</Text>
      </ScreenShell>
    )
  }

  return <ChapterScreen content={content} chapterId={chapterId} />
}

function ChapterScreen({ content, chapterId }: { content: LetterContent; chapterId: number }) {
  const { progress, solveChapter, revealHint, focusChapter } = useProgress(content.chapters)
  const chapter = content.chapters.find(item => item.id === chapterId) ?? null

  useEffect(() => {
    if (!chapter) return
    if (!isChapterReachable(content.chapters, progress, chapter.id)) {
      const fallback = findNextUnfinished(content.chapters, progress) ?? content.chapters[0]
      replaceScreen(content.flow.routes.stage.route, { id: fallback.id })
      return
    }
    focusChapter(chapter.id)
    // 只在进入本关时做一次顺序校验，进度变化由通关流程负责跳转
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id])

  if (!chapter) {
    return (
      <ScreenShell>
        <PaperCard>
          <Text className='chapter-page__missing'>{content.ui.chapterMissing}</Text>
          <AppButton className='chapter-page__missing-action' onClick={() => replaceScreen(content.flow.routes.intro.route)}>
            {content.ui.finalRestart}
          </AppButton>
        </PaperCard>
      </ScreenShell>
    )
  }

  const handleSolved = () => {
    solveChapter(chapter.id)
    replaceScreen(content.flow.routes.unlock.route, { id: chapter.id })
  }

  const hintCount = getHintCount(progress, chapter.id)
  const visibleHints = chapter.hints.slice(0, hintCount)
  const hintsExhausted = hintCount >= chapter.hints.length

  return (
    <ScreenShell className='chapter-page'>
      <StageHeader
        chapters={content.chapters}
        solved={progress.solved}
        archiveLabel={content.ui.archiveEntry}
        onArchive={() => pushScreen(content.flow.routes.archive.route, { from: 'stage' })}
      />

      <Text className='chapter-page__label'>
        {formatText(content.ui.chapterLabel, { n: chapter.id, name: chapter.name })}
      </Text>

      <PaperCard>
        <Text className='chapter-page__intro'>{chapter.intro}</Text>

        {chapter.kind === 'lock' && (
          <LockPuzzle
            chapter={chapter}
            wrongMessages={content.copy.lockWrong}
            clearLabel={content.ui.keypadClear}
            backspaceLabel={content.ui.keypadBackspace}
            noteLabel={content.ui.lockNote}
            onSolved={handleSolved}
          />
        )}

        {chapter.kind === 'quiz' && (
          <QuizPuzzle
            chapter={chapter}
            wrongMessages={content.copy.quizWrong}
            countTemplate={content.ui.quizCount}
            onSolved={handleSolved}
          />
        )}

        {chapter.kind === 'jigsaw' && (
          <JigsawPuzzle
            chapter={chapter}
            note={content.ui.jigsawNote}
            actionLabel={content.ui.jigsawAction}
            onSolved={handleSolved}
          />
        )}

        <HintPanel
          hints={visibleHints}
          hintLabel={content.ui.hintAction}
          emptyLabel={content.copy.hintEmpty}
          exhausted={hintsExhausted}
          onReveal={() => revealHint(chapter.id, chapter.hints.length)}
        />
      </PaperCard>
    </ScreenShell>
  )
}
