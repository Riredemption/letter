import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'
import { useEffect } from 'react'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import { letterContent, type LetterContent } from '@/content'
import { useLetterContent } from '@/hooks/useContent'
import { findNextChapter, isSolved } from '@/store/progress'
import { useProgress } from '@/store/useProgress'
import { formatText } from '@/utils/format'
import { replaceScreen } from '@/utils/navigation'

import './index.scss'

export default function UnlockPage() {
  const { content } = useLetterContent()
  const router = useRouter()
  const chapterId = Number(router.params.id)

  if (!content) {
    return (
      <ScreenShell>
        <Text className='unlock-page__loading'>{letterContent.ui.loading}</Text>
      </ScreenShell>
    )
  }

  return <UnlockScreen content={content} chapterId={chapterId} />
}

function UnlockScreen({ content, chapterId }: { content: LetterContent; chapterId: number }) {
  const { progress, finishLetter } = useProgress(content.chapters)
  const chapter = content.chapters.find(item => item.id === chapterId) ?? null
  const solved = chapter ? isSolved(progress, chapter.id) : false

  useEffect(() => {
    if (chapter && solved) return
    const fallback = content.chapters[0]
    replaceScreen(content.flow.routes.stage.route, { id: fallback.id })
    // 只校验一次：是否已解锁由拆信页负责写入
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chapter?.id])

  if (!chapter || !solved) {
    return (
      <ScreenShell>
        <Text className='unlock-page__loading'>{content.ui.loading}</Text>
      </ScreenShell>
    )
  }

  const nextChapter = findNextChapter(content.chapters, chapter.id)

  const accept = () => {
    if (nextChapter) {
      replaceScreen(content.flow.routes.stage.route, { id: nextChapter.id })
      return
    }
    finishLetter()
    replaceScreen(content.flow.routes.final.route)
  }

  return (
    <ScreenShell className='unlock-page'>
      <PaperCard>
        <View className='unlock-page__stamp'>{content.ui.unlockStamp}</View>
        <Text className='unlock-page__title'>
          {formatText(content.ui.unlockTitle, { n: chapter.id, name: chapter.name })}
        </Text>
        <Text className='unlock-page__letter'>
          {formatText(chapter.letter, { her: content.meta.her, me: content.meta.me })}
        </Text>
        <AppButton className='unlock-page__action' onClick={accept}>
          {content.ui.unlockAction}
        </AppButton>
      </PaperCard>
    </ScreenShell>
  )
}
