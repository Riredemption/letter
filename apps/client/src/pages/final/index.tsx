import { Button, Text, View } from '@tarojs/components'
import { useEffect, useState } from 'react'

import AppButton from '@/components/AppButton'
import PaperCard from '@/components/PaperCard'
import ScreenShell from '@/components/ScreenShell'
import { letterContent, type LetterContent } from '@/content'
import { useLetterContent } from '@/hooks/useContent'
import { useProgress } from '@/store/useProgress'
import { formatText } from '@/utils/format'
import { pushScreen, replaceScreen } from '@/utils/navigation'

import './index.scss'

export default function FinalPage() {
  const { content } = useLetterContent()

  if (!content) {
    return (
      <ScreenShell>
        <Text className='final-page__loading'>{letterContent.ui.loading}</Text>
      </ScreenShell>
    )
  }

  return <FinalScreen content={content} />
}

function FinalScreen({ content }: { content: LetterContent }) {
  const { finishLetter, resetProgress } = useProgress(content.chapters)
  const [eggOpen, setEggOpen] = useState(false)

  useEffect(() => {
    finishLetter()
  }, [finishLetter])

  const restart = () => {
    resetProgress()
    replaceScreen(content.flow.routes.intro.route)
  }

  return (
    <ScreenShell className='final-page'>
      <Text className='final-page__stars'>✶ ✶ ✶ ✶ ✶ ✶</Text>
      <Text className='final-page__title'>{content.ui.finalTitle}</Text>

      <PaperCard className='final-page__letter'>
        <Text className='final-page__text'>
          {formatText(content.finalLetter, { her: content.meta.her, me: content.meta.me })}
        </Text>
      </PaperCard>

      <View className='final-page__actions'>
        <AppButton variant='ghost' onClick={() => pushScreen(content.flow.routes.archive.route, { from: 'final' })}>
          {content.ui.finalArchive}
        </AppButton>
        <AppButton onClick={restart}>{content.ui.finalRestart}</AppButton>
      </View>

      <Button className='final-page__egg' hoverClass='final-page__egg--pressed' onLongPress={() => setEggOpen(true)}>
        ✦
      </Button>
      <Text className='final-page__egg-tip'>{content.egg.hint}</Text>

      {eggOpen && (
        <View className='egg-overlay'>
          <PaperCard className='egg-overlay__card'>
            <View className='egg-overlay__stamp'>✦</View>
            <Text className='egg-overlay__text'>{content.egg.text}</Text>
            <AppButton onClick={() => setEggOpen(false)}>{content.egg.closeLabel}</AppButton>
          </PaperCard>
        </View>
      )}
    </ScreenShell>
  )
}
