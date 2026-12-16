import { Button, Text, View } from '@tarojs/components'

import type { Chapter } from '@/content'

import './index.scss'

interface StageHeaderProps {
  chapters: Chapter[]
  solved: number[]
  archiveLabel: string
  onArchive: () => void
}

/** 关卡顶栏：信匣入口 + 已收下的信数量 */
export default function StageHeader({ chapters, solved, archiveLabel, onArchive }: StageHeaderProps) {
  return (
    <View className='stage-header'>
      <Button className='stage-header__chip' hoverClass='stage-header__chip--pressed' onClick={onArchive}>
        {archiveLabel}
      </Button>
      <View className='stage-header__keys'>
        {chapters.map(chapter => (
          <View
            key={chapter.id}
            className={`stage-header__dot ${solved.includes(chapter.id) ? 'is-on' : ''}`.trim()}
          />
        ))}
        <Text className='stage-header__count'>
          {solved.length}/{chapters.length}
        </Text>
      </View>
    </View>
  )
}
