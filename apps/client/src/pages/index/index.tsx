import { Text, View } from '@tarojs/components'

import AppButton from '@/components/AppButton'
import ScreenShell from '@/components/ScreenShell'
import { letterContent, type LetterContent } from '@/content'
import { useLetterContent } from '@/hooks/useContent'
import { findNextUnfinished } from '@/store/progress'
import { useProgress } from '@/store/useProgress'
import { formatText } from '@/utils/format'
import { replaceScreen } from '@/utils/navigation'

import './index.scss'

export default function IntroPage() {
  const { content } = useLetterContent()

  if (!content) {
    return (
      <ScreenShell>
        <Text className='intro-page__loading'>{letterContent.ui.loading}</Text>
      </ScreenShell>
    )
  }

  return <IntroScreen content={content} />
}

function IntroScreen({ content }: { content: LetterContent }) {
  const { progress, resetProgress } = useProgress(content.chapters)
  const nextChapter = findNextUnfinished(content.chapters, progress)
  const hasProgress = progress.solved.length > 0
  const finished = progress.finished || !nextChapter
  const firstChapter = content.chapters[0]

  const start = () => {
    replaceScreen(content.flow.routes.stage.route, { id: nextChapter?.id ?? firstChapter.id })
  }

  const restart = () => {
    resetProgress()
    replaceScreen(content.flow.routes.stage.route, { id: firstChapter.id })
  }

  const tip = finished
    ? content.intro.tipFinished
    : hasProgress
      ? formatText(content.intro.tipResume, { n: nextChapter?.id ?? firstChapter.id })
      : content.intro.tipNew

  return (
    <ScreenShell className='intro-page'>
      <View className='intro-page__seal'>{content.intro.seal}</View>
      <Text className='intro-page__title'>{content.meta.title}</Text>

      <View className='intro-page__lines'>
        {content.intro.lines.map(line => (
          <Text key={line} className='intro-page__line'>
            {line}
          </Text>
        ))}
      </View>

      <View className='intro-page__actions'>
        <AppButton onClick={finished ? restart : start}>
          {finished ? content.ui.finalRestart : hasProgress ? content.intro.startResume : content.intro.startNew}
        </AppButton>
        {hasProgress && !finished && (
          <AppButton className='intro-page__restart' variant='ghost' onClick={restart}>
            {content.intro.restart}
          </AppButton>
        )}
      </View>

      <Text className='intro-page__tip'>{tip}</Text>
    </ScreenShell>
  )
}
