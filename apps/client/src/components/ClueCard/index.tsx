import { Text, View } from '@tarojs/components'

import type { Clue } from '@/content'

import './index.scss'

interface ClueCardProps {
  clue: Clue
  index: number
}

/** 已获得线索 */
export default function ClueCard({ clue, index }: ClueCardProps) {
  return (
    <View className='clue-card'>
      <View className='clue-card__head'>
        <Text className='clue-card__index'>线索 {String(index + 1).padStart(2, '0')}</Text>
        <Text className='clue-card__source'>{clue.source}</Text>
      </View>
      <Text className='clue-card__title'>{clue.title}</Text>
      <Text className='clue-card__detail'>{clue.detail}</Text>
    </View>
  )
}
