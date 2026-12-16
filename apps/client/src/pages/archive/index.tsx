import { Text, View } from '@tarojs/components'
import { useRouter } from '@tarojs/taro'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import { letterContent, type LetterContent } from '@/content'
import { useLetterContent } from '@/hooks/useContent'
import { getSolvedChapters } from '@/store/progress'
import { useProgress } from '@/store/useProgress'
import { goBack, replaceScreen } from '@/utils/navigation'

import './index.scss'

export default function ArchivePage() {
  const { content } = useLetterContent()
  const router = useRouter()

  if (!content) {
    return (
      <ScreenShell>
        <Text className='archive-page__loading'>{letterContent.ui.loading}</Text>
      </ScreenShell>
    )
  }

  return <ArchiveScreen content={content} openedFrom={router.params.from} />
}

function ArchiveScreen({ content, openedFrom }: { content: LetterContent; openedFrom?: string }) {
  const { progress } = useProgress(content.chapters)
  const chapters = getSolvedChapters(content.chapters, progress)

  const close = () => {
    if (openedFrom) {
      goBack()
      return
    }
    replaceScreen(content.flow.routes.intro.route)
  }

  return (
    <ScreenShell className='archive-page'>
      <PaperCard>
        <Text className='archive-page__title'>{content.ui.archiveTitle}</Text>

        {chapters.length > 0 ? (
          <View className='archive-page__list'>
            {chapters.map(chapter => (
              <View key={chapter.id} className='archive-page__item'>
                <Text className='archive-page__name'>{chapter.name}</Text>
                <Text className='archive-page__letter'>{chapter.letter}</Text>
              </View>
            ))}
          </View>
        ) : (
          <Text className='archive-page__empty'>{content.ui.archiveEmpty}</Text>
        )}

        <AppButton className='archive-page__close' variant='ghost' onClick={close}>
          {content.ui.archiveClose}
        </AppButton>
      </PaperCard>
    </ScreenShell>
  )
}
